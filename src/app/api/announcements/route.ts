import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/** GET /api/announcements - 获取已发布的公告列表（前端用） */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    // admin=1 时返回全部（含草稿），否则只返回已发布
    const isAdmin = searchParams.get("admin") === "1";

    const announcements = await prisma.announcement.findMany({
      where: isAdmin ? {} : { isPublished: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ announcements });
  } catch (error: any) {
    console.error("GET /api/announcements Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/** POST /api/announcements - 管理员发布新公告 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, content, isPublished } = body;

    if (!title?.trim() || !content?.trim()) {
      return NextResponse.json({ error: "标题和内容不能为空" }, { status: 400 });
    }

    const announcement = await prisma.announcement.create({
      data: {
        title: title.trim(),
        content: content.trim(),
        isPublished: isPublished !== false,
      },
    });

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/announcements Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
