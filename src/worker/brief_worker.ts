import { prisma } from '../lib/prisma';
import OpenAI from 'openai';
import { notifyNewBrief, delay } from './sync';
import { HttpsProxyAgent } from 'https-proxy-agent';
const nodeFetch = require('node-fetch');

const DEFAULT_HOURLY_PROMPT = `你是专业的A股市场量化分析师。请根据以下最近1小时内用户关注标的（股票/行业）的相关新闻，生成一份简明扼要的市场情绪简报。
请直接返回JSON格式（确保格式正确）：
{
  "summary": "1-2句话概述整体情绪和核心事件",
  "risks": ["潜在风险提示1", "潜在风险提示2"],
  "suggestions": ["短期操作建议或关注点"],
  "sentiment": "bullish" // 只能是: bullish, bearish, 或 neutral
}

新闻数据：
{news_json}
`;

const DEFAULT_DAILY_PROMPT = `你是资深的A股市场策略分析师。请根据以下今日（最近24小时）用户关注标的（股票/行业）的核心新闻，生成一份深度的市场日报简报。
请直接返回JSON格式（确保格式正确）：
{
  "summary": "全面总结今日市场主线、资金流向规律及核心标的表现",
  "risks": ["中短期潜在风险或利空因素分析1", "风险2"],
  "suggestions": ["明日或短期内的后市观察", "观察点2"],
  "sentiment": "bullish" // 只能是: bullish, bearish, 或 neutral
}

新闻数据：
{news_json}
`;

// NOTE: 解析 "HH:MM" 格式时间字符串
function parseTime(timeStr: string) {
  const [hours, minutes] = (timeStr || "18:00").split(":");
  return { h: parseInt(hours || "18"), m: parseInt(minutes || "0") };
}

/**
 * 判断当前时间是否在活跃时间段内
 * @param activeHours 格式如 "9:00-22:00"，留空则表示全天
 */
function isInActiveHours(now: Date, activeHours: string): boolean {
  if (!activeHours || !activeHours.trim()) return true;

  const match = activeHours.trim().match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/);
  if (!match) {
    console.warn(`[BriefWorker] brief_active_hours 格式不正确: "${activeHours}"，跳过过滤`);
    return true;
  }

  const startH = parseInt(match[1]);
  const startM = parseInt(match[2]);
  const endH = parseInt(match[3]);
  const endM = parseInt(match[4]);

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const startMin = startH * 60 + startM;
  const endMin = endH * 60 + endM;

  // NOTE: 支持跨午夜时间段，如 "22:00-06:00"
  if (startMin <= endMin) {
    return nowMin >= startMin && nowMin < endMin;
  } else {
    return nowMin >= startMin || nowMin < endMin;
  }
}

/**
 * 为单个用户生成简报
 * 拆分为独立函数，便于队列逐一调用，避免全量并发
 */
async function generateForUser(
  userId: number,
  type: "hourly" | "daily",
  since: Date,
  promptTemplate: string,
  briefModels: any[],
  now: Date,
  systemProxyUrl?: string
) {
  const subs = await prisma.subscription.findMany({ where: { userId } });
  if (subs.length === 0) return;

  const followedStocks = subs.filter(s => s.type === "STOCK").map(s => s.targetId);
  const followedIndustries = subs.filter(s => s.type !== "STOCK").map(s => s.targetId);

  let newsList: any[] = [];
  if (followedStocks.length > 0) {
    for (const stock of followedStocks) {
      const items = await prisma.news.findMany({
        where: { createdAt: { gte: since }, matchedStocks: { contains: `"${stock}"` } },
        select: { title: true, content: true, impact: true, sentimentScore: true, reasoning: true, matchedStocks: true, matchedIndustry: true },
        orderBy: { createdAt: "desc" },
        take: 10
      });
      newsList.push(...items);
    }
  }
  if (followedIndustries.length > 0) {
    for (const ind of followedIndustries) {
      const items = await prisma.news.findMany({
        where: { createdAt: { gte: since }, matchedIndustry: { contains: `"${ind}"` } },
        select: { title: true, content: true, impact: true, sentimentScore: true, reasoning: true, matchedStocks: true, matchedIndustry: true },
        orderBy: { createdAt: "desc" },
        take: 10
      });
      newsList.push(...items);
    }
  }

  const unique = new Map();
  for (const n of newsList) {
    if (!unique.has(n.title)) unique.set(n.title, n);
  }
  const finalNews = Array.from(unique.values()).slice(0, 30);
  if (finalNews.length === 0) return;

  const newsJson = JSON.stringify(finalNews.map(n => ({
    title: n.title,
    content: n.content ? n.content.substring(0, 100) : "",
    impact: n.impact,
    reasoning: n.reasoning,
    stocks: JSON.parse(n.matchedStocks as any || "[]"),
    industries: JSON.parse(n.matchedIndustry as any || "[]")
  })), null, 2);

  const prompt = promptTemplate.replace("{news_json}", newsJson);
  const startIndex = Math.floor(Math.random() * briefModels.length);

  for (let i = 0; i < briefModels.length; i++) {
    const modelConfig = briefModels[(startIndex + i) % briefModels.length];
    if (!modelConfig || !modelConfig.apiKey) continue;

    // NOTE: OpenAI SDK v6 默认使用原生 fetch，不识别 httpAgent。
    // 必须通过自定义 fetch 函数将 agent 注入 node-fetch，代理才会真正生效。
    const currentProxyAgent = (modelConfig.useProxy && systemProxyUrl) ? new HttpsProxyAgent(systemProxyUrl) : undefined;
    const client = new OpenAI({ 
      apiKey: modelConfig.apiKey, 
      baseURL: modelConfig.baseURL || undefined,
      fetch: currentProxyAgent
        ? (url: any, options: any) => (nodeFetch as any)(url, { ...options, agent: currentProxyAgent })
        : (nodeFetch as any)
    } as any);
    try {
      const params: any = {
        model: modelConfig.modelName || "gpt-3.5-turbo",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
      };
      if (modelConfig.jsonMode) params.response_format = { type: "json_object" };

      const completion = await client.chat.completions.create(params);
      const content = completion.choices[0]?.message?.content || "{}";
      const parsed = JSON.parse(content.replace(/```json/gi, '').replace(/```/g, '').trim());

          const uniqueModelName = modelConfig.apiKey ? `${modelConfig.modelName || "gpt-3.5-turbo"}__key_${modelConfig.apiKey.slice(-8)}` : (modelConfig.modelName || "gpt-3.5-turbo");
          
          await prisma.marketBrief.create({
            data: {
              userId, briefType: type,
              stocks: JSON.stringify(followedStocks), industries: JSON.stringify(followedIndustries),
              summary: parsed.summary || "汇总生成失败", risks: JSON.stringify(Array.isArray(parsed.risks) ? parsed.risks : []),
              suggestions: JSON.stringify(Array.isArray(parsed.suggestions) ? parsed.suggestions : []),
              sentiment: parsed.sentiment || "neutral", aiModel: uniqueModelName,
              periodStart: since, periodEnd: now
            }
          });
      // NOTE: 简报写入 DB 后立即通过内部接口通知 Next.js，SSE 推送给对应用户
      await notifyNewBrief(userId);
      break;
    } catch (err) {
      console.error(`[BriefWorker] AI Brief failed for user ${userId} via model ${modelConfig.modelName}`, err);
    }
  }
}

/**
 * 串行处理用户队列，避免全量并发导致 AI 接口过载
 * NOTE: 每个用户处理完后稍作等待，防止请求过于密集
 */
async function processUsersQueue(
  userIds: number[],
  type: "hourly" | "daily",
  since: Date,
  promptTemplate: string,
  briefModels: any[],
  now: Date,
  systemProxyUrl?: string
) {
  console.log(`[BriefWorker] 开始队列处理 ${userIds.length} 个用户的 ${type} 简报...`);
  for (let i = 0; i < userIds.length; i++) {
    const userId = userIds[i];
    try {
      console.log(`[BriefWorker] 处理用户 ${userId} (${i + 1}/${userIds.length})...`);
      await generateForUser(userId, type, since, promptTemplate, briefModels, now, systemProxyUrl);
    } catch (err) {
      console.error(`[BriefWorker] 用户 ${userId} 简报生成异常`, err);
    }
    // NOTE: 每个用户处理间隔 2 秒，给 AI 接口适当的喘息时间
    if (i < userIds.length - 1) {
      await delay(2000);
    }
  }
  console.log(`[BriefWorker] ${type} 队列处理完毕，共 ${userIds.length} 个用户`);
}

async function startBriefWorker() {
  console.log("Starting brief generation worker (with queue & schedule support)...");

  // NOTE: 记录上次触发时间，用于防抖（避免同一触发窗口重复执行）
  let lastHourlyRunTimestamp = 0;
  let lastDailyRunTimestamp = 0;
  let lastHourlyConfig = "";
  let lastDailyConfig = "";

  while (true) {
    try {
      const now = new Date();

      // 读取所有相关配置
      const settings = await prisma.setting.findMany({
        where: {
          id: {
            in: [
              "brief_ai_models_json",
              "brief_ai_hourly_prompt",
              "brief_ai_daily_prompt",
              "brief_hourly_minute",
              "brief_daily_time",
              // NOTE: 新增配置：每几小时生成一次小时简报
              "brief_hourly_interval",
              // NOTE: 新增配置：活跃时间段，格式 "9:00-22:00"
              "brief_active_hours",
              "system_proxy_url",
            ]
          }
        }
      });
      const configMap = settings.reduce((acc: any, s) => { acc[s.id] = s.value; return acc; }, {});

      const hourlyMinute = parseInt(configMap.brief_hourly_minute || "0");
      const dailyTime = parseTime(configMap.brief_daily_time || "18:00");
      // 每几小时触发一次小时简报（默认每1小时）
      const hourlyInterval = Math.max(1, parseInt(configMap.brief_hourly_interval || "1"));
      // 活跃时间段，留空为全天
      const activeHours: string = configMap.brief_active_hours || "";
      const systemProxyUrl = configMap.system_proxy_url || process.env.HTTP_PROXY || process.env.HTTPS_PROXY || 'http://127.0.0.1:10809';

      let briefModels: any[] = [];
      try {
        briefModels = JSON.parse(configMap.brief_ai_models_json || "[]");
      } catch (e) {
        console.error("Failed to parse brief_ai_models_json", e);
      }
      if (briefModels.length === 0) {
        briefModels = [{
          apiKey: process.env.AI_API_KEY || process.env.OPENAI_API_KEY,
          baseURL: process.env.AI_API_BASE_URL,
          modelName: process.env.AI_MODEL_NAME || "gpt-3.5-turbo",
          jsonMode: false
        }];
      }

      // ─── 小时简报触发检测 ────────────────────────────────
      // NOTE: 监控配置变化，若用户修改了生成频率或分钟数，重置防抖机制以便立即生效
      const currentHourlyConfig = `${hourlyInterval}:${hourlyMinute}`;
      if (lastHourlyConfig !== currentHourlyConfig) {
        lastHourlyRunTimestamp = 0;
        lastHourlyConfig = currentHourlyConfig;
      }

      // NOTE: 使用"时间窗口"匹配而非精确分钟匹配，避免 20秒心跳间隔导致错过整点触发
      // 窗口定义：当前分钟在配置分钟的 [0, +2) 范围内均视为命中
      // 防重复：距上次触发必须超过 (hourlyInterval * 60 - 5) 分钟
      // 不再依赖 hourDivisible（小时整除），改由防抖间隔唯一控制触发频率
      const nowMin = now.getMinutes();
      const minuteMatches = nowMin >= hourlyMinute && nowMin < hourlyMinute + 2;
      const enoughTimeSinceLastHourly = (now.getTime() - lastHourlyRunTimestamp) > (hourlyInterval * 60 - 5) * 60 * 1000;
      const inActiveWindow = isInActiveHours(now, activeHours);

      if (minuteMatches && enoughTimeSinceLastHourly && inActiveWindow) {
        console.log(`[BriefWorker] 触发小时简报生成（间隔=${hourlyInterval}h，触发于 ${now.toLocaleTimeString()}）`);
        lastHourlyRunTimestamp = now.getTime();

        const since = new Date(now.getTime() - hourlyInterval * 60 * 60 * 1000);
        const promptTemplate = configMap.brief_ai_hourly_prompt || DEFAULT_HOURLY_PROMPT;
        const users = await prisma.user.findMany({ select: { id: true } });
        const userIds = users.map(u => u.id);

        // NOTE: 异步队列处理，不阻塞主循环心跳
        processUsersQueue(userIds, "hourly", since, promptTemplate, briefModels, now, systemProxyUrl).catch(err => {
          console.error("[BriefWorker] 小时简报队列处理异常", err);
        });
      }

      // ─── 日报触发检测 ────────────────────────────────────
      // 日报不受活跃时间段限制（日报时间由管理员精确设置）
      
      // NOTE: 监控配置变化，若用户修改了日报时间，重置防抖机制以便新时间能正常触发
      const currentDailyConfig = `${dailyTime.h}:${dailyTime.m}`;
      if (lastDailyConfig !== currentDailyConfig) {
        lastDailyRunTimestamp = 0;
        lastDailyConfig = currentDailyConfig;
      }

      // NOTE: 同样使用时间窗口匹配，防重复间隔设为 12 小时，避免一天内触发两次
      const dailyNowMin = now.getMinutes();
      const dailyTimeMatches = now.getHours() === dailyTime.h && dailyNowMin >= dailyTime.m && dailyNowMin < dailyTime.m + 2;
      const enoughTimeSinceLastDaily = (now.getTime() - lastDailyRunTimestamp) > 12 * 60 * 60 * 1000;

      if (dailyTimeMatches && enoughTimeSinceLastDaily) {
        console.log(`[BriefWorker] 触发日报生成（触发于 ${now.toLocaleTimeString()}）`);
        lastDailyRunTimestamp = now.getTime();

        const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const promptTemplate = configMap.brief_ai_daily_prompt || DEFAULT_DAILY_PROMPT;
        const users = await prisma.user.findMany({ select: { id: true } });
        const userIds = users.map(u => u.id);

        // NOTE: 异步队列处理，不阻塞主循环心跳
        processUsersQueue(userIds, "daily", since, promptTemplate, briefModels, now, systemProxyUrl).catch(err => {
          console.error("[BriefWorker] 日报队列处理异常", err);
        });
      }

      // 主循环心跳每 20 秒检查一次
      await delay(20 * 1000);
    } catch (e) {
      console.error("Brief worker global error", e);
      await delay(60 * 1000);
    }
  }
}

startBriefWorker().catch(console.error);
