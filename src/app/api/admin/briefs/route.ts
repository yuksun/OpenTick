import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "10", 10);
    const briefTypeFilter = searchParams.get("briefTypeFilter") || "all";
    const aiModelFilter = searchParams.get("aiModelFilter") || "all";
    const search = searchParams.get("search") || "";

    const where: any = {};
    
    if (briefTypeFilter !== "all") {
      where.briefType = briefTypeFilter;
    }
    
    if (aiModelFilter !== "all" && aiModelFilter !== "") {
      // NOTE: 过滤参数是干净的 modelName（无 __key_ 后缀），数据库中可能存有 "modelName__key_xxx" 的变体。
      // 用 startsWith 匹配，确保同一模型名下所有 apiKey 记录都能被筛选到。
      where.aiModel = { startsWith: aiModelFilter };
    }

    if (search) {
      where.OR = [
        { summary: { contains: search } },
        { stocks: { contains: search } },
        { industries: { contains: search } },
      ];
    }

    const items = await prisma.marketBrief.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: { name: true, phone: true }
        }
      }
    });

    const total = await prisma.marketBrief.count({ where });

    return NextResponse.json({ items, total });
  } catch (error: any) {
    console.error("Failed to fetch briefs:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
