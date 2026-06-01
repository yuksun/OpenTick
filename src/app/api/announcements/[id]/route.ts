import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/** PUT /api/announcements/[id] - 更新公告 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { title, content, isPublished } = body;

    const announcement = await prisma.announcement.update({
      where: { id: parseInt(id) },
      data: {
        ...(title !== undefined && { title: title.trim() }),
        ...(content !== undefined && { content: content.trim() }),
        ...(isPublished !== undefined && { isPublished }),
      },
    });

    return NextResponse.json({ announcement });
  } catch (error: any) {
    console.error("PUT /api/announcements/[id] Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/** DELETE /api/announcements/[id] - 删除公告 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await prisma.announcement.delete({ where: { id: parseInt(id) } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE /api/announcements/[id] Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
