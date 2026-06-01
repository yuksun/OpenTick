import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { title, content, mediaUrl, mediaType, linkUrl, targetStocks, targetIndustries, isActive } = body;

    const ad = await prisma.advertisement.update({
      where: { id: parseInt(id) },
      data: {
        title,
        content,
        mediaUrl,
        mediaType,
        linkUrl,
        targetStocks: targetStocks ? JSON.stringify(targetStocks) : undefined,
        targetIndustries: targetIndustries ? JSON.stringify(targetIndustries) : undefined,
        isActive,
      },
    });

    return NextResponse.json({ success: true, data: ad });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await prisma.advertisement.delete({
      where: { id: parseInt(id) },
    });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
