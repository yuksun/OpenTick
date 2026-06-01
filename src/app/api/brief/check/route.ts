import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userIdStr = searchParams.get("userId");
  if (!userIdStr) return NextResponse.json({ success: false, error: "Missing userId" }, { status: 400 });
  const userId = parseInt(userIdStr);

  try {
    const latestBrief = await prisma.marketBrief.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" }
    });

    return NextResponse.json({ 
      success: true, 
      latestBriefTime: latestBrief ? latestBrief.createdAt.getTime() : 0,
      serverTime: Date.now()
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
