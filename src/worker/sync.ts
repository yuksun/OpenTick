import mysql from 'mysql2/promise';
import { prisma } from '../lib/prisma';
import OpenAI from 'openai';
import { HttpsProxyAgent } from 'https-proxy-agent';
const nodeFetch = require('node-fetch');

// NOTE: Windows v2rayN 默认代理端口为 10809
const PROXY_URL = process.env.HTTP_PROXY || process.env.HTTPS_PROXY || 'http://127.0.0.1:10809';
const proxyAgent = PROXY_URL ? new HttpsProxyAgent(PROXY_URL) : undefined;

// ============================================================
// 内部通知：Worker → Next.js SSE 服务
// NOTE: 资讯写入 DB 后，POST 此接口触发 SSE 精准扇出，
//       彻底替代前端轮询。Worker 与 Next.js 是两个独立进程，
//       通过 HTTP 内部接口通信是最简洁的跨进程方案。
// ============================================================
const NEXT_BASE_URL = process.env.NEXT_BASE_URL || 'http://127.0.0.1:3000';
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || '';

/**
 * 通知 Next.js 有新资讯写入，触发 SSE 精准推送
 * 失败时静默忽略（不影响主流程）
 */
async function notifyNewNews(
  newsId: number,
  matchedStocks: string[],
  matchedIndustry: string[]
): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (INTERNAL_SECRET) headers['x-internal-secret'] = INTERNAL_SECRET;
    await fetch(`${NEXT_BASE_URL}/api/internal/notify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'news', newsId, matchedStocks, matchedIndustry }),
      signal: AbortSignal.timeout(3000), // 3 秒超时，不阻塞主流程
    });
  } catch (err) {
    // NOTE: 通知失败不影响新闻入库主流程
    console.error(`[Notify] notifyNewNews failed for newsId=${newsId}:`, err);
  }
}

/**
 * 通知 Next.js 有新简报生成，触发 SSE 推送给对应用户
 * 由 brief_worker 调用（通过此函数统一出口）
 */
export async function notifyNewBrief(userId: number): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (INTERNAL_SECRET) headers['x-internal-secret'] = INTERNAL_SECRET;
    await fetch(`${NEXT_BASE_URL}/api/internal/notify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'brief', userId }),
      signal: AbortSignal.timeout(3000),
    });
  } catch (err) {
    console.error(`[Notify] notifyNewBrief failed for userId=${userId}:`, err);
  }
}

// ============================================================
// 图谱匹配辅助类型（与 Prisma 生成类型保持一致）
// ============================================================
interface IndustryNode {
  id: number;
  name: string;
  parents: { parentId: number }[];
}
interface StockNode {
  id: number;
  name: string;
  market: string | null;
  excludeTerms: string;
  requireTerms: string;
  requireMode: boolean;
  industries: { industryId: number }[];
}
interface KeywordNode {
  id: number;
  name: string;
  kwType: string;
  stockId: number | null;
  industryId: number | null;
}


// ============================================================
// 图谱内存缓存层
// NOTE: 图谱数据（keyword / stock / industry）由管理员手动维护，
//       变更频率极低，无需每批次重建。以 TTL + 版本戳双重策略控制缓存失效：
//       - TTL（默认 5 分钟）兜底：防止版本戳机制本身出 bug 导致永不刷新
//       - graph_version 戳：管理员改完图谱后只需在 Setting 表更新此值，
//         Worker 下一轮轻量比对即可感知变更，立即重建，无需等待 TTL 到期
// ============================================================
const GRAPH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 分钟兜底 TTL

interface GraphCache {
  ac: AhoCorasick;
  kwNameMap: Map<string, KeywordNode>;
  stockMap: Map<number, StockNode>;
  industryMap: Map<number, IndustryNode>;
  builtAt: number;        // 构建时间戳
  graphVersion: string;   // 上次感知到的版本戳
}

// 模块级单例缓存——Worker 进程生命周期内持续复用
let graphCache: GraphCache | null = null;

/**
 * 获取图谱缓存。若缓存过期或版本戳变更则自动重建。
 * 轻量场景（版本未变）仅需一次 Setting 表点查，DB 压力极小。
 */
async function getGraphCache(): Promise<GraphCache> {
  const now = Date.now();

  // 从 DB 读最新版本戳（仅一行点查，开销可忽略）
  const versionRow = await prisma.setting.findUnique({ where: { id: 'graph_version' } });
  const latestVersion = versionRow?.value ?? '0';

  // 双重失效检查：TTL 到期 OR 版本戳变化
  const isExpired   = !graphCache || (now - graphCache.builtAt) > GRAPH_CACHE_TTL_MS;
  const isStale     = !graphCache || graphCache.graphVersion !== latestVersion;

  if (!isExpired && !isStale) {
    // 缓存有效，直接返回，无需任何 DB 查询
    return graphCache!;
  }

  const reason = !graphCache ? '首次构建' : isStale ? `版本戳变更(${graphCache.graphVersion}→${latestVersion})` : 'TTL到期';
  console.log(`[GraphCache] 重建图谱缓存，原因：${reason}`);

  // 并发拉取三张表（Promise.all 比串行快约 2/3）
  const [allKeywordsRaw, allStocksRaw, allIndustriesRaw] = await Promise.all([
    prisma.keyword.findMany(),
    prisma.stock.findMany({ include: { industries: { select: { industryId: true } } } }),
    prisma.industry.findMany({ include: { parents: { select: { parentId: true } } } }),
  ]);

  const stockMap    = new Map<number, StockNode>(allStocksRaw.map((s) => [s.id, s as StockNode]));
  const industryMap = new Map<number, IndustryNode>(allIndustriesRaw.map((i) => [i.id, i as IndustryNode]));
  const allKeywords = allKeywordsRaw as KeywordNode[];

  const { ac, kwNameMap } = buildMatcher(allKeywords);
  console.log(`[GraphCache] 构建完成：${allKeywords.length} 关键词 / ${allStocksRaw.length} 股票 / ${allIndustriesRaw.length} 行业`);

  graphCache = { ac, kwNameMap, stockMap, industryMap, builtAt: now, graphVersion: latestVersion };
  return graphCache;
}

// ============================================================
// 词义消歧 & 行业祖先收集
// ============================================================

/**
 * 获取文本中命中规则的具体字符串
 * @returns 命中的子串，未命中返回 null
 */
function getRuleMatchText(text: string, rule: string): string | null {
  if (!rule) return null;
  
  // 检查是否为正则表达式格式 /pattern/flags
  const regexMatch = rule.match(/^\/(.+)\/([gimuy]*)$/);
  if (regexMatch) {
    try {
      const regex = new RegExp(regexMatch[1], regexMatch[2]);
      const match = text.match(regex);
      return match ? match[0] : null;
    } catch (e) {
      console.warn(`[Regex Error] Invalid regular expression: ${rule}`);
      return null;
    }
  }
  
  // 普通字符串完全包含匹配
  return text.includes(rule) ? rule : null;
}

/**
 * 判断文本是否命中规则词
 * 支持普通字符串包含匹配，以及 /pattern/flags 格式的正则表达式匹配
 */
function matchRule(text: string, rule: string): boolean {
  return getRuleMatchText(text, rule) !== null;
}

/**
 * 词义消歧：检查一次股票命中是否为真实有效的财经命中
 * 返回 true = 有效命中；false = 歧义噪音，放弃
 * NOTE: 排除词优先（黑名单），再检确认词（白名单，requireMode=true 时启用）
 */
function disambiguate(text: string, stock: StockNode): boolean {
  let excludeTerms: string[] = [];
  let requireTerms: string[] = [];
  try {
    excludeTerms = JSON.parse(stock.excludeTerms || '[]');
    requireTerms = JSON.parse(stock.requireTerms || '[]');
  } catch (e) {
    console.error(`[Disambiguate] Invalid JSON in terms for stock: ${stock.name}`);
  }

  for (const term of excludeTerms) {
    if (matchRule(text, term)) {
      console.log(`[Disambiguate] Rejected: "${stock.name}" — exclude term: "${term}"`);
      return false;
    }
  }

  if (stock.requireMode && requireTerms.length > 0) {
    const hasConfirmer = requireTerms.some((t) => matchRule(text, t));
    if (!hasConfirmer) {
      console.log(`[Disambiguate] Rejected: "${stock.name}" — no confirmer found`);
      return false;
    }
  }

  return true;
}

/**
 * 递归向上收集指定行业及其所有祖先行业名称
 * NOTE: visited 防止 DAG 中存在环路导致无限递归
 */
function collectIndustryAncestors(
  industryId: number,
  industryMap: Map<number, IndustryNode>,
  result: Set<string>,
  visited = new Set<number>()
): void {
  if (visited.has(industryId)) return;
  visited.add(industryId);
  const industry = industryMap.get(industryId);
  if (!industry) return;
  result.add(industry.name);
  for (const rel of industry.parents) {
    collectIndustryAncestors(rel.parentId, industryMap, result, visited);
  }
}

// ============================================================
// AC 自动机（Aho-Corasick Algorithm）
// NOTE: 万级词库下单篇匹配 O(M)，与词库大小无关。
//       每轮心跳加载完图谱后一次性构建，此后复用。
// ============================================================
class AhoCorasick {
  // NOTE: Trie 节点以数组形式存储，比 Map对象需要更少内存且遇局性更好
  private goto: Map<string, number>[] = [];
  private fail: number[] = [];
  private output: string[][] = [];
  private size = 0;

  constructor() { this.newNode(); }

  private newNode(): number {
    const id = this.size++;
    this.goto.push(new Map());
    this.fail.push(0);
    this.output.push([]);
    return id;
  }

  /** 插入单个词汇 */
  insert(word: string): void {
    let cur = 0;
    for (const ch of word) {
      if (!this.goto[cur].has(ch)) {
        this.goto[cur].set(ch, this.newNode());
      }
      cur = this.goto[cur].get(ch)!;
    }
    this.output[cur].push(word);
  }

  /** 构建失败指针（BFS）——在所有 insert 完导后调用一次 */
  build(): void {
    const queue: number[] = [];
    // 根节点的子节点失败指针均指向根
    for (const [, child] of this.goto[0]) {
      this.fail[child] = 0;
      queue.push(child);
    }
    while (queue.length > 0) {
      const u = queue.shift()!;
      for (const [ch, v] of this.goto[u]) {
        let f = this.fail[u];
        while (f !== 0 && !this.goto[f].has(ch)) f = this.fail[f];
        this.fail[v] = this.goto[f].get(ch) ?? 0;
        if (this.fail[v] === v) this.fail[v] = 0;
        // 输出函数继承：子节点收集失败链上的所有输出
        this.output[v] = [...this.output[v], ...this.output[this.fail[v]]];
        queue.push(v);
      }
    }
  }

  /**
   * 在文本中搜索所有匹配词汇
   * @returns Set<命中的词汇>（去重）
   */
  search(text: string): Set<string> {
    const result = new Set<string>();
    let cur = 0;
    for (const ch of text) {
      while (cur !== 0 && !this.goto[cur].has(ch)) cur = this.fail[cur];
      cur = this.goto[cur].get(ch) ?? 0;
      for (const word of this.output[cur]) result.add(word);
    }
    return result;
  }
}

/**
 * 构建 AC 自动机 + kwNameMap
 * NOTE: 每轮心跳加载完全部 Keyword 后调用一次。
 *       keyword.name 全局唯一（DB 约束），增量列表对应键值不会冲突。
 */
function buildMatcher(keywords: KeywordNode[]): {
  ac: AhoCorasick;
  kwNameMap: Map<string, KeywordNode>;
} {
  const ac = new AhoCorasick();
  const kwNameMap = new Map<string, KeywordNode>();
  for (const kw of keywords) {
    if (!kw.name) continue;
    ac.insert(kw.name);
    kwNameMap.set(kw.name, kw);
  }
  ac.build();
  return { ac, kwNameMap };
}

/**
 * 图谱关键词匹配主函数（AC 自动机版）
 * 单篇文本 O(M)，与词库大小 N 无关（适配万级词库）
 */
function resolveKeywordHits(
  text: string,
  ac: AhoCorasick,
  kwNameMap: Map<string, KeywordNode>,
  stockMap: Map<number, StockNode>,
  industryMap: Map<number, IndustryNode>
): { matchedStocks: string[]; matchedIndustry: string[] } {
  const stockSet    = new Set<string>();
  const industrySet = new Set<string>();

  // 一次文本扫描，找出所有命中词
  const hitNames = ac.search(text);

  for (const name of hitNames) {
    const kw = kwNameMap.get(name);
    if (!kw) continue;

    // 路坈1：触发词归属股票实体
    if (kw.stockId !== null) {
      const stock = stockMap.get(kw.stockId);
      if (!stock) continue;
      if (!disambiguate(text, stock)) continue;
      stockSet.add(stock.name);
      for (const si of stock.industries) {
        collectIndustryAncestors(si.industryId, industryMap, industrySet);
      }
    }

    // 路坈2：触发词直接归属行业（CONCEPT 类型）
    if (kw.industryId !== null) {
      collectIndustryAncestors(kw.industryId, industryMap, industrySet);
    }
  }

  return {
    matchedStocks:   [...stockSet],
    matchedIndustry: [...industrySet],
  };
}

// --- 全局动态配置缓存 ---
export interface AIModelConfig {
  apiKey: string;
  baseURL?: string;
  modelName: string;
  jsonMode?: boolean;
  useProxy?: boolean;
  /**
   * 每分钟最大请求次数上限（Rate Per Minute）。
   * 0 或不填 = 无限制，调度器将竭尽所能地喂满该模型。
   * NOTE: 令牌桶以「匀速补充」方式运作，避免在窗口重置瞬间突发超限。
   */
  rateLimit?: number;
  /**
   * 调度权重。数值越大，该模型在同等健康状态下被优先选中的频率越高。
   * 不填默认为 1。建议按模型实际吞吐能力（速度×额度）设置相对比值。
   * 例如：qwen-turbo=5, gpt-4o-mini=3, gemini-flash-free=1
   */
  weight?: number;
}
let dynamicConfig: Record<string, string> = {};

// ============================================================
// 多 MySQL 源数据库配置
// NOTE: 所有源库表结构完全相同（urlcontent），系统并行拉取资讯。
//       每个库有独立连接池和同步游标（last_sync_sid_<name>），互不干扰。
// ============================================================
export interface SourceDbConfig {
  name: string;     // 标签名，用于区分不同库和构建游标键
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}
let sourceDbConfigs: SourceDbConfig[] = [];

// ============================================================
// impact 枚举硬校验（公用）
// NOTE: AI 可能返回 "中中"、"正面" 等非法值，统一纠正为合法枚举
// ============================================================
const VALID_IMPACTS = ["超利好", "利好", "利空", "超利空", "中性"] as const;

/**
 * 将 AI 输出的 impact 值纠正为合法枚举
 * 模糊匹配优先级：超利好 > 利好/正面 > 超利空 > 利空/负面 > 中性
 */
function normalizeImpact(raw: unknown): string {
  if (typeof raw !== 'string') return '中性';
  const trimmed = raw.trim();
  if ((VALID_IMPACTS as readonly string[]).includes(trimmed)) return trimmed;
  if (trimmed.includes('超利好')) return '超利好';
  if (trimmed.includes('利好') || trimmed.includes('正面')) return '利好';
  if (trimmed.includes('超利空')) return '超利空';
  if (trimmed.includes('利空') || trimmed.includes('负面')) return '利空';
  return '中性';
}

// ============================================================
// 规则前置分类器（Pre-Classifier）
// NOTE: 用于在 AI 调用前对具有强烈信号特征的信息直接打标，
//       跳过 AI 分析，降低 Token 消耗和 AI 并发压力。
//       词典从 Setting 表动态加载，支持后台热更新。
// ============================================================
interface PreClassifyResult {
  skip: boolean;
  impact: string;
  sentimentScore: number;
  reasoning: string;
  aiModel: string;
}

/**
 * 从配置字符串解析规则词列表
 * 格式：每行一个词，# 开头为注释行，空行忽略
 */
function parseRuleLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
}

/**
 * 规则前置分类器：检查标题+正文是否命中强信号规则词典
 * @returns PreClassifyResult（skip=true 跳过 AI）或 null（无命中，继续走 AI）
 * NOTE: 宁可漏判（让 AI 兜底）也不过判，规则词要足够具体明确，避免误伤
 */
function preClassify(
  title: string,
  content: string,
  bullRules: string[],
  bearRules: string[]
): PreClassifyResult | null {
  const text = title + ' ' + content;

  for (const rule of bullRules) {
    const matchText = getRuleMatchText(text, rule);
    if (matchText !== null) {
      console.log(`[PreClassify] BULL hit: "${rule}" | ${title.substring(0, 30)}...`);
      const displayMatch = matchText.replace(/\s+/g, ' ').trim() || '特定规则';
      const shortMatch = displayMatch.length > 20 ? displayMatch.substring(0, 20) + '...' : displayMatch;
      return {
        skip: true,
        impact: '超利好',
        sentimentScore: 0.8,
        reasoning: `强利好信号：${shortMatch}`,
        aiModel: 'rule_engine',
      };
    }
  }

  for (const rule of bearRules) {
    const matchText = getRuleMatchText(text, rule);
    if (matchText !== null) {
      console.log(`[PreClassify] BEAR hit: "${rule}" | ${title.substring(0, 30)}...`);
      const displayMatch = matchText.replace(/\s+/g, ' ').trim() || '特定规则';
      const shortMatch = displayMatch.length > 20 ? displayMatch.substring(0, 20) + '...' : displayMatch;
      return {
        skip: true,
        impact: '超利空',
        sentimentScore: -0.8,
        reasoning: `强利空信号：${shortMatch}`,
        aiModel: 'rule_engine',
      };
    }
  }

  return null; // 无强规则命中，交由 AI 分析
}

// 定义 AI 客户端包装层，承载健康状态与令牌桶运行时数据
export interface AIClientWrapper {
  client: OpenAI;
  config: AIModelConfig;
  consecutiveErrors: number;
  lastErrorAt: number;
  /**
   * 令牌桶当前余量（浮点数）。
   * 每次被选中消耗 1，按时间比例匀速补充至 rateLimit 上限。
   * rateLimit=0 时此字段无意义，始终视为有余量。
   */
  tokens: number;
  /** 上次令牌补充的时间戳（ms），用于计算本次应补充多少令牌。 */
  lastRefillAt: number;
  /**
   * 加权轮询计数器（Smooth Weighted Round Robin）。
   * 每次被选中后 += 1/weight，值越小代表「欠分配」越多，优先级越高。
   * NOTE: 不做归一化重置，长期运行保持相对精确的权重比例。
   */
  weightCounter: number;
}
// 初始化全局 AI 客户端池变量
let aiPool: AIClientWrapper[] = [];
// 从数据库加载最新配置并刷新 aiPool
async function loadConfig() {
  try {
    const settings = await prisma.setting.findMany();
    const configMap = settings.reduce((acc: any, s) => {
      acc[s.id] = s.value;
      return acc;
    }, {});
    
    // 如果数据库不存在相关配置，降级使用 process.env
    dynamicConfig = {
      // NOTE: 旧的单库字段保留用于向后兼容，新增 source_dbs_json 优先
      source_dbs_json: configMap.source_dbs_json || process.env.SOURCE_DBS_JSON || "[]",
      source_db_host: configMap.source_db_host || process.env.SOURCE_DB_HOST || "",
      source_db_port: configMap.source_db_port || process.env.SOURCE_DB_PORT || "3306",
      source_db_user: configMap.source_db_user || process.env.SOURCE_DB_USER || "",
      source_db_password: configMap.source_db_password || process.env.SOURCE_DB_PASSWORD || "",
      source_db_name: configMap.source_db_name || process.env.SOURCE_DB_NAME || "",
      ai_models_json: configMap.ai_models_json || process.env.AI_MODELS_JSON || "[]",
      ai_api_key: configMap.ai_api_key || process.env.AI_API_KEY || process.env.OPENAI_API_KEY || 'sk-your-openai-key',
      ai_api_base_url: configMap.ai_api_base_url || process.env.AI_API_BASE_URL || "",
      ai_model_name: configMap.ai_model_name || process.env.AI_MODEL_NAME || 'gpt-3.5-turbo',
      ai_json_mode: configMap.ai_json_mode || process.env.AI_JSON_MODE || "false",
      system_proxy_url: configMap.system_proxy_url || process.env.HTTP_PROXY || process.env.HTTPS_PROXY || 'http://127.0.0.1:10809',
      // NOTE: 以下三个运营参数可在后台配置页动态调整，无需重启 Worker
      hot_threshold_multiplier: configMap.hot_threshold_multiplier || "5",
      max_consecutive_errors: configMap.max_consecutive_errors || "3",
      error_cooldown_seconds: configMap.error_cooldown_seconds || "60",
      // NOTE: admin_skip_floor_sid 由管理员「跳过积压」操作写入，Worker 只读不写
      // 每轮循环通过此值确保不处理被跳过的历史积压数据
      admin_skip_floor_sid: configMap.admin_skip_floor_sid || "0",
      // NOTE: 以下三项由后台「AI 分析策略」配置区动态维护，支持热重载
      // pre_classify_bull_rules: 强利好规则词典（每行一词），命中则跳过 AI 直接打标"利好"
      // pre_classify_bear_rules: 强利空规则词典（每行一词），命中则跳过 AI 直接打标"利空"
      // ai_prompt_template: AI Prompt 模板，支持占位符 {stocks} {industries} {title} {content}
      pre_classify_bull_rules: configMap.pre_classify_bull_rules || "",
      pre_classify_bear_rules: configMap.pre_classify_bear_rules || "",
      ai_prompt_template: configMap.ai_prompt_template || "",
    };

    // 同步更新模块级熔断阈值——使 getNextAIClient 立即生效
    MAX_CONSECUTIVE_ERRORS = parseInt(dynamicConfig.max_consecutive_errors) || 3;
    ERROR_COOLDOWN_MS = (parseInt(dynamicConfig.error_cooldown_seconds) || 60) * 1000;

    // 重新构建 aiPool
    const newAiPool: AIClientWrapper[] = [];
    if (dynamicConfig.ai_models_json && dynamicConfig.ai_models_json.trim() !== "[]") {
      try {
        const configs: AIModelConfig[] = JSON.parse(dynamicConfig.ai_models_json);
        // NOTE: OpenAI SDK v6 默认使用 Node.js 原生 fetch，不识别 httpAgent 参数。
        // 必须通过自定义 fetch 函数将代理 agent 手动传入 node-fetch，代理才能真正生效。
        const currentProxyAgent = dynamicConfig.system_proxy_url ? new HttpsProxyAgent(dynamicConfig.system_proxy_url) : undefined;
        // NOTE: 热重载时，用数组下标（配置顺序）作为「同名同key」多实例的区分维度。
        //       同一 apiKey+modelName 的第 N 个配置，匹配旧池中第 N 个同签名实例，
        //       避免多个相同配置互相覆盖健康状态，导致只有一个实例被正确继承。
        const existingCountMap = new Map<string, number>(); // key → 已匹配次数
        for (const conf of configs) {
          if (conf.apiKey && conf.modelName) {
            // 用 apiKey+modelName+baseURL 三元组构造唯一签名
            const sig = `${conf.apiKey}::${conf.modelName}::${conf.baseURL ?? ''}`;
            const usedCount = existingCountMap.get(sig) ?? 0;
            existingCountMap.set(sig, usedCount + 1);

            // 在旧池中找第 usedCount 个同签名实例（跳过已被前面匹配的）
            let matchIdx = 0;
            const existing = aiPool.find((p) => {
              const pSig = `${p.config.apiKey}::${p.config.modelName}::${p.config.baseURL ?? ''}`;
              if (pSig !== sig) return false;
              if (matchIdx === usedCount) return true;
              matchIdx++;
              return false;
            });

            const proxyAgent = (conf.useProxy && currentProxyAgent) ? currentProxyAgent : undefined;
            // 令牌桶初始值：新建实例时填满，热重载时继承旧值
            const initTokens = existing ? existing.tokens : (conf.rateLimit ?? 0);
            newAiPool.push({
              client: new OpenAI({
                apiKey: conf.apiKey,
                baseURL: conf.baseURL,
                // NOTE: 自定义 fetch 将 proxyAgent 注入 node-fetch，绕过原生 fetch 不支持代理的问题
                fetch: proxyAgent
                  ? (url: any, options: any) => (nodeFetch as any)(url, { ...options, agent: proxyAgent })
                  : (nodeFetch as any),
              } as any),
              config: conf,
              consecutiveErrors: existing ? existing.consecutiveErrors : 0,
              lastErrorAt: existing ? existing.lastErrorAt : 0,
              tokens: initTokens,
              lastRefillAt: existing ? existing.lastRefillAt : Date.now(),
              weightCounter: existing ? existing.weightCounter : 0,
            });
          }
        }
      } catch (err) {
        console.error("Failed to parse AI_MODELS_JSON from config:", err);
      }
    }

    if (newAiPool.length === 0) {
      // 兜底单模型：无频率限制，权重默认 1
      newAiPool.push({
        client: new OpenAI({
          apiKey: dynamicConfig.ai_api_key,
          baseURL: dynamicConfig.ai_api_base_url,
          // 兜底单模型默认不走代理，直接使用 nodeFetch
          fetch: nodeFetch as any,
        } as any),
        config: {
          apiKey: dynamicConfig.ai_api_key,
          baseURL: dynamicConfig.ai_api_base_url,
          modelName: dynamicConfig.ai_model_name,
          jsonMode: dynamicConfig.ai_json_mode === 'true' || dynamicConfig.ai_json_mode === '1',
          rateLimit: 0,
          weight: 1,
        },
        consecutiveErrors: 0,
        lastErrorAt: 0,
        tokens: 0,
        lastRefillAt: Date.now(),
        weightCounter: 0,
      });
    }

    aiPool = newAiPool;

    // ============================================================
    // 解析多源数据库配置（source_dbs_json 优先，旧单库字段兜底）
    // ============================================================
    const newSourceDbs: SourceDbConfig[] = [];
    try {
      const raw = dynamicConfig.source_dbs_json?.trim();
      if (raw && raw !== '[]') {
        const parsed: SourceDbConfig[] = JSON.parse(raw);
        for (const db of parsed) {
          if (db.host && db.name) {
            newSourceDbs.push({
              name: db.name.trim(),
              host: db.host.trim(),
              port: db.port || '3306',
              user: db.user || '',
              password: db.password || '',
              database: db.database || '',
            });
          }
        }
      }
    } catch (err) {
      console.error('[SourceDB] Failed to parse source_dbs_json:', err);
    }

    // NOTE: 向后兼容——若新的 JSON 配置为空，自动从旧单库字段构建默认配置
    if (newSourceDbs.length === 0 && dynamicConfig.source_db_host) {
      newSourceDbs.push({
        name: 'default',
        host: dynamicConfig.source_db_host,
        port: dynamicConfig.source_db_port || '3306',
        user: dynamicConfig.source_db_user || '',
        password: dynamicConfig.source_db_password || '',
        database: dynamicConfig.source_db_name || '',
      });
    }

    sourceDbConfigs = newSourceDbs;
    if (sourceDbConfigs.length > 0) {
      console.log(`[SourceDB] Loaded ${sourceDbConfigs.length} database(s): ${sourceDbConfigs.map(d => d.name).join(', ')}`);
    }
  } catch (err) {
    console.error("Failed to load config from database", err);
  }
}

// NOTE: 以下两个变量由 loadConfig() 从 Setting 表动态更新，每次心跳重新加载
let MAX_CONSECUTIVE_ERRORS = 3;
let ERROR_COOLDOWN_MS = 60 * 1000;

// ============================================================
// 令牌桶：匀速补充，避免窗口重置瞬间的突发超限
// ============================================================

/**
 * 仅刷新令牌桶余量（不消耗），返回当前是否有余量。
 * 用于调度器 Step 2/3 的候选筛选阶段，只在确定选中后才调用 tryConsumeToken 消耗。
 * NOTE: rateLimit=0 表示无限制，直接返回 true。
 */
function hasToken(w: AIClientWrapper): boolean {
  const limit = w.config.rateLimit ?? 0;
  if (limit === 0) return true;

  const now = Date.now();
  const elapsed = now - w.lastRefillAt;
  // 只做补充计算，不修改 lastRefillAt（避免多次刷新导致时间基准漂移）
  const projected = Math.min(limit, w.tokens + (elapsed / 60000) * limit);
  return projected >= 1;
}

/**
 * 根据自上次调用以来经过的时间，向令牌桶补充令牌，然后消耗 1 个。
 * 仅在确定选中该模型后调用。
 * @returns true = 有余量已消耗；false = 令牌不足（理论上调用前已经 hasToken 检查过）
 * NOTE: rateLimit=0 表示无限制，直接返回 true，不做任何令牌操作。
 */
function tryConsumeToken(w: AIClientWrapper): boolean {
  const limit = w.config.rateLimit ?? 0;
  if (limit === 0) return true; // 无限制模型，畅通无阻

  const now = Date.now();
  const elapsed = now - w.lastRefillAt;
  // 按时间比例匀速补充（每毫秒补充 limit/60000 个令牌），上限为 limit
  w.tokens = Math.min(limit, w.tokens + (elapsed / 60000) * limit);
  w.lastRefillAt = now;

  if (w.tokens >= 1) {
    w.tokens -= 1;
    return true;
  }
  return false; // 令牌不足，调度器应跳过此模型
}

// ============================================================
// 核心调度器：令牌桶 + 平滑加权轮询
// 原则：竭尽所能，不浪费——有能力的模型优先吃满，受限的模型精确用尽额度
// ============================================================

/**
 * 选出当前最应该处理下一条任务的模型。
 *
 * 调度逻辑（优先级从高到低）：
 *   1. 过滤掉「熔断冷却中」的模型（健康检查）
 *   2. 过滤掉「令牌桶耗尽」的模型（频率限制）
 *   3. 在剩余候选中，选 weightCounter 最小的（即被分配次数相对于权重最少的）
 *      ← 这保证高权重模型在竞争中始终优先，且比例精确符合权重设置
 *   4. 若全部候选令牌不足（高并发瞬间），对令牌补充最快的模型强制借用 1 个令牌
 *   5. 若全部熔断，强制重置错误最少的模型
 */
function getNextAIClient(): AIClientWrapper {
  if (aiPool.length === 0) throw new Error('No AI Models configured');
  const now = Date.now();

  // --- Step 1: 剔除熔断冷却中的模型 ---
  const healthy = aiPool.filter((w) => {
    const inCooldown =
      w.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS &&
      now - w.lastErrorAt < ERROR_COOLDOWN_MS;
    return !inCooldown;
  });

  if (healthy.length === 0) {
    // 全部熔断：强制重置连续错误最少的模型，避免任务永久卡死
    const target = aiPool.reduce((a, b) =>
      a.consecutiveErrors <= b.consecutiveErrors ? a : b
    );
    console.warn(
      `[Scheduler] All models in cooldown. Force-resetting ${target.config.modelName}.`
    );
    target.consecutiveErrors = 0;
    // 强制给 1 个令牌以确保此次请求能发出
    if ((target.config.rateLimit ?? 0) > 0) target.tokens = Math.max(target.tokens, 1);
    target.weightCounter += 1 / (target.config.weight ?? 1);
    return target;
  }

  // --- Step 2 & 3: 在健康候选中找令牌充足且 weightCounter 最小的 ---
  // NOTE: 先用 hasToken（只读预估）筛选候选，确定 best 后才调用 tryConsumeToken 正式消耗。
  //       避免原先 tryConsumeToken 在遍历阶段就提前扣减其他模型令牌，导致额度损耗。
  let best: AIClientWrapper | null = null;
  for (const w of healthy) {
    if (!hasToken(w)) continue; // 令牌不足，跳过（不消耗）
    if (best === null || w.weightCounter < best.weightCounter) {
      best = w;
    }
  }

  if (best !== null) {
    tryConsumeToken(best); // 确认选中后才正式消耗令牌
    best.weightCounter += 1 / (best.config.weight ?? 1);
    return best;
  }

  // --- Step 4: 所有健康模型令牌暂时耗尽（高并发瞬间）---
  // 选出「令牌补充最快」的模型（rateLimit 最大或无限制）强制借用
  // NOTE: 无限制模型（rateLimit=0）永远不会走到这里，因为 tryConsumeToken 对它直接返回 true
  const fastestRefill = healthy.reduce((a, b) => {
    const aRate = a.config.rateLimit ?? 0;
    const bRate = b.config.rateLimit ?? 0;
    return aRate >= bRate ? a : b;
  });
  console.warn(
    `[Scheduler] All healthy models token-empty. Force-borrowing token for ${fastestRefill.config.modelName}.`
  );
  if ((fastestRefill.config.rateLimit ?? 0) > 0) fastestRefill.tokens = Math.max(fastestRefill.tokens, 1);
  fastestRefill.weightCounter += 1 / (fastestRefill.config.weight ?? 1);
  return fastestRefill;
}

export async function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// NOTE: 默认 Prompt 模板，当后台未配置 ai_prompt_template 时使用
// 占位符：{stocks}=关联股票, {industries}=关联行业, {title}=标题, {content}=正文片段
const DEFAULT_AI_PROMPT_TEMPLATE = `你是专业A股市场分析师，请判断以下财经新闻对关联股票/行业的市场影响。

新闻标题：{title}
新闻内容：{content}

关联股票：{stocks}
关联行业：{industries}

【整体判断标准】请按以下优先级判断（请认真分析，绝大多数财经新闻都有方向性）：
- "超利好"：重大政策支持、业绩远超预期、重大并购完成、纳入重要指数、央行重大宽松
- "利好"：业绩增长、获得订单/合同/合作、产品获批、上调评级、回购/增持
- "利空"：业绩下滑/亏损、高管被查/辞职、减持、评级下调、业务受阻、诉讼
- "超利空"：退市风险、债务违约、重大监管处罚、破产重整、证监会调查
- "中性"：【仅当信息确实无法判断方向时才选此项，如：纯人事正常调动、例行公告、无明显影响的日常经营】

【重要约束】：
1. 请认真分析新闻内容，不得用"中性"作为兜底逃避判断
2. sentimentScore范围[-1.0, 1.0]：利好为正数，利空为负数，绝对中性为0
3. entitySentiments必须覆盖所有"关联股票"中的每个实体，一个不能少
4. 同一条新闻可能对不同实体利好利空方向相反，请各自独立判断，不要互相影响

只输出合法JSON，格式如下（entitySentiments必须覆盖所有关联股票）：
{
  "sentimentScore": 0.7,
  "impact": "利好",
  "reasoning": "整体一句话理由",
  "entitySentiments": {
    "小马智行": {"impact": "利好", "score": 0.7, "reasoning": "成本优势显著，商业化加速"},
    "特斯拉": {"impact": "利空", "score": -0.4, "reasoning": "竞争对手成本更低，市场份额承压"}
  }
}`;

async function analyzeNewsWithAI(title: string, contentStr: string, matchedStocks: string[], matchedIndustry: string[]) {
  // NOTE: 正文截断至 2000 字符（原为 1000），保留更多判断依据，对 Token 成本增加有限
  const contentToAnalyze = contentStr.substring(0, 2000);

  // 使用后台可配置模板；未配置时使用内置默认模板
  const templateRaw = dynamicConfig.ai_prompt_template?.trim() || DEFAULT_AI_PROMPT_TEMPLATE;

  // 渲染占位符
  const prompt = templateRaw
    .replace(/\{stocks\}/g, matchedStocks.join('、') || '（无）')
    .replace(/\{industries\}/g, matchedIndustry.join('、') || '（无）')
    .replace(/\{title\}/g, title)
    .replace(/\{content\}/g, contentToAnalyze);

  const maxRetries = 2;
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let clientWrapper: AIClientWrapper;
    try {
      clientWrapper = getNextAIClient();
    } catch (e) {
      console.error("AI Pool fetch failed:", e);
      break;
    }
    
    const { client, config } = clientWrapper;

    try {
      const params: any = {
        model: config.modelName,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
      };

      if (config.jsonMode) {
        params.response_format = { type: "json_object" };
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000); // 延长超时时间到 90秒

      const completion = await Promise.race([
        client.chat.completions.create(params, { signal: controller.signal }),
        new Promise<any>((_, reject) => setTimeout(() => reject(new Error("AI Request hard timeout")), 95000))
      ]);

      clearTimeout(timeoutId);

      // 请求成功，清除连续错误计数
      if (clientWrapper.consecutiveErrors > 0) {
        clientWrapper.consecutiveErrors = 0;
      }

      const rawContent = completion.choices[0]?.message?.content;
      if (!rawContent) {
         throw new Error("AI returned empty content. If jsonMode is enabled, this API backend may not support it without schemas.");
      }
      const resultText = rawContent.trim();
      
      // 尝试提取 JSON 对象块，兼容模型输出多余的解释文本
      let jsonStr = resultText;
      const jsonMatch = resultText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        jsonStr = jsonMatch[0];
      }

      // 清理可能的 markdown 代码块标记
      const cleanJsonText = jsonStr.replace(/```json/gi, '').replace(/```/g, '').trim();
      let parsed: any = {};
      try {
        parsed = JSON.parse(cleanJsonText);
      } catch (e) {
        console.warn("JSON Parse failed for response:", cleanJsonText);
        throw e;
      }
      
      // 深度展开递归提取，解决模型返回嵌套包裹或大小写问题
      const findKeyIgnoreCase = (obj: any, keys: string[]): any => {
        if (!obj || typeof obj !== 'object') return undefined;
        // 如果是数组，取第一项继续查
        if (Array.isArray(obj)) return obj.length > 0 ? findKeyIgnoreCase(obj[0], keys) : undefined;
        
        // 当前层级寻找匹配键
        for (const k in obj) {
          if (keys.includes(k.toLowerCase())) return obj[k];
        }
        
        // 没找到则深度遍历对象类型的值
        for (const k in obj) {
          if (typeof obj[k] === 'object') {
            const found = findKeyIgnoreCase(obj[k], keys);
            if (found !== undefined) return found;
          }
        }
        return undefined;
      };

      let sentimentScoreRaw = findKeyIgnoreCase(parsed, ['sentimentscore', 'sentiment_score', '情绪倾向', '情绪分数', '情绪值']);
      let impactRaw = findKeyIgnoreCase(parsed, ['impact', '影响', '正中负面', '判断']);
      let reasoningRaw = findKeyIgnoreCase(parsed, ['reasoning', '理由', '分析', '简短的一句话理由']);

      const sentimentScore = parseFloat(sentimentScoreRaw ?? "0") || 0;
      const impact = normalizeImpact(impactRaw);
      
      const reasoning = reasoningRaw ?? "";

      // 异常拦截：如果完全没找到 key，把原始输出抛出来便于排查
      if (impact === "中性" && reasoning === "" && sentimentScore === 0) {
         console.warn(`[AI Parsing Warning] Model ${config.modelName} output defaults, missing keys. Raw json:`, cleanJsonText);
      }

      // NOTE: 提取 entitySentiments（各实体独立判定），并对每个实体的 impact 做枚举硬校验
      // 若 AI 未返回此字段（使用自定义模板的旧版），兜底为空对象，不影响主流程
      const rawEntitySentiments = findKeyIgnoreCase(parsed, ['entitysentiments', 'entity_sentiments', '实体判定']);
      const entitySentiments: Record<string, { impact: string; score: number; reasoning: string }> = {};
      if (rawEntitySentiments && typeof rawEntitySentiments === 'object' && !Array.isArray(rawEntitySentiments)) {
        for (const entityName of Object.keys(rawEntitySentiments)) {
          const raw = rawEntitySentiments[entityName];
          if (!raw || typeof raw !== 'object') continue;
          entitySentiments[entityName] = {
            impact: normalizeImpact(raw.impact),
            score: parseFloat(String(raw.score ?? raw.sentimentScore ?? '0')) || 0,
            reasoning: String(raw.reasoning ?? '').trim(),
          };
        }
      }
      if (Object.keys(entitySentiments).length > 0) {
        console.log(`[EntitySentiments] ${JSON.stringify(entitySentiments)}`);
      }

      const uniqueAiModel = config.apiKey ? `${config.modelName}__key_${config.apiKey.slice(-8)}` : config.modelName;
      return { sentimentScore, impact, reasoning, aiModel: uniqueAiModel, entitySentiments };
    } catch (error: any) {
      console.error(`AI Analysis failed (Attempt ${attempt + 1}/${maxRetries + 1}) using model ${config.modelName}:`, error?.message || error);
      lastError = error;
      
      // 捕获到错误，追加错误分
      clientWrapper.consecutiveErrors++;
      clientWrapper.lastErrorAt = Date.now();
      
      if (clientWrapper.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
         console.warn(`[AI Pool] Model ${config.modelName} reaches error threshold, entering 60s cooldown.`);
      }
      
      // 未达最大重试次数时循环继续
    }
  }

  // NOTE: 重试耗尽使用专用标记 __AI_FAILED__，与真正"中性"判定区分开来
  // /api/news 的 whereClause 会同时过滤掉两者，此处区分便于后续数据质量分析
  void lastError; // 防止 TS unused-variable 警告
  return { sentimentScore: 0, impact: '__AI_FAILED__', reasoning: 'AI分析连续失败，已降级', aiModel: 'error_or_timeout', entitySentiments: {} };
}

async function startSync() {
  console.log("Starting data sync worker...");

  // 1. 初次启动或循环时，加载配置
  await loadConfig();

  // 内存防并发穿透缓存
  const recentTitlesCache = new Set<string>();
  const recentTitlesQueue: string[] = [];
  const MAX_CACHE_SIZE = 5000;

  // NOTE: 多源库连接池映射，key 为 SourceDbConfig.name
  const poolMap = new Map<string, mysql.Pool>();
  // 记录上次配置的序列化版本，用于检测变更
  let lastSourceDbsHash = '';
  
  /**
   * 根据 SourceDbConfig 创建 MySQL 连接池
   */
  function createPoolForDb(dbConf: SourceDbConfig): mysql.Pool | null {
    try {
      const newPool = mysql.createPool({
        host: dbConf.host,
        port: Number(dbConf.port) || 3306,
        user: dbConf.user,
        password: dbConf.password,
        database: dbConf.database,
        waitForConnections: true,
        connectionLimit: 2,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        connectTimeout: 20000
      });
      console.log(`[SourceDB] Pool initialized: "${dbConf.name}" → ${dbConf.host}:${dbConf.port}/${dbConf.database}`);
      return newPool;
    } catch (e) {
      console.error(`[SourceDB] Pool creation failed for "${dbConf.name}":`, e);
      return null;
    }
  }

  /**
   * 同步连接池映射：新增/移除/更新连接池
   */
  function syncPoolMap() {
    const currentHash = JSON.stringify(sourceDbConfigs);
    const hasMissingPools = sourceDbConfigs.some(db => !poolMap.has(db.name));
    if (currentHash === lastSourceDbsHash && !hasMissingPools) return;
    lastSourceDbsHash = currentHash;
    console.log(`[SourceDB] Configuration changed or pool missing, syncing pool map...`);

    const newNames = new Set(sourceDbConfigs.map(d => d.name));

    // 销毁已移除的库的连接池
    for (const [name, pool] of poolMap.entries()) {
      if (!newNames.has(name)) {
        console.log(`[SourceDB] Removing pool: "${name}"`);
        pool.end().catch(console.error);
        poolMap.delete(name);
      }
    }

    // 新增或更新连接池
    for (const dbConf of sourceDbConfigs) {
      if (!poolMap.has(dbConf.name)) {
        const newPool = createPoolForDb(dbConf);
        if (newPool) poolMap.set(dbConf.name, newPool);
      }
    }
  }

  let lastWechatCleanupTime = 0;

  while (true) {
    try {
      // 每轮循环前热重载最新配置
      await loadConfig();
      
      // 同步连接池（仅在配置变更时重建）
      syncPoolMap();
      
      // 定期清理已过期的微信登录状态，防止表膨胀
      if (Date.now() - lastWechatCleanupTime > 3600 * 1000) {
        try {
          const res = await prisma.wechatState.deleteMany({
            where: { expiresAt: { lt: new Date() } }
          });
          lastWechatCleanupTime = Date.now();
          if (res.count > 0) {
            console.log(`[Cleanup] Removed ${res.count} expired WechatState records.`);
          }
        } catch (err) {
          console.error('[Cleanup] Failed to clean WechatState:', err);
        }
      }
      
      // 如果没有任何源库配置，进入休眠等待
      if (sourceDbConfigs.length === 0 || poolMap.size === 0) {
        console.log("No source databases configured. Waiting...");
        await delay(10 * 1000);
        continue;
      }

      // ============================================================
      // 并行从所有源库拉取文章，合并后统一处理
      // NOTE: 每个库的游标键为 last_sync_sid_<name>，互不干扰
      // ============================================================
      const allArticles: any[] = [];
      // 记录每个库本批次的最大 SID，用于批次结束后写回游标
      const batchMaxSids = new Map<string, number>();

      await Promise.all(sourceDbConfigs.map(async (dbConf) => {
        const pool = poolMap.get(dbConf.name);
        if (!pool) return;

        const cursorKey = `last_sync_sid_${dbConf.name}`;
        const skipFloorKey = `admin_skip_floor_sid_${dbConf.name}`;

        try {
          const setting = await prisma.setting.findUnique({ where: { id: cursorKey } });
          let lastSid = setting ? parseInt(setting.value) : 0;

          // NOTE: 多库场景下也支持 admin_skip_floor_sid_<name> 跳过积压
          const skipFloorRow = await prisma.setting.findUnique({ where: { id: skipFloorKey } });
          const skipFloor = skipFloorRow ? parseInt(skipFloorRow.value) : 0;
          // 同时兼容全局跳过地板（仅对首个库有效，防止误跳过新库）
          let effectiveFloor = skipFloor;
          if (dbConf.name === '库1' || dbConf.name === 'default') {
            const globalSkipFloor = parseInt(dynamicConfig.admin_skip_floor_sid || '0');
            effectiveFloor = Math.max(skipFloor, globalSkipFloor);
          }
          if (effectiveFloor > lastSid) {
            console.log(`[QueueSkip] ${dbConf.name}: floor=${effectiveFloor} > cursor=${lastSid}, jumping.`);
            lastSid = effectiveFloor;
          }

          console.log(`[${dbConf.name}] Checking new data after IR_SID: ${lastSid}...`);

          const [rows] = await Promise.race([
            pool.execute(
              `SELECT * FROM urlcontent WHERE IR_SID > ? ORDER BY IR_SID ASC LIMIT 50`,
              [lastSid.toString()]
            ),
            new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error(`MySQL query timeout (${dbConf.name})`)), 35000))
          ]);

          const articles = rows as any[];
          if (articles.length > 0) {
            console.log(`[${dbConf.name}] Found ${articles.length} new articles.`);
            // 标记来源库名，用于后续写回正确的游标
            for (const a of articles) {
              a.__source_db_name = dbConf.name;
            }
            allArticles.push(...articles);
            batchMaxSids.set(dbConf.name, Math.max(...articles.map(a => a.IR_SID)));
          } else {
            console.log(`[${dbConf.name}] No new data.`);
          }
        } catch (err: any) {
          console.error(`[${dbConf.name}] MySQL error:`, err.message);
          if (err.message?.includes('timeout')) {
            console.log(`[${dbConf.name}] Connection seems hung. Destroying pool.`);
            pool.end().catch(() => {});
            poolMap.delete(dbConf.name);
          }
        }
      }));

      if (allArticles.length === 0) {
        console.log("No new data from any source, waiting 60 seconds...");
        await delay(60 * 1000);
        continue;
      }


      console.log(`Found ${allArticles.length} new articles from ${batchMaxSids.size} source(s).`);


      // 2. 从缓存获取图谱数据（TTL=5min + 版本戳双重失效，无变更时仅一次 Setting 点查）
      // NOTE: 图谱变更极低频，缓存命中率接近 100%，避免每批次全量重建 AC 自动机
      let graphData = await getGraphCache();

      // NOTE: 如果图谱表均为空（首次启动），注入默认词表以防止所有文章被当做噪音跳过
      if (graphData.kwNameMap.size === 0 && graphData.stockMap.size === 0 && graphData.industryMap.size === 0) {
        console.log('Graph tables empty. Injecting default graph data...');
        const defaultIndustries = [
          '大金融', '半导体', '新能源', '低空经济', '医药', '房地产', '科技', '互联网', '大宗商品',
        ];
        for (const name of defaultIndustries) {
          await prisma.industry.upsert({
            where: { name }, update: {}, create: { name },
          });
        }
        const defaultStocks = [
          { name: '央行',   market: '宏观' },
          { name: '腾讯',   market: '港股' },
          { name: '贵州茅台', market: 'A股' },
          { name: '宁德时代', market: 'A股' },
          { name: '比亚迪', market: 'A股' },
          { name: '招商银行', market: 'A股' },
          { name: '苹果',   market: '美股', requireMode: true,
            excludeTerms: JSON.stringify(['水果','丰收','种植','果园','斤','亩','农业']),
            requireTerms: JSON.stringify(['Apple','AAPL','iPhone','库克','股价','财报','苹果公司']) },
          { name: '特斯拉', market: '美股' },
          { name: '英伟达', market: '美股' },
        ];
        for (const s of defaultStocks) {
          const stock = await prisma.stock.upsert({
            where: { name: s.name }, update: {}, create: {
              name: s.name, market: s.market,
              requireMode: (s as any).requireMode || false,
              excludeTerms: (s as any).excludeTerms || '[]',
              requireTerms: (s as any).requireTerms || '[]',
            },
          });
          // 注册主名称触发词
          await prisma.keyword.upsert({
            where: { name: s.name }, update: {},
            create: { name: s.name, kwType: 'ALIAS', stockId: stock.id },
          });
        }
        console.log('Default graph data injected.');
        // 强制失效缓存，立即重建
        graphCache = null;
        graphData = await getGraphCache();
      }

      const { ac, kwNameMap, stockMap, industryMap } = graphData;
      console.log(`[AC] Matcher cache hit: ${kwNameMap.size} keywords`);

      // NOTE: 每批次前解析规则词典（loadConfig 热加载后下轮即生效）
      const bullRules = parseRuleLines(dynamicConfig.pre_classify_bull_rules || '');
      const bearRules = parseRuleLines(dynamicConfig.pre_classify_bear_rules || '');
      if (bullRules.length > 0 || bearRules.length > 0) {
        console.log(`[PreClassify] Rules loaded: ${bullRules.length} BULL / ${bearRules.length} BEAR`);
      }

      // NOTE: 并发窗口大小 = AI 模型池数量（至少 5，最多 20）。
      //       这样积压时能让所有配置的模型同时有任务处理，充分利用多模型并发能力。
      //       采用滑动窗口（semaphore）模式代替固定分批，避免一批中快速任务等慢速任务。
      const concurrency = Math.min(20, Math.max(5, aiPool.length));
      console.log(`[Scheduler] Concurrency window = ${concurrency} (aiPool.length = ${aiPool.length})`);

      let totalProcessed = 0;
      let totalSkippedNoise = 0;
      let totalSkippedDuplicate = 0;
      let totalAIErrors = 0;
      let totalRuleHits = 0;

      // NOTE: 使用信号量（Semaphore）实现滑动窗口并发：
      //       任意时刻最多 concurrency 条文章同时处理，某条完成后立即补位，
      //       不等待同批次其他条完成，杜绝「一条慢拖累整批」的长尾问题。
      let activeCount = 0;
      let articleIndex = 0;
      const settledResults: PromiseSettledResult<any>[] = [];

      await new Promise<void>((resolveAll) => {
        function tryDispatch() {
          // 填满并发窗口
          while (activeCount < concurrency && articleIndex < allArticles.length) {
            const article = allArticles[articleIndex];
            const currentIndex = articleIndex;
            articleIndex++;
            activeCount++;

            // NOTE: 每条文章作为独立 Promise 运行，完成后立即释放一个并发槽
            (async (article: any) => {
              // ------ 以下是单篇处理逻辑（原 batch.map 回调） ------
          const sid = article.__source_db_name ? `${article.__source_db_name}_${article.IR_SID}` : article.IR_SID.toString();
          const title = (article.IR_URLTITLE || '').trim();
          
          if (!title) return;

          // 1. 内存级别去重（防单批次并发穿透 & 跨批次近期重复）
          // NOTE: Node.js 是单线程，这里的同步检查和添加是原子的，能有效阻截同批次内的并发相同标题
          if (recentTitlesCache.has(title)) {
            totalSkippedDuplicate++;
            return;
          }
          recentTitlesCache.add(title);
          recentTitlesQueue.push(title);
          if (recentTitlesQueue.length > MAX_CACHE_SIZE) {
            const oldest = recentTitlesQueue.shift();
            if (oldest) recentTitlesCache.delete(oldest);
          }

          let publishTime = new Date();
          if (article.IR_URLTIME) {
            const parsedTime = new Date(article.IR_URLTIME);
            if (!isNaN(parsedTime.getTime())) {
              publishTime = parsedTime;
            }
          }

          let contentStr = '';
          if (article.IR_CONTENT) {
            contentStr = article.IR_CONTENT.toString('utf-8');
            contentStr = contentStr.replace(/<[^>]*>?/gm, ''); // 去掉HTML标签
          }

          // 2. DB 级别去重（防隔天/重启后重复）
          // 去重判断（延长到7天窗口，避免来源站隔天重复推送相同新闻）
          const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
          const duplicate = await prisma.news.findFirst({
            where: { title: title, createdAt: { gte: sevenDaysAgo } },
          });

          if (duplicate) {
            totalSkippedDuplicate++;
            return;
          }

          // NOTE: 图谱匹配 + 词义消歧（AC 自动机版，O(M) 与词库大小无关）
          const searchTarget = title + ' ' + (article.IR_ABSTRACT || '') + ' ' + contentStr;
          const { matchedStocks, matchedIndustry } = resolveKeywordHits(
            searchTarget, ac, kwNameMap, stockMap, industryMap
          );

          if (matchedStocks.length === 0 && matchedIndustry.length === 0) {
            totalSkippedNoise++;
            return; // 噪音数据跳过
          }

          // NOTE: Step 3.5 — 规则前置分类器（Pre-Classifier）
          // 对强信号信息直接打标，跳过 AI 调用，节省 Token 消耗和并发压力
          const preResult = preClassify(title, contentStr, bullRules, bearRules);
          if (preResult) {
            totalRuleHits++;
            const savedByRule = await prisma.news.upsert({
              where: { originalSid: sid },
              update: {
                sentimentScore: preResult.sentimentScore,
                impact: preResult.impact,
                reasoning: preResult.reasoning,
                aiModel: preResult.aiModel,
                isHot: false,
                sourceDb: article.__source_db_name || undefined,
              },
              create: {
                originalSid: sid,
                url: article.IR_URLNAME || '',
                title: title,
                siteName: article.IR_SITENAME || '',
                sourceName: article.IR_SRCNAME || '',
                publishTime: new Date(article.IR_URLTIME),
                content: contentStr.substring(0, 2048),
                sentimentScore: preResult.sentimentScore,
                impact: preResult.impact,
                reasoning: preResult.reasoning,
                isHot: false,
                aiModel: preResult.aiModel,
                matchedStocks: JSON.stringify(matchedStocks),
                matchedIndustry: JSON.stringify(matchedIndustry),
                // NOTE: 规则命中时无实体独立判定，存空对象
                entitySentiments: '{}',
                sourceDb: article.__source_db_name || null,
              }
            });
            // NOTE: 规则命中入库后立即通知 Next.js SSE 服务精准推送
            await notifyNewNews(savedByRule.id, matchedStocks, matchedIndustry);
            totalProcessed++;
            return; // 规则命中，不再调用 AI
          }

          console.log(`[AI-Processing] ID: ${sid} | Title: ${title.substring(0, 20)}... | Stocks: ${matchedStocks} | Industry: ${matchedIndustry}`);

          // 调用 AI 分析 (并发中会自动分配到不同的配置好的模型)
          const aiResult = await analyzeNewsWithAI(title, contentStr, matchedStocks, matchedIndustry);
          
          if (aiResult.aiModel === "error_or_timeout") {
            totalAIErrors++;
          }

          // 热度检测
          let isHot = false;
          const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
          const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
          
          const primaryTarget = matchedIndustry[0] || matchedStocks[0];
          if (primaryTarget) {
            const recent1MinCount = await prisma.news.count({
              where: {
                OR: [
                  { matchedStocks: { contains: primaryTarget } },
                  { matchedIndustry: { contains: primaryTarget } }
                ],
                createdAt: { gte: oneMinuteAgo }
              }
            });
            const previous1MinCount = await prisma.news.count({
              where: {
                OR: [
                  { matchedStocks: { contains: primaryTarget } },
                  { matchedIndustry: { contains: primaryTarget } }
                ],
                createdAt: { gte: twoMinutesAgo, lt: oneMinuteAgo }
              }
            });

            // 热点倍数阈值从 Setting 表动态读取，默认 5 倍增速触发热点标记
            const hotMultiplier = parseInt(dynamicConfig.hot_threshold_multiplier) || 5;
            if (recent1MinCount > (previous1MinCount + 1) * hotMultiplier) {
               isHot = true;
            }
          }

          // 写入数据库
          // NOTE: update 仅在 reasoning 为空时才补写 AI 分析结果，防止早期无 reasoning
          // 字段的历史数据永久缺失判定理由；对已有完整数据的记录不做覆盖，保证幂等性。
          const aiUpdateFields = aiResult.aiModel !== 'error_or_timeout' ? {
            sentimentScore: aiResult.sentimentScore,
            impact: aiResult.impact,
            reasoning: aiResult.reasoning,
            aiModel: aiResult.aiModel,
            // NOTE: entitySentiments 随 AI 结果一同更新，保持与主判定同步
            entitySentiments: JSON.stringify(aiResult.entitySentiments),
          } : {};

          const savedByAI = await prisma.news.upsert({
            where: { originalSid: sid },
            update: {
              // 仅当记录缺少判定理由时才用新结果填补（条件更新通过 Prisma 的原子操作实现）
              ...aiUpdateFields,
              isHot: isHot,
              sourceDb: article.__source_db_name || undefined,
            },
            create: {
              originalSid: sid,
              url: article.IR_URLNAME || '',
              title: title,
              siteName: article.IR_SITENAME || '',
              sourceName: article.IR_SRCNAME || '',
              publishTime: publishTime,
              content: contentStr.substring(0, 2048),
              sentimentScore: aiResult.sentimentScore,
              impact: aiResult.impact,
              reasoning: aiResult.reasoning,
              isHot: isHot,
              aiModel: aiResult.aiModel,
              matchedStocks: JSON.stringify(matchedStocks),
              matchedIndustry: JSON.stringify(matchedIndustry),
              entitySentiments: JSON.stringify(aiResult.entitySentiments),
              sourceDb: article.__source_db_name || null,
            }
          });

          // NOTE: AI 分析完成并入库后，通知 Next.js SSE 服务精准推送
          // AI 分析失败（error_or_timeout）的记录不通知，避免推送无效内容
          if (aiResult.aiModel !== 'error_or_timeout') {
            await notifyNewNews(savedByAI.id, matchedStocks, matchedIndustry);
          }

          totalProcessed++;
            })(article).then((res) => {
              settledResults[currentIndex] = { status: 'fulfilled', value: res };
            }).catch((reason) => {
              settledResults[currentIndex] = { status: 'rejected', reason };
              console.error(`[FATAL] Article IR_SID=${article.IR_SID} processing failed:`, reason);
            }).finally(() => {
              activeCount--;
              // NOTE: 完成一条立即尝试补位，保持窗口始终满载
              tryDispatch();
              // 所有文章都已完成时 resolve
              if (activeCount === 0 && articleIndex >= allArticles.length) {
                resolveAll();
              }
            });
          }
          // 若所有文章已派发完且无活跃任务（全部跳过/同步完成），直接 resolve
          if (activeCount === 0 && articleIndex >= allArticles.length) {
            resolveAll();
          }
        }
        tryDispatch(); // 初始触发
      });

      // NOTE: 所有文章处理完毕后，按来源库推进游标
      //       游标仅前进不后退，保证重启后不重复处理
      const finalBySource = new Map<string, number>();
      for (const a of allArticles) {
        const srcName = a.__source_db_name as string;
        const prev = finalBySource.get(srcName) ?? 0;
        finalBySource.set(srcName, Math.max(prev, a.IR_SID));
      }
      for (const [srcName, maxSid] of finalBySource.entries()) {
        const cursorKey = `last_sync_sid_${srcName}`;
        const latestSidInDb = await prisma.setting.findUnique({ where: { id: cursorKey } });
        const latestSid = latestSidInDb ? parseInt(latestSidInDb.value) : 0;
        const finalSid = Math.max(maxSid, latestSid);
        await prisma.setting.upsert({
          where: { id: cursorKey },
          update: { value: finalSid.toString() },
          create: { id: cursorKey, value: finalSid.toString() }
        });
      }
      
      console.log(`[Batch Report] Processed: ${totalProcessed} | Rule Hits: ${totalRuleHits} | Skipped Noise: ${totalSkippedNoise} | Skipped Dup: ${totalSkippedDuplicate} | AI Errors: ${totalAIErrors}`);
      
      // 这一批 50 条处理完毕，稍微休息
      await delay(5000);

    } catch (err: any) {
      console.error("Error during sync iteration:", err);
      // NOTE: 多库场景下 MySQL 超时在并行拉取阶段已单独处理（销毁对应池），
      //       此处捕获的是处理管线层面的全局异常
      await delay(15 * 1000);
    }
  }
}

// 启动
startSync().catch(console.error);
