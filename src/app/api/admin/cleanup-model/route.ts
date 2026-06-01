import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/admin/cleanup-model
 * 将指定 aiModel 的历史记录的 aiModel 字段置为 null，
 * 使其不再出现在"AI 模型处理分布"统计中。
 *
 * Body: { modelName: string }
 * 安全保护：禁止清除 error_or_timeout（该值有诊断意义保留）
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { modelName } = body;

    if (!modelName || typeof modelName !== "string") {
      return NextResponse.json({ success: false, error: "缺少 modelName 参数" }, { status: 400 });
    }

    // NOTE: error_or_timeout 是 Worker 内置的保底标记，禁止清除，保留诊断价值
    // NOTE: rule_engine 是规则引擎内置标记，禁止清除
    if (modelName === "error_or_timeout" || modelName === "rule_engine") {
      return NextResponse.json({ success: false, error: "不允许清除该系统保留记录" }, { status: 400 });
    }

    const result = await prisma.news.updateMany({
      where: { aiModel: modelName },
      data: { aiModel: null },
    });

    return NextResponse.json({
      success: true,
      updatedCount: result.count,
      message: `已将 ${result.count} 条记录的模型标记清除`,
    });
  } catch (err: any) {
    console.error("[cleanup-model] Error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
