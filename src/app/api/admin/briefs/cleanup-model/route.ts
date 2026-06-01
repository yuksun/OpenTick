import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/admin/briefs/cleanup-model
 * 将指定 aiModel 的简报历史记录的 aiModel 字段置为 null，
 * 使其不再出现在"简报生成模型状态"统计中。
 *
 * Body: { modelName: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { modelName } = body;

    if (!modelName || typeof modelName !== "string") {
      return NextResponse.json({ success: false, error: "缺少 modelName 参数" }, { status: 400 });
    }

    const result = await prisma.marketBrief.updateMany({
      where: { aiModel: modelName },
      data: { aiModel: null },
    });

    return NextResponse.json({
      success: true,
      updatedCount: result.count,
      message: `已将 ${result.count} 条记录的模型标记清除`,
    });
  } catch (err: any) {
    console.error("[briefs-cleanup-model] Error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
