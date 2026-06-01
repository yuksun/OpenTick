import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const { openId, name, avatar, phone, loginType, phoneVerified } = await req.json();

    if (!openId) {
      return NextResponse.json({ error: "缺少 openId" }, { status: 400 });
    }

    const user = await prisma.user.upsert({
      where: { openId },
      update: {
        name,
        avatar,
        phone,
        // NOTE: 只在首次提供时写入 loginType，已有记录不覆盖
        ...(loginType ? { loginType } : {}),
        ...(typeof phoneVerified === 'boolean' ? { phoneVerified } : {}),
      },
      create: {
        openId,
        name,
        avatar,
        phone,
        loginType: loginType ?? 'wechat',
        phoneVerified: phoneVerified ?? false,
      },
      include: {
        subscriptions: true,
      }
    });

    return NextResponse.json({ user });
  } catch (error: any) {
    console.error("POST /api/auth Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
