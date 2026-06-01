import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // NOTE: 优先从 brief_ai_models_json 配置读取，保证与「简报AI模型调度配置」展示一致。
    // 同一 modelName 配置多个 apiKey 时，去重后只保留唯一 displayName，避免过滤器出现重复按钮。
    const configSetting = await prisma.setting.findUnique({ where: { id: "brief_ai_models_json" } });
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

    // 从数据库取历史生成记录（含带 __key_ 后缀的旧格式），剥除后缀后去重
    const dbModelsRaw = await prisma.marketBrief.groupBy({ by: ["aiModel"] });
    const dbDisplayNames = new Set<string>(
      dbModelsRaw
        .map(m => m.aiModel)
        .filter((m): m is string => m !== null && m !== "" && !["error_or_timeout", "unknown"].includes(m))
        .map(m => m.split("__key_")[0].split(" (key:")[0])
    );

    // 将数据库中有记录但配置中已删除的「孤儿」模型追加到末尾
    const configuredSet = new Set(configuredModels);
    const orphanModels = Array.from(dbDisplayNames).filter(name => !configuredSet.has(name));

    const models = [...configuredModels, ...orphanModels];

    return NextResponse.json({ models });
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch brief models" }, { status: 500 });
  }
}
