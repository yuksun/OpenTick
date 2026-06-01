import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * 将股票的各内嵌触发词字段同步到 Keyword 表
 * NOTE: 使用 upsert 策略，彻底避免唯一约束冲突：
 *  - 不存在 → 创建
 *  - 已存在（无论归属哪个实体）→ 更新 kwType 并重新归属到本股票
 *  - 本股票持有但本次未传入 → 删除（精确同步）
 */
async function syncStockKeywords(
  stockId: number,
  stockName: string,
  fields: {
    ticker?: string | null;
    corpName?: string | null;
    keyPersons?: string[];
    brandProducts?: string[];
    relatedTerms?: string[];
  }
) {
  // 构建期望的词典：{ name -> kwType }
  const desired = new Map<string, string>();

  // 主名称始终作为 ALIAS
  desired.set(stockName, "ALIAS");

  // ticker（支持逗号分隔多个代码）
  if (fields.ticker) {
    for (const t of fields.ticker.split(",").map((s) => s.trim()).filter(Boolean)) {
      desired.set(t, "TICKER");
    }
  }

  // corpName 作为 ALIAS
  if (fields.corpName?.trim()) {
    desired.set(fields.corpName.trim(), "ALIAS");
  }

  // keyPersons → PERSON
  for (const p of fields.keyPersons || []) {
    if (p.trim()) desired.set(p.trim(), "PERSON");
  }

  // brandProducts → PRODUCT
  for (const p of fields.brandProducts || []) {
    if (p.trim()) desired.set(p.trim(), "PRODUCT");
  }

  // relatedTerms → ALIAS
  for (const t of fields.relatedTerms || []) {
    if (t.trim()) desired.set(t.trim(), "ALIAS");
  }

  // 删除本股票当前持有但不在期望列表中的旧词
  const currentOwned = await prisma.keyword.findMany({ where: { stockId } });
  const toDelete = currentOwned.filter((kw) => !desired.has(kw.name));
  if (toDelete.length > 0) {
    await prisma.keyword.deleteMany({ where: { id: { in: toDelete.map((kw) => kw.id) } } });
  }

  // 将期望列表全量 upsert（创建或更新，彻底避免唯一约束冲突）
  for (const [name, kwType] of desired.entries()) {
    await prisma.keyword.upsert({
      where:  { name },
      update: { kwType, stockId, industryId: null },
      create: { name, kwType, stockId },
    });
  }
}

/**
 * GET /api/admin/stock
 * 返回所有股票实体，含所属行业、触发词列表及新增内嵌字段
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q"); // 全文搜索
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "50", 10);

    const whereClause = q
      ? {
          OR: [
            { name: { contains: q } },
            { ticker: { contains: q } },
            { corpName: { contains: q } },
            { keyPersons: { contains: q } },
            { brandProducts: { contains: q } },
            { relatedTerms: { contains: q } },
          ],
        }
      : undefined;

    const total = await prisma.stock.count({ where: whereClause });

    const stocks = await prisma.stock.findMany({
      where: whereClause,
      include: {
        industries: { include: { industry: { select: { id: true, name: true } } } },
        keywords: { select: { id: true, name: true, kwType: true } },
      },
      orderBy: { name: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    const data = stocks.map((s) => ({
      id:            s.id,
      name:          s.name,
      market:        s.market,
      ticker:        s.ticker,
      corpName:      s.corpName,
      keyPersons:    JSON.parse(s.keyPersons || "[]"),
      brandProducts: JSON.parse(s.brandProducts || "[]"),
      relatedTerms:  JSON.parse(s.relatedTerms || "[]"),
      excludeTerms:  JSON.parse(s.excludeTerms || "[]"),
      requireTerms:  JSON.parse(s.requireTerms || "[]"),
      requireMode:   s.requireMode,
      createdAt:     s.createdAt,
      industries:    s.industries.map((r) => ({ id: r.industry.id, name: r.industry.name })),
      keywords:      s.keywords,
    }));

    return NextResponse.json({ success: true, data, total });
  } catch (error: any) {
    console.error("Stock GET Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/admin/stock
 * 新建股票实体（含内嵌触发词字段）
 * Body: { name, market?, ticker?, corpName?, keyPersons?, brandProducts?, relatedTerms?,
 *         industryIds?, excludeTerms?, requireTerms?, requireMode? }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      name, market,
      ticker, corpName,
      keyPersons = [], brandProducts = [], relatedTerms = [],
      industryIds = [], excludeTerms = [], requireTerms = [],
      requireMode = false,
    } = body;

    if (!name?.trim()) {
      return NextResponse.json({ success: false, error: "name 为必填项" }, { status: 400 });
    }

    const existing = await prisma.stock.findUnique({ where: { name: name.trim() } });
    if (existing) {
      return NextResponse.json({ success: false, error: `股票 "${name}" 已存在` }, { status: 409 });
    }

    const stock = await prisma.stock.create({
      data: {
        name:          name.trim(),
        market:        market?.trim() || null,
        ticker:        ticker?.trim() || null,
        corpName:      corpName?.trim() || null,
        keyPersons:    JSON.stringify(keyPersons),
        brandProducts: JSON.stringify(brandProducts),
        relatedTerms:  JSON.stringify(relatedTerms),
        excludeTerms:  JSON.stringify(excludeTerms),
        requireTerms:  JSON.stringify(requireTerms),
        requireMode:   Boolean(requireMode),
        industries: industryIds.length > 0
          ? { create: industryIds.map((iid: number) => ({ industryId: iid })) }
          : undefined,
      },
    });

    // 自动同步内嵌触发词到 Keyword 表
    await syncStockKeywords(stock.id, stock.name, { ticker, corpName, keyPersons, brandProducts, relatedTerms });

    return NextResponse.json({ success: true, data: stock });
  } catch (error: any) {
    console.error("Stock POST Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/stock
 * 更新股票实体（含内嵌触发词字段，自动同步 Keyword 表）
 * Body: { id, name?, market?, ticker?, corpName?, keyPersons?, brandProducts?, relatedTerms?,
 *         industryIds?, excludeTerms?, requireTerms?, requireMode? }
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const {
      id, name, market,
      ticker, corpName,
      keyPersons, brandProducts, relatedTerms,
      industryIds, excludeTerms, requireTerms, requireMode,
    } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id 为必填项" }, { status: 400 });
    }

    const stock = await prisma.stock.update({
      where: { id: Number(id) },
      data: {
        ...(name !== undefined          ? { name: name.trim() }                            : {}),
        ...(market !== undefined        ? { market: market?.trim() || null }               : {}),
        ...(ticker !== undefined        ? { ticker: ticker?.trim() || null }               : {}),
        ...(corpName !== undefined      ? { corpName: corpName?.trim() || null }           : {}),
        ...(keyPersons !== undefined    ? { keyPersons: JSON.stringify(keyPersons) }       : {}),
        ...(brandProducts !== undefined ? { brandProducts: JSON.stringify(brandProducts) } : {}),
        ...(relatedTerms !== undefined  ? { relatedTerms: JSON.stringify(relatedTerms) }   : {}),
        ...(excludeTerms !== undefined  ? { excludeTerms: JSON.stringify(excludeTerms) }   : {}),
        ...(requireTerms !== undefined  ? { requireTerms: JSON.stringify(requireTerms) }   : {}),
        ...(requireMode !== undefined   ? { requireMode: Boolean(requireMode) }            : {}),
      },
    });

    // 更新行业关联
    if (industryIds !== undefined) {
      await prisma.stockIndustry.deleteMany({ where: { stockId: Number(id) } });
      if (industryIds.length > 0) {
        await prisma.stockIndustry.createMany({
          data: industryIds.map((iid: number) => ({ stockId: Number(id), industryId: iid })),
        });
      }
    }

    // 自动同步内嵌触发词到 Keyword 表（读取数据库最新值确保准确）
    const currentStock = await prisma.stock.findUnique({ where: { id: Number(id) } });
    if (currentStock) {
      await syncStockKeywords(currentStock.id, currentStock.name, {
        ticker:        currentStock.ticker,
        corpName:      currentStock.corpName,
        keyPersons:    JSON.parse(currentStock.keyPersons || "[]"),
        brandProducts: JSON.parse(currentStock.brandProducts || "[]"),
        relatedTerms:  JSON.parse(currentStock.relatedTerms || "[]"),
      });
    }

    return NextResponse.json({ success: true, data: stock });
  } catch (error: any) {
    console.error("Stock PATCH Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/stock
 * 删除股票实体（级联删除其触发词和行业关联）
 * Body: { id }
 */
export async function DELETE(req: Request) {
  try {
    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id 为必填项" }, { status: 400 });
    }

    await prisma.stock.delete({ where: { id: Number(id) } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Stock DELETE Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
