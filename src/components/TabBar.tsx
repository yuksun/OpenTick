"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { useSSE } from "@/lib/use-sse";

/** 资讯图标 */
function IconFeed({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.5}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

/** 关注图标 */
function IconFollow({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={active ? 0 : 1.5}>
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

/** 简报图标 */
function IconBrief({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 18v-1" />
      <path d="M12 18v-6" />
      <path d="M16 18v-3" />
    </svg>
  );
}

/** 我的图标 */
function IconProfile({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.5}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
    </svg>
  );
}

export function TabBar() {
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);
  const [hasNewBrief, setHasNewBrief] = useState(false);
  const [hasNewFollow, setHasNewFollow] = useState(false);
  const [hasNewProfileMsg, setHasNewProfileMsg] = useState(false);

  // 初始化：读取 userId 并做一次初始状态检查
  useEffect(() => {
    const uid = localStorage.getItem("userId") || "";
    setUserId(uid || null);

    // 版本更新红点（纯本地判断）
    const seenVer = localStorage.getItem("seenVersionUpdate");
    setHasNewProfileMsg(seenVer !== "true");

    if (!uid) return;

    // 初次加载：用本地时间戳快速判断是否有未读内容
    // NOTE: SSE 只推"新到达"的事件，历史未读状态仍需初始化时检查一次
    const checkInitialState = async () => {
      // 关注页初始检查
      try {
        const timestamp = Date.now();
        const res = await fetch(`/api/news?userId=${uid}&filter=followed&limit=1&t=${timestamp}`, { cache: 'no-store' });
        const data = await res.json();
        if (data.data?.[0]) {
          const latestNewsTime = new Date(data.data[0].createdAt).getTime();
          const lastSeen = Number(localStorage.getItem(`lastSeenFollow_${uid}`) || "0");
          if (latestNewsTime > lastSeen) setHasNewFollow(true);
        }
      } catch { /* 静默忽略 */ }

      // 简报初始检查
      try {
        const timestamp = Date.now();
        const res = await fetch(`/api/brief/check?userId=${uid}&t=${timestamp}`, { cache: 'no-store' });
        const data = await res.json();
        if (data.success) {
          // 记录与服务器的时钟偏差，解决客户端时间不准导致红点逻辑失效
          const skew = data.serverTime ? data.serverTime - Date.now() : 0;
          localStorage.setItem('clockSkew', skew.toString());

          if (data.latestBriefTime) {
            const lastSeen = Number(localStorage.getItem(`lastSeenBrief_${uid}`) || "0");
            if (data.latestBriefTime > lastSeen) setHasNewBrief(true);
          }
        }
      } catch { /* 静默忽略 */ }
    };

    checkInitialState();
  }, []);

  // 切换到关注页时：清除红点 + 更新已读时间戳
  useEffect(() => {
    const skew = Number(localStorage.getItem('clockSkew') || "0");
    const serverNow = Date.now() + skew;
    
    if (pathname === "/follow" && userId) {
      setHasNewFollow(false);
      localStorage.setItem(`lastSeenFollow_${userId}`, serverNow.toString());
    }
    if (pathname === "/brief" && userId) {
      setHasNewBrief(false);
      localStorage.setItem(`lastSeenBrief_${userId}`, serverNow.toString());
    }
  }, [pathname, userId]);

  // SSE 事件处理：服务端推送新资讯时立即点亮红点
  const handleNewNews = useCallback(() => {
    const skew = Number(localStorage.getItem('clockSkew') || "0");
    const serverNow = Date.now() + skew;
    
    if (pathname !== "/follow") {
      setHasNewFollow(true);
    } else if (userId) {
      localStorage.setItem(`lastSeenFollow_${userId}`, serverNow.toString());
    }
    // NOTE: 派发全局自定义事件，让首页/关注页等组件可以监听并刷新数据，
    //       无需各自建立独立 SSE 连接
    window.dispatchEvent(new CustomEvent('sse:new_news'));
  }, [pathname, userId]);

  // SSE 事件处理：服务端推送新简报时立即点亮红点
  const handleNewBrief = useCallback(() => {
    const skew = Number(localStorage.getItem('clockSkew') || "0");
    const serverNow = Date.now() + skew;
    
    if (pathname !== "/brief") {
      setHasNewBrief(true);
    } else if (userId) {
      localStorage.setItem(`lastSeenBrief_${userId}`, serverNow.toString());
    }
    window.dispatchEvent(new CustomEvent('sse:new_brief'));
  }, [pathname, userId]);

  // NOTE: 核心替换点——原 setInterval 60s 轮询改为 SSE 长连接事件驱动
  //       零轮询，服务端有新内容时才触发，彻底消除无效请求
  useSSE({
    userId,
    onNewNews: handleNewNews,
    onNewBrief: handleNewBrief,
  });

  if (pathname?.startsWith("/admin")) {
    return null;
  }

  const tabs = [
    { href: "/",       label: "资讯",  Icon: IconFeed },
    { href: "/follow", label: "关注",  Icon: IconFollow, badge: hasNewFollow },
    { href: "/brief",  label: "简报",  Icon: IconBrief,  badge: hasNewBrief },
    { href: "/profile",label: "我的",  Icon: IconProfile, badge: hasNewProfileMsg },
  ];

  return (
    <nav
      className="fixed bottom-0 w-full max-w-[48rem] left-1/2 -translate-x-1/2 z-30 pb-safe border-x border-t"
      style={{
        background: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex justify-around items-stretch h-14 px-1">
        {tabs.map(({ href, label, Icon, badge }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className="relative flex flex-col items-center justify-center flex-1 gap-1 transition-all duration-200"
              style={{
                color: active ? "var(--accent)" : "var(--text-muted)",
              }}
            >
              {/* 顶部激活指示线 */}
              {active && (
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2 rounded-b-full transition-all"
                  style={{
                    width: 24,
                    height: 2,
                    background: "var(--accent)",
                  }}
                />
              )}

              {/* 图标区域 */}
              <span className="relative">
                <Icon active={active} />
                {badge && (
                  <span
                    className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border-2"
                    style={{
                      background: "#EF4444",
                      borderColor: "var(--bg-surface)",
                    }}
                  />
                )}
              </span>

              <span className="text-[10px] font-medium tracking-wide">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
