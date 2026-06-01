import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  // 检查是否是 /admin 路由，排除 /admin/login
  if (request.nextUrl.pathname.startsWith('/admin') && !request.nextUrl.pathname.startsWith('/admin/login')) {
    const adminToken = request.cookies.get('admin_token')?.value;
    // 简单的 token 验证
    const expectedToken = process.env.ADMIN_SESSION_SECRET || 'e7b4c6d8a1f2e3d4c5b6a7f8e9d0c1b2';
    
    if (adminToken !== expectedToken) {
      const loginUrl = new URL('/admin/login', request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
