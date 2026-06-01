import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic"; // 强制禁用缓存

/**
 * 开放 API：获取资讯数据
 * @param req NextRequest
 * @returns 资讯列表 JSON
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    
    // 基础鉴权（这里预留了一个简单的 Token 验证，可根据实际需求扩展）
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") || searchParams.get("token");
    // TODO: 生产环境应增加真实的 Token 校验逻辑
    // if (token !== process.env.OPEN_API_TOKEN) {
    //   return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // }

    // 参数解析
    const limitStr = searchParams.get("limit");
    const cursorStr = searchParams.get("cursor");
    const startTimeStr = searchParams.get("startTime");
    const endTimeStr = searchParams.get("endTime");
    const impact = searchParams.get("impact");
    const isHotStr = searchParams.get("isHot");
    const keyword = searchParams.get("keyword");

    const limit = limitStr ? parseInt(limitStr) : 50;
    const take = Math.min(limit, 200); // 最大允许单次获取200条

    const whereClause: any = {};

    // 时间范围过滤（按发布时间）
    if (startTimeStr || endTimeStr) {
      whereClause.publishTime = {};
      if (startTimeStr) whereClause.publishTime.gte = new Date(startTimeStr);
      if (endTimeStr) whereClause.publishTime.lte = new Date(endTimeStr);
    }

    // 情感结果过滤
    if (impact) {
      // 支持逗号分隔的多个 impact，如 "利好,超利好"
      const impacts = impact.split(",").map((i) => i.trim());
      whereClause.impact = { in: impacts };
    }

    // 是否热点过滤
    if (isHotStr) {
      whereClause.isHot = isHotStr === "true" || isHotStr === "1";
    }

    // 关键词过滤（匹配标题、内容、关联股票或行业）
    if (keyword) {
      whereClause.OR = [
        { title: { contains: keyword } },
        { content: { contains: keyword } },
        { matchedStocks: { contains: keyword } },
        { matchedIndustry: { contains: keyword } },
      ];
    }

    // 游标分页
    const queryOptions: any = {
      take: take + 1, // 多查一条用于判断是否有下一页
      where: whereClause,
      orderBy: { publishTime: "desc" }, // 默认按发布时间倒序
    };

    if (cursorStr) {
      queryOptions.cursor = { id: parseInt(cursorStr) };
      queryOptions.skip = 1; // 跳过游标本身
    }

    const newsList = await prisma.news.findMany(queryOptions);

    let nextCursor: number | null = null;
    let hasMore = false;

    if (newsList.length > take) {
      hasMore = true;
      nextCursor = newsList[take - 1].id;
      newsList.pop(); // 移除多查出来的那一条
    } else if (newsList.length > 0) {
      // 最后一页的情况
      nextCursor = newsList[newsList.length - 1].id;
    }

    // 格式化输出数据
    const formattedData = newsList.map((item) => {
      // 解析关联数据
      let stocks = [];
      let industries = [];
      let entitySentiments = {};

      try {
        stocks = JSON.parse(item.matchedStocks || "[]");
      } catch (e) {}

      try {
        industries = JSON.parse(item.matchedIndustry || "[]");
      } catch (e) {}

      try {
        entitySentiments = JSON.parse(item.entitySentiments || "{}");
      } catch (e) {}

      return {
        sid: item.originalSid,
        title: item.title,
        summary: item.content ? item.content.substring(0, 200) + (item.content.length > 200 ? "..." : "") : null,
        content: item.content,
        publishTime: item.publishTime,
        source: item.sourceName || item.siteName || item.sourceDb || "未知来源",
        author: null, // 暂无作者字段，置为空
        url: item.url,
        impact: item.impact, // 超利好、利好、中性、利空、超利空
        sentimentScore: item.sentimentScore,
        isHot: item.isHot,
        aiReason: item.reasoning,
        relatedEntities: {
          stocks,
          industries,
        },
        entitySentiments, // 详细的各个实体判定视角
        createdAt: item.createdAt,
      };
    });

    return NextResponse.json({
      code: 200,
      msg: "success",
      data: {
        list: formattedData,
        pagination: {
          hasMore,
          nextCursor,
          limit: take,
        },
      },
    });
  } catch (error: any) {
    console.error("GET /api/open/news Error:", error);
    return NextResponse.json(
      { code: 500, msg: "Internal Server Error", error: error.message },
      { status: 500 }
    );
  }
}
