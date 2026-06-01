"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

// ── 类型定义 ────────────────────────────────────────────────────────────────
interface MarketBrief {
  id: number;
  briefType: "hourly" | "daily";
  summary: string;
  risks: string;
  suggestions: string;
  sentiment: "bullish" | "bearish" | "neutral";
  stocks: string;
  industries: string;
  aiModel: string;
  createdAt: string;
  periodStart: string;
  periodEnd: string;
}

// ── 辅助函数 ────────────────────────────────────────────────────────────────

function getSentimentLabel(s: string) {
  if (s === "bullish") return "偏多";
  if (s === "bearish") return "偏空";
  return "中性";
}

/** 情绪对应的颜色 token */
function getSentimentColor(s: string): { text: string; bg: string; border: string } {
  if (s === "bullish") return { text: "#EF4444", bg: "rgba(239,68,68,0.07)", border: "rgba(239,68,68,0.18)" };
  if (s === "bearish") return { text: "#22C55E", bg: "rgba(34,197,94,0.07)", border: "rgba(34,197,94,0.18)" };
  return { text: "var(--text-muted)", bg: "var(--bg-elevated)", border: "var(--border-subtle)" };
}

function formatTime(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── 最新简报卡片 ──────────────────────────────────────────────────────────────
function BriefCard({ brief }: { brief: MarketBrief }) {
  const risks       = (() => { try { return JSON.parse(brief.risks || "[]"); }       catch { return []; } })();
  const suggestions = (() => { try { return JSON.parse(brief.suggestions || "[]"); } catch { return []; } })();
  const userStocks  = (() => { try { return JSON.parse(brief.stocks || "[]"); }      catch { return []; } })();
  const userInds    = (() => { try { return JSON.parse(brief.industries || "[]"); }  catch { return []; } })();
  const sc          = getSentimentColor(brief.sentiment);

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-4">
      {/* 情绪徽章 + 时间 */}
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className="text-[11px] px-2.5 py-1 rounded-full font-semibold"
          style={{ background: sc.bg, color: sc.text, border: `1px solid ${sc.border}` }}
        >
          {getSentimentLabel(brief.sentiment)}
        </span>
        {(userStocks.length > 0 || userInds.length > 0) && (
          <div className="flex flex-wrap gap-1">
            {userStocks.map((s: string) => (
              <span
                key={s}
                className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                style={{
                  background: "rgba(37,99,235,0.07)",
                  color: "var(--accent)",
                  border: "1px solid rgba(37,99,235,0.15)",
                }}
              >
                {s}
              </span>
            ))}
            {userInds.map((ind: string) => (
              <span
                key={ind}
                className="text-[10px] px-1.5 py-0.5 rounded"
                style={{
                  background: "var(--bg-elevated)",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                {ind}
              </span>
            ))}
          </div>
        )}
        <span className="text-[10px] ml-auto" style={{ color: "var(--text-muted)" }}>
          {new Date(brief.createdAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>

      {/* 摘要正文 */}
      <p className="text-[13px] leading-relaxed whitespace-pre-wrap" style={{ color: "var(--text-secondary)" }}>
        {brief.summary}
      </p>

      {/* 风险 + 建议 */}
      {(risks.length > 0 || suggestions.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {risks.length > 0 && (
            <div
              className="rounded-xl p-3"
              style={{
                background: "rgba(217,119,6,0.06)",
                border: "1px solid rgba(217,119,6,0.18)",
              }}
            >
              <p className="text-[11px] font-semibold mb-2" style={{ color: "#D97706" }}>
                ⚠ 风险提示
              </p>
              <ul className="space-y-1 text-[12px]" style={{ color: "#92400E" }}>
                {risks.map((r: string, i: number) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="shrink-0">·</span>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {suggestions.length > 0 && (
            <div
              className="rounded-xl p-3"
              style={{
                background: "rgba(37,99,235,0.06)",
                border: "1px solid rgba(37,99,235,0.18)",
              }}
            >
              <p className="text-[11px] font-semibold mb-2" style={{ color: "#2563EB" }}>
                ↗ 后市观察
              </p>
              <ul className="space-y-1 text-[12px]" style={{ color: "#1E40AF" }}>
                {suggestions.map((s: string, i: number) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="shrink-0">·</span>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 生成标注 */}
      <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
        由 AI 分析生成
      </p>
    </div>
  );
}

// ── 历史简报折叠条目 ────────────────────────────────────────────────────────
function HistoryBriefItem({ brief }: { brief: MarketBrief }) {
  const [expanded, setExpanded] = useState(false);
  const risks       = (() => { try { return JSON.parse(brief.risks || "[]"); }       catch { return []; } })();
  const suggestions = (() => { try { return JSON.parse(brief.suggestions || "[]"); } catch { return []; } })();
  const sc          = getSentimentColor(brief.sentiment);

  return (
    <div
      className="overflow-hidden rounded-xl transition-all"
      style={{ border: "1px solid var(--border-subtle)" }}
    >
      {/* 折叠头 */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left transition-colors hover:opacity-80"
        style={{ background: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="shrink-0 text-[9px] px-1.5 py-0.5 rounded-full font-semibold"
            style={{ background: sc.bg, color: sc.text, border: `1px solid ${sc.border}` }}
          >
            {getSentimentLabel(brief.sentiment)}
          </span>
          <span
            className="text-[12px] truncate"
            style={{ color: "var(--text-secondary)" }}
          >
            {brief.summary?.slice(0, 40)}…
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-3">
          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
            {formatTime(brief.createdAt)}
          </span>
          <svg
            className="w-4 h-4 transition-transform duration-200"
            style={{
              color: "var(--text-muted)",
              transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
            }}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* 展开内容 */}
      {expanded && (
        <div
          className="px-4 pb-4 animate-in fade-in duration-200"
          style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12 }}
        >
          <p className="text-[12px] leading-relaxed whitespace-pre-wrap mb-3" style={{ color: "var(--text-secondary)" }}>
            {brief.summary}
          </p>
          {risks.length > 0 && (
            <div className="mb-2">
              <p className="text-[10px] font-semibold mb-1" style={{ color: "#D97706" }}>风险提示</p>
              <ul className="space-y-0.5 text-[11px]" style={{ color: "#92400E" }}>
                {risks.map((r: string, i: number) => <li key={i}>· {r}</li>)}
              </ul>
            </div>
          )}
          {suggestions.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold mb-1" style={{ color: "#2563EB" }}>后市观察</p>
              <ul className="space-y-0.5 text-[11px]" style={{ color: "#1E40AF" }}>
                {suggestions.map((s: string, i: number) => <li key={i}>· {s}</li>)}
              </ul>
            </div>
          )}
          <p className="text-[9px] mt-3" style={{ color: "var(--text-muted)" }}>
            由 AI 分析生成 · {new Date(brief.createdAt).toLocaleString()}
          </p>
        </div>
      )}
    </div>
  );
}

// ── 主页面 ────────────────────────────────────────────────────────────────────
export default function BriefPage() {
  const router = useRouter();

  const [briefTab, setBriefTab] = useState<"hourly" | "daily">("hourly");
  const [isVIP, setIsVIP] = useState<boolean | null>(null);
  const [userId, setUserId] = useState<number>(1);

  const [latestHourly, setLatestHourly] = useState<MarketBrief | null>(null);
  const [latestDaily, setLatestDaily]   = useState<MarketBrief | null>(null);
  const [hourlyHistory, setHourlyHistory] = useState<MarketBrief[]>([]);
  const [dailyHistory, setDailyHistory]   = useState<MarketBrief[]>([]);

  const [briefLoading, setBriefLoading] = useState(false);

  const fetchBriefs = useCallback(async (uid: number) => {
    setBriefLoading(true);
    try {
      const res  = await fetch(`/api/brief?userId=${uid}`);
      const data = await res.json();
      if (data.success && data.data) {
        const { hourly, daily, hourlyList, dailyList } = data.data;
        setLatestHourly(hourly ?? null);
        setLatestDaily(daily ?? null);
        // NOTE: history = 全部列表去掉第一条（最新）
        setHourlyHistory((hourlyList ?? []).slice(1));
        setDailyHistory((dailyList ?? []).slice(1));

        const hTime = hourly ? new Date(hourly.createdAt).getTime() : 0;
        const dTime = daily  ? new Date(daily.createdAt).getTime()  : 0;
        const maxTime = Math.max(hTime, dTime);
        if (maxTime > 0) localStorage.setItem(`lastSeenBrief_${uid}`, maxTime.toString());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setBriefLoading(false);
    }
  }, []);

  useEffect(() => {
    const currentUserId = parseInt(localStorage.getItem("userId") || "1");
    setUserId(currentUserId);

    fetch(`/api/user?userId=${currentUserId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.user) {
          const user = data.user;
          const vipActive = user.isVIP && (!user.vipExpireAt || new Date(user.vipExpireAt) > new Date());
          setIsVIP(vipActive);
          if (vipActive) fetchBriefs(currentUserId);
        } else {
          setIsVIP(false);
        }
      })
      .catch(() => setIsVIP(false));
  }, [fetchBriefs]);

  const latestBrief = briefTab === "hourly" ? latestHourly : latestDaily;
  const historyList = briefTab === "hourly" ? hourlyHistory : dailyHistory;

  return (
    <div
      className="w-full min-h-screen pb-20 transition-colors mx-auto max-w-[48rem] border-x shadow-sm"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-subtle)" }}
    >
      {/* 顶部导航栏 */}
      <header
        className="sticky top-0 z-10 backdrop-blur-xl transition-colors"
        style={{
          background: "rgba(255,255,255,0.88)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div className="px-4 h-14 flex items-center">
          <h1 className="flex-1 text-center text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            市场简报
          </h1>
          <ThemeToggle />
        </div>
      </header>

      <div className="px-4 py-4 space-y-4">
        {/* ── 主简报卡片 ─────────────────────────────────────── */}
        <div
          className="rounded-2xl overflow-hidden"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
        >
          {/* 卡片头部：Tab 切换 */}
          <div
            className="px-4 py-3 flex items-center justify-between"
            style={{ borderBottom: "1px solid var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2">
              <div
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ background: "var(--accent)" }}
              />
              <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                AI 专属简报
              </span>
            </div>

            {/* Tab 切换 */}
            <div
              className="flex rounded-lg p-0.5"
              style={{ background: "var(--bg-elevated)" }}
            >
              {(["hourly", "daily"] as const).map((tab) => {
                const active = briefTab === tab;
                return (
                  <button
                    key={tab}
                    id={`brief-tab-${tab}`}
                    onClick={() => setBriefTab(tab)}
                    className="text-[11px] px-3 py-1 rounded-md font-medium transition-all"
                    style={
                      active
                        ? { background: "var(--bg-surface)", color: "var(--text-primary)", boxShadow: "0 1px 3px rgba(0,0,0,0.12)" }
                        : { color: "var(--text-muted)" }
                    }
                  >
                    {tab === "hourly" ? "时报" : "日报"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 卡片内容 */}
          <div className="p-4">
            {isVIP === false ? (
              /* 未开通 VIP */
              <div className="py-10 flex flex-col items-center text-center gap-6 border border-black dark:border-white p-6 bg-transparent mt-4">
                <div className="w-16 h-16 border-2 border-black dark:border-white flex items-center justify-center text-3xl font-[family-name:var(--font-nyt-serif)] font-bold text-black dark:text-white bg-transparent">
                  PRO
                </div>
                <div>
                  <h2 className="text-lg font-bold mb-2 uppercase tracking-widest text-black dark:text-white font-[family-name:var(--font-nyt-serif)]">
                    开通 PRO 解锁专属简报
                  </h2>
                  <p className="text-[13px] leading-relaxed max-w-xs font-mono text-gray-500">
                    基于您的自选标的，AI 实时生成深度汇总与操作建议
                  </p>
                </div>
                <button
                  onClick={() => router.push("/profile")}
                  className="px-8 py-3 text-sm font-bold uppercase tracking-widest border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-transparent hover:text-black dark:hover:bg-transparent dark:hover:text-white transition-colors"
                >
                  去开通 PRO
                </button>
              </div>
            ) : briefLoading || isVIP === null ? (
              /* 骨架屏 */
              <div className="py-6 space-y-3 animate-pulse">
                <div className="flex gap-2">
                  <div className="w-14 h-5 rounded-full" style={{ background: "var(--bg-elevated)" }} />
                  <div className="w-28 h-5 rounded" style={{ background: "var(--bg-elevated)" }} />
                </div>
                {[100, 80, 65].map((w, i) => (
                  <div key={i} className={`h-3 rounded`} style={{ width: `${w}%`, background: "var(--bg-elevated)" }} />
                ))}
              </div>
            ) : !latestBrief ? (
              /* 暂无数据 */
              <div className="py-10 flex flex-col items-center gap-2">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" style={{ color: "var(--text-muted)" }}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  暂无{briefTab === "hourly" ? "时报" : "日报"}
                </p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>系统将在下一整点自动生成</p>
              </div>
            ) : (
              <BriefCard brief={latestBrief} />
            )}
          </div>
        </div>

        {/* ── 历史简报列表 ──────────────────────────────────── */}
        {isVIP && !briefLoading && historyList.length > 0 && (
          <div
            className="rounded-2xl overflow-hidden"
            style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
          >
            {/* 列表标题 */}
            <div
              className="px-4 py-3 flex items-center gap-2"
              style={{ borderBottom: "1px solid var(--border-subtle)" }}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" style={{ color: "var(--text-muted)" }}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
                历史{briefTab === "hourly" ? "时报" : "日报"}
                <span className="ml-1">（{historyList.length}）</span>
              </span>
            </div>

            {/* 历史列表 */}
            <div className="p-3 space-y-2">
              {historyList.map((brief) => (
                <HistoryBriefItem key={brief.id} brief={brief} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
