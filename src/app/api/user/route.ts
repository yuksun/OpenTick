import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ error: "userId required" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: parseInt(userId) },
      include: {
        subscriptions: true,
      }
    });

    if (!user) {
      return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    }

    return NextResponse.json({ user });
  } catch (error: any) {
    console.error("GET /api/user Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/** PATCH /api/user - 更新用户姓名、手机号等基本资料 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, name, phone } = body;

    if (!userId) {
      return NextResponse.json({ error: "userId required" }, { status: 400 });
    }
    if (name !== undefined && !name.trim()) {
      return NextResponse.json({ error: "姓名不能为空" }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: parseInt(userId) },
      data: {
        ...(name !== undefined && { name: name.trim() }),
        ...(phone !== undefined && { phone: phone || null }),
      },
      include: { subscriptions: true },
    });

    return NextResponse.json({ user });
  } catch (error: any) {
    console.error("PATCH /api/user Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
