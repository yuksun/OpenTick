import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || "";
  const page = parseInt(searchParams.get("page") || "1", 10);
  const pageSize = parseInt(searchParams.get("pageSize") || "10", 10);
  // impactFilter: all | bullish | bearish | neutral | failed
  const impactFilter = searchParams.get("impactFilter") || "all";
  // sourceFilter: all | rule_engine | ai
  const sourceFilter = searchParams.get("sourceFilter") || "all";
  const aiModelFilter = searchParams.get("aiModelFilter") || "all";

  try {
    const andConditions: any[] = [];

    // 关键词搜索条件
    if (search) {
      andConditions.push({
        OR: [
          { title: { contains: search } },
          { content: { contains: search } },
          { originalSid: { contains: search } },
        ],
      });
    }

    // 情感影响分类筛选
    if (impactFilter === "strong_bullish") {
      andConditions.push({ impact: "超利好" });
    } else if (impactFilter === "bullish") {
      andConditions.push({ impact: "利好" });
    } else if (impactFilter === "strong_bearish") {
      andConditions.push({ impact: "超利空" });
    } else if (impactFilter === "bearish") {
      andConditions.push({ impact: "利空" });
    } else if (impactFilter === "neutral") {
      andConditions.push({ impact: "中性" });
    } else if (impactFilter === "failed") {
      // NOTE: __AI_FAILED__ 是 worker 的失败降级标记，与真正"中性"区分
      andConditions.push({ OR: [{ impact: "__AI_FAILED__" }, { aiModel: "error_or_timeout" }] });
    }

    // 来源模式筛选
    // NOTE: rule_engine = 规则词典前置分类器直接打标，跳过 AI 调用
    if (sourceFilter === "rule_engine") {
      andConditions.push({ aiModel: "rule_engine" });
    } else if (sourceFilter === "ai") {
      const aiConditions: any[] = [
        { aiModel: { not: "rule_engine" } },
        { aiModel: { not: "error_or_timeout" } },
        { aiModel: { not: "manual" } }
      ];
      if (aiModelFilter !== "all" && aiModelFilter !== "") {
        // NOTE: 过滤参数是干净的 modelName（无 __key_ 后缀），数据库中可能存有 "modelName__key_xxx" 的变体。
        // 用 startsWith 匹配，确保同一模型名下所有 apiKey 记录都能被筛选到。
        aiConditions.push({ aiModel: { startsWith: aiModelFilter } });
      }
      andConditions.push({ AND: aiConditions });
    } else if (sourceFilter === "hot_generation") {
      andConditions.push({ isHot: true });
    }

    const whereClause: any = andConditions.length > 0 ? { AND: andConditions } : {};

    const total = await prisma.news.count({ where: whereClause });
    const items = await prisma.news.findMany({
      where: whereClause,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { publishTime: "desc" },
    });

    return NextResponse.json({ items, total });
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch news" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const { title, content, originalSid, url, siteName, sourceName, publishTime, sentimentScore, impact, reasoning, isHot, matchedStocks, matchedIndustry, aiModel } = data;

    const news = await prisma.news.create({
      data: {
        title: title || "",
        content: content || "",
        originalSid: originalSid || `manual_${Date.now()}`,
        url: url || "",
        siteName: siteName || "",
        sourceName: sourceName || "",
        publishTime: publishTime ? new Date(publishTime) : new Date(),
        sentimentScore: sentimentScore !== undefined && sentimentScore !== "" && sentimentScore !== null ? parseFloat(sentimentScore) : null,
        impact: impact || "",
        reasoning: reasoning || "",
        isHot: Boolean(isHot),
        matchedStocks: matchedStocks || "[]",
        matchedIndustry: matchedIndustry || "[]",
        aiModel: aiModel || "manual"
      }
    });
    return NextResponse.json({ success: true, item: news });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
