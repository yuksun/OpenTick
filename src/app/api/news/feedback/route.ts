import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function POST(req: Request) {
  try {
    const { newsId, reason } = await req.json();

    if (!newsId) {
      return NextResponse.json(
        { error: "newsId is required" },
        { status: 400 }
      );
    }

    // TODO: 如果有用户认证系统，可以从 session 中获取 userId
    // 当前为简化，暂时允许匿名反馈
    let userId: number | null = null;
    const authHeader = req.headers.get("Authorization");
    // 解析 userId (如果有需要的话)
    // 假设可以通过某种方式获取，当前默认 null

    const feedback = await prisma.aiFeedback.create({
      data: {
        newsId: Number(newsId),
        userId: userId,
        reason: reason?.trim() || null,
      },
    });

    return NextResponse.json({ success: true, data: feedback });
  } catch (error: any) {
    console.error("[AiFeedback Error]:", error);
    return NextResponse.json(
      { error: error.message || "Failed to submit feedback" },
      { status: 500 }
    );
  }
}
