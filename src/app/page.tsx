"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NewsCard, NewsCardSkeleton, NewsCardItem, mapApiItemToCard } from "@/components/NewsCard";

// ── Mock 数据（API 失败时降级）─────────────────────────────────────────────
const MOCK_NEWS: NewsCardItem[] = [
  {
    id: "1",
    title: "央行宣布降准0.5个百分点，释放长期资金约1万亿元",
    source: "财联社",
    time: "10:30",
    sectors: ["大金融", "房地产"],
    stocks: ["招商银行", "万科A"],
    sentiment: "超利好",
    content: "中国人民银行决定在此前基础上更进一步，降准0.5个百分点，预计将向市场释放长期流动性资金约1万亿元，利好大金融和房地产行业。",
  },
  {
    id: "2",
    title: "某新能源车企Q3财报不及预期，毛利率大幅下滑",
    source: "新浪财经",
    time: "09:45",
    sectors: ["新能源汽车"],
    stocks: ["比亚迪", "宁德时代"],
    sentiment: "利空",
    content: "一份最新财报显示，该新能源车企第三季度营收和净利润双双不达市场预期，毛利率受价格战影响出现明显下滑行情。",
  },
  {
    id: "3",
    title: "半导体设备国产替代加速，多家公司获大额订单",
    source: "证券时报",
    time: "09:15",
    sectors: ["半导体", "芯片"],
    stocks: ["北方华创", "中微公司"],
    sentiment: "利好",
    // NOTE: 这条 Mock 同时有 reasoning 和 content，验证优先显示 AI 判定理由的逻辑
    reasoning: "国内核心设备商斩获大额订单，直接验证国产替代加速趋势，行业景气度大概率持续上行。",
    content: "半导体设备国产替代进程进一步加速，国内多家核心设备公司接连斩获数亿元的大额采购订单，行业景气度持续攀升。",
  },
];

// ── 主页面 ─────────────────────────────────────────────────────────────────
export default function Page() {
  const [news,          setNews]          = useState<NewsCardItem[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [configLoaded,  setConfigLoaded]  = useState(false);
  const [processingSpeed, setProcessingSpeed] = useState(120);
  const [nextCursor,    setNextCursor]    = useState<number | null>(null);
  const [loadingMore,   setLoadingMore]   = useState(false);
  const [appBranding,   setAppBranding]   = useState({
    app_logo_url: "", app_name: "", app_name_image_url: "",
    app_name_font: "", app_name_size: "", app_name_color: "",
    app_desc: "", app_desc_font: "", app_desc_size: "", app_desc_color: "",
  });
  const observerTarget = useRef<HTMLDivElement>(null);

  // ── 初始化 ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const fetchData = async () => {
      try {
        const ts = Date.now();
        const [newsRes, configRes] = await Promise.all([
          fetch(`/api/news?_t=${ts}${localStorage.getItem('userId') ? '&userId=' + localStorage.getItem('userId') : ''}`, { cache: "no-store" }).catch(() => null),
          fetch(`/api/config?_t=${ts}`, { cache: "no-store" }).catch(() => null),
        ]);

        if (configRes?.ok) {
          const cj = await configRes.json();
          if (cj.success && cj.data) {
            const fixUrl = (u: string) =>
              u && !u.startsWith("http") && !u.startsWith("/") ? "/" + u : u;
            setAppBranding({
              ...cj.data,
              app_logo_url:      fixUrl(cj.data.app_logo_url),
              app_name_image_url: fixUrl(cj.data.app_name_image_url),
            });
          }
        }

        if (newsRes?.ok) {
          const rj = await newsRes.json();
          const mapped = (rj.data || []).map(mapApiItemToCard);
          setNews(mapped.length > 0 ? mapped : MOCK_NEWS);
          setNextCursor(rj.nextCursor || null);
        } else {
          setNews(MOCK_NEWS);
        }
      } catch {
        setNews(MOCK_NEWS);
      } finally {
        setLoading(false);
        setConfigLoaded(true);
      }
    };

    fetchData();

    const speedInterval = setInterval(() => {
      setProcessingSpeed(prev => Math.max(80, Math.min(200, prev + Math.floor(Math.random() * 21) - 10)));
    }, 2000);

    return () => clearInterval(speedInterval);
  }, []);

  // ── SSE 事件驱动刷新（监听 TabBar 全局 SSE 派发的自定义事件）────────────
  // NOTE: TabBar 已维护全局唯一 SSE 连接，此处监听其派发的 window 事件即可，
  //       避免同一用户建立两个 SSE 连接浪费服务端资源。
  const fetchLatestNews = useCallback(async () => {
    try {
      const res = await fetch(`/api/news?_t=${Date.now()}${localStorage.getItem('userId') ? '&userId=' + localStorage.getItem('userId') : ''}`, { cache: "no-store" }).catch(() => null);
      if (res?.ok) {
        const rj = await res.json();
        const mapped = (rj.data || []).map(mapApiItemToCard);
        if (mapped.length > 0) {
          setNews(prev => {
            const ids = new Set(prev.map(n => n.id));
            const fresh = mapped.filter((n: NewsCardItem) => !ids.has(n.id));
            return fresh.length > 0 ? [...fresh, ...prev] : prev;
          });
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handler = () => fetchLatestNews();
    window.addEventListener('sse:new_news', handler);
    return () => window.removeEventListener('sse:new_news', handler);
  }, [fetchLatestNews]);

  // ── 加载更多 ──────────────────────────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (loadingMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/news?cursor=${nextCursor}&_t=${Date.now()}${localStorage.getItem('userId') ? '&userId=' + localStorage.getItem('userId') : ''}`);
      if (res.ok) {
        const rj = await res.json();
        const mapped = (rj.data || []).map(mapApiItemToCard);
        setNews(prev => {
          const ids = new Set(mapped.map((n: NewsCardItem) => n.id));
          return [...prev.filter(n => !ids.has(n.id)), ...mapped];
        });
        setNextCursor(rj.nextCursor || null);
      }
    } catch {}
    finally { setLoadingMore(false); }
  }, [loadingMore, nextCursor]);

  useEffect(() => {
    const ob = new IntersectionObserver(
      entries => { if (entries[0].isIntersecting) loadMore(); },
      { threshold: 0.1 }
    );
    if (observerTarget.current) ob.observe(observerTarget.current);
    return () => ob.disconnect();
  }, [loadMore]);

  // ── 市场情绪 ──────────────────────────────────────────────────────────────
  const overallSentiment = news.reduce((acc, n) => {
    if (["超利好", "利好", "正面"].includes(n.sentiment)) return acc + 1;
    if (["超利空", "利空", "负面"].includes(n.sentiment)) return acc - 1;
    return acc;
  }, 0);
  const isPositiveMarket = overallSentiment >= 0;

  return (
    <div
      className="w-full min-h-screen pb-20 transition-colors mx-auto max-w-[48rem] border-x shadow-sm"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-subtle)" }}
    >
      {/* ── 顶部导航栏 ─────────────────────────────────────── */}
      <header
        className="sticky top-0 z-20 backdrop-blur-xl transition-colors"
        style={{
          background: "rgba(255,255,255,0.88)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div className="px-4 h-14 flex items-center justify-between gap-3">
          {/* Logo + 标题 */}
          <div className="flex items-center gap-2.5">
            {/* Logo —— 始终圆形容器 */}
            {!configLoaded ? (
              <div className="w-10 h-10 rounded-full animate-pulse shrink-0" style={{ background: "var(--bg-elevated)" }} />
            ) : appBranding.app_logo_url ? (
              <div className="relative w-10 h-10 rounded-full overflow-hidden flex items-center justify-center shrink-0"
                style={{ border: "1px solid var(--border-subtle)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={appBranding.app_logo_url} alt="App Logo" className="w-full h-full object-cover" />
              </div>
            ) : (
              /* 波浪水位 Logo */
              <div
                className="relative w-10 h-10 rounded-full overflow-hidden shrink-0 flex items-center justify-center"
                style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}
              >
                <div
                  className="absolute opacity-50 transition-colors duration-700"
                  style={{
                    inset: 0, top: "30%",
                    background: isPositiveMarket ? "#DC2626" : "#16A34A",
                    animation: "wave 3s infinite linear",
                    borderRadius: "40%", transformOrigin: "50% 50%",
                  }}
                />
                <div
                  className="absolute opacity-25 transition-colors duration-700"
                  style={{
                    inset: 0, top: "40%",
                    background: isPositiveMarket ? "#EF4444" : "#22C55E",
                    animation: "wave 4.5s infinite linear",
                    borderRadius: "45%", transformOrigin: "50% 50%",
                  }}
                />
              </div>
            )}

            {/* 应用名称 + 副标题 */}
            <div className="flex flex-col justify-center items-start">
              {!configLoaded ? (
                <div className="flex flex-col gap-1.5 items-start">
                  <div className="w-20 h-4 rounded animate-pulse" style={{ background: "var(--bg-elevated)" }} />
                  <div className="w-14 h-3 rounded animate-pulse" style={{ background: "var(--bg-elevated)" }} />
                </div>
              ) : (
                <>
                  {appBranding.app_name_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={appBranding.app_name_image_url} alt="App Name" className="h-[22px] object-contain object-left block" />
                  ) : (
                    <h1 className="text-xl font-bold text-slate-800 tracking-tight"
                      style={{
                        color: "var(--text-primary)",
                        fontFamily: "var(--font-nyt-serif)",
                        ...(appBranding.app_name_font  ? { fontFamily: appBranding.app_name_font }  : {}),
                        ...(appBranding.app_name_size  ? { fontSize: appBranding.app_name_size }    : {}),
                        ...(appBranding.app_name_color ? { color: appBranding.app_name_color }      : {}),
                      }}
                    >
                      {appBranding.app_name || "OpenTick"}
                    </h1>
                  )}
                  <p
                    className="text-[10px] leading-tight"
                    style={{
                      color: "var(--text-muted)",
                      ...(appBranding.app_desc_font  ? { fontFamily: appBranding.app_desc_font }  : {}),
                      ...(appBranding.app_desc_size  ? { fontSize: appBranding.app_desc_size }    : {}),
                      ...(appBranding.app_desc_color ? { color: appBranding.app_desc_color }      : {}),
                    }}
                  >
                    {appBranding.app_desc || "实时量化分析"}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* 右：处理速度 + 主题切换 */}
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end">
              <div className="flex items-end gap-[3px] h-4 mb-0.5">
                {[...Array(5)].map((_, i) => (
                  <div
                    key={i}
                    className="rounded-t-sm"
                    style={{
                      width: 3,
                      height: "100%",
                      background: "var(--text-muted)",
                      animation: "pulse-bar 1.5s infinite alternate",
                      animationDelay: `${i * 0.2}s`,
                    }}
                  />
                ))}
              </div>
              <span className="text-[9px] font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
                处理中 {processingSpeed} 条/分钟
              </span>
            </div>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* ── 新闻信息流 ─────────────────────────────────────── */}
      <main className="px-4 pt-3 pb-4">
        {/* 免责声明 */}
        <div className="flex justify-center mb-3">
          <span className="text-[10px] flex items-center gap-1 opacity-80" style={{ color: "var(--text-muted)" }}>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            相关分析由 AI 自动生成仅供参考，不构成投资建议
          </span>
        </div>
        {loading ? (
          <div className="space-y-0 pt-1">
            {[...Array(4)].map((_, i) => <NewsCardSkeleton key={i} />)}
          </div>
        ) : news.length > 0 ? (
          <div className="space-y-0">
            {news.map(item => <NewsCard key={item.id} item={item} />)}

            {/* 加载更多 / 到底标记 */}
            <div ref={observerTarget} className="py-6 flex justify-center">
              {nextCursor ? (
                loadingMore ? (
                  <div
                    className="w-4 h-4 rounded-full border-2 border-t-transparent animate-spin"
                    style={{ borderColor: "var(--border-muted)", borderTopColor: "var(--accent)" }}
                  />
                ) : (
                  <span className="text-xs" style={{ color: "var(--text-muted)" }}>向下滑动加载更多</span>
                )
              ) : (
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>— 已加载全部资讯 —</span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" style={{ color: "var(--text-muted)" }}>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>暂无资讯</p>
          </div>
        )}
      </main>
    </div>
  );
}
