import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/admin/users
 * 获取用户列表，支持分页和搜索
 * 查询参数：page, pageSize, search(名称/手机), vipOnly
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const page     = Math.max(1, parseInt(searchParams.get("page")     ?? "1"));
    const pageSize = Math.min(100, parseInt(searchParams.get("pageSize") ?? "20"));
    const search   = searchParams.get("search") ?? "";
    const vipOnly  = searchParams.get("vipOnly") === "true";
    
    // 到期时间范围
    const expireStart = searchParams.get("expireStart");
    const expireEnd   = searchParams.get("expireEnd");
    // 付款时间范围
    const paymentStart = searchParams.get("paymentStart");
    const paymentEnd   = searchParams.get("paymentEnd");

    const where: any = {};

    if (search.trim()) {
      where.OR = [
        { name:  { contains: search } },
        { phone: { contains: search } },
        { openId:{ contains: search } },
      ];
    }

    if (vipOnly) {
      where.isVIP = true;
    }

    if (expireStart && expireEnd) {
      where.vipExpireAt = {
        gte: new Date(expireStart + "T00:00:00.000Z"),
        lte: new Date(expireEnd + "T23:59:59.999Z"),
      };
    } else if (expireStart) {
      where.vipExpireAt = { gte: new Date(expireStart + "T00:00:00.000Z") };
    } else if (expireEnd) {
      where.vipExpireAt = { lte: new Date(expireEnd + "T23:59:59.999Z") };
    }

    if (paymentStart && paymentEnd) {
      where.paymentTime = {
        gte: new Date(paymentStart + "T00:00:00.000Z"),
        lte: new Date(paymentEnd + "T23:59:59.999Z"),
      };
    } else if (paymentStart) {
      where.paymentTime = { gte: new Date(paymentStart + "T00:00:00.000Z") };
    } else if (paymentEnd) {
      where.paymentTime = { lte: new Date(paymentEnd + "T23:59:59.999Z") };
    }

    const [
      total, 
      users, 
      totalStats, 
      unpaidCount, 
      firstPaidCount, 
      renewedCount,
      paidCount,
      expiredCount,
      notRenewedCount
    ] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        include: { subscriptions: true },
        orderBy: { createdAt: "desc" },
        skip:  (page - 1) * pageSize,
        take:  pageSize,
      }),
      prisma.user.aggregate({
        where,
        _sum: { paymentAmount: true },
      }),
      prisma.user.count({ where: { ...where, paymentCount: 0 } }),
      prisma.user.count({ where: { ...where, paymentCount: 1 } }),
      prisma.user.count({ where: { ...where, paymentCount: { gt: 1 } } }),
      prisma.user.count({ where: { ...where, paymentCount: { gt: 0 } } }),
      prisma.user.count({ where: { ...where, vipExpireAt: { lt: new Date() } } }),
      prisma.user.count({ where: { ...where, paymentCount: { gt: 0 }, vipExpireAt: { lt: new Date() } } }),
    ]);

    return NextResponse.json({ 
      success: true, 
      total, 
      page, 
      pageSize, 
      data: users,
      stats: {
        totalAmount: totalStats._sum.paymentAmount || 0,
        unpaidCount,
        firstPaidCount,
        renewedCount,
        paidCount,
        expiredCount,
        notRenewedCount,
        totalUsers: total,
      }
    });
  } catch (error: any) {
    console.error("GET /api/admin/users Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/users
 * 管理员手动修改用户 VIP 状态
 * Body: { userId, isVIP, vipExpireAt? }
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, isVIP, vipExpireAt, paymentAmount, paymentCount, paymentTime } = body;

    if (typeof userId === "undefined" || typeof isVIP === "undefined") {
      return NextResponse.json({ error: "需要 userId 和 isVIP 参数" }, { status: 400 });
    }

    const data: any = { isVIP: Boolean(isVIP) };

    if (paymentAmount !== undefined) data.paymentAmount = parseFloat(paymentAmount);
    if (paymentCount !== undefined) data.paymentCount = parseInt(paymentCount);
    if (paymentTime) data.paymentTime = new Date(paymentTime);

    if (isVIP && vipExpireAt) {
      data.vipExpireAt = new Date(vipExpireAt);
    } else if (!isVIP) {
      // 取消 VIP 时清空到期时间
      data.vipExpireAt = null;
    } else if (isVIP && !vipExpireAt) {
      // 若开通 VIP 但未指定到期时间，默认给 1 年
      data.vipExpireAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    }

    const user = await prisma.user.update({
      where: { id: parseInt(userId) },
      data,
      include: { subscriptions: true },
    });

    return NextResponse.json({ success: true, user });
  } catch (error: any) {
    console.error("PATCH /api/admin/users Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/users
 * 管理员删除用户（同时级联删除订阅数据）
 * Body: { userId }
 */
export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await req.json();
    if (!userId) {
      return NextResponse.json({ error: "需要 userId 参数" }, { status: 400 });
    }

    // NOTE: Subscription 表有 onDelete: Cascade，故直接删除用户即可清除订阅
    await prisma.user.delete({ where: { id: parseInt(userId) } });

    return NextResponse.json({ success: true, message: "用户已删除" });
  } catch (error: any) {
    console.error("DELETE /api/admin/users Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
