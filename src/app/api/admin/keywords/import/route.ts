import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/admin/keywords/import
 * 导入图谱 CSV（新格式：行业/股票两段；兼容旧格式三段含 KEYWORD 段）
 *
 * 新格式行业列：entityType,name,relatedTerms,excludeTerms,parentIndustries,description
 * 新格式股票列：entityType,name,ticker,corpName,keyPersons,brandProducts,relatedTerms,market,industries,excludeTerms,requireTerms,requireMode
 * 旧格式兼容：entityType=KEYWORD 行仍可识别并导入
 *
 * relatedTerms / keyPersons / brandProducts 字段支持两种格式：
 *   - 管道分隔字符串：如 "AI|人工智能|大模型"
 *   - JSON 数组字符串：如 ["AI","人工智能"]
 *
 * mode: "merge" = 跳过重名（默认），"replace" = 清空重建（危险）
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { csvContent, mode = "merge" } = body;

    if (!csvContent || typeof csvContent !== "string") {
      return NextResponse.json({ success: false, error: "csvContent 为必填项" }, { status: 400 });
    }

    const lines = csvContent
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((l: string) => l.trim());

    if (mode === "replace") {
      // NOTE: replace 模式清空三张业务表，高风险，需前端二次确认
      await prisma.keyword.deleteMany({});
      await prisma.stockIndustry.deleteMany({});
      await prisma.stock.deleteMany({});
      await prisma.industryRelation.deleteMany({});
      await prisma.industry.deleteMany({});
    }

    let insertedIndustries = 0;
    let insertedStocks     = 0;
    let insertedKeywords   = 0;
    let skipped            = 0;
    const parseErrors: string[] = [];

    let headers: string[] = [];

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      if (!line || line.startsWith("#")) continue;

      const fields = parseCsvLine(line);
      const firstField = fields[0]?.toUpperCase() || "";

      // 识别表头行
      if (firstField === "ENTITYTYPE") {
        headers = fields.map((f: string) => f.toLowerCase().trim());
        continue;
      }

      const entityType = firstField;
      if (!["INDUSTRY", "STOCK", "KEYWORD"].includes(entityType)) continue;

      const row: Record<string, string> = {};
      headers.forEach((h, i) => { row[h] = fields[i] ?? ""; });

      // ---- 行业 ----
      if (entityType === "INDUSTRY") {
        const name = row["name"]?.trim();
        if (!name) { parseErrors.push(`第${lineIdx + 1}行: INDUSTRY name 为空`); continue; }

        const existing = await prisma.industry.findUnique({ where: { name } });
        if (existing) { skipped++; continue; }

        // 解析 relatedTerms（支持管道分隔和 JSON 两种格式）
        const relatedTerms = parseMultiValue(row["relatedterms"] || "");
        const excludeTerms = parseMultiValue(row["excludeterms"] || "");

        const newInd = await prisma.industry.create({
          data: {
            name,
            description:  row["description"]?.trim() || null,
            relatedTerms: JSON.stringify(relatedTerms),
            excludeTerms: JSON.stringify(excludeTerms),
          },
        });
        insertedIndustries++;

        // 建立父行业关联
        const parentNames = (row["parentindustries"] || "").split("|").map((s: string) => s.trim()).filter(Boolean);
        for (const pName of parentNames) {
          const parent = await prisma.industry.findUnique({ where: { name: pName } });
          if (parent) {
            await prisma.industryRelation.upsert({
              where: { parentId_childId: { parentId: parent.id, childId: newInd.id } },
              update: {},
              create: { parentId: parent.id, childId: newInd.id },
            });
          }
        }

        // 同步行业名称和 relatedTerms 到 Keyword 表
        const desired = new Set<string>([name, ...relatedTerms]);
        for (const kname of desired) {
          const kwExisting = await prisma.keyword.findUnique({ where: { name: kname } });
          if (!kwExisting) {
            await prisma.keyword.create({ data: { name: kname, kwType: "CONCEPT", industryId: newInd.id } });
            insertedKeywords++;
          }
        }
      }

      // ---- 股票 ----
      else if (entityType === "STOCK") {
        const name = row["name"]?.trim();
        if (!name) { parseErrors.push(`第${lineIdx + 1}行: STOCK name 为空`); continue; }

        const existing = await prisma.stock.findUnique({ where: { name } });
        if (existing) { skipped++; continue; }

        let excludeTerms: string[] = [];
        let requireTerms: string[] = [];
        try { excludeTerms = JSON.parse(row["excludeterms"] || "[]"); } catch { excludeTerms = []; }
        try { requireTerms = JSON.parse(row["requireterms"] || "[]"); } catch { requireTerms = []; }
        const requireMode  = row["requiremode"]?.toLowerCase() === "true";

        const keyPersons    = parseMultiValue(row["keypersons"] || "");
        const brandProducts = parseMultiValue(row["brandproducts"] || "");
        const relatedTerms  = parseMultiValue(row["relatedterms"] || "");
        const ticker        = row["ticker"]?.trim() || null;
        const corpName      = row["corpname"]?.trim() || null;

        const newStock = await prisma.stock.create({
          data: {
            name,
            market:        row["market"]?.trim() || null,
            ticker,
            corpName,
            keyPersons:    JSON.stringify(keyPersons),
            brandProducts: JSON.stringify(brandProducts),
            relatedTerms:  JSON.stringify(relatedTerms),
            excludeTerms:  JSON.stringify(excludeTerms),
            requireTerms:  JSON.stringify(requireTerms),
            requireMode,
          },
        });
        insertedStocks++;

        // 关联行业
        const indNames = (row["industries"] || "").split("|").map((s: string) => s.trim()).filter(Boolean);
        for (const indName of indNames) {
          const ind = await prisma.industry.findUnique({ where: { name: indName } });
          if (ind) {
            await prisma.stockIndustry.upsert({
              where: { stockId_industryId: { stockId: newStock.id, industryId: ind.id } },
              update: {},
              create: { stockId: newStock.id, industryId: ind.id },
            });
          }
        }

        // 同步 Keyword 表：主名称 + ticker + corpName + keyPersons + brandProducts + relatedTerms
        const desired = new Map<string, string>();
        desired.set(name, "ALIAS");
        if (ticker) {
          for (const t of ticker.split(",").map((s) => s.trim()).filter(Boolean)) {
            desired.set(t, "TICKER");
          }
        }
        if (corpName) desired.set(corpName, "ALIAS");
        for (const p of keyPersons)    desired.set(p, "PERSON");
        for (const p of brandProducts) desired.set(p, "PRODUCT");
        for (const t of relatedTerms)  desired.set(t, "ALIAS");

        for (const [kname, kwType] of desired.entries()) {
          const kwExisting = await prisma.keyword.findUnique({ where: { name: kname } });
          if (!kwExisting) {
            await prisma.keyword.create({ data: { name: kname, kwType, stockId: newStock.id } });
            insertedKeywords++;
          }
        }
      }

      // ---- 旧格式兼容：KEYWORD 触发词行 ----
      else if (entityType === "KEYWORD") {
        const name   = row["name"]?.trim();
        const kwType = row["kwtype"]?.trim().toUpperCase();
        if (!name || !kwType) { parseErrors.push(`第${lineIdx + 1}行: KEYWORD name/kwType 为空`); continue; }

        const existing = await prisma.keyword.findUnique({ where: { name } });
        if (existing) { skipped++; continue; }

        let stockId: number | null = null;
        let industryId: number | null = null;

        const parentStock = row["parentstock"]?.trim();
        const parentInd   = row["parentindustry"]?.trim();

        if (parentStock) {
          const s = await prisma.stock.findUnique({ where: { name: parentStock } });
          stockId = s?.id ?? null;
        }
        if (!stockId && parentInd) {
          const i = await prisma.industry.findUnique({ where: { name: parentInd } });
          industryId = i?.id ?? null;
        }

        if (!stockId && !industryId) {
          parseErrors.push(`第${lineIdx + 1}行: 触发词 "${name}" 未找到归属实体`);
          continue;
        }

        await prisma.keyword.create({ data: { name, kwType, stockId, industryId } });
        insertedKeywords++;
      }
    }

    return NextResponse.json({
      success: true,
      insertedIndustries,
      insertedStocks,
      insertedKeywords,
      skipped,
      parseErrors: parseErrors.length > 0 ? parseErrors : undefined,
    });
  } catch (error: any) {
    console.error("Keywords Import Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * 解析多值字段（支持管道分隔字符串或 JSON 数组字符串）
 * 如 "AI|人工智能" → ["AI", "人工智能"]
 * 如 '["AI","人工智能"]' → ["AI", "人工智能"]
 */
function parseMultiValue(raw: string): string[] {
  if (!raw.trim()) return [];
  // 尝试 JSON 数组解析
  if (raw.trim().startsWith("[")) {
    try { return JSON.parse(raw).filter((s: string) => s.trim()); } catch {}
  }
  // 管道分隔
  return raw.split("|").map((s) => s.trim()).filter(Boolean);
}

/** 解析 CSV 单行（支持字段内含逗号的双引号转义格式） */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === "," && !inQuotes) {
      result.push(current); current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}
