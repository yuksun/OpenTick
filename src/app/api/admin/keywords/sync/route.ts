import { NextResponse } from "next/server";
import { exec } from "child_process";
import { prisma } from "@/lib/prisma";
import path from "path";

// 记录全局的同步状态（在本地 Node.js 实例中共享）
// 也可以存数据库 Setting 表，这里用最简单的全局内存变量实现无状态轮询
(global as any).akshareSyncStatus = (global as any).akshareSyncStatus || {
  status: "idle", // idle | running | success | error
  message: "",
  updatedAt: Date.now()
};

export async function GET(req: Request) {
  return NextResponse.json({
    success: true,
    data: (global as any).akshareSyncStatus
  });
}

export async function POST(req: Request) {
  if ((global as any).akshareSyncStatus.status === "running") {
    return NextResponse.json({ success: false, error: "当前已有同步任务在进行中" }, { status: 400 });
  }

  // 标记开始
  (global as any).akshareSyncStatus = {
    status: "running",
    message: "正在启动 Python 脚本，拉取权威行业与股票列表...",
    updatedAt: Date.now()
  };

  const scriptPath = path.join(process.cwd(), "scripts", "sync_akshare.py");

  // 异步执行，不阻塞 API 返回
  exec(`python "${scriptPath}"`, { maxBuffer: 1024 * 1024 * 50 }, async (error, stdout, stderr) => {
    try {
      if (error && !stdout) {
        throw new Error(stderr || error.message);
      }

      (global as any).akshareSyncStatus.message = "正在解析金融数据...";
      (global as any).akshareSyncStatus.updatedAt = Date.now();

      // 提取最新的 json（防止 akshare 打印 pandas 警告导致解析失败）
      const jsonStart = stdout.indexOf("{");
      const jsonEnd = stdout.lastIndexOf("}");
      if (jsonStart === -1 || jsonEnd === -1) {
          throw new Error("未能获取到期待的数据格式, stdout: " + stdout.substring(0, 100));
      }
      
      const cleanJsonStr = stdout.substring(jsonStart, jsonEnd + 1);
      const result = JSON.parse(cleanJsonStr);
      
      if (!result.success) {
        throw new Error(result.error || "Python 脚本返回了未知的失败状态");
      }

      const { industries, stocks, industry_mapping } = result.data;
      (global as any).akshareSyncStatus.message = `获取成功：A股 ${stocks.length}家，行业 ${industries.length}个。正在落库...`;
      (global as any).akshareSyncStatus.updatedAt = Date.now();

      let insertedInd = 0;
      let insertedStock = 0;

      // 1. 同步行业
      for (const indName of industries) {
        try {
          // 只追加，不覆盖现有描述
          const exist = await prisma.industry.findUnique({ where: { name: indName } });
          if (!exist) {
            await prisma.industry.create({
              data: { name: indName, description: "从权威接口自动同步" }
            });
            insertedInd++;
          }
        } catch (e) {
            console.error("Save ind error", indName, e);
        }
      }

      // 2. 同步股票及映射
      // 由于有数千股票，我们分批（batch）或简单循环（SQLite 会阻塞，我们用事务或慢慢写）
      for (const stock of stocks) {
        let stockId: number | null = null;
        try {
          const exist = await prisma.stock.findUnique({ where: { name: stock.name } });
          if (!exist) {
            const newStock = await prisma.stock.create({
              data: {
                name: stock.name,
                market: "A股",
                // 新建时，默认带上 名称 本身的别名
                keywords: {
                  create: [
                    { name: stock.name, kwType: "ALIAS" },
                    { name: stock.code, kwType: "TICKER" }
                  ]
                }
              }
            });
            stockId = newStock.id;
            insertedStock++;
          } else {
            stockId = exist.id;
            // 如果已存在，检查一下代码(TICKER)是不是录入过了，没录入可以补上
            const kwTicker = await prisma.keyword.findFirst({ where: { name: stock.code, kwType: "TICKER" } });
            if (!kwTicker) {
                await prisma.keyword.create({
                    data: { name: stock.code, kwType: "TICKER", stockId: stockId }
                })
            }
          }

          // 处理映射
          const maps = industry_mapping[stock.name] || [];
          for (const mappedIndName of maps) {
            const ind = await prisma.industry.findUnique({ where: { name: mappedIndName } });
            if (ind && stockId) {
              await prisma.stockIndustry.upsert({
                where: { stockId_industryId: { stockId: stockId, industryId: ind.id } },
                update: {},
                create: { stockId: stockId, industryId: ind.id }
              });
            }
          }
        } catch (e) {
             console.error("Save stock error", stock.name, e);
        }
      }

      (global as any).akshareSyncStatus = {
        status: "success",
        message: `同步完成！新增行业 ${insertedInd} 个，新增股票实体 ${insertedStock} 个。`,
        updatedAt: Date.now()
      };

    } catch (e: any) {
      console.error("Sync akshare failed:", e);
      (global as any).akshareSyncStatus = {
        status: "error",
        message: "同步失败: " + e.message,
        updatedAt: Date.now()
      };
    }
  });

  return NextResponse.json({
    success: true,
    message: "已放入后台执行同步任务"
  });
}
