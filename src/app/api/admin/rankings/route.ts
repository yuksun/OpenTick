import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  try {
    const subscriptions = await prisma.subscription.groupBy({
      by: ['type', 'targetId'],
      _count: { userId: true },
    });

    const stockMap = new Map<string, number>();
    const industryMap = new Map<string, number>();

    subscriptions.forEach(sub => {
      const type = sub.type.toUpperCase();
      if (type === 'STOCK') {
        const currentCount = stockMap.get(sub.targetId) || 0;
        stockMap.set(sub.targetId, currentCount + sub._count.userId);
      } else if (type === 'INDUSTRY') {
        const currentCount = industryMap.get(sub.targetId) || 0;
        industryMap.set(sub.targetId, currentCount + sub._count.userId);
      }
    });

    const stocks = Array.from(stockMap.entries())
      .map(([targetId, count]) => ({ targetId, count }))
      .sort((a, b) => b.count - a.count);

    const industries = Array.from(industryMap.entries())
      .map(([targetId, count]) => ({ targetId, count }))
      .sort((a, b) => b.count - a.count);

    return NextResponse.json({ stocks, industries });
  } catch (error: any) {
    console.error("Failed to fetch rankings:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
