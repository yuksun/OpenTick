import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  // 截断关键词防止超长查询（中文 15 字已能精准定位，再长无意义）
  const q = (searchParams.get("q") || "").trim().slice(0, 15);

  if (!q) {
    return NextResponse.json({ success: true, data: [] });
  }

  try {
    // NOTE: 股票 + 行业两路查询并发执行（Promise.all），避免串行等待
    // 原实现两次查询串行，耗时 = T(stock) + T(industry)；
    // 改为并发后耗时 ≈ max(T(stock), T(industry))，响应快约一半
    const [stocks, industries] = await Promise.all([
      prisma.stock.findMany({
        where: {
          OR: [
            { name: { contains: q } },
            { ticker: { contains: q } },
          ],
        },
        select: { name: true, ticker: true }, // 只取展示必要字段，减少传输量
        take: 5,
      }),
      prisma.industry.findMany({
        where: { name: { contains: q } },
        select: { name: true },
        take: 5,
      }),
    ]);

    const results = [
      ...stocks.map((s) => ({
        type: "STOCK",
        targetId: s.name,
        name: s.name,
        extra: s.ticker || "股票",
      })),
      ...industries.map((i) => ({
        type: "INDUSTRY",
        targetId: i.name,
        name: i.name,
        extra: "行业",
      })),
    ];

    if (results.length === 0) {
      // 无匹配时返回用户输入本身作为自定义选项
      const isStockCode = /^\d+$/.test(q);
      results.push({
        type: isStockCode ? "STOCK" : "INDUSTRY",
        targetId: q,
        name: q,
        extra: isStockCode ? "股票代码" : "自定义",
      });
    }

    // NOTE: Cache-Control：同一关键词 30 秒内重复搜索直接走浏览器缓存，
    // 无需再发请求打 DB。图谱更新后旧缓存最多延迟 30 秒过期，可接受。
    return NextResponse.json(
      { success: true, data: results },
      {
        headers: {
          "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (error: any) {
    console.error("GET /api/subscribe/suggestions Error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

