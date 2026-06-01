import { prisma } from "@/lib/prisma";
import mysql from 'mysql2/promise';
import { unstable_noStore as noStore } from 'next/cache';
import AutoRefresh from "@/components/AutoRefresh";
import QueueSkipButton from "@/components/QueueSkipButton";
import AiModelStatsCard from "@/components/AiModelStatsCard";
import AiBriefModelStatsCard from "@/components/AiBriefModelStatsCard";
import Link from 'next/link';

export const dynamic = "force-dynamic";

async function safeQuery<T>(queryFn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await queryFn();
  } catch (error) {
    console.warn("Prisma Query Failed safely:", error);
    return fallback;
  }
}

export default async function AdminPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // NOTE: 禁用 Next.js RSC 数据缓存，确保每次 router.refresh() 都能真实查询数据库
  noStore();
  const searchParams = await props.searchParams;
  const pageParam = typeof searchParams?.page === 'string' ? searchParams.page : 1;
  const page = Math.max(1, parseInt(pageParam as string) || 1);
  const pageSize = 100;

  const usersCount = await safeQuery(() => prisma.user.count(), 0);
  const newsCount = await safeQuery(() => prisma.news.count(), 0);
  const subCount = await safeQuery(() => prisma.subscription.count(), 0);

  const recentUsers = await safeQuery(() => prisma.user.findMany({ take: 5, orderBy: { createdAt: 'desc' } }), []);
  // NOTE: recentNews 同时承担「最新入库资讯流」和「Worker 诊断面板」两个展示职责
  const recentNews = await safeQuery(() => prisma.news.findMany({
    take: pageSize,
    skip: (page - 1) * pageSize,
    orderBy: { createdAt: 'desc' },
  }), []);

  const settings = await safeQuery(() => prisma.setting.findMany(), []);
  const initialConfig = settings.reduce((acc: any, setting) => {
    acc[setting.id] = setting.value;
    return acc;
  }, {});

  if (!initialConfig.source_db_host) initialConfig.source_db_host = process.env.SOURCE_DB_HOST || "";
  if (!initialConfig.source_db_port) initialConfig.source_db_port = process.env.SOURCE_DB_PORT || "3306";
  if (!initialConfig.source_db_user) initialConfig.source_db_user = process.env.SOURCE_DB_USER || "";
  if (!initialConfig.source_db_password) initialConfig.source_db_password = process.env.SOURCE_DB_PASSWORD || "";
  if (!initialConfig.source_db_name) initialConfig.source_db_name = process.env.SOURCE_DB_NAME || "";
  if (!initialConfig.source_dbs_json) initialConfig.source_dbs_json = process.env.SOURCE_DBS_JSON || "[]";
  if (!initialConfig.ai_models_json) initialConfig.ai_models_json = process.env.AI_MODELS_JSON || "[]";
  if (!initialConfig.brief_ai_models_json) initialConfig.brief_ai_models_json = process.env.BRIEF_AI_MODELS_JSON || "[]";

  const aiStats = await safeQuery(() => prisma.news.groupBy({ by: ['aiModel'], _count: { id: true } }), []);
  const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
  const recentAiStats = await safeQuery(() => prisma.news.groupBy({
    by: ['aiModel'],
    where: { createdAt: { gte: oneMinuteAgo } },
    _count: { id: true },
  }), []);
  const recentNewsCount = await safeQuery(() => prisma.news.count({ where: { createdAt: { gte: oneMinuteAgo } } }), 0);

  // 解析配置中的全量模型列表，保障无历史记录的模型也能显示
  let configuredModelsConfig: { modelName: string; baseURL: string; apiKey?: string }[] = [];
  try {
    const parsedModels = JSON.parse(initialConfig.ai_models_json || "[]");
    configuredModelsConfig = parsedModels.filter((m: any) => m.modelName);
  } catch (e) {}

  const mergedAiMap = new Map<string, { total: number; recent: number; isOrphan: boolean; baseURL?: string; sortIndex: number; displayName: string }>();
  
  // 初始化已配置的模型
  configuredModelsConfig.forEach((model, index) => {
    const uniqueModelName = model.apiKey ? `${model.modelName}__key_${model.apiKey.slice(-8)}` : model.modelName;
    mergedAiMap.set(uniqueModelName, { total: 0, recent: 0, isOrphan: false, baseURL: model.baseURL, sortIndex: index, displayName: model.modelName });
  });

  // 合并数据库中的统计数据
  aiStats.forEach(stat => { 
    if (stat.aiModel && stat.aiModel !== 'rule_engine') {
      const existing = mergedAiMap.get(stat.aiModel);
      if (existing) {
        existing.total += stat._count.id;
      } else {
        // 兼容历史无后缀记录：若能在当前配置中找到以该模型名为前缀（带__key_）的项，则累加过去
        const fallbackMatchKey = Array.from(mergedAiMap.keys()).find(k => k.startsWith(`${stat.aiModel}__key_`));
        if (fallbackMatchKey) {
          mergedAiMap.get(fallbackMatchKey)!.total += stat._count.id;
        } else {
          const displayName = stat.aiModel.split('__key_')[0].split(' (key:')[0];
          mergedAiMap.set(stat.aiModel, { total: stat._count.id, recent: 0, isOrphan: stat.aiModel !== 'error_or_timeout', sortIndex: 999999 + mergedAiMap.size, displayName });
        }
      }
    }
  });

  // 合并最近1分钟的数据
  recentAiStats.forEach(stat => {
    if (stat.aiModel && stat.aiModel !== 'rule_engine') {
      const existing = mergedAiMap.get(stat.aiModel);
      if (existing) {
        existing.recent += stat._count.id;
      } else {
        const fallbackMatchKey = Array.from(mergedAiMap.keys()).find(k => k.startsWith(`${stat.aiModel}__key_`));
        if (fallbackMatchKey) {
          mergedAiMap.get(fallbackMatchKey)!.recent += stat._count.id;
        }
      }
    }
  });

  // NOTE: error_or_timeout 是系统保留的失败标记，固定排在最后，不受增删模型影响
  const finalAiStats = Array.from(mergedAiMap.entries())
    .map(([modelName, data]) => ({
      aiModel: modelName,
      displayName: data.displayName,
      total: data.total,
      recentCount: data.recent,
      isOrphan: data.isOrphan,
      baseURL: data.baseURL,
      sortIndex: data.sortIndex,
    }))
    .sort((a, b) => {
      if (a.aiModel === 'error_or_timeout') return 1;
      if (b.aiModel === 'error_or_timeout') return -1;
      return a.sortIndex - b.sortIndex;
    });

  // 简报生成统计
  const briefStats = await safeQuery(() => prisma.marketBrief.groupBy({
    by: ['aiModel', 'briefType'],
    _count: { id: true },
  }), []);

  const oneMinuteAgoBrief = new Date(Date.now() - 60 * 1000);
  const recentBriefStats = await safeQuery(() => prisma.marketBrief.groupBy({
    by: ['aiModel'],
    where: { createdAt: { gte: oneMinuteAgoBrief } },
    _count: { id: true },
  }), []);

  // 解析配置中的简报模型列表
  let configuredBriefModelsConfig: { modelName: string; baseURL: string; apiKey?: string }[] = [];
  try {
    const parsedModels = JSON.parse(initialConfig.brief_ai_models_json || "[]");
    configuredBriefModelsConfig = parsedModels.filter((m: any) => m.modelName);
  } catch (e) {}

  const briefModelMap = new Map<string, { daily: number; hourly: number; recent: number; isOrphan: boolean; baseURL?: string; sortIndex: number; displayName: string }>();

  // 初始化已配置的模型
  configuredBriefModelsConfig.forEach((model, index) => {
    const uniqueModelName = model.apiKey ? `${model.modelName}__key_${model.apiKey.slice(-8)}` : model.modelName;
    briefModelMap.set(uniqueModelName, { daily: 0, hourly: 0, recent: 0, isOrphan: false, baseURL: model.baseURL, sortIndex: index, displayName: model.modelName });
  });

  briefStats.forEach(stat => {
    if (stat.aiModel) {
      const model = stat.aiModel;
      let existing = briefModelMap.get(model);
      
      if (!existing) {
        const fallbackMatchKey = Array.from(briefModelMap.keys()).find(k => k.startsWith(`${model}__key_`));
        if (fallbackMatchKey) {
          existing = briefModelMap.get(fallbackMatchKey);
        }
      }

      if (!existing) {
        const displayName = model.split('__key_')[0].split(' (key:')[0];
        briefModelMap.set(model, { daily: 0, hourly: 0, recent: 0, isOrphan: true, sortIndex: 999999 + briefModelMap.size, displayName });
        existing = briefModelMap.get(model)!;
      }
      
      if (stat.briefType === 'daily') existing.daily += stat._count.id;
      if (stat.briefType === 'hourly') existing.hourly += stat._count.id;
    }
  });

  recentBriefStats.forEach(stat => {
    if (stat.aiModel) {
      const model = stat.aiModel;
      let existing = briefModelMap.get(model);

      if (!existing) {
        const fallbackMatchKey = Array.from(briefModelMap.keys()).find(k => k.startsWith(`${model}__key_`));
        if (fallbackMatchKey) {
          existing = briefModelMap.get(fallbackMatchKey);
        }
      }

      if (!existing) {
        const displayName = model.split('__key_')[0].split(' (key:')[0];
        briefModelMap.set(model, { daily: 0, hourly: 0, recent: 0, isOrphan: true, sortIndex: 999999 + briefModelMap.size, displayName });
        existing = briefModelMap.get(model)!;
      }
      
      existing.recent += stat._count.id;
    }
  });

  const finalBriefStats = Array.from(briefModelMap.entries())
    .map(([model, counts]) => ({
      aiModel: model,
      displayName: counts.displayName,
      dailyCount: counts.daily,
      hourlyCount: counts.hourly,
      recentCount: counts.recent,
      isOrphan: counts.isOrphan,
      baseURL: counts.baseURL,
      sortIndex: counts.sortIndex,
    }))
    .sort((a, b) => a.sortIndex - b.sortIndex);

  // ============================================================
  // 多源库积压状态查询
  // NOTE: 解析 source_dbs_json（兜底旧单库字段），并行查询所有库的积压数
  // ============================================================
  interface SourceDbStatus {
    name: string;
    unprocessed: number;
    maxSid: number;
    cursorSid: number;
    failed: boolean;
    sortIndex: number;
  }
  const sourceDbStatuses: SourceDbStatus[] = [];
  let totalUnprocessed = 0;
  let anyMysqlFailed = false;

  // 解析多库配置
  let adminSourceDbs: { name: string; host: string; port: string; user: string; password: string; database: string }[] = [];
  try {
    const raw = initialConfig.source_dbs_json?.trim();
    if (raw && raw !== '[]') {
      adminSourceDbs = JSON.parse(raw).filter((d: any) => d.host && d.name);
    }
  } catch {}
  // 兜底旧配置
  if (adminSourceDbs.length === 0 && initialConfig.source_db_host) {
    adminSourceDbs.push({
      name: 'default',
      host: initialConfig.source_db_host,
      port: initialConfig.source_db_port || '3306',
      user: initialConfig.source_db_user || '',
      password: initialConfig.source_db_password || '',
      database: initialConfig.source_db_name || '',
    });
  }

  // NOTE: 并行查询所有源库状态，避免串行阻塞导致总耗时过长
  await Promise.allSettled(adminSourceDbs.map(async (db, index) => {
    const cursorKey = `last_sync_sid_${db.name}`;
    const skipFloorKey = `admin_skip_floor_sid_${db.name}`;
    const cursorSetting = settings.find(s => s.id === cursorKey);
    const cursorSid = cursorSetting ? parseInt(cursorSetting.value) : 0;
    const skipFloorSetting = settings.find(s => s.id === skipFloorKey);
    const skipFloorSid = skipFloorSetting ? parseInt(skipFloorSetting.value) : 0;
    const effectiveSid = Math.max(cursorSid, skipFloorSid);

    let connection: mysql.Connection | null = null;
    try {
      connection = await mysql.createConnection({
        host: db.host,
        port: Number(db.port) || 3306,
        user: db.user,
        password: db.password,
        database: db.database,
        connectTimeout: 10000,
      });
      // NOTE: 两条查询分离——MAX 获取绝对最新 SID（不受游标影响），COUNT 仅统计积压
      const [maxRows]: any = await connection.execute(
        `SELECT MAX(IR_SID) as maxSid FROM urlcontent`
      );
      const [cntRows]: any = await connection.execute(
        `SELECT COUNT(*) as cnt FROM urlcontent WHERE IR_SID > ?`,
        [effectiveSid]
      );
      const cnt = cntRows[0]?.cnt || 0;
      const maxSid = Number(maxRows[0]?.maxSid ?? 0);

      sourceDbStatuses.push({ name: db.name, unprocessed: cnt, maxSid, cursorSid, failed: false, sortIndex: index });
      totalUnprocessed += cnt;
    } catch {
      sourceDbStatuses.push({ name: db.name, unprocessed: -1, maxSid: 0, cursorSid, failed: true, sortIndex: index });
      anyMysqlFailed = true;
    } finally {
      if (connection) await connection.end().catch(() => {});
    }
  }));

  sourceDbStatuses.sort((a, b) => a.sortIndex - b.sortIndex);

  // 兼容旧变量名以减少模板修改量
  const unprocessedCount = totalUnprocessed;
  const mysqlConnectionFailed = adminSourceDbs.length === 0 || (anyMysqlFailed && sourceDbStatuses.every(s => s.failed));
  const sourceMysqlMaxSid = Math.max(0, ...sourceDbStatuses.map(s => s.maxSid));
  const workerCurrentSid = Math.max(0, ...sourceDbStatuses.map(s => s.cursorSid));

  // 计算 Worker 状态
  const lag = mysqlConnectionFailed ? Infinity : Math.max(0, sourceMysqlMaxSid - workerCurrentSid);
  const workerIsOk   = !mysqlConnectionFailed && lag <= 200 && sourceMysqlMaxSid > 0;
  const workerIsWarn = !mysqlConnectionFailed && lag > 200 && lag <= 2000;

  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen text-slate-800 font-sans">
      <AutoRefresh interval={5000} />

      <div className="max-w-7xl mx-auto space-y-4">

        {/* ── 顶栏 ── */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            {initialConfig.app_logo_url ? (
              <img src={initialConfig.app_logo_url} alt="Logo" className="w-6 h-6 object-contain" />
            ) : null}
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">{initialConfig.app_name || 'OpenTick'} AI 控制台</h1>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse shadow-[0_0_6px_rgba(34,197,94,0.7)]" />
            Live
          </div>
        </div>

        {/* ── KPI 数字条 ── */}
        <div className="grid grid-cols-4 gap-3">
          <div className="bg-white rounded-lg px-4 py-3 border border-slate-200/60 shadow-sm flex items-center gap-3">
            <span className="text-xl opacity-80 pl-2">👤</span>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider mb-0.5">用户总数</p>
              <p className="text-xl font-bold text-slate-800 font-mono">{usersCount}</p>
            </div>
          </div>
          <div className="bg-white rounded-lg px-4 py-3 border border-slate-200/60 shadow-sm flex items-center gap-3">
            <span className="text-xl opacity-80 pl-2">📰</span>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider mb-0.5">已清洗资讯</p>
              <p className="text-xl font-bold text-slate-800 font-mono">{newsCount.toLocaleString()}</p>
              <p className="text-[9px] text-slate-500 font-medium mt-0.5">近1分钟 +{recentNewsCount}</p>
            </div>
          </div>
          <div className="bg-white rounded-lg px-4 py-3 border border-slate-200/60 shadow-sm flex items-center gap-3">
            <span className="text-xl opacity-80 pl-2">🔔</span>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider mb-0.5">订阅关系</p>
              <p className="text-xl font-bold text-slate-800 font-mono">{subCount}</p>
            </div>
          </div>
          {/* Worker 状态摘要卡（含积压数量，合并原来独立的"源库积压"卡） */}
          <div className={`rounded-xl px-4 py-3 border shadow-sm flex items-center gap-3 ${
            mysqlConnectionFailed ? 'bg-red-50 border-red-200' :
            workerIsOk  ? 'bg-green-50 border-green-200' :
            workerIsWarn ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200'
          }`}>
            <span className="text-2xl">
              {mysqlConnectionFailed ? '🔴' : workerIsOk ? '🟢' : workerIsWarn ? '🟡' : '🔴'}
            </span>
            <div>
              <p className="text-[11px] text-gray-400 font-semibold uppercase tracking-wide">Worker 状态</p>
              <p className={`text-sm font-bold ${
                mysqlConnectionFailed ? 'text-red-600' :
                workerIsOk ? 'text-green-600' : workerIsWarn ? 'text-amber-600' : 'text-red-600'
              }`}>
                {mysqlConnectionFailed ? '源库连接失败' : workerIsOk ? '实时处理中' : workerIsWarn ? '轻微滞后' : '积压处理中'}
              </p>
              {!mysqlConnectionFailed && (
                <p className="text-[11px] text-gray-500">积压 {unprocessedCount.toLocaleString()} 条</p>
              )}
            </div>
          </div>
        </div>

        {/* ── 双列主区：Worker 精细状态(2/3) ＋ 右侧纵列(1/3) ── */}
        <div className="grid grid-cols-3 gap-3">

          {/* ── 左：数据处理状态（精细指标 + 资讯流） ── */}
          <div className="col-span-2 bg-white rounded-lg border border-slate-200/60 shadow-sm p-4">
            <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
              <h3 className="text-sm font-bold text-slate-800 tracking-tight">数据处理管线</h3>
            </div>

            {/* 多源库精细指标：每个库显示 标签名 | 游标 | 源库最新SID | 积压 | 状态 */}
            {sourceDbStatuses.length > 0 ? (
              <div className="space-y-2 mb-4">
                {/* 汇总行 */}
                <div className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                  <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide">
                    共 {sourceDbStatuses.length} 个信源 · 合计积压 {mysqlConnectionFailed ? '—' : unprocessedCount.toLocaleString()} 条
                  </span>
                  <span className={`text-[10px] font-bold ${
                    mysqlConnectionFailed ? 'text-red-500' :
                    workerIsOk ? 'text-green-600' : workerIsWarn ? 'text-amber-600' : 'text-red-500'
                  }`}>
                    {mysqlConnectionFailed ? '🔴 连接异常' : workerIsOk ? '🟢 实时' : workerIsWarn ? '🟡 轻微滞后' : '🔴 积压处理中'}
                  </span>
                </div>

                {/* 每个库独立一行 */}
                {sourceDbStatuses.map((dbStat) => {
                  const dbLag = dbStat.failed ? Infinity : Math.max(0, dbStat.maxSid - dbStat.cursorSid);
                  const dbOk = !dbStat.failed && dbLag <= 200 && dbStat.maxSid > 0;
                  const dbWarn = !dbStat.failed && dbLag > 200 && dbLag <= 2000;
                  return (
                    <div key={dbStat.name} className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-center rounded-lg px-3 py-2 border ${
                      dbStat.failed ? 'bg-red-50/60 border-red-200' :
                      dbOk ? 'bg-green-50/40 border-green-200/60' :
                      dbWarn ? 'bg-amber-50/40 border-amber-200/60' : 'bg-red-50/40 border-red-200/60'
                    }`}>
                      {/* 库标签名 */}
                      <div>
                        <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-0.5">信源</p>
                        <p className="text-xs font-bold text-slate-700 truncate" title={dbStat.name}>🗄️ {dbStat.name}</p>
                      </div>
                      {/* Worker 游标 */}
                      <div>
                        <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-0.5">游标</p>
                        <p className="text-xs font-bold text-slate-700 font-mono">{dbStat.cursorSid.toLocaleString()}</p>
                      </div>
                      {/* 源库最新 SID */}
                      <div>
                        <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-0.5">最新 SID</p>
                        <p className="text-xs font-bold text-slate-700 font-mono">
                          {dbStat.failed ? <span className="text-red-400">连接失败</span> : (dbStat.maxSid > 0 ? dbStat.maxSid.toLocaleString() : '—')}
                        </p>
                      </div>
                      {/* 积压数 */}
                      <div>
                        <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-0.5">积压</p>
                        <p className={`text-xs font-bold font-mono ${
                          dbStat.failed ? 'text-red-500' :
                          dbStat.unprocessed <= 50 ? 'text-green-600' :
                          dbStat.unprocessed <= 500 ? 'text-amber-600' : 'text-red-600'
                        }`}>
                          {dbStat.failed ? '—' : dbStat.unprocessed.toLocaleString()}
                        </p>
                        {!dbStat.failed && dbStat.maxSid > 0 && (
                          <p className="text-[9px] text-gray-400">SID差 {dbLag.toLocaleString()}</p>
                        )}
                      </div>
                      {/* 状态 */}
                      <div>
                        <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-0.5">状态</p>
                        {dbStat.failed
                          ? <p className="text-[10px] font-bold text-red-500">🔴 连接失败</p>
                          : dbOk  ? <p className="text-[10px] font-bold text-green-600">✅ 实时</p>
                          : dbWarn ? <p className="text-[10px] font-bold text-amber-600">⏳ 滞后</p>
                          :          <p className="text-[10px] font-bold text-red-500">⚠️ 积压中</p>}
                      </div>
                      {/* 操作 */}
                      <div className="flex justify-end pr-1">
                        {!dbStat.failed && <QueueSkipButton dbName={dbStat.name} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-amber-50 rounded-lg p-3 border border-amber-200 mb-4">
                <p className="text-xs text-amber-700 font-medium">⚠️ 未配置任何源数据库，请前往「系统参数配置」添加信源</p>
              </div>
            )}

            {/* 资讯流（紧凑单行，含分页） */}
            <div className="border-t border-blue-50 pt-3">
              <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1.5">最新入库资讯流</p>
              <div className="space-y-0.5 max-h-[480px] overflow-y-auto">
                {recentNews.map(news => {
                  const pubAge = Date.now() - new Date(news.publishTime).getTime();
                  const isOld = pubAge > 6 * 60 * 60 * 1000;
                  const modelShort = news.aiModel ? news.aiModel.split('__key_')[0].split('/').pop() ?? news.aiModel.split('__key_')[0] : null;
                  return (
                    <div key={news.id} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-gray-50 transition-colors text-xs">
                      <span className={`shrink-0 font-mono w-[88px] ${isOld ? 'text-amber-500' : 'text-green-500'}`}>
                        {new Date(news.publishTime).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {isOld && <span className="shrink-0 text-[9px] bg-amber-100 text-amber-600 px-1 py-0.5 rounded-full">旧</span>}
                      <span className={`shrink-0 text-[9px] px-1.5 py-0.5 rounded-full font-medium ${
                        news.impact?.includes('好') ? 'bg-red-50 text-red-500 border border-red-100' :
                        news.impact?.includes('空') ? 'bg-green-50 text-green-600 border border-green-100' :
                        'bg-gray-100 text-gray-500 border border-gray-200'
                      }`}>{news.impact ?? '—'}</span>
                      <span className="shrink-0 text-[9px] bg-indigo-50 text-indigo-500 border border-indigo-100 px-1.5 py-0.5 rounded-full font-mono">
                        {(news.sentimentScore ?? 0) >= 0 ? '+' : ''}{news.sentimentScore}
                      </span>
                      {modelShort && (
                        <span className="shrink-0 text-[9px] bg-purple-50 text-purple-500 border border-purple-100 px-1.5 py-0.5 rounded-full max-w-[80px] truncate" title={news.aiModel ?? ''}>
                          {modelShort}
                        </span>
                      )}
                      {news.sourceDb && (
                        <span className="shrink-0 text-[9px] bg-orange-50 text-orange-500 border border-orange-100 px-1.5 py-0.5 rounded-full max-w-[60px] truncate" title={`信源: ${news.sourceDb}`}>
                          🗄️{news.sourceDb}
                        </span>
                      )}
                      <span className="text-gray-700 truncate min-w-0 font-medium" title={news.title}>{news.title}</span>
                    </div>
                  );
                })}
              </div>
              <div className="pt-2 flex justify-between items-center">
                <span className="text-[10px] text-gray-400">共 {newsCount.toLocaleString()} 条，第 {page} 页</span>
                <div className="flex gap-1.5">
                  {page > 1
                    ? <Link href={`/admin?page=${page - 1}`} className="px-2.5 py-1 text-[11px] bg-white border border-gray-200 rounded hover:bg-gray-50 text-gray-600">上一页</Link>
                    : <span className="px-2.5 py-1 text-[11px] bg-gray-100 border border-gray-200 text-gray-400 rounded cursor-not-allowed">上一页</span>}
                  {page * pageSize < newsCount
                    ? <Link href={`/admin?page=${page + 1}`} className="px-2.5 py-1 text-[11px] bg-white border border-gray-200 rounded hover:bg-gray-50 text-gray-600">下一页</Link>
                    : <span className="px-2.5 py-1 text-[11px] bg-gray-100 border border-gray-200 text-gray-400 rounded cursor-not-allowed">下一页</span>}
                </div>
              </div>
            </div>
          </div>

          {/* ── 右纵列：管理操作 + AI 模型 + 最新用户 ── */}
          <div className="flex flex-col gap-4">

            {/* 管理快捷操作 */}
            <div className="bg-white rounded-lg border border-slate-200/60 shadow-sm p-4">
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3">管理操作</h3>
              <div className="space-y-1.5">
                <Link href="/admin/config" className="flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-100 rounded hover:bg-slate-100/80 transition group">
                  <span className="text-base grayscale opacity-80">🗄️</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700">系统参数配置</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">数据库连接 · AI 模型密钥</p>
                  </div>
                  <span className="ml-auto text-slate-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/keywords" className="flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-100 rounded hover:bg-slate-100/80 transition group">
                  <span className="text-base grayscale opacity-80">🔑</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700">关键词图谱</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">股票 · 行业 · AI 过滤词表</p>
                  </div>
                  <span className="ml-auto text-slate-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/news" className="flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-100 rounded hover:bg-slate-100/80 transition group">
                  <span className="text-base grayscale opacity-80">📄</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700">本地资讯管理</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">本地入库资讯增删改查</p>
                  </div>
                  <span className="ml-auto text-slate-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/briefs" className="flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-100 rounded hover:bg-slate-100/80 transition group">
                  <span className="text-base grayscale opacity-80">📑</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700">简报管理</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">日报与时报生成管理</p>
                  </div>
                  <span className="ml-auto text-slate-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/rankings" className="flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-100 rounded hover:bg-slate-100/80 transition group">
                  <span className="text-base grayscale opacity-80">📈</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700">关注排行</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">股票行业关注度统计</p>
                  </div>
                  <span className="ml-auto text-slate-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/feedbacks" className="flex items-center gap-3 px-3 py-2 bg-red-50 border border-red-100 rounded hover:bg-red-100/80 transition group">
                  <span className="text-base opacity-80">👎</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-red-700">AI 判定反馈</p>
                    <p className="text-[9px] text-red-500 mt-0.5">查看用户关于判定不准的反馈</p>
                  </div>
                  <span className="ml-auto text-red-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/users" className="flex items-center gap-3 px-3 py-2 bg-indigo-50 border border-indigo-100 rounded hover:bg-indigo-100/80 transition group">
                  <span className="text-base opacity-80">👥</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-indigo-700">用户管理</p>
                    <p className="text-[9px] text-indigo-400 mt-0.5">权限 · VIP 开通 · 订阅状态</p>
                  </div>
                  <span className="ml-auto text-indigo-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/announcements" className="flex items-center gap-3 px-3 py-2 bg-amber-50 border border-amber-100 rounded hover:bg-amber-100/80 transition group">
                  <span className="text-base opacity-80">📣</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-amber-700">通知公告</p>
                    <p className="text-[9px] text-amber-500 mt-0.5">发布 · 编辑 · 撤稿用户公告</p>
                  </div>
                  <span className="ml-auto text-amber-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
                <Link href="/admin/ads" className="flex items-center gap-3 px-3 py-2 bg-rose-50 border border-rose-100 rounded hover:bg-rose-100/80 transition group">
                  <span className="text-base opacity-80">🏷️</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-rose-700">广告管理</p>
                    <p className="text-[9px] text-rose-500 mt-0.5">发布图文/动画/视频广告及频率设置</p>
                  </div>
                  <span className="ml-auto text-rose-300 text-xs shrink-0 translate-x-0 group-hover:translate-x-1 transition-transform">→</span>
                </Link>
              </div>
            </div>

            {/* AI 模型处理分布 */}
            <AiModelStatsCard stats={finalAiStats} />

            {/* AI 简报模型状态 */}
            <AiBriefModelStatsCard stats={finalBriefStats} />

            {/* 最新注册用户（紧凑） */}
            <div className="bg-white rounded-lg border border-slate-200/60 shadow-sm p-4">
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">最新注册用户</h3>
              <ul className="space-y-0.5">
                {recentUsers.map(user => (
                  <li key={user.id} className="flex justify-between items-center text-[11px] px-2 py-1.5 rounded hover:bg-slate-50 transition border border-transparent hover:border-slate-100">
                    <span className="text-slate-800 font-medium truncate max-w-[100px]">{user.name || '匿名'}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-slate-400 font-mono">{user.phone || '无手机号'}</span>
                      {user.isVIP && <span className="text-[9px] bg-yellow-100 text-yellow-700 border border-yellow-200 px-1.5 py-0.5 rounded-full font-bold">VIP</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
