import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// 内存缓存
let hotCache: any = null;
let hotCacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5分钟

export async function GET() {
  try {
    const now = Date.now();
    if (hotCache && (now - hotCacheTime) < CACHE_TTL) {
      return NextResponse.json(hotCache);
    }

    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const recentNews = await prisma.news.findMany({
      where: {
        createdAt: { gte: oneDayAgo },
      },
      select: {
        matchedStocks: true,
        matchedIndustry: true,
      },
    });

    const stockCounts: Record<string, number> = {};
    const industryCounts: Record<string, number> = {};

    for (const news of recentNews) {
      // JSON 解析
      let stocks: string[] = [];
      let industries: string[] = [];
      try {
        stocks = JSON.parse(news.matchedStocks || "[]");
        industries = JSON.parse(news.matchedIndustry || "[]");
      } catch (e) { }

      stocks.forEach(stock => {
        stockCounts[stock] = (stockCounts[stock] || 0) + 1;
      });
      industries.forEach(ind => {
        industryCounts[ind] = (industryCounts[ind] || 0) + 1;
      });
    }

    // 排序取前 10
    const hotStocks = Object.entries(stockCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const hotIndustries = Object.entries(industryCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const result = {
      hotStocks,
      hotIndustries,
    };

    hotCache = result;
    hotCacheTime = now;

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("GET /api/hot Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
