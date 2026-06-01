"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

/** 
 * 微信 OAuth 回调后的中转页
 * URL: /login/wechat-success?userId=xxx
 * 将 userId 写入 localStorage 后跳回来源页
 */
function WechatSuccessContent() {
  const router       = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const userId   = searchParams.get("userId");
    const redirect = searchParams.get("redirect") ?? "/profile";

    if (userId) {
      localStorage.setItem("userId", userId);
    }
    // 短暂停留后跳转，让用户看到成功提示
    const t = setTimeout(() => router.replace(redirect), 1500);
    return () => clearTimeout(t);
  }, [router, searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-white dark:bg-black font-[family-name:var(--font-nyt-serif)]">
      <div className="flex flex-col items-center gap-6 text-center px-8 py-10 border border-black dark:border-white">
        <div className="w-20 h-20 border-2 border-black dark:border-white bg-transparent flex items-center justify-center text-4xl text-black dark:text-white">
          ✓
        </div>
        <h1 className="text-2xl font-bold uppercase tracking-widest text-black dark:text-white">微信登录成功</h1>
        <p className="text-gray-500 text-sm font-mono uppercase tracking-widest">正在跳转...</p>
        <div className="w-6 h-6 border-2 border-transparent border-t-black dark:border-t-white rounded-full animate-spin" />
      </div>
    </div>
  );
}

export default function WechatSuccessPage() {
  return (
    <Suspense>
      <WechatSuccessContent />
    </Suspense>
  );
}
