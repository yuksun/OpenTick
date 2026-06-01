import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/admin/keywords/export
 * 导出全量图谱数据为 CSV（两段：行业 / 股票实体）
 * 格式升级：触发词内嵌到各实体行，不再单独列出 KEYWORD 段
 * UTF-8 with BOM 确保 Excel 中文不乱码
 */
export async function GET() {
  try {
    const [industries, stocks] = await Promise.all([
      prisma.industry.findMany({
        include: { parents: { include: { parent: { select: { name: true } } } } },
        orderBy: { name: "asc" },
      }),
      prisma.stock.findMany({
        include: { industries: { include: { industry: { select: { name: true } } } } },
        orderBy: { name: "asc" },
      }),
    ]);

    const esc = (val: string | null | undefined) => {
      if (!val) return "";
      const s = String(val);
      return s.includes(",") || s.includes('"') || s.includes("\n")
        ? `"${s.replace(/"/g, '""')}"` : s;
    };

    // 将 JSON 数组转成管道分隔字符串，用于 CSV 内嵌多值
    const arrToStr = (json: string) => {
      try {
        const arr: string[] = JSON.parse(json || "[]");
        return arr.join("|");
      } catch {
        return "";
      }
    };

    const lines: string[] = ["\uFEFF"]; // UTF-8 BOM

    // === 行业段 ===
    lines.push("# INDUSTRY 行业板块");
    lines.push("entityType,name,relatedTerms,excludeTerms,parentIndustries,description");
    for (const ind of industries) {
      const parents      = ind.parents.map((r) => r.parent.name).join("|");
      const relatedTerms = arrToStr(ind.relatedTerms);
      const excludeTerms = arrToStr(ind.excludeTerms);
      lines.push([
        esc("INDUSTRY"), esc(ind.name),
        esc(relatedTerms), esc(excludeTerms),
        esc(parents), esc(ind.description),
      ].join(","));
    }

    lines.push("");
    // === 股票段 ===
    lines.push("# STOCK 股票实体");
    lines.push("entityType,name,ticker,corpName,keyPersons,brandProducts,relatedTerms,market,industries,excludeTerms,requireTerms,requireMode");
    for (const s of stocks) {
      const inds          = s.industries.map((r) => r.industry.name).join("|");
      const keyPersons    = arrToStr(s.keyPersons);
      const brandProducts = arrToStr(s.brandProducts);
      const relatedTerms  = arrToStr(s.relatedTerms);
      lines.push([
        esc("STOCK"),
        esc(s.name),
        esc(s.ticker),
        esc(s.corpName),
        esc(keyPersons),
        esc(brandProducts),
        esc(relatedTerms),
        esc(s.market),
        esc(inds),
        esc(s.excludeTerms),
        esc(s.requireTerms),
        esc(String(s.requireMode)),
      ].join(","));
    }

    const csvContent = lines.join("\n");

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="keyword_graph_${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (error: any) {
    console.error("Keywords Export Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
