"use client";

import { NewsActionBar } from "@/components/NewsActionBar";
import { useState } from "react";

// ── 类型（供各页面 import）────────────────────────────────────────────────────
export type Sentiment =
  | "正面" | "负面" | "超利好" | "利好" | "利空" | "超利空"
  | "热度升高" | "中性" | string;

export interface EntitySentiment {
  impact: string;
  score: number;
  reasoning: string;
}

export interface NewsCardItem {
  id: string;
  title: string;
  source: string;
  url?: string;
  time: string;
  sectors: string[];
  stocks: string[];
  sentiment: Sentiment;
  isHot?: boolean;
  /** AI 产出的整体判定理由 */
  reasoning?: string;
  content?: string;
  /** 各实体独立情感判定，key 为实体名称（股票/行业名）*/
  entitySentiments?: Record<string, EntitySentiment>;
  type?: "news" | "ad";
  mediaUrl?: string;
  mediaType?: "image" | "animation" | "video";
  linkUrl?: string;
}

// ── 情绪标签样式 ──────────────────────────────────────────────────────────────
export function getSentimentClass(sentiment: Sentiment): string {
  switch (sentiment) {
    case "超利好":         return "sentiment-bull-strong";
    case "利好":
    case "正面":           return "sentiment-bull-weak";
    case "超利空":         return "sentiment-bear-strong";
    case "利空":
    case "负面":           return "sentiment-bear-weak";
    case "热度升高":       return "sentiment-hot";
    default:               return "sentiment-neutral";
  }
}

// ── 单条资讯卡片 ──────────────────────────────────────────────────────────────
export function NewsCard({ item, activeEntity }: { item: NewsCardItem; activeEntity?: string }) {
  // NOTE: 模糊匹配实体名——遍历 entitySentiments 的所有 key，
  // 找到 key 包含 activeEntity 或 activeEntity 包含 key 的项。
  // 这样能兼容 AI 输出名称与用户关注名称存在细微差异（如「小马智行」vs「小马智行CFO」）的情况。
  const entityView = (() => {
    if (!activeEntity || !item.entitySentiments) return null;
    const q = activeEntity.trim();
    // 1. 精确匹配优先
    if (item.entitySentiments[q]) return item.entitySentiments[q];
    // 2. 模糊包含匹配
    for (const key of Object.keys(item.entitySentiments)) {
      if (key.includes(q) || q.includes(key)) return item.entitySentiments[key];
    }
    return null;
  })();
  const displaySentiment = entityView ? entityView.impact as Sentiment : item.sentiment;
  const displayReasoning = entityView ? entityView.reasoning : (item.reasoning ?? '');
  const hasReasoning = Boolean(displayReasoning && displayReasoning.trim().length > 0);

  const [closed, setClosed] = useState(false);
  if (closed) return null;

  if (item.type === "ad") {
    return (
      <article
        className="py-5 transition-all border-b relative"
        style={{
          background: "var(--bg-base)",
          borderBottomColor: "var(--border-subtle)",
        }}
      >
        {/* 关闭按钮 */}
        <button
          onClick={() => setClosed(true)}
          className="absolute top-4 right-2 text-[18px] font-bold z-10 w-6 h-6 flex items-center justify-center rounded-full bg-black/20 text-white hover:bg-black/40 transition"
        >
          &times;
        </button>

        <a href={item.linkUrl || "#"} target={item.linkUrl ? "_blank" : "_self"} rel="noopener noreferrer" className="block relative group">
          <div className="mb-2 pr-6">
            <h2 className="text-[16px] font-bold leading-snug line-clamp-2" style={{ color: "var(--text-primary)", fontFamily: "var(--font-nyt-serif)" }}>
              <span className="inline-block align-middle mr-2 shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold text-white bg-blue-500">
                赞助
              </span>
              {item.title}
            </h2>
          </div>

          {item.mediaUrl && (
            <div className="mb-3 mt-1.5 w-full h-40 rounded-lg overflow-hidden relative" style={{ background: "var(--bg-elevated)" }}>
              {item.mediaType === "video" ? (
                <video src={item.mediaUrl} className="w-full h-full object-cover" autoPlay loop muted playsInline />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.mediaUrl} alt="Ad" className="w-full h-full object-cover" />
              )}
            </div>
          )}

          {item.content && (
            <div className="mb-3 mt-1.5">
              <p className="text-[14px] line-clamp-2 leading-[1.5]" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-nyt-sans)", fontWeight: 400 }}>
                {item.content}
              </p>
            </div>
          )}
        </a>
      </article>
    );
  }

  return (
    <article
      className="py-5 transition-all border-b"
      style={{
        background: "var(--bg-base)",
        borderBottomColor: "var(--border-subtle)",
      }}
    >
      {/* ── 标题区 ─────────────────────────────────────── */}
      <div className="mb-2">
        <h2 className="text-[16px] font-bold leading-snug line-clamp-4" style={{ color: "var(--text-primary)", fontFamily: "var(--font-nyt-serif)" }}>
          {/* 情绪标签 */}
          {item.isHot && (
            <span
              className="inline-block align-middle mr-2 shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold sentiment-hot"
            >
              热度升高
            </span>
          )}
          {displaySentiment && displaySentiment !== "热度升高" && (
            <span
              className={`inline-block align-middle mr-2 shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold ${getSentimentClass(displaySentiment)}`}
            >
              {/* NOTE: 有实体视角时显示「实体名:判定」，告知用户这是针对谁的判定 */}
              {entityView ? `${activeEntity}:${displaySentiment}` : displaySentiment}
            </span>
          )}

          {/* 标题链接 */}
          {item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="align-middle transition-colors hover:underline"
              style={{ color: "var(--text-primary)" }}
            >
              {item.title}
            </a>
          ) : (
            <span className="align-middle">{item.title}</span>
          )}
        </h2>
      </div>

      {/* ── 摘要区 ─────────────────────────────────────── */}
      {hasReasoning ? (
        /* AI 判定理由（实体视角或整体视角） */
        <div className="mb-3 mt-1.5">
          <p className="text-[14px] line-clamp-3 leading-[1.5]" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-nyt-sans)", fontWeight: 400 }}>
            <span className="font-semibold mr-1.5" style={{ color: "var(--text-muted)" }}>
              AI 判定理由
            </span>
            {displayReasoning}
          </p>
        </div>
      ) : item.content ? (
        /* 资讯摘要 */
        <div className="mb-3 mt-1.5">
          <p className="text-[14px] line-clamp-3 leading-[1.5]" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-nyt-sans)", fontWeight: 400 }}>
            <span className="font-semibold mr-1.5" style={{ color: "var(--text-muted)" }}>
              <svg className="w-3 h-3 inline-block align-text-bottom mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
              </svg>
              资讯摘要
            </span>
            {item.content}
          </p>
        </div>
      ) : null}

      {/* ── 底部元信息 ──────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 mt-1 w-full">
        {/* 来源 */}
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12px] flex items-center gap-0.5 transition-colors hover:underline shrink-0 font-medium"
            style={{ color: "#888888" }}
          >
            {item.source}
            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        ) : (
          <span className="text-[12px] shrink-0 font-medium" style={{ color: "#888888" }}>
            {item.source}
          </span>
        )}

        {/* 时间 */}
        <span className="text-[12px] tabular-nums shrink-0" style={{ color: "#888888" }}>
          {item.time}
        </span>

        {/* 行业标签 */}
        {item.sectors && item.sectors.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 overflow-hidden max-h-[22px] max-w-full">
            {item.sectors.map((sector) => (
              <span
                key={sector}
                className="text-[12px] whitespace-nowrap"
                style={{ color: "#888888" }}
              >
                #{sector}
              </span>
            ))}
          </div>
        )}

        {/* 个股标签 */}
        {item.stocks && item.stocks.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 overflow-hidden max-h-[22px] max-w-full">
            {item.stocks.map((stock) => (
              <span
                key={stock}
                className="text-[12px] whitespace-nowrap"
                style={{ color: "#888888" }}
              >
                ${stock}
              </span>
            ))}
          </div>
        )}
        {/* 更多操作按钮 */}
        <div className="ml-auto pl-2 shrink-0">
          <NewsActionBar item={{ id: item.id, title: item.title, url: item.url }} />
        </div>
      </div>
    </article>
  );
}

// ── 骨架屏（加载占位）─────────────────────────────────────────────────────────
export function NewsCardSkeleton() {
  return (
    <div
      className="py-5 animate-pulse border-b"
      style={{ background: "var(--bg-base)", borderBottomColor: "var(--border-subtle)" }}
    >
      <div className="flex items-center gap-2 mb-3">
        <div className="w-10 h-4 rounded-md" style={{ background: "var(--bg-elevated)" }} />
        <div className="flex-1 h-4 rounded" style={{ background: "var(--bg-elevated)" }} />
      </div>
      <div className="space-y-2 mb-3">
        <div className="w-full h-3 rounded" style={{ background: "var(--bg-elevated)" }} />
        <div className="w-3/4 h-3 rounded" style={{ background: "var(--bg-elevated)" }} />
      </div>
      <div className="flex gap-2">
        <div className="w-12 h-3 rounded" style={{ background: "var(--bg-elevated)" }} />
        <div className="w-8 h-3 rounded" style={{ background: "var(--bg-elevated)" }} />
        <div className="w-16 h-3 rounded" style={{ background: "var(--bg-elevated)" }} />
      </div>
    </div>
  );
}

// ── 通用 API 数据 → NewsCardItem 映射 ────────────────────────────────────────
export function mapApiItemToCard(item: any): NewsCardItem {
  if (item.type === "ad") {
    return {
      id: item._adKey || `ad_${item.id}_${Math.random()}`,
      type: "ad",
      title: item.title,
      content: item.content || "",
      mediaUrl: item.mediaUrl,
      mediaType: item.mediaType,
      linkUrl: item.linkUrl,
      source: "广告",
      time: "",
      sectors: [],
      stocks: [],
      sentiment: "中性",
    };
  }

  return {
    id: String(item.id),
    title: item.title,
    source: item.sourceName || item.siteName || "网络",
    url: item.url
      ? item.url.startsWith("http") || item.url.startsWith("//")
        ? item.url
        : `https://${item.url}`
      : "",
    time: new Date(item.publishTime).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    sectors: (() => { try { return JSON.parse(item.matchedIndustry || "[]"); } catch { return []; } })(),
    stocks:  (() => { try { return JSON.parse(item.matchedStocks  || "[]"); } catch { return []; } })(),
    sentiment: (() => {
      let imp = String(item.impact || "中性").trim();
      const valid = ["超利好", "利好", "利空", "超利空", "中性", "热度升高"];
      if (!valid.includes(imp)) {
        if (imp.includes("超利好")) return "超利好";
        if (imp.includes("利好") || imp.includes("正面")) return "利好";
        if (imp.includes("超利空")) return "超利空";
        if (imp.includes("利空") || imp.includes("负面")) return "利空";
        return "中性";
      }
      return imp;
    })(),
    isHot: Boolean(item.isHot),
    reasoning: item.reasoning ? item.reasoning.trim().replace('规则引擎命中强利好信号词：', '强利好信号：').replace('规则引擎命中强利空信号词：', '强利空信号：') : "",
    content: item.content ? item.content.trim() : "",
    // NOTE: 解析各实体独立判定；旧数据无此字段时兜底为空对象
    entitySentiments: (() => {
      try { return JSON.parse(item.entitySentiments || '{}'); } catch { return {}; }
    })(),
  };
}
