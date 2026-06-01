"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Search, BellOff } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NewsCard, NewsCardSkeleton, mapApiItemToCard, NewsCardItem } from "@/components/NewsCard";

export default function FollowPage() {
  const [keyword, setKeyword]           = useState("");
  const [news, setNews]                 = useState<any[]>([]);
  const [loading, setLoading]           = useState(false);
  const [nextCursor, setNextCursor]     = useState<number | null>(null);
  const [loadingMore, setLoadingMore]   = useState(false);
  const observerTarget                  = useRef<HTMLDivElement>(null);

  const [suggestions, setSuggestions]     = useState<any[]>([]);
  const [showSuggestions, setShowSugg]    = useState(false);
  const [isTyping, setIsTyping]           = useState(false);
  const [selectedType, setSelectedType]   = useState<string | null>(null);
  const searchTimeoutRef                  = useRef<NodeJS.Timeout | null>(null);

  const currentUserId = 1;

  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [activeFilter, setActiveFilter]   = useState<string | null>(null);
  const [feedType, setFeedType]           = useState<"important" | "neutral">("important");

  // 搜索输入处理
  const handleKeywordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setKeyword(val);
    setSelectedType(null);

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (!val.trim()) {
      setSuggestions([]);
      setShowSugg(false);
      return;
    }
    setIsTyping(true);
    setShowSugg(true);

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res  = await fetch(`/api/subscribe/suggestions?q=${encodeURIComponent(val)}`);
        const data = await res.json();
        if (data.success) setSuggestions(data.data || []);
      } catch (err) {
        console.error("fetch suggestions error", err);
      } finally {
        setIsTyping(false);
      }
    }, 300);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && keyword.trim()) {
      setActiveFilter(keyword.trim());
      setShowSugg(false);
    }
  };

  // 获取关注列表
  const fetchSubs = async () => {
    try {
      const res  = await fetch(`/api/subscribe?userId=${currentUserId}&_t=${Date.now()}`);
      const data = await res.json();
      if (data.success) {
        setSubscriptions(data.data || []);
        if (data.data && data.data.length > 0) {
          setActiveFilter((prev) => {
            if (prev) return prev;
            return data.data[0].targetId;
          });
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => { fetchSubs(); }, []);

  // 关注新闻流（SSE 事件驱动，替代 5 秒盲轮询）
  // NOTE: 监听 TabBar 全局 SSE 派发的 'sse:new_news' 事件，有新内容时才拉取
  useEffect(() => {
    if (activeFilter) {
      fetchFollowedNews();

      const handler = () => fetchFollowedNews(true);
      window.addEventListener('sse:new_news', handler);
      return () => window.removeEventListener('sse:new_news', handler);
    } else {
      setNews([]);
    }
  }, [activeFilter, feedType]);

  const fetchFollowedNews = async (silent = false) => {
    if (!activeFilter) return;
    if (!silent) setLoading(true);
    try {
      const typeParam = feedType === "neutral" ? "&type=neutral" : "";
      const res   = await fetch(`/api/news?filter=${encodeURIComponent(activeFilter)}${typeParam}&_t=${Date.now()}`, { cache: "no-store" });
      const result = await res.json();
      const mapped = (result.data || []).map(mapApiItemToCard);
      if (!silent) {
        setNews(mapped);
        setNextCursor(result.nextCursor || null);
      } else {
        setNews((prev) => {
          const existingIds = new Set(prev.map((n: any) => n.id));
          const newItems    = mapped.filter((n: NewsCardItem) => !existingIds.has(n.id));
          return [...newItems, ...prev];
        });
      }
    } catch (e) {
      console.error(e);
    }
    if (!silent) setLoading(false);
  };

  const loadMore = useCallback(async () => {
    if (loadingMore || !nextCursor || !activeFilter) return;
    setLoadingMore(true);
    try {
      const typeParam = feedType === "neutral" ? "&type=neutral" : "";
      const res    = await fetch(`/api/news?filter=${encodeURIComponent(activeFilter)}&cursor=${nextCursor}${typeParam}&_t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const result = await res.json();
        const mapped = (result.data || []).map(mapApiItemToCard);
        setNews((prev) => {
          const newIds = new Set(mapped.map((n: NewsCardItem) => n.id));
          return [...prev.filter((n: any) => !newIds.has(n.id)), ...mapped];
        });
        setNextCursor(result.nextCursor || null);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, nextCursor, activeFilter, feedType]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore(); },
      { threshold: 0.1 }
    );
    if (observerTarget.current) observer.observe(observerTarget.current);
    return () => observer.disconnect();
  }, [loadMore]);

  // 订阅/取消订阅
  const handleSubscribe = async (targetItem?: { name: string; type: string }) => {
    const targetName = targetItem?.name || (keyword.trim() !== "" ? keyword.trim() : activeFilter);
    const type = targetItem?.type || selectedType || (/^\d+$/.test(targetName || "") ? "STOCK" : "INDUSTRY");

    if (!targetName) return;

    // 检查是否为取消关注操作
    const isUnfollowing = subscriptions.some((s) => s.type === type && s.targetId === targetName);
    if (isUnfollowing) {
      if (!window.confirm(`确定要取消关注 "${targetName}" 吗？`)) {
        return;
      }
    }

    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, type, targetId: targetName }),
      });
      const data = await res.json();

      if (data.success) {
        // 已根据需求移除 `alert(data.message);`

        const resList = await fetch(`/api/subscribe?userId=${currentUserId}&_t=${Date.now()}`);
        const dataList = await resList.json();
        const newSubs = dataList.success ? (dataList.data || []) : [];
        setSubscriptions(newSubs);

        if (data.isSubscribed) {
          setActiveFilter(targetName);
          setKeyword(targetName);
        } else {
          if (activeFilter === targetName) {
            if (newSubs.length > 0) {
              setActiveFilter(newSubs[0].targetId);
              setKeyword(newSubs[0].targetId);
            } else {
              setActiveFilter(null);
              setKeyword("");
            }
          }
        }
      } else {
        alert(data.error);
      }
    } catch (e) {
      alert("操作失败");
    }
  };

  return (
    <div
      className="w-full min-h-screen pb-20 transition-colors mx-auto max-w-[48rem] border-x shadow-sm"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-subtle)" }}
    >
      {/* ── 顶部头部（搜索 + 关注列表）─────────────────────── */}
      <header
        className="sticky top-0 z-10 backdrop-blur-xl transition-colors"
        style={{
          background: "rgba(255,255,255,0.88)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        {/* 标题行 */}
        <div className="px-4 h-14 flex items-center">
          <h1 className="flex-1 text-center text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            我的关注
          </h1>
          <ThemeToggle />
        </div>

        {/* 搜索栏 */}
        <div className="px-4 pb-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="text"
              value={keyword}
              onChange={handleKeywordChange}
              onKeyDown={handleKeyDown}
              onFocus={() => { if (keyword.trim() && suggestions.length > 0) setShowSugg(true); }}
              onBlur={() => setTimeout(() => setShowSugg(false), 200)}
              placeholder="搜索股票/行业板块"
              className="w-full py-2 pl-9 pr-4 rounded-xl text-[13px] outline-none transition-colors"
              style={{
                background: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />

            {/* 搜索建议下拉 */}
            {showSuggestions && keyword.trim() !== "" && (
              <div
                className="absolute top-full left-0 right-0 mt-1.5 rounded-xl shadow-xl overflow-hidden z-20"
                style={{ background: "var(--bg-surface)", border: "1px solid var(--border-muted)" }}
              >
                {isTyping ? (
                  <div className="px-4 py-3 text-[12px]" style={{ color: "var(--text-muted)" }}>
                    搜索中...
                  </div>
                ) : suggestions.length === 0 ? (
                  <div className="px-4 py-3 text-[12px]" style={{ color: "var(--text-muted)" }}>
                    未找到匹配，回车直接搜索
                  </div>
                ) : (
                  <ul className="max-h-56 overflow-y-auto">
                    {suggestions.map((item, index) => (
                      <li
                        key={index}
                        onClick={() => {
                          setKeyword(item.name);
                          setSelectedType(item.type);
                          setActiveFilter(item.name);
                          setShowSugg(false);
                        }}
                        className="px-4 py-2.5 flex items-center justify-between cursor-pointer transition-colors hover:opacity-80"
                        style={{ borderBottom: "1px solid var(--border-subtle)" }}
                      >
                        <div className="pointer-events-none">
                          <span className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
                            {item.name}
                          </span>
                          {item.extra && (
                            <span className="ml-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                              {item.extra}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[10px] px-2 py-0.5 rounded-full"
                            style={{
                              background: "var(--bg-elevated)",
                              color: "var(--text-muted)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            {item.type === "STOCK" ? "股票" : "行业"}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSubscribe(item);
                              setShowSugg(false);
                            }}
                            className="w-6 h-6 rounded-full flex items-center justify-center text-sm font-bold transition-colors"
                            style={{ background: "var(--accent)", color: "white" }}
                            title="快速关注"
                          >
                            +
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* 搜索按钮 */}
          <button
            onClick={() => {
              if (keyword.trim()) {
                setActiveFilter(keyword.trim());
                setShowSugg(false);
              }
            }}
            className="shrink-0 px-4 py-2 rounded-xl text-[13px] font-medium transition-all"
            style={{
              background: "var(--accent)",
              color: "white",
            }}
          >
            搜索
          </button>
        </div>

        {/* 关注标签 Tab 栏 */}
        {(subscriptions.length > 0 || activeFilter) && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-4 pb-3">
            {/* 当前搜索预览项（未关注）*/}
            {activeFilter && !subscriptions.some((s) => s.targetId === activeFilter) && (
              <button
                className="flex items-center gap-1 shrink-0 text-[11px] px-3 py-1.5 rounded-full font-medium"
                style={{ background: "var(--accent)", color: "white" }}
              >
                🔍 {activeFilter}
              </button>
            )}

            {subscriptions.map((item) => {
              const isSelected = activeFilter === item.targetId;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveFilter(item.targetId);
                    setKeyword(item.targetId);
                  }}
                  className="flex items-center gap-1 shrink-0 text-[11px] px-3 py-1.5 rounded-full transition-all"
                  style={
                    isSelected
                      ? { background: "var(--text-primary)", color: "var(--bg-surface)", fontWeight: 600 }
                      : {
                          background: "var(--bg-elevated)",
                          color: "var(--text-secondary)",
                          border: "1px solid var(--border-subtle)",
                        }
                  }
                >
                  <span>
                    {item.type === "STOCK" ? "$" : "#"}{item.targetId}
                  </span>
                  {isSelected && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSubscribe({ name: item.targetId, type: item.type });
                      }}
                      className="ml-0.5 w-3.5 h-3.5 flex items-center justify-center rounded-full text-[10px] transition-colors"
                      style={{ background: "rgba(255,255,255,0.2)" }}
                      title="取消关注"
                    >
                      ×
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* ── 信息流主体 ─────────────────────────────────────── */}
      <div className="px-4 pt-3">
        {/* 分类切换 */}
        {(subscriptions.length > 0 || activeFilter) && (
          <div className="flex gap-2 mb-3">
            {(["important", "neutral"] as const).map((type) => (
              <button
                key={type}
                onClick={() => setFeedType(type)}
                className="text-[12px] px-3 py-1.5 rounded-lg font-medium transition-all"
                style={
                  feedType === type
                    ? { background: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--border-muted)", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }
                    : { color: "var(--text-muted)" }
                }
              >
                {type === "important" ? "核心动态" : "中性信息"}
              </button>
            ))}
          </div>
        )}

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
          /* 骨架屏 */
          <div className="space-y-0">
            {[...Array(3)].map((_, i) => <NewsCardSkeleton key={i} />)}
          </div>
        ) : news.length === 0 ? (
          /* 空态 */
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <BellOff className="w-10 h-10 opacity-20" style={{ color: "var(--text-muted)" }} />
            <p className="text-sm text-center" style={{ color: "var(--text-muted)" }}>
              {activeFilter
                ? `暂无关于"${activeFilter}"的资讯`
                : "搜索股票或行业，开始关注"}
            </p>
          </div>
        ) : (
          <div className="space-y-0">
            {news.map((item: NewsCardItem) => (
              // NOTE: activeFilter 传入 activeEntity，NewsCard 会优先展示该实体视角的判定
              // 若该实体无独立判定（旧数据或规则命中），自动降级为整体判定
              <NewsCard key={item.id} item={item} activeEntity={activeFilter ?? undefined} />
            ))}

            {/* 加载更多 / 结束标记 —— 始终渲染以确保 ref 不断链 */}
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
        )}
      </div>
    </div>
  );
}
