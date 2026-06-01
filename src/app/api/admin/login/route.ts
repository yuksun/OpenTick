import { NextResponse } from 'next/server';
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const { username, password } = await request.json();

    const settings = await prisma.setting.findMany({
      where: { id: { in: ['admin_username', 'admin_password'] } }
    });
    const dbUsername = settings.find(s => s.id === 'admin_username')?.value;
    const dbPassword = settings.find(s => s.id === 'admin_password')?.value;

    const expectedUsername = dbUsername || process.env.ADMIN_USERNAME || 'admin';
    const expectedPassword = dbPassword || process.env.ADMIN_PASSWORD || 'admin';
    const sessionSecret = process.env.ADMIN_SESSION_SECRET || 'e7b4c6d8a1f2e3d4c5b6a7f8e9d0c1b2';

    if (username === expectedUsername && password === expectedPassword) {
      const response = NextResponse.json({ success: true });
      response.cookies.set('admin_token', sessionSecret, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
        maxAge: 60 * 60 * 24 * 7 // 1 week
      });
      return response;
    }

    return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 });
  } catch (error) {
    return NextResponse.json({ error: '登录失败' }, { status: 500 });
  }
}
