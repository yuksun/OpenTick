import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/pay
 * 发起支付请求（当前为模拟支付）。
 * 读取后台配置的价格，模拟支付成功后更新用户 VIP 状态。
 *
 * 前端传参：
 *   - userId: number   用户 ID
 *   - plan: "month" | "year"  套餐类型
 *   - method: "wechat" | "alipay"  支付方式
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, plan, method } = await req.json();

    if (!userId || !plan || !method) {
      return NextResponse.json({ error: "参数不完整，需要 userId / plan / method" }, { status: 400 });
    }

    if (plan !== "month" && plan !== "year") {
      return NextResponse.json({ error: "plan 仅支持 month 或 year" }, { status: 400 });
    }

    if (method !== "wechat" && method !== "alipay") {
      return NextResponse.json({ error: "method 仅支持 wechat 或 alipay" }, { status: 400 });
    }

    // 从 Setting 表中读取后台配置的价格
    const settings = await prisma.setting.findMany({
      where: {
        id: { in: ["subscription_price_month", "subscription_price_year"] },
      },
    });

    const priceMap: Record<string, string> = {};
    settings.forEach((s) => {
      priceMap[s.id] = s.value;
    });

    // 默认价格兜底（与后台默认值保持一致）
    const priceMonth = parseFloat(priceMap["subscription_price_month"] ?? "89");
    const priceYear  = parseFloat(priceMap["subscription_price_year"]  ?? "899");
    const price = plan === "month" ? priceMonth : priceYear;

    // 查询用户是否存在
    const user = await prisma.user.findUnique({ where: { id: parseInt(userId) } });
    if (!user) {
      return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    }

    // NOTE: 当前为模拟支付，实际接入时应在此处调用微信/支付宝 SDK 生成支付订单，
    //       并将回调地址指向 /api/pay/callback（待实现）。
    //       此处直接模拟支付成功，计算到期时间并更新用户 VIP 状态。

    const now = new Date();
    let newExpireAt: Date;

    // 若当前已是 VIP 且未到期，则从到期时间顺延；否则从当前时间起算
    const currentExpire = user.vipExpireAt && new Date(user.vipExpireAt) > now
      ? new Date(user.vipExpireAt)
      : now;

    if (plan === "month") {
      newExpireAt = new Date(currentExpire.getTime() + 30 * 24 * 60 * 60 * 1000);
    } else {
      newExpireAt = new Date(currentExpire.getTime() + 365 * 24 * 60 * 60 * 1000);
    }

    const updatedUser = await prisma.user.update({
      where: { id: parseInt(userId) },
      data: {
        isVIP: true,
        vipExpireAt: newExpireAt,
      },
      include: { subscriptions: true },
    });

    return NextResponse.json({
      success: true,
      message: `支付成功！已为您开通 ${plan === "month" ? "连续包月" : "年度 PRO"} 会员`,
      price,
      plan,
      method,
      vipExpireAt: newExpireAt.toISOString(),
      user: updatedUser,
    });
  } catch (error: any) {
    console.error("POST /api/pay Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * GET /api/pay
 * 查询当前后台配置的订阅价格（供前端动态拉取展示）
 */
export async function GET() {
  try {
    const settings = await prisma.setting.findMany({
      where: {
        id: { in: ["subscription_price_month", "subscription_price_year"] },
      },
    });

    const priceMap: Record<string, string> = {};
    settings.forEach((s) => {
      priceMap[s.id] = s.value;
    });

    return NextResponse.json({
      priceMonth: parseFloat(priceMap["subscription_price_month"] ?? "89"),
      priceYear:  parseFloat(priceMap["subscription_price_year"]  ?? "899"),
    });
  } catch (error: any) {
    console.error("GET /api/pay Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
