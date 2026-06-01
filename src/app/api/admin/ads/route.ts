import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const ads = await prisma.advertisement.findMany({
      orderBy: { createdAt: "desc" },
    });
    
    const freqSetting = await prisma.setting.findUnique({ where: { id: "ad_frequency" } });
    const ad_frequency = freqSetting ? parseInt(freqSetting.value) || 5 : 5;

    return NextResponse.json({ success: true, data: { ads, ad_frequency } });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { title, content, mediaUrl, mediaType, linkUrl, targetStocks, targetIndustries, isActive } = body;

    const ad = await prisma.advertisement.create({
      data: {
        title,
        content,
        mediaUrl,
        mediaType,
        linkUrl,
        targetStocks: JSON.stringify(targetStocks || []),
        targetIndustries: JSON.stringify(targetIndustries || []),
        isActive: isActive ?? true,
      },
    });

    return NextResponse.json({ success: true, data: ad });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
