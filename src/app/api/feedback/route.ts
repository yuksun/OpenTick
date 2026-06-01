import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/** POST /api/feedback - 提交用户反馈，追加存储到 Setting 表 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { content, contact, userId } = body;

    if (!content?.trim()) {
      return NextResponse.json({ error: "反馈内容不能为空" }, { status: 400 });
    }

    // NOTE: 将反馈以 JSON 数组形式追加到 Setting 表，key 为 user_feedbacks
    const existing = await prisma.setting.findUnique({ where: { id: "user_feedbacks" } });
    let feedbacks: any[] = [];
    try {
      feedbacks = existing ? JSON.parse(existing.value) : [];
    } catch {
      feedbacks = [];
    }

    feedbacks.unshift({
      id: Date.now(),
      content: content.trim(),
      contact: contact?.trim() || null,
      userId: userId || null,
      createdAt: new Date().toISOString(),
    });

    // 最多保留 200 条反馈
    feedbacks = feedbacks.slice(0, 200);

    await prisma.setting.upsert({
      where: { id: "user_feedbacks" },
      create: { id: "user_feedbacks", value: JSON.stringify(feedbacks) },
      update: { value: JSON.stringify(feedbacks) },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("POST /api/feedback Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
