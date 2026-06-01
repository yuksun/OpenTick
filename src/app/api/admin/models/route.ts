import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // NOTE: 优先从 ai_models_json 配置读取，保证与「AI模型调度配置」展示一致。
    // 同一 modelName 配置多个 apiKey 时，去重后只保留唯一 displayName。
    const configSetting = await prisma.setting.findUnique({ where: { id: "ai_models_json" } });
    const configuredModels: string[] = [];

    if (configSetting?.value) {
      try {
        const parsed: { modelName?: string }[] = JSON.parse(configSetting.value);
        const seen = new Set<string>();
        for (const m of parsed) {
          if (m.modelName && !seen.has(m.modelName)) {
            seen.add(m.modelName);
            configuredModels.push(m.modelName);
          }
        }
      } catch {
        // 解析失败则降级到数据库
      }
    }

    const modelsRaw = await prisma.news.groupBy({
      by: ['aiModel'],
    });

    const dbDisplayNames = new Set<string>(
      modelsRaw
        .map(m => m.aiModel)
        .filter((m): m is string => m !== null && m !== "" && !['rule_engine', 'manual', 'error_or_timeout'].includes(m))
        .map(m => m.split("__key_")[0].split(" (key:")[0])
    );

    // 将数据库中有记录但配置中已删除的「孤儿」模型追加到末尾
    const configuredSet = new Set(configuredModels);
    const orphanModels = Array.from(dbDisplayNames).filter(name => !configuredSet.has(name));

    const aiModels = [...configuredModels, ...orphanModels];

    return NextResponse.json({ models: aiModels });
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch models" }, { status: 500 });
  }
}
