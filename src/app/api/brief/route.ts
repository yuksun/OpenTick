import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userIdStr = searchParams.get("userId");
  if (!userIdStr) return NextResponse.json({ success: false, error: "Missing userId" }, { status: 400 });
  const userId = parseInt(userIdStr);

  // NOTE: 支持按类型单独拉取，也支持一次性返回时报+日报历史列表
  const type = searchParams.get("type") as "hourly" | "daily" | null;

  try {
    if (type) {
      // 按类型查询历史列表（最近 30 条）
      const list = await prisma.marketBrief.findMany({
        where: { userId, briefType: type },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      return NextResponse.json({ success: true, data: list });
    }

    // 同时返回时报和日报的历史列表（各最近 20 条）
    const [hourlyList, dailyList] = await Promise.all([
      prisma.marketBrief.findMany({
        where: { userId, briefType: "hourly" },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.marketBrief.findMany({
        where: { userId, briefType: "daily" },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        hourly: hourlyList[0] ?? null,       // 最新一条（向下兼容）
        daily: dailyList[0] ?? null,          // 最新一条（向下兼容）
        hourlyList,                           // 完整历史列表
        dailyList,                            // 完整历史列表
      },
    });
  } catch (error: any) {
    console.error("Brief API Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
