import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateSubscriptions } from "@/lib/sse-manager";

export async function POST(req: NextRequest) {
  try {
    const { userId, type, targetId } = await req.json();

    if (!userId || !type || !targetId) {
      return NextResponse.json({ error: "参数不完整" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: parseInt(userId) },
      include: { subscriptions: true }
    });

    if (!user) {
      return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    }

    const existSub = user.subscriptions.find(s => s.type === type && s.targetId === targetId);

    if (existSub) {
      // 取消关注
      await prisma.subscription.delete({ where: { id: existSub.id } });

      // NOTE: 订阅发生变化，同步更新 SSE 连接中缓存的订阅信息
      // 确保后续 fanOutNewsEvent 不会再向此用户推送该标的的事件
      const remainingSubs = await prisma.subscription.findMany({ where: { userId: parseInt(userId) } });
      const stocks = remainingSubs.filter(s => s.type === "STOCK").map(s => s.targetId);
      const industries = remainingSubs.filter(s => s.type !== "STOCK").map(s => s.targetId);
      updateSubscriptions(parseInt(userId), stocks, industries);

      return NextResponse.json({ success: true, isSubscribed: false, message: "已取消关注" });
    } else {
      // 检查权限
      const isVIPActive = user.isVIP && (!user.vipExpireAt || new Date(user.vipExpireAt) > new Date());
      if (!isVIPActive) {
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
        const isFreeTrialExpired = (new Date().getTime() - new Date(user.createdAt).getTime()) > thirtyDaysMs;
        
        if (isFreeTrialExpired) {
          return NextResponse.json({ 
            success: false, 
            error: "您的免费试用期（一个月）已结束，请付费开通会员",
            needPay: true
          }, { status: 403 });
        }

        if (user.subscriptions.length >= 1) {
          return NextResponse.json({ 
            success: false, 
            error: "免费用户仅可关注一支股票公司或一个行业板块，请付费开通会员",
            needPay: true
          }, { status: 403 });
        }
      }

      await prisma.subscription.create({
        data: {
          userId: parseInt(userId),
          type,
          targetId
        }
      });

      // NOTE: 新增订阅后，同步更新 SSE 连接中缓存的订阅信息
      // 确保用户立刻开始接收新标的的推送事件
      const allSubs = await prisma.subscription.findMany({ where: { userId: parseInt(userId) } });
      const stocks = allSubs.filter(s => s.type === "STOCK").map(s => s.targetId);
      const industries = allSubs.filter(s => s.type !== "STOCK").map(s => s.targetId);
      updateSubscriptions(parseInt(userId), stocks, industries);

      return NextResponse.json({ success: true, isSubscribed: true, message: "关注成功" });
    }
  } catch (error: any) {
    console.error("POST /api/subscribe Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}


export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userIdStr = searchParams.get("userId");

    if (!userIdStr) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const subscriptions = await prisma.subscription.findMany({
      where: { userId: parseInt(userIdStr) },
      orderBy: { createdAt: "desc" }
    });

    return NextResponse.json({ success: true, data: subscriptions });
  } catch (error: any) {
    console.error("GET /api/subscribe Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
