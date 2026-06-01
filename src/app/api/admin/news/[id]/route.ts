import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const data = await request.json();
    const { title, content, originalSid, url, siteName, sourceName, publishTime, sentimentScore, impact, reasoning, isHot, matchedStocks, matchedIndustry, aiModel } = data;

    const numericId = parseInt(id, 10);
    const existing = await prisma.news.findUnique({ where: { id: numericId } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (content !== undefined) updateData.content = content;
    if (originalSid !== undefined) updateData.originalSid = originalSid;
    if (url !== undefined) updateData.url = url;
    if (siteName !== undefined) updateData.siteName = siteName;
    if (sourceName !== undefined) updateData.sourceName = sourceName;
    if (publishTime !== undefined) updateData.publishTime = new Date(publishTime);
    if (sentimentScore !== undefined) updateData.sentimentScore = (sentimentScore === "" || sentimentScore === null) ? null : parseFloat(sentimentScore);
    if (impact !== undefined) updateData.impact = impact;
    if (reasoning !== undefined) updateData.reasoning = reasoning;
    if (isHot !== undefined) updateData.isHot = Boolean(isHot);
    if (matchedStocks !== undefined) updateData.matchedStocks = matchedStocks;
    if (matchedIndustry !== undefined) updateData.matchedIndustry = matchedIndustry;
    if (aiModel !== undefined) updateData.aiModel = aiModel;

    const updated = await prisma.news.update({
      where: { id: numericId },
      data: updateData
    });

    return NextResponse.json({ success: true, item: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const numericId = parseInt(id, 10);
    await prisma.news.delete({ where: { id: numericId } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
