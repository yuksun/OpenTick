import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
// touch

export async function POST(req: Request) {
  try {
    const config = await req.json();

    const keys = [
      "source_db_host",
      "source_db_port",
      "source_db_user",
      "source_db_password",
      "source_db_name",
      "source_dbs_json",
      "ai_models_json",
      "system_proxy_url",
      // NOTE: 以下为运营阈值参数，与 sync.ts loadConfig() 中的键名对应
      "hot_threshold_multiplier",
      "max_consecutive_errors",
      "error_cooldown_seconds",
      "ai_json_mode",
      "app_logo_url",
      "app_name",
      "app_name_image_url",
      "app_name_font",
      "app_name_size",
      "app_name_color",
      "app_desc",
      "app_desc_font",
      "app_desc_size",
      "app_desc_color",
      "browser_title",
      "browser_favicon_base64",
      // NOTE: 以下为 AI 分析策略配置项，与 sync.ts preClassify() 和 analyzeNewsWithAI() 对应
      "pre_classify_bull_rules",   // 强利好规则词典（每行一词）
      "pre_classify_bear_rules",   // 强利空规则词典（每行一词）
      "ai_prompt_template",        // AI Prompt 模板（支持占位符 {stocks}/{industries}/{title}/{content}）
      "brief_ai_models_json",
      "brief_ai_hourly_prompt",
      "brief_ai_daily_prompt",
      "brief_hourly_minute",
      "brief_daily_time",
      "brief_hourly_interval",
      "brief_active_hours",
      // NOTE: 以下为支付渠道与价格配置项
      "subscription_price_month",
      "subscription_price_year",
      "wechat_app_id",
      "wechat_mch_id",
      "wechat_api_key",
      "alipay_app_id",
      "alipay_private_key",
      "alipay_public_key",
      "wechat_web_app_id",
      "wechat_web_app_secret",
      "wechat_oauth_redirect_domain",
      "vip_benefits_json",
    ];

    // 改用顺序执行并且替换 upsert 为 find + update/create，避免 SQLite 的高并发写死锁问题
    for (const key of keys) {
      if (config[key] === undefined) continue;
      const exist = await prisma.setting.findUnique({ where: { id: key } });
      if (exist) {
        await prisma.setting.update({ where: { id: key }, data: { value: config[key] } });
      } else {
        await prisma.setting.create({ data: { id: key, value: config[key] } });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Config API Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
