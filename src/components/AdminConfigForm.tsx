"use client";

import { useState, useEffect, useRef } from "react";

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

const DEFAULT_HOURLY_PROMPT = `你是专业的A股市场量化分析师。请根据以下最近1小时内用户关注标的（股票/行业）的相关新闻，生成一份简明扼要的市场情绪简报。
请直接返回JSON格式（确保格式正确）：
{
  "summary": "1-2句话概述整体情绪和核心事件",
  "risks": ["潜在风险提示1", "潜在风险提示2"],
  "suggestions": ["短期操作建议或关注点"],
  "sentiment": "bullish" // 只能是: bullish, bearish, 或 neutral
}

新闻数据：
{news_json}`;

const DEFAULT_DAILY_PROMPT = `你是资深的A股市场策略分析师。请根据以下今日（最近24小时）用户关注标的（股票/行业）的核心新闻，生成一份深度的市场日报简报。
请直接返回JSON格式（确保格式正确）：
{
  "summary": "全面总结今日市场主线、资金流向规律及核心标的表现",
  "risks": ["中短期潜在风险或利空因素分析1", "风险2"],
  "suggestions": ["明日或短期内的后市观察", "观察点2"],
  "sentiment": "bullish" // 只能是: bullish, bearish, 或 neutral
}

新闻数据：
{news_json}`;

// 会员权益配置结构
export interface VipBenefitEntry {
  icon: string;
  title: string;
  desc: string;
}

function parseVipBenefits(json: string): VipBenefitEntry[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: any) => ({
      icon: item.icon || "Star",
      title: item.title || "",
      desc: item.desc || "",
    }));
  } catch {
    return [];
  }
}

function serializeVipBenefits(benefits: VipBenefitEntry[]): string {
  return JSON.stringify(benefits, null, 2);
}

// 单个 AI 模型配置结构
interface AiModelEntry {
  modelName: string;
  baseURL: string;
  apiKey: string;
  // NOTE: jsonMode 对应 OpenAI response_format: { type: "json_object" }，并非所有模型都支持
  jsonMode: boolean;
  useProxy?: boolean;
  /**
   * 每分钟最大请求次数（Rate Per Minute）。
   * 0 或留空 = 无限制，调度器将竭尽所能地喂满该模型。
   */
  rateLimit?: number;
  /**
   * 调度权重。数值越大，该模型在同等健康状态下被优先选中的频率越高。
   * 默认为 1，建议按模型实际吞吐能力（速度×额度）设置相对比值。
   * NOTE: 替代重复添加同一模型的推荐方案——权重=2 等效于配置两条相同条目，但监控更清晰。
   */
  weight?: number;
}

/**
 * 将 JSON 字符串安全解析为 AiModelEntry 数组
 * 解析失败时返回空数组，避免整个表单崩溃
 */
function parseAiModels(json: string): AiModelEntry[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: any) => ({
      modelName: item.modelName || "",
      baseURL: item.baseURL || "",
      apiKey: item.apiKey || "",
      jsonMode: item.jsonMode === true || item.jsonMode === "true",
      useProxy: item.useProxy === true || item.useProxy === "true",
      // NOTE: rateLimit/weight 为可选数字，未填时保留 undefined（序列化时会省略该字段）
      rateLimit: item.rateLimit !== undefined && item.rateLimit !== "" ? Number(item.rateLimit) : undefined,
      weight: item.weight !== undefined && item.weight !== "" ? Number(item.weight) : undefined,
    }));
  } catch {
    return [];
  }
}

/**
 * 将 AiModelEntry 数组序列化为 JSON 字符串，供后端消费
 * NOTE: rateLimit/weight 为 undefined 时 JSON.stringify 会自动省略，等效于「未配置」
 */
function serializeAiModels(models: AiModelEntry[]): string {
  return JSON.stringify(models, null, 2);
}

// 单个源数据库配置结构
interface SourceDbEntry {
  name: string;      // 标签名（用于区分不同库）
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}

/**
 * 将 JSON 字符串安全解析为 SourceDbEntry 数组
 * 解析失败时返回空数组
 */
function parseSourceDbs(json: string): SourceDbEntry[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: any) => ({
      name: item.name || "",
      host: item.host || "",
      port: item.port || "3306",
      user: item.user || "",
      password: item.password || "",
      database: item.database || "",
    }));
  } catch {
    return [];
  }
}

// 源数据库多库表格编辑器子组件
function SourceDbTable({
  databases,
  onChange,
}: {
  databases: SourceDbEntry[];
  onChange: (updated: SourceDbEntry[]) => void;
}) {
  const [visiblePwds, setVisiblePwds] = useState<Record<number, boolean>>({});

  const togglePwdVisible = (idx: number) => {
    setVisiblePwds((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleFieldChange = (idx: number, field: keyof SourceDbEntry, value: string) => {
    const updated = databases.map((row, i) => (i === idx ? { ...row, [field]: value } : row));
    onChange(updated);
  };

  const addRow = () => {
    onChange([...databases, { name: "", host: "", port: "3306", user: "", password: "", database: "" }]);
  };

  const removeRow = (idx: number) => {
    if (window.confirm("确定要删除该数据库配置吗？此操作无法撤销。")) {
      onChange(databases.filter((_, i) => i !== idx));
    }
  };

  const inputBase =
    "w-full bg-white border border-slate-200 rounded px-2 py-1.5 text-xs focus:ring-2 focus:ring-slate-400 outline-none";

  return (
    <div className="space-y-3">
      {/* 表头 */}
      <div className="grid grid-cols-[1fr_2fr_0.8fr_1.2fr_1.2fr_1.5fr_auto] gap-2 px-2">
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">标签名</span>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Host (IP)</span>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Port</span>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">User</span>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Password</span>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Database</span>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide w-8 text-center">操作</span>
      </div>

      {databases.length === 0 && (
        <p className="text-xs text-gray-400 text-center py-3 border border-dashed border-slate-200 rounded-lg">
          暂无源数据库，点击下方「添加数据库」开始配置
        </p>
      )}

      {databases.map((row, idx) => (
        <div
          key={idx}
          className="grid grid-cols-[1fr_2fr_0.8fr_1.2fr_1.2fr_1.5fr_auto] gap-2 items-center bg-white border border-slate-100 rounded-lg px-3 py-2 shadow-sm"
        >
          <input
            type="text"
            value={row.name}
            onChange={(e) => handleFieldChange(idx, "name", e.target.value)}
            placeholder="主库"
            className={inputBase}
          />
          <input
            type="text"
            value={row.host}
            onChange={(e) => handleFieldChange(idx, "host", e.target.value)}
            placeholder="192.168.1.100"
            className={inputBase}
          />
          <input
            type="text"
            value={row.port}
            onChange={(e) => handleFieldChange(idx, "port", e.target.value)}
            placeholder="3306"
            className={inputBase}
          />
          <input
            type="text"
            value={row.user}
            onChange={(e) => handleFieldChange(idx, "user", e.target.value)}
            placeholder="root"
            className={inputBase}
          />
          <div className="relative">
            <input
              type={visiblePwds[idx] ? "text" : "password"}
              value={row.password}
              onChange={(e) => handleFieldChange(idx, "password", e.target.value)}
              placeholder="密码"
              className={`${inputBase} pr-8 font-mono`}
            />
            <button
              type="button"
              onClick={() => togglePwdVisible(idx)}
              title={visiblePwds[idx] ? "隐藏密码" : "显示密码"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-600 transition-colors text-xs"
            >
              {visiblePwds[idx] ? "🙈" : "👁"}
            </button>
          </div>
          <input
            type="text"
            value={row.database}
            onChange={(e) => handleFieldChange(idx, "database", e.target.value)}
            placeholder="caijinews"
            className={inputBase}
          />
          <button
            type="button"
            onClick={() => removeRow(idx)}
            title="删除该数据库"
            className="w-8 h-8 flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors text-base"
          >
            ✕
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        className="w-full py-2 text-xs font-medium text-slate-600 border border-dashed border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 transition-colors flex items-center justify-center gap-1"
      >
        <span className="text-sm leading-none">＋</span> 添加数据库
      </button>
    </div>
  );
}

// VIP 权益表格编辑器子组件
function VipBenefitsTable({
  benefits,
  onChange,
}: {
  benefits: VipBenefitEntry[];
  onChange: (updated: VipBenefitEntry[]) => void;
}) {
  const handleFieldChange = (idx: number, field: keyof VipBenefitEntry, value: string) => {
    const updated = benefits.map((row, i) => (i === idx ? { ...row, [field]: value } : row));
    onChange(updated);
  };

  const addRow = () => {
    onChange([...benefits, { icon: "Star", title: "", desc: "" }]);
  };

  const removeRow = (idx: number) => {
    if (window.confirm("确定要删除该权益项吗？")) {
      onChange(benefits.filter((_, i) => i !== idx));
    }
  };

  const inputBase =
    "w-full bg-white border border-blue-200 rounded px-2 py-1.5 text-xs focus:ring-2 focus:ring-blue-400 outline-none";

  return (
    <div className="space-y-3">
      {/* 表头 */}
      <div className="grid grid-cols-[1fr_2fr_3fr_auto] gap-2 px-2">
        <span className="text-[10px] font-semibold text-blue-500 uppercase tracking-wide">图标 (Lucide名称)</span>
        <span className="text-[10px] font-semibold text-blue-500 uppercase tracking-wide">标题</span>
        <span className="text-[10px] font-semibold text-blue-500 uppercase tracking-wide">描述</span>
        <span className="text-[10px] font-semibold text-blue-500 uppercase tracking-wide w-8 text-center">操作</span>
      </div>

      {benefits.length === 0 && (
        <p className="text-xs text-gray-400 text-center py-3 border border-dashed border-blue-200 rounded-lg">
          暂无会员权益设置
        </p>
      )}

      {benefits.map((row, idx) => (
        <div
          key={idx}
          className="grid grid-cols-[1fr_2fr_3fr_auto] gap-2 items-center bg-white border border-blue-100 rounded-lg px-3 py-2 shadow-sm"
        >
          <input
            type="text"
            value={row.icon}
            onChange={(e) => handleFieldChange(idx, "icon", e.target.value)}
            placeholder="Star"
            className={inputBase}
          />
          <input
            type="text"
            value={row.title}
            onChange={(e) => handleFieldChange(idx, "title", e.target.value)}
            placeholder="无限股票关注"
            className={inputBase}
          />
          <input
            type="text"
            value={row.desc}
            onChange={(e) => handleFieldChange(idx, "desc", e.target.value)}
            placeholder="不限数量，精准追踪心仪标的"
            className={inputBase}
          />
          <button
            type="button"
            onClick={() => removeRow(idx)}
            title="删除该项"
            className="w-8 h-8 flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors text-base"
          >
            ✕
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        className="w-full py-2 text-xs font-medium text-slate-600 border border-dashed border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 transition-colors flex items-center justify-center gap-1"
      >
        <span className="text-sm leading-none">＋</span> 添加权益
      </button>
    </div>
  );
}

// AI 多模型表格编辑器子组件
function AiModelTable({
  models,
  onChange,
}: {
  models: AiModelEntry[];
  onChange: (updated: AiModelEntry[]) => void;
}) {
  // 记录哪些行的 apiKey 处于明文可见状态
  const [visibleKeys, setVisibleKeys] = useState<Record<number, boolean>>({});

  const toggleKeyVisible = (idx: number) => {
    setVisibleKeys((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleFieldChange = (idx: number, field: keyof AiModelEntry, value: string) => {
    // NOTE: rateLimit/weight 为数字字段，需将字符串转为 number 再存入 state，
    //       避免序列化时输出字符串类型（Worker 端期望 number）
    const numFields: (keyof AiModelEntry)[] = ["rateLimit", "weight"];
    const coerced: AiModelEntry[keyof AiModelEntry] = numFields.includes(field)
      ? (value === "" ? undefined : Number(value))
      : value;
    const updated = models.map((row, i) => (i === idx ? { ...row, [field]: coerced } : row));
    onChange(updated);
  };

  const addRow = () => {
    // NOTE: rateLimit 默认 0（无限制），weight 默认 1（等权）
    onChange([...models, { modelName: "", baseURL: "", apiKey: "", jsonMode: false, useProxy: false, rateLimit: 0, weight: 1 }]);
  };

  const removeRow = (idx: number) => {
    if (window.confirm("确定要删除该模型配置吗？此操作无法撤销。")) {
      onChange(models.filter((_, i) => i !== idx));
    }
  };

  const handleBoolChange = (idx: number, field: keyof AiModelEntry, checked: boolean) => {
    const updated = models.map((row, i) => (i === idx ? { ...row, [field]: checked } : row));
    onChange(updated);
  };

  const inputBase =
    "w-full bg-white border border-indigo-200 rounded px-2 py-1.5 text-xs focus:ring-2 focus:ring-indigo-400 outline-none";

  return (
    <div className="space-y-3">
      {/* 表头 */}
      <div className="grid grid-cols-[2fr_2fr_2fr_0.7fr_0.7fr_auto_auto_auto] gap-2 px-2">
        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide">模型名称 modelName</span>
        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide">API 地址 baseURL</span>
        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide">API 密钥 apiKey</span>
        <span
          className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide text-center"
          title="每分钟最大请求次数（RPM）。0 或留空 = 无限制，调度器将竭尽所能喂满该模型。"
        >
          速率<br />RPM
        </span>
        <span
          className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide text-center"
          title="调度权重。数值越大被分配任务的频率越高。默认为 1。推荐：替代重复添加同一模型——权重=2 等效于配置两条相同条目，但监控数据更清晰。"
        >
          权重<br />Weight
        </span>
        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide text-center" title="启用后将在请求中附带 response_format: json_object，并非所有模型都支持">JSON<br />Mode</span>
        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide text-center" title="开启后将使用全局代理请求此模型">使用<br />代理</span>
        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wide w-8 text-center">操作</span>
      </div>

      {/* 行列表 */}
      {models.length === 0 && (
        <p className="text-xs text-gray-400 text-center py-3 border border-dashed border-indigo-200 rounded-lg">
          暂无模型，点击下方「添加模型」开始配置
        </p>
      )}

      {models.map((row, idx) => (
        <div
          key={idx}
          className="grid grid-cols-[2fr_2fr_2fr_0.7fr_0.7fr_auto_auto_auto] gap-2 items-center bg-white border border-indigo-100 rounded-lg px-3 py-2 shadow-sm"
        >
          {/* modelName */}
          <input
            type="text"
            value={row.modelName}
            onChange={(e) => handleFieldChange(idx, "modelName", e.target.value)}
            placeholder="e.g. stepfun-ai/step-3.5-flash"
            className={inputBase}
          />
          {/* baseURL */}
          <input
            type="text"
            value={row.baseURL}
            onChange={(e) => handleFieldChange(idx, "baseURL", e.target.value)}
            placeholder="e.g. https://api.stepfun.com/v1"
            className={inputBase}
          />
          {/* apiKey 带显隐切换 */}
          <div className="relative">
            <input
              type={visibleKeys[idx] ? "text" : "password"}
              value={row.apiKey}
              onChange={(e) => handleFieldChange(idx, "apiKey", e.target.value)}
              placeholder="sk-..."
              className={`${inputBase} pr-8 font-mono`}
            />
            <button
              type="button"
              onClick={() => toggleKeyVisible(idx)}
              title={visibleKeys[idx] ? "隐藏密钥" : "显示密钥"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-indigo-300 hover:text-indigo-600 transition-colors text-xs"
            >
              {visibleKeys[idx] ? "🙈" : "👁"}
            </button>
          </div>
          {/* 速率限制 rateLimit */}
          <input
            type="number"
            min={0}
            step={1}
            value={row.rateLimit ?? ""}
            onChange={(e) => handleFieldChange(idx, "rateLimit", e.target.value)}
            placeholder="0"
            title="每分钟最大请求次数，0 = 无限制"
            className={`${inputBase} text-center`}
          />
          {/* 调度权重 weight */}
          <input
            type="number"
            min={1}
            step={1}
            value={row.weight ?? ""}
            onChange={(e) => handleFieldChange(idx, "weight", e.target.value)}
            placeholder="1"
            title="调度权重，默认 1。权重=2 等效于配置两条相同模型条目，但监控数据更清晰"
            className={`${inputBase} text-center`}
          />
          {/* JSON Mode 开关 */}
          <div className="flex flex-col items-center gap-0.5">
            <button
              type="button"
              role="switch"
              aria-checked={row.jsonMode}
              onClick={() => handleBoolChange(idx, "jsonMode", !row.jsonMode)}
              title={row.jsonMode ? "已启用 JSON Mode（点击关闭）" : "JSON Mode 未启用（点击开启）"}
              className={`relative w-9 h-5 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                row.jsonMode ? "bg-indigo-500" : "bg-gray-200"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  row.jsonMode ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
            <span className={`text-[9px] font-semibold ${ row.jsonMode ? "text-indigo-500" : "text-gray-300" }`}>
              {row.jsonMode ? "ON" : "OFF"}
            </span>
          </div>
          {/* Use Proxy 开关 */}
          <div className="flex flex-col items-center gap-0.5">
            <button
              type="button"
              role="switch"
              aria-checked={row.useProxy}
              onClick={() => handleBoolChange(idx, "useProxy", !row.useProxy)}
              title={row.useProxy ? "已启用代理（点击关闭）" : "代理未启用（点击开启）"}
              className={`relative w-9 h-5 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                row.useProxy ? "bg-indigo-500" : "bg-gray-200"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  row.useProxy ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
            <span className={`text-[9px] font-semibold ${ row.useProxy ? "text-indigo-500" : "text-gray-300" }`}>
              {row.useProxy ? "ON" : "OFF"}
            </span>
          </div>
          {/* 删除按钮 */}
          <button
            type="button"
            onClick={() => removeRow(idx)}
            title="删除该模型"
            className="w-8 h-8 flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors text-base"
          >
            ✕
          </button>
        </div>
      ))}

      {/* 添加行按钮 */}
      <button
        type="button"
        onClick={addRow}
        className="w-full py-2 text-xs font-medium text-slate-600 border border-dashed border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 transition-colors flex items-center justify-center gap-1"
      >
        <span className="text-sm leading-none">＋</span> 添加模型
      </button>
    </div>
  );
}

export default function AdminConfigForm({ initialConfig }: { initialConfig: Record<string, string> }) {
  const [config, setConfig] = useState({
    // AI 全局代理 URL
    system_proxy_url: initialConfig.system_proxy_url || "http://127.0.0.1:10809",
    // P1: 运营阈値动态参数
    hot_threshold_multiplier: initialConfig.hot_threshold_multiplier || "5",
    max_consecutive_errors: initialConfig.max_consecutive_errors || "3",
    error_cooldown_seconds: initialConfig.error_cooldown_seconds || "60",
    // NOTE: ai_json_mode 为全局兑底开关，仅当多模型列表为空时生效。多模型模式请在上方表格内对每个模型单独配置
    ai_json_mode: initialConfig.ai_json_mode || "false",
    // Frontend branding
    app_logo_url: initialConfig.app_logo_url || "",
    app_name: initialConfig.app_name || "",
    app_name_image_url: initialConfig.app_name_image_url || "",
    app_name_font: initialConfig.app_name_font || "",
    app_name_size: initialConfig.app_name_size || "",
    app_name_color: initialConfig.app_name_color || "",
    app_desc: initialConfig.app_desc || "",
    app_desc_font: initialConfig.app_desc_font || "",
    app_desc_size: initialConfig.app_desc_size || "",
    app_desc_color: initialConfig.app_desc_color || "",
    app_about_text: initialConfig.app_about_text || "",
    browser_title: initialConfig.browser_title || "",
    browser_favicon_base64: initialConfig.browser_favicon_base64 || "",
    // AI 分析策略
    pre_classify_bull_rules: initialConfig.pre_classify_bull_rules || "",
    pre_classify_bear_rules: initialConfig.pre_classify_bear_rules || "",
    ai_prompt_template: initialConfig.ai_prompt_template || "",
    // 简报 AI 配置
    brief_ai_hourly_prompt: initialConfig.brief_ai_hourly_prompt || "",
    brief_ai_daily_prompt: initialConfig.brief_ai_daily_prompt || "",
    brief_hourly_minute: initialConfig.brief_hourly_minute || "0",
    brief_daily_time: initialConfig.brief_daily_time || "18:00",
    // NOTE: 每几小时触发一次小时简报（1 = 每小时，2 = 每2小时，以此类推）
    brief_hourly_interval: initialConfig.brief_hourly_interval || "1",
    // NOTE: 小时简报活跃时间段，格式 "HH:MM-HH:MM"，留空全天生成
    brief_active_hours: initialConfig.brief_active_hours || "9:00-22:00",
    // 支付及订阅参数
    subscription_price_month: initialConfig.subscription_price_month || "89",
    subscription_price_year: initialConfig.subscription_price_year || "899",
    wechat_app_id: initialConfig.wechat_app_id || "",
    wechat_mch_id: initialConfig.wechat_mch_id || "",
    wechat_api_key: initialConfig.wechat_api_key || "",
    alipay_app_id: initialConfig.alipay_app_id || "",
    alipay_private_key: initialConfig.alipay_private_key || "",
    alipay_public_key: initialConfig.alipay_public_key || "",
    // 微信网页扫码登录（开放平台，与公众号分开）
    wechat_web_app_id: initialConfig.wechat_web_app_id || "",
    wechat_web_app_secret: initialConfig.wechat_web_app_secret || "",
    wechat_oauth_redirect_domain: initialConfig.wechat_oauth_redirect_domain || "",
    // 安全设置
    admin_username: initialConfig.admin_username || "admin",
    admin_password: initialConfig.admin_password || "admin",
  });

  // NOTE: AI 模型列表单独维护为结构化数组，保存时序列化回 JSON
  const [aiModels, setAiModels] = useState<AiModelEntry[]>(
    parseAiModels(initialConfig.ai_models_json || "[]")
  );

  const [briefAiModels, setBriefAiModels] = useState<AiModelEntry[]>(
    parseAiModels(initialConfig.brief_ai_models_json || "[]")
  );

  const [vipBenefits, setVipBenefits] = useState<VipBenefitEntry[]>(
    parseVipBenefits(initialConfig.vip_benefits_json || "[]")
  );

  // NOTE: 多源数据库列表。向后兼容：若新 JSON 为空则从旧单库字段自动构建
  const [sourceDbs, setSourceDbs] = useState<SourceDbEntry[]>(() => {
    const parsed = parseSourceDbs(initialConfig.source_dbs_json || "[]");
    if (parsed.length > 0) return parsed;
    // 兜底：从旧配置构建
    if (initialConfig.source_db_host) {
      return [{
        name: "default",
        host: initialConfig.source_db_host,
        port: initialConfig.source_db_port || "3306",
        user: initialConfig.source_db_user || "",
        password: initialConfig.source_db_password || "",
        database: initialConfig.source_db_name || "",
      }];
    }
    return [];
  });

  const [showAiStrategy, setShowAiStrategy] = useState(false);
  const [showPaymentConfig, setShowPaymentConfig] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  // NOTE: toast 状态独立管理，支持 saving/success/error 三种类型
  const [toast, setToast] = useState<{ type: "saving" | "success" | "error"; text: string } | null>(null);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** 弹出 Toast，success/error 类型会在指定毫秒后自动关闭 */
  const showToast = (type: "saving" | "success" | "error", text: string, autoCloseMs?: number) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ type, text });
    if (autoCloseMs) {
      toastTimerRef.current = setTimeout(() => setToast(null), autoCloseMs);
    }
  };

  // 组件卸载时清理定时器
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setConfig({ ...config, [e.target.name]: e.target.value });
  };

  const handleFaviconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setConfig({ ...config, browser_favicon_base64: event.target?.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    showToast("saving", "正在保存配置，请稍候...");

    try {
      const ai_models_json = serializeAiModels(aiModels);
      const brief_ai_models_json = serializeAiModels(briefAiModels);
      const source_dbs_json = JSON.stringify(sourceDbs);
      const vip_benefits_json = serializeVipBenefits(vipBenefits);

      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...config, ai_models_json, brief_ai_models_json, source_dbs_json, vip_benefits_json }),
      });

      const result = await res.json();
      if (result.success) {
        const now = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        setLastSavedTime(now);
        showToast("success", "✅ 配置保存成功！Worker 将在下次心跳（约60秒内）自动热加载最新配置。", 6000);
      } else {
        showToast("error", "❌ 保存失败：" + result.error, 8000);
      }
    } catch (err: any) {
      showToast("error", "❌ 保存异常：" + err.message, 8000);
    } finally {
      setSaving(false);
    }
  };

  // Toast 样式映射
  const toastStyles = {
    saving: "bg-blue-600 text-white border-blue-700",
    success: "bg-emerald-600 text-white border-emerald-700",
    error: "bg-red-600 text-white border-red-700",
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200/60 p-5">
      {/* 固定在屏幕右下角的 Toast 通知 */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-start gap-3 px-5 py-4 rounded-xl shadow-2xl border max-w-sm w-full transition-all duration-300 ${
            toastStyles[toast.type]
          }`}
          style={{ animation: "slideInUp 0.3s ease-out" }}
        >
          {/* 保存中显示旋转指示器，其他显示静态图标 */}
          {toast.type === "saving" ? (
            <span className="mt-0.5 w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin flex-shrink-0" />
          ) : (
            <span className="mt-0.5 text-base flex-shrink-0">
              {toast.type === "success" ? "✅" : "❌"}
            </span>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold leading-snug">
              {toast.type === "saving" ? "正在保存" : toast.type === "success" ? "保存成功" : "保存失败"}
            </p>
            <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{toast.text}</p>
          </div>
          {/* 手动关闭按钮 */}
          <button
            type="button"
            onClick={() => setToast(null)}
            className="flex-shrink-0 opacity-70 hover:opacity-100 transition-opacity text-lg leading-none ml-1"
            aria-label="关闭提示"
          >
            ×
          </button>
          {/* 自动消失进度条（success/error 才有） */}
          {toast.type !== "saving" && (
            <div
              className="absolute bottom-0 left-0 h-1 rounded-b-xl bg-white/30"
              style={{
                animation: `shrinkWidth ${toast.type === "success" ? 6 : 8}s linear forwards`,
                width: "100%",
              }}
            />
          )}
        </div>
      )}

      <style>{`
        @keyframes slideInUp {
          from { transform: translateY(20px); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }
        @keyframes shrinkWidth {
          from { width: 100%; }
          to   { width: 0%; }
        }
      `}</style>

      <div className="flex justify-between items-center mb-5">
        <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <span>⚙️</span> 系统运行参数配置
        </h3>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 前端外观配置 */}
        <div className="space-y-3 bg-indigo-50/30 p-4 rounded-md border border-indigo-100/60">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-3 border-b border-indigo-100">
            <div className="flex flex-col gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">App 名称 (文本)</label>
                <input type="text" name="app_name" value={config.app_name} onChange={handleChange} placeholder="默认：市场情绪" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">或 App 名称 (图片 URL)</label>
                <input type="text" name="app_name_image_url" value={config.app_name_image_url} onChange={handleChange} placeholder="优先显示。可输入图片URL，如: /logo-text.png" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">字体</label>
                <input type="text" name="app_name_font" value={config.app_name_font} onChange={handleChange} placeholder="如: sans-serif" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">字号</label>
                <input type="text" name="app_name_size" value={config.app_name_size} onChange={handleChange} placeholder="如: 18px" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">颜色</label>
                <input type="text" name="app_name_color" value={config.app_name_color} onChange={handleChange} placeholder="如: #ffffff" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-3 border-b border-indigo-100">
            <div>
              <label className="block text-[11px] text-slate-500 font-medium mb-1">App 副标题</label>
              <input type="text" name="app_desc" value={config.app_desc} onChange={handleChange} placeholder="默认：实时量化分析" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm mb-2" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">字体</label>
                <input type="text" name="app_desc_font" value={config.app_desc_font} onChange={handleChange} placeholder="如: sans-serif" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">字号</label>
                <input type="text" name="app_desc_size" value={config.app_desc_size} onChange={handleChange} placeholder="如: 12px" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 font-medium mb-1">颜色</label>
                <input type="text" name="app_desc_color" value={config.app_desc_color} onChange={handleChange} placeholder="如: #a1a1aa" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 font-medium mb-1">Logo URL (支持图片URL或相对路径)</label>
            <input type="text" name="app_logo_url" value={config.app_logo_url} onChange={handleChange} placeholder="留空将使用默认动画" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm" />
          </div>

          <div className="pt-3 border-t border-indigo-100">
            <label className="block text-[11px] text-slate-500 font-medium mb-1">「关于」页面内容（支持换行）</label>
            <textarea name="app_about_text" value={config.app_about_text} onChange={handleChange} rows={3} placeholder="默认：做最懂中小股民的智能信息助手。多模型 AI 并发分析，实时情绪评分，精准追踪您关注的每一支股票和行业板块。" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm resize-y" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-indigo-100">
            <div>
              <label className="block text-[11px] text-slate-500 font-medium mb-1">浏览器标签页标题</label>
              <input type="text" name="browser_title" value={config.browser_title} onChange={handleChange} placeholder="默认：OpenTick · 实时量化分析" className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 font-medium mb-1">浏览器 Favicon (上传)</label>
              <div className="flex items-center gap-2">
                <input type="file" accept="image/png, image/jpeg, image/x-icon, image/svg+xml" onChange={handleFaviconUpload} className="w-full bg-white border border-slate-200 rounded px-2.5 py-1 text-xs focus:ring-1 focus:ring-indigo-400 outline-none transition-shadow shadow-sm file:mr-2 file:py-1 file:px-2 file:border-0 file:text-[10px] file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer" />
                {config.browser_favicon_base64 && (
                  <img src={config.browser_favicon_base64} alt="Favicon Preview" className="w-6 h-6 object-contain" />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 管理员安全配置 */}
        <div className="space-y-3 bg-red-50/30 p-4 rounded-md border border-red-100/60">
          <h4 className="font-semibold text-sm text-red-800 border-b border-red-200/50 pb-2 mb-3">🔒 管理员安全配置</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-red-700 font-medium mb-1">管理员账号</label>
              <input type="text" name="admin_username" value={config.admin_username} onChange={handleChange} className="w-full bg-white border border-red-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-red-400 outline-none transition-shadow shadow-sm" required />
            </div>
            <div>
              <label className="block text-[11px] text-red-700 font-medium mb-1">管理员密码</label>
              <input type="text" name="admin_password" value={config.admin_password} onChange={handleChange} className="w-full bg-white border border-red-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-red-400 outline-none transition-shadow shadow-sm" required />
            </div>
          </div>
        </div>

        {/* 源数据库配置（多库表格） */}
        <div className="space-y-3 bg-slate-50/50 p-4 rounded-md border border-slate-200/60">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2 mb-3">
            <h4 className="font-semibold text-sm text-slate-700 flex items-center gap-2">
              🗄️ 源 MySQL 数据库配置
            </h4>
            <span className="text-[10px] bg-slate-200/50 text-slate-600 px-2 py-0.5 rounded border border-slate-200 font-medium">
              共 {sourceDbs.length} 个数据库
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed max-w-4xl">
            配置一个或多个外部 MySQL 信息源数据库，系统将并行从所有库中拉取资讯。所有数据库的表结构必须完全相同（urlcontent 表）。
            每个库使用独立的同步游标，互不干扰。<b>标签名</b>用于区分不同库，请确保唯一。
          </p>
          <SourceDbTable databases={sourceDbs} onChange={setSourceDbs} />
        </div>

        {/* AI 多模型并发调度（表格编辑器） */}
        <div className="bg-slate-50 p-4 rounded-md border border-slate-200/60 space-y-3">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2">
            <h4 className="font-semibold text-sm text-slate-800 flex items-center gap-2">
              🤖 AI 多模型并发调度
            </h4>
            <span className="text-[10px] bg-slate-200/50 text-slate-600 px-2 py-0.5 rounded border border-slate-200 font-medium">
              共 {aiModels.length} 个模型
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed max-w-4xl">
            在下表中配置 <b>modelName</b>（模型名）、<b>baseURL</b>（API 地址）和 <b>apiKey</b>（密钥）。
            <b>JSON Mode</b> 列控制是否为该模型附带 <code className="text-slate-600 bg-slate-200/50 px-1 py-0.5 rounded whitespace-nowrap">response_format: &#123;type: &quot;json_object&quot;&#125;</code>，注意并非所有模型都支持此参数。系统将在多模型间自动轮询调度。
          </p>

          <AiModelTable models={aiModels} onChange={setAiModels} />
        </div>

        {/* AI 分析策略配置（规则前置分类器 + Prompt 模板） */}
        <div className="border border-emerald-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAiStrategy(!showAiStrategy)}
            className="w-full flex items-center justify-between px-5 py-3 bg-emerald-50 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
          >
            <span className="flex items-center gap-2">
              <span>🧠</span> AI 分析策略
            </span>
            <span className="text-emerald-600 text-xs font-normal">
              {showAiStrategy ? "▲ 收起" : "▼ 展开（规则前置分类 / Prompt 模板）"}
            </span>
          </button>

          {showAiStrategy && (
            <div className="p-5 bg-emerald-50/20 space-y-5">
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">
                💡 规则词典优先级高于 AI，命中即直接打标跳过 AI 调用，节省 Token。<br />
                Prompt 模板修改后下次 Worker 心跳自动热加载生效（约60秒）。
              </p>

              {/* 规则词典编辑 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 强利好规则 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                      🔴 强利好规则词典
                      <span className="text-[10px] font-normal text-slate-400 ml-1">（命中 → 直接判"利好"）</span>
                    </label>
                    <span className="text-[10px] text-slate-400">
                      {config.pre_classify_bull_rules.split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).length} 条
                    </span>
                  </div>
                  <textarea
                    name="pre_classify_bull_rules"
                    value={config.pre_classify_bull_rules}
                    onChange={handleChange}
                    rows={10}
                    placeholder={"# 每行一个规则，支持普通文本和正则表达式（需用 / 包裹）\n# 示例：\n净利润同比增长\n/(重大|巨额)利好/\n/^纯利上涨.*$/\n央行降准\n大股东增持"}
                    className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-2 text-xs font-mono leading-relaxed focus:ring-2 focus:ring-emerald-400 outline-none resize-y shadow-sm"
                  />
                  <p className="text-[10px] text-slate-400">每行一条规则。普通文本将被完全包含匹配；支持以 /.../ 格式编写正则表达式进行复杂匹配。# 开头为注释。</p>
                </div>

                {/* 强利空规则 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                      🟢 强利空规则词典
                      <span className="text-[10px] font-normal text-slate-400 ml-1">（命中 → 直接判"利空"）</span>
                    </label>
                    <span className="text-[10px] text-slate-400">
                      {config.pre_classify_bear_rules.split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).length} 条
                    </span>
                  </div>
                  <textarea
                    name="pre_classify_bear_rules"
                    value={config.pre_classify_bear_rules}
                    onChange={handleChange}
                    rows={10}
                    placeholder={"# 每行一个规则，支持普通文本和正则表达式（需用 / 包裹）\n# 示例：\n被立案调查\n收到监管函\n/大股东减持(超过|超)?/\n/净利润.*亏损/\n退市风险"}
                    className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-2 text-xs font-mono leading-relaxed focus:ring-2 focus:ring-emerald-400 outline-none resize-y shadow-sm"
                  />
                  <p className="text-[10px] text-slate-400">支持正则（如 /pattern/）。宁可漏判让 AI 兜底也不过判，匹配模式请保持足够具体。</p>
                </div>
              </div>

              {/* Prompt 模板编辑 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-emerald-700">
                    📝 AI Prompt 模板
                    <span className="text-[10px] font-normal text-slate-400 ml-1">（留空则使用系统内置最优模板）</span>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfig(prev => ({ ...prev, ai_prompt_template: DEFAULT_AI_PROMPT_TEMPLATE }))}
                      className="text-[10px] text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-colors border border-emerald-200 rounded px-2 py-0.5"
                    >
                      加载内置模板
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig(prev => ({ ...prev, ai_prompt_template: "" }))}
                      className="text-[10px] text-slate-400 hover:text-red-500 transition-colors border border-slate-200 rounded px-2 py-0.5 hover:border-red-200"
                    >
                      清空(恢复默认机制)
                    </button>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mb-1">
                  <p className="text-[10px] text-slate-500 font-mono leading-relaxed">
                    支持占位符：<code className="bg-white px-1 py-0.5 rounded border border-slate-200">{'{title}'}</code> 标题 &nbsp;
                    <code className="bg-white px-1 py-0.5 rounded border border-slate-200">{'{content}'}</code> 正文 &nbsp;
                    <code className="bg-white px-1 py-0.5 rounded border border-slate-200">{'{stocks}'}</code> 关联股票 &nbsp;
                    <code className="bg-white px-1 py-0.5 rounded border border-slate-200">{'{industries}'}</code> 关联行业
                  </p>
                </div>
                <textarea
                  name="ai_prompt_template"
                  value={config.ai_prompt_template}
                  onChange={handleChange}
                  rows={14}
                  placeholder={"留空则自动使用系统内置最优模板（推荐）\n\n如需自定义，请包含以下占位符：\n{title} - 新闻标题\n{content} - 新闻正文片段\n{stocks} - 关联股票列表\n{industries} - 关联行业列表\n\n并要求 AI 输出以下 JSON 格式：\n{\"sentimentScore\": 0.7, \"impact\": \"利好\", \"reasoning\": \"理由\"}"}
                  className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-2 text-xs font-mono leading-relaxed focus:ring-2 focus:ring-emerald-400 outline-none resize-y shadow-sm"
                />
                <p className="text-[10px] text-slate-400">
                  模板须要求 AI 输出包含 sentimentScore / impact / reasoning 三个键的 JSON 对象。impact 合法值：超利好、利好、中性、利空、超利空
                </p>
              </div>

              {/* 简报 AI 模型配置 */}
              <div className="space-y-3 pt-4 border-t border-emerald-100">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-emerald-700">
                    📈 简报 AI 模型调度配置（独立通道）
                  </label>
                  <span className="text-[10px] bg-emerald-100 text-emerald-600 px-2 py-0.5 rounded border border-emerald-200 font-medium">
                    共 {briefAiModels.length} 个模型
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed mb-2">
                  支持配置多个简报 AI 模型，系统在生成简报时将进行轮询调用。如果某模型失败，会自动切换到下一个。
                </p>
                <AiModelTable models={briefAiModels} onChange={setBriefAiModels} />

                {/* 简报 Prompt */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] text-emerald-700 font-medium">小时简报 Prompt</label>
                      <button type="button" onClick={() => setConfig(prev => ({...prev, brief_ai_hourly_prompt: DEFAULT_HOURLY_PROMPT}))} className="text-[9px] text-emerald-600 px-1 py-0.5 border border-emerald-100 rounded bg-white hover:bg-emerald-50 transition-colors">加载内置模板</button>
                    </div>
                    <textarea name="brief_ai_hourly_prompt" value={config.brief_ai_hourly_prompt} onChange={handleChange} rows={12} placeholder="留空使用内置默认模板。支持变量：{news_json}" className="w-full bg-white border border-emerald-200 rounded px-2.5 py-1.5 text-xs font-mono focus:ring-1 focus:ring-emerald-400 outline-none resize-y shadow-sm" />
                    <p className="text-[10px] text-slate-400 mt-1">需返回 JSON: {`{"summary":"..","risks":[".."],"suggestions":[".."],"sentiment":"bullish|bearish|neutral"}`}</p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] text-emerald-700 font-medium">晚间日报 Prompt</label>
                      <button type="button" onClick={() => setConfig(prev => ({...prev, brief_ai_daily_prompt: DEFAULT_DAILY_PROMPT}))} className="text-[9px] text-emerald-600 px-1 py-0.5 border border-emerald-100 rounded bg-white hover:bg-emerald-50 transition-colors">加载内置模板</button>
                    </div>
                    <textarea name="brief_ai_daily_prompt" value={config.brief_ai_daily_prompt} onChange={handleChange} rows={12} placeholder="留空使用内置默认模板。支持变量：{news_json}" className="w-full bg-white border border-emerald-200 rounded px-2.5 py-1.5 text-xs font-mono focus:ring-1 focus:ring-emerald-400 outline-none resize-y shadow-sm" />
                    <p className="text-[10px] text-slate-400 mt-1">需返回相同格式的 JSON，可加入更宏观的总结要求</p>
                  </div>
                </div>

                {/* 简报生成时间配置 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3 pt-3 border-t border-emerald-100">
                  <div>
                    <label className="block text-[11px] text-emerald-700 font-medium mb-1">小时简报：每几小时生成一次</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        name="brief_hourly_interval"
                        value={config.brief_hourly_interval}
                        onChange={handleChange}
                        min={1} max={24}
                        className="w-24 bg-white border border-emerald-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-emerald-400 outline-none shadow-sm"
                      />
                      <span className="text-[11px] text-slate-500">小时 / 次</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">设为 1 = 每小时，2 = 每2小时。触发时刻需同时满足分钟数条件。</p>
                  </div>
                  <div>
                    <label className="block text-[11px] text-emerald-700 font-medium mb-1">小时简报：每次触发的分钟数</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        name="brief_hourly_minute"
                        value={config.brief_hourly_minute}
                        onChange={handleChange}
                        min={0} max={59}
                        className="w-24 bg-white border border-emerald-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-emerald-400 outline-none shadow-sm"
                        placeholder="默认 0，即整点"
                      />
                      <span className="text-[11px] text-slate-500">分钟（0-59）</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">每次触发时刻 = 满足间隔条件的小时整点 + 该分钟数</p>
                  </div>
                  <div>
                    <label className="block text-[11px] text-emerald-700 font-medium mb-1">小时简报：活跃生成时间段</label>
                    <input
                      type="text"
                      name="brief_active_hours"
                      value={config.brief_active_hours}
                      onChange={handleChange}
                      placeholder="如: 9:00-22:00，留空表示全天生成"
                      className="w-full bg-white border border-emerald-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-emerald-400 outline-none shadow-sm"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">格式：HH:MM-HH:MM，仅在此范围内触发小时简报。留空为全天。支持跨午夜（如 22:00-06:00）</p>
                  </div>
                  <div>
                    <label className="block text-[11px] text-emerald-700 font-medium mb-1">日报生成时间</label>
                    <input
                      type="time"
                      name="brief_daily_time"
                      value={config.brief_daily_time}
                      onChange={handleChange}
                      className="w-full bg-white border border-emerald-200 rounded px-2.5 py-1.5 text-xs focus:ring-1 focus:ring-emerald-400 outline-none shadow-sm"
                      placeholder="18:00"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">每天生成日报的固定时间（默认18:00），不受活跃时间段限制</p>
                  </div>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* 支付与订阅通道（可折叠） */}
        <div className="border border-blue-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPaymentConfig(!showPaymentConfig)}
            className="w-full flex items-center justify-between px-5 py-3 bg-blue-50 text-sm font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
          >
            <span className="flex items-center gap-2">
              <span>💳</span> 支付渠道与价格配置
            </span>
            <span className="text-blue-600 text-xs font-normal">
              {showPaymentConfig ? "▲ 收起" : "▼ 展开（定价与商户号APIKEY）"}
            </span>
          </button>

          {showPaymentConfig && (
            <div className="p-5 bg-blue-50/20 space-y-6">
              <div className="space-y-3">
                <h5 className="text-xs font-semibold text-blue-800 border-b border-blue-100 pb-1">订阅套餐价格配置</h5>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">连续包月价格（元）</label>
                    <input type="number" name="subscription_price_month" value={config.subscription_price_month} onChange={handleChange} placeholder="89" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs focus:ring-1 focus:ring-blue-400 outline-none transition-shadow shadow-sm" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">年度 PRO 会员价格（元）</label>
                    <input type="number" name="subscription_price_year" value={config.subscription_price_year} onChange={handleChange} placeholder="899" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs focus:ring-1 focus:ring-blue-400 outline-none transition-shadow shadow-sm" />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between items-center border-b border-blue-100 pb-1">
                  <h5 className="text-xs font-semibold text-blue-800">会员权益展示设置</h5>
                  <span className="text-[10px] bg-blue-100 text-blue-600 px-2 py-0.5 rounded border border-blue-200 font-medium">
                    共 {vipBenefits.length} 项
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mb-2">
                  配置前端「我的 - 会员权益」模块的展示项。图标请使用 <a href="https://lucide.dev/icons" target="_blank" rel="noreferrer" className="underline text-blue-500">Lucide Icons</a> 的组件名（如 Star, Zap, BarChart2）。
                </p>
                <VipBenefitsTable benefits={vipBenefits} onChange={setVipBenefits} />
              </div>

              <div className="space-y-3">
                <h5 className="text-xs font-semibold text-blue-800 border-b border-blue-100 pb-1">微信商户支付接口配置</h5>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">AppID</label>
                    <input type="text" name="wechat_app_id" value={config.wechat_app_id} onChange={handleChange} placeholder="如: wx123456789abcde" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">MchID (商户号)</label>
                    <input type="text" name="wechat_mch_id" value={config.wechat_mch_id} onChange={handleChange} placeholder="如: 1234567890" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs" />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 font-medium mb-1">API Key (v2/v3)</label>
                  <input type="password" name="wechat_api_key" value={config.wechat_api_key} onChange={handleChange} placeholder="微信商户 API Key" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs font-mono" />
                </div>
              </div>

              <div className="space-y-3">
                <h5 className="text-xs font-semibold text-blue-800 border-b border-blue-100 pb-1">支付宝当面付 / 手机网站支付配置</h5>
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">AppID</label>
                    <input type="text" name="alipay_app_id" value={config.alipay_app_id} onChange={handleChange} placeholder="如: 2021000012345678" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">开发者私钥 (Private Key)</label>
                    <textarea rows={2} name="alipay_private_key" value={config.alipay_private_key} onChange={handleChange} placeholder="MIIEvQIBADANBgkqhkiG9w0BAQEFAASC..." className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs font-mono resize-y" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">支付宝公钥 (Public Key)</label>
                    <textarea rows={2} name="alipay_public_key" value={config.alipay_public_key} onChange={handleChange} placeholder="MIIBIjANBgkqhkiG9w0BAQEFAAOCA..." className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs font-mono resize-y" />
                  </div>
                </div>
              </div>

              {/* 微信网页扫码登录配置（开放平台） */}
              <div className="space-y-3">
                <h5 className="text-xs font-semibold text-blue-800 border-b border-blue-100 pb-1">微信网页扫码登录（开放平台）</h5>
                <p className="text-[10px] text-slate-500">
                  用于 PC 网页端微信扫码登录，需在{" "}
                  <a href="https://open.weixin.qq.com" target="_blank" rel="noreferrer" className="underline text-blue-500">微信开放平台</a>
                  {" "}创建「网站应用」并配置授权回调域名。与公众号/支付 AppID 不同。
                </p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">开放平台 AppID</label>
                    <input type="text" name="wechat_web_app_id" value={config.wechat_web_app_id} onChange={handleChange} placeholder="如: wx9876543210abcde" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">开放平台 AppSecret</label>
                    <input type="password" name="wechat_web_app_secret" value={config.wechat_web_app_secret} onChange={handleChange} placeholder="32位十六进制字符串" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs font-mono" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] text-slate-500 font-medium mb-1">授权回调域名（不含 https://）</label>
                    <input type="text" name="wechat_oauth_redirect_domain" value={config.wechat_oauth_redirect_domain} onChange={handleChange} placeholder="如: yourdomain.com" className="w-full bg-white border border-blue-200 rounded px-3 py-2 text-xs" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>


        {/* 高级运营参数（可折叠） */}
        <div className="border border-amber-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="w-full flex items-center justify-between px-5 py-3 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
          >
            <span className="flex items-center gap-2">
              <span>⚡</span> 高级运营参数
            </span>
            <span className="text-amber-600 text-xs font-normal">
              {showAdvanced ? "▲ 收起" : "▼ 展开（热点检测 / AI熔断阈值）"}
            </span>
          </button>

          {showAdvanced && (
            <div className="p-5 bg-amber-50/30 space-y-4">
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                ⚠️ 以下参数直接影响 AI 熔断保护和热点触发逻辑，Worker 将在下次轮询心跳（约60s）自动热加载，请谨慎调整。
              </p>
              
              <div className="bg-white border border-amber-200 rounded-lg px-4 py-3">
                <label className="block text-xs text-gray-700 font-semibold mb-1">全局 AI 代理地址 (Proxy URL)</label>
                <input
                  type="text"
                  name="system_proxy_url"
                  value={config.system_proxy_url}
                  onChange={handleChange}
                  placeholder="e.g. http://127.0.0.1:10809"
                  className="w-full border border-amber-200 bg-white rounded px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                />
                <p className="text-[11px] text-gray-400 mt-1">在 AI 模型列表开启「使用代理」后，该模型将通过此代理地址请求。默认适配 v2rayN 端口 10809。</p>
              </div>

              {/* NOTE: 全局 ai_json_mode 仅对小数情况下「多模型列表为空」时的层叠兑底单模型生效，多模型模式请在上方表格内对每个模型单独配置 */}
              <div className="flex items-center justify-between bg-white border border-amber-200 rounded-lg px-4 py-3">
                <div>
                  <p className="text-xs text-gray-700 font-semibold">
                    全局 AI JSON Mode
                    <span className="ml-1.5 text-[10px] font-normal text-gray-400">（仅多模型列表为空时的兜底单模型有效）</span>
                  </p>
                  <p className="text-[11px] text-gray-400 mt-0.5">当上方多模型列表为空时，系统将回退至单模型兼容模式，该开关控制兜底模型是否附带 JSON Mode 请求</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.ai_json_mode === "true"}
                  onClick={() => setConfig(prev => ({ ...prev, ai_json_mode: prev.ai_json_mode === "true" ? "false" : "true" }))}
                  className={`relative shrink-0 w-10 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                    config.ai_json_mode === "true" ? "bg-amber-500" : "bg-gray-200"
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                      config.ai_json_mode === "true" ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-gray-600 font-semibold mb-1">
                    热点倍数阈值
                    <span className="ml-1 font-normal text-gray-400">（默认5）</span>
                  </label>
                  <input
                    type="number"
                    name="hot_threshold_multiplier"
                    value={config.hot_threshold_multiplier}
                    onChange={handleChange}
                    min={1} max={20} step={1}
                    className="w-full border border-amber-200 bg-white rounded px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">近1分钟新增量 &gt; 上一分钟 × N 倍，则标记为"热点"</p>
                </div>

                <div>
                  <label className="block text-xs text-gray-600 font-semibold mb-1">
                    AI 熔断连续错误次数
                    <span className="ml-1 font-normal text-gray-400">（默认3）</span>
                  </label>
                  <input
                    type="number"
                    name="max_consecutive_errors"
                    value={config.max_consecutive_errors}
                    onChange={handleChange}
                    min={1} max={10} step={1}
                    className="w-full border border-amber-200 bg-white rounded px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">连续该次数错误后，该模型进入冷静期</p>
                </div>

                <div>
                  <label className="block text-xs text-gray-600 font-semibold mb-1">
                    AI 熔断冷静期（秒）
                    <span className="ml-1 font-normal text-gray-400">（默认60）</span>
                  </label>
                  <input
                    type="number"
                    name="error_cooldown_seconds"
                    value={config.error_cooldown_seconds}
                    onChange={handleChange}
                    min={10} max={300} step={10}
                    className="w-full border border-amber-200 bg-white rounded px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">熔断后暂停调用该模型的等待时间</p>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-between items-center pt-3 border-t border-slate-100 mt-2">
          {/* 上次保存成功的时间，让用户可以随时确认 */}
          <div className="text-xs text-slate-400">
            {lastSavedTime ? (
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                上次保存成功：{lastSavedTime}
              </span>
            ) : (
              <span className="text-slate-300">尚未保存</span>
            )}
          </div>
          <button 
            type="submit" 
            disabled={saving}
            className="bg-slate-800 hover:bg-slate-900 text-white font-semibold py-2 px-8 text-sm rounded-lg shadow-md transition-all disabled:opacity-50 flex items-center gap-2 hover:shadow-lg active:scale-95"
          >
            {saving ? (
              <><span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span> 保存中...</>
            ) : (
              <>💾 保存并应用</>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
