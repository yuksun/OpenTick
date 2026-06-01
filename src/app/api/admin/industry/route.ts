import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * 将行业的 relatedTerms 同步到 Keyword 表（CONCEPT 类型）
 * NOTE: 使用 upsert 策略，彻底避免唯一约束冲突：
 *  - 不存在 → 创建
 *  - 已存在（无论原归属哪个实体）→ 更新 kwType 并重新归属到本行业
 *  - 本行业持有但本次未传入 → 删除（精确同步）
 */
async function syncIndustryKeywords(
  industryId: number,
  industryName: string,
  relatedTerms: string[]
) {
  // 行业主名称本身也作为 CONCEPT 触发词注册
  const desired = new Set<string>(
    [industryName, ...relatedTerms.map((t) => t.trim()).filter(Boolean)]
  );

  // 删除本行业当前持有但不在期望集合中的旧词
  const currentOwned = await prisma.keyword.findMany({ where: { industryId } });
  const toDelete = currentOwned.filter((kw) => !desired.has(kw.name));
  if (toDelete.length > 0) {
    await prisma.keyword.deleteMany({ where: { id: { in: toDelete.map((kw) => kw.id) } } });
  }

  // 将期望集合全量 upsert（创建或更新，彻底避免唯一约束冲突）
  for (const name of desired) {
    await prisma.keyword.upsert({
      where:  { name },
      update: { kwType: "CONCEPT", industryId, stockId: null },
      create: { name, kwType: "CONCEPT", industryId },
    });
  }
}

/**
 * GET /api/admin/industry
 * 返回所有行业，含父子关系、关联股票数量及新增内嵌字段
 */
export async function GET() {
  try {
    const industries = await prisma.industry.findMany({
      include: {
        parents:  { include: { parent: { select: { id: true, name: true } } } },
        children: { include: { child:  { select: { id: true, name: true } } } },
        _count:   { select: { stocks: true, keywords: true } },
      },
      orderBy: { name: "asc" },
    });

    const data = industries.map((ind) => ({
      id:           ind.id,
      name:         ind.name,
      description:  ind.description,
      relatedTerms: JSON.parse(ind.relatedTerms || "[]"),
      excludeTerms: JSON.parse(ind.excludeTerms || "[]"),
      createdAt:    ind.createdAt,
      stockCount:   ind._count.stocks,
      keywordCount: ind._count.keywords,
      parents:  ind.parents.map((r)  => ({ id: r.parent.id, name: r.parent.name })),
      children: ind.children.map((r) => ({ id: r.child.id,  name: r.child.name })),
    }));

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Industry GET Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/admin/industry
 * 新建行业
 * Body: { name, description?, relatedTerms?, excludeTerms?, parentIds?: number[] }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, description, relatedTerms = [], excludeTerms = [], parentIds = [] } = body;

    if (!name?.trim()) {
      return NextResponse.json({ success: false, error: "name 为必填项" }, { status: 400 });
    }

    const existing = await prisma.industry.findUnique({ where: { name: name.trim() } });
    if (existing) {
      return NextResponse.json({ success: false, error: `行业 "${name}" 已存在` }, { status: 409 });
    }

    const industry = await prisma.industry.create({
      data: {
        name:         name.trim(),
        description:  description?.trim() || null,
        relatedTerms: JSON.stringify(relatedTerms),
        excludeTerms: JSON.stringify(excludeTerms),
        parents: parentIds.length > 0
          ? { create: parentIds.map((pid: number) => ({ parentId: pid })) }
          : undefined,
      },
    });

    // 自动同步概念触发词到 Keyword 表
    await syncIndustryKeywords(industry.id, industry.name, relatedTerms);

    return NextResponse.json({ success: true, data: industry });
  } catch (error: any) {
    console.error("Industry POST Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/industry
 * 更新行业（名称/描述/父行业/内嵌触发词）
 * Body: { id, name?, description?, relatedTerms?, excludeTerms?, parentIds?: number[] }
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, name, description, relatedTerms, excludeTerms, parentIds } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id 为必填项" }, { status: 400 });
    }

    const industry = await prisma.industry.update({
      where: { id: Number(id) },
      data: {
        ...(name !== undefined         ? { name: name.trim() }                          : {}),
        ...(description !== undefined  ? { description: description?.trim() || null }   : {}),
        ...(relatedTerms !== undefined ? { relatedTerms: JSON.stringify(relatedTerms) } : {}),
        ...(excludeTerms !== undefined ? { excludeTerms: JSON.stringify(excludeTerms) } : {}),
      },
    });

    // 更新父行业关系
    if (parentIds !== undefined) {
      await prisma.industryRelation.deleteMany({ where: { childId: Number(id) } });
      if (parentIds.length > 0) {
        await prisma.industryRelation.createMany({
          data: parentIds.map((pid: number) => ({ parentId: pid, childId: Number(id) })),
        });
      }
    }

    // 自动同步概念触发词到 Keyword 表（读取数据库最新值确保准确）
    const current = await prisma.industry.findUnique({ where: { id: Number(id) } });
    if (current) {
      await syncIndustryKeywords(
        current.id,
        current.name,
        JSON.parse(current.relatedTerms || "[]")
      );
    }

    return NextResponse.json({ success: true, data: industry });
  } catch (error: any) {
    console.error("Industry PATCH Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/industry
 * 删除行业（级联删除所有关联关系和归属触发词）
 * Body: { id }
 */
export async function DELETE(req: Request) {
  try {
    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id 为必填项" }, { status: 400 });
    }

    await prisma.industry.delete({ where: { id: Number(id) } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Industry DELETE Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
