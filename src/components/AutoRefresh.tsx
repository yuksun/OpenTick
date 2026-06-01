"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AutoRefresh({ interval = 5000 }: { interval?: number }) {
  const router = useRouter();

  useEffect(() => {
    const id = setInterval(() => {
      // router.refresh() 会在后台重新获取服务器组件数据，而不会导致页面闪烁或丢失客户端状态
      try {
        if (router?.refresh) {
          router.refresh();
        }
      } catch (err) {
        console.warn("AutoRefresh error:", err);
      }
    }, interval);

    return () => clearInterval(id);
  }, [interval, router]);

  return null; // 这个组件不渲染任何可见内容
}
