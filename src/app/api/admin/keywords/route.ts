import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const VALID_KW_TYPES = new Set(["ALIAS", "TICKER", "PRODUCT", "PERSON", "CONCEPT"]);

/**
 * GET /api/admin/keywords
 * 获取所有触发词，支持按类型/关键字过滤
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const kwType = searchParams.get("kwType"); // ALIAS|TICKER|PRODUCT|PERSON|CONCEPT
    const q      = searchParams.get("q");       // 模糊搜索
    const stockId    = searchParams.get("stockId");
    const industryId = searchParams.get("industryId");

    const keywords = await prisma.keyword.findMany({
      where: {
        ...(kwType ? { kwType } : {}),
        ...(q ? { name: { contains: q } } : {}),
        ...(stockId    ? { stockId:    Number(stockId) }    : {}),
        ...(industryId ? { industryId: Number(industryId) } : {}),
      },
      include: {
        stock:    { select: { id: true, name: true, market: true } },
        industry: { select: { id: true, name: true } },
      },
      orderBy: [{ kwType: "asc" }, { name: "asc" }],
    });

    return NextResponse.json({ success: true, data: keywords });
  } catch (error: any) {
    console.error("Keywords GET Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/admin/keywords
 * 新建触发词
 * Body: { name, kwType, stockId?, industryId? }
 *   - stockId 和 industryId 至少一个非空
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, kwType, stockId, industryId } = body;

    if (!name?.trim()) {
      return NextResponse.json({ success: false, error: "name 为必填项" }, { status: 400 });
    }
    if (!VALID_KW_TYPES.has(kwType)) {
      return NextResponse.json(
        { success: false, error: `kwType 必须是 ${[...VALID_KW_TYPES].join(" | ")}` },
        { status: 400 }
      );
    }
    if (!stockId && !industryId) {
      return NextResponse.json(
        { success: false, error: "stockId 和 industryId 至少填一个" },
        { status: 400 }
      );
    }

    const existing = await prisma.keyword.findUnique({ where: { name: name.trim() } });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `触发词 "${name}" 已存在` },
        { status: 409 }
      );
    }

    const keyword = await prisma.keyword.create({
      data: {
        name:       name.trim(),
        kwType,
        stockId:    stockId    ? Number(stockId)    : null,
        industryId: industryId ? Number(industryId) : null,
      },
    });

    return NextResponse.json({ success: true, data: keyword });
  } catch (error: any) {
    console.error("Keywords POST Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/keywords
 * 更新触发词
 * Body: { id, name?, kwType?, stockId?, industryId? }
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, name, kwType, stockId, industryId } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id 为必填项" }, { status: 400 });
    }

    const keyword = await prisma.keyword.update({
      where: { id: Number(id) },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(kwType !== undefined ? { kwType } : {}),
        ...(stockId    !== undefined ? { stockId:    stockId    ? Number(stockId)    : null } : {}),
        ...(industryId !== undefined ? { industryId: industryId ? Number(industryId) : null } : {}),
      },
    });

    return NextResponse.json({ success: true, data: keyword });
  } catch (error: any) {
    console.error("Keywords PATCH Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/keywords
 * 删除触发词
 * Body: { id }
 */
export async function DELETE(req: Request) {
  try {
    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id 为必填项" }, { status: 400 });
    }

    await prisma.keyword.delete({ where: { id: Number(id) } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Keywords DELETE Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
