import { prisma } from "@/lib/prisma";
import AdminConfigForm from "@/components/AdminConfigForm";
import Link from 'next/link';

export const dynamic = "force-dynamic";

export default async function AdminConfigPage() {
  // 读取现有设置传递给前端表单
  const settings = await prisma.setting.findMany();
  const initialConfig = settings.reduce((acc: any, setting) => {
    acc[setting.id] = setting.value;
    return acc;
  }, {});

  // 如果数据库中尚未配置，默认从 .env 中抓取以供填表参考
  if (!initialConfig.source_db_host) initialConfig.source_db_host = process.env.SOURCE_DB_HOST || "";
  if (!initialConfig.source_db_port) initialConfig.source_db_port = process.env.SOURCE_DB_PORT || "3306";
  if (!initialConfig.source_db_user) initialConfig.source_db_user = process.env.SOURCE_DB_USER || "";
  if (!initialConfig.source_db_password) initialConfig.source_db_password = process.env.SOURCE_DB_PASSWORD || "";
  if (!initialConfig.source_db_name) initialConfig.source_db_name = process.env.SOURCE_DB_NAME || "";
  if (!initialConfig.source_dbs_json) initialConfig.source_dbs_json = process.env.SOURCE_DBS_JSON || "[]";
  if (!initialConfig.ai_models_json) initialConfig.ai_models_json = process.env.AI_MODELS_JSON || "[]";
  if (!initialConfig.brief_hourly_minute) initialConfig.brief_hourly_minute = "0";
  if (!initialConfig.brief_daily_time) initialConfig.brief_daily_time = "18:00";
  // 每几小时生成一次小时简报，默认 1 小时
  if (!initialConfig.brief_hourly_interval) initialConfig.brief_hourly_interval = "1";
  // 小时简报活跃时间段，格式 "HH:MM-HH:MM"，留空为全天
  if (!initialConfig.brief_active_hours) initialConfig.brief_active_hours = "9:00-22:00";
  
  if (!initialConfig.subscription_price_month) initialConfig.subscription_price_month = "89";
  if (!initialConfig.subscription_price_year) initialConfig.subscription_price_year = "899";
  if (!initialConfig.wechat_app_id) initialConfig.wechat_app_id = "";
  if (!initialConfig.wechat_mch_id) initialConfig.wechat_mch_id = "";
  if (!initialConfig.wechat_api_key) initialConfig.wechat_api_key = "";
  if (!initialConfig.alipay_app_id) initialConfig.alipay_app_id = "";
  if (!initialConfig.alipay_private_key) initialConfig.alipay_private_key = "";
  if (!initialConfig.alipay_public_key) initialConfig.alipay_public_key = "";
  if (!initialConfig.admin_username) initialConfig.admin_username = process.env.ADMIN_USERNAME || "admin";
  if (!initialConfig.admin_password) initialConfig.admin_password = process.env.ADMIN_PASSWORD || "admin";
  if (!initialConfig.vip_benefits_json) {
    initialConfig.vip_benefits_json = JSON.stringify([
      { icon: "BarChart2", title: "无限股票关注", desc: "不限数量，精准追踪心仪标的" },
      { icon: "Factory", title: "无限行业板块", desc: "全行业覆盖，宏观微观一网打尽" },
      { icon: "Bot", title: "实时 AI 情报", desc: "多模型并发分析，情绪评分秒出" },
      { icon: "Zap", title: "热点预警推送", desc: "第一时间获取异常波动提醒" },
      { icon: "Award", title: "专属 PRO 标识", desc: "彰显您的专业投资者身份" },
      { icon: "Ban", title: "纯净免广告", desc: "尊享无广告纯净阅读体验" }
    ]);
  }

  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen text-slate-800 font-sans relative">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-4">
            <Link 
              href="/admin" 
              className="px-3 py-1.5 text-sm font-medium text-slate-600 bg-white border border-slate-200/60 rounded-md hover:bg-slate-50 transition-colors shadow-sm"
            >
              ← 返回仪表盘
            </Link>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">系统运行参数配置</h1>
          </div>
        </div>
        
        <div className="bg-amber-50/50 p-4 rounded-lg shadow-sm border border-amber-200/60 mb-4">
          <p className="text-xs text-amber-800 font-medium">提示：系统运行参数属于核心设置，修改后将立即在后台生效，请谨慎操作以免影响 AI 处理管线和新闻数据的正常抓取。</p>
        </div>

        <AdminConfigForm initialConfig={initialConfig} />
      </div>
    </div>
  );
}
