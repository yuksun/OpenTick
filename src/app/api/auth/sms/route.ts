import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/** 生成 6 位数字验证码 */
function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * POST /api/auth/sms
 * 发送短信验证码
 * Body: { phone: string }
 */
export async function POST(req: NextRequest) {
  try {
    const { phone } = await req.json();

    if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
      return NextResponse.json({ error: "请输入正确的手机号" }, { status: 400 });
    }

    // 频率限制：同一手机号 60 秒内只能发一次（查最新一条未过期记录）
    const recent = await prisma.smsCode.findFirst({
      where: {
        phone,
        createdAt: { gte: new Date(Date.now() - 60 * 1000) },
      },
      orderBy: { createdAt: "desc" },
    });

    if (recent) {
      const waitSec = Math.ceil(
        (recent.createdAt.getTime() + 60 * 1000 - Date.now()) / 1000
      );
      return NextResponse.json(
        { error: `操作频繁，请 ${waitSec} 秒后再试` },
        { status: 429 }
      );
    }

    const code = generateCode();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 分钟有效

    // 持久化验证码
    await prisma.smsCode.create({ data: { phone, code, expiresAt } });

    // NOTE: 演示模式 — 验证码打印到后端日志，生产环境替换为真实短信 SDK 调用
    //   await aliyunSms.sendSms({ PhoneNumbers: phone, SignName: 'AppName', TemplateCode: 'SMS_xxx', TemplateParam: JSON.stringify({ code }) })
    console.log(`[SMS DEMO] 手机号 ${phone} 验证码: ${code}（5分钟内有效）`);

    return NextResponse.json({
      success: true,
      message: "验证码已发送（演示模式：请查看后端日志）",
      // HACK: 仅演示环境返回 code，生产务必删除此字段
      demoCode: process.env.NODE_ENV !== "production" ? code : undefined,
    });
  } catch (error: any) {
    console.error("POST /api/auth/sms Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * PUT /api/auth/sms
 * 校验验证码并登录/注册
 * Body: { phone: string, code: string, name?: string }
 */
export async function PUT(req: NextRequest) {
  try {
    const { phone, code, name } = await req.json();

    if (!phone || !code) {
      return NextResponse.json({ error: "手机号和验证码不能为空" }, { status: 400 });
    }

    // 查找最新未使用且未过期的验证码
    const smsRecord = await prisma.smsCode.findFirst({
      where: {
        phone,
        used: false,
        expiresAt: { gte: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!smsRecord) {
      return NextResponse.json(
        { error: "验证码已过期，请重新获取" },
        { status: 400 }
      );
    }

    if (smsRecord.code !== code) {
      return NextResponse.json({ error: "验证码错误" }, { status: 400 });
    }

    // 标记验证码为已使用
    await prisma.smsCode.update({
      where: { id: smsRecord.id },
      data: { used: true },
    });

    // 手机号唯一标识 openId（与微信 openId 区分）
    const openId = `phone_${phone}`;

    const user = await prisma.user.upsert({
      where: { openId },
      update: {
        phone,
        phoneVerified: true,
        // 若用户提交了姓名则更新
        ...(name ? { name } : {}),
      },
      create: {
        openId,
        phone,
        name: name || `用户${phone.slice(-4)}`,
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${phone}`,
        loginType: "phone",
        phoneVerified: true,
      },
      include: { subscriptions: true },
    });

    return NextResponse.json({ success: true, user });
  } catch (error: any) {
    console.error("PUT /api/auth/sms Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
