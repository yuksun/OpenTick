'use client';

import { useEffect, useRef, useCallback } from 'react';

export interface SSEEventPayload {
  type: 'new_news' | 'new_brief' | 'heartbeat';
  data?: Record<string, unknown>;
}

export interface UseSSEOptions {
  userId: string | null;
  onNewNews?: (data: SSEEventPayload['data']) => void;
  onNewBrief?: (data: SSEEventPayload['data']) => void;
  /** 连接断开后自动重连的最大间隔（毫秒），默认 30000 */
  maxReconnectDelayMs?: number;
}

/**
 * SSE 长连接 Hook
 *
 * 建立与 /api/events 的持久连接，接收服务端主动推送的事件。
 * 替代原有的 setInterval 轮询方案，实现真正的事件驱动红点更新。
 *
 * 特性：
 * - 指数退避自动重连（断网恢复后自动恢复连接）
 * - userId 变化时自动重建连接
 * - 组件卸载时自动关闭连接，无内存泄漏
 * - 页面重新获得焦点时检查连接健康状态
 */
export function useSSE({
  userId,
  onNewNews,
  onNewBrief,
  maxReconnectDelayMs = 30_000,
}: UseSSEOptions) {
  const esRef = useRef<EventSource | null>(null);
  // 用 ref 存回调，避免每次回调变化重建连接
  const onNewNewsRef = useRef(onNewNews);
  const onNewBriefRef = useRef(onNewBrief);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectDelayRef = useRef(3_000); // 初始重连延迟 3s

  useEffect(() => {
    onNewNewsRef.current = onNewNews;
  }, [onNewNews]);

  useEffect(() => {
    onNewBriefRef.current = onNewBrief;
  }, [onNewBrief]);

  const connect = useCallback(() => {
    if (!userId) return;

    // 关闭旧连接
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    const es = new EventSource(`/api/events?userId=${userId}`);
    esRef.current = es;

    es.addEventListener('heartbeat', () => {
      // 心跳正常，连接活跃，重置退避延迟
      reconnectDelayRef.current = 3_000;
    });

    es.addEventListener('new_news', (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data);
        onNewNewsRef.current?.(payload);
      } catch {
        // 解析失败静默忽略
      }
    });

    es.addEventListener('new_brief', (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data);
        onNewBriefRef.current?.(payload);
      } catch {
        // 解析失败静默忽略
      }
    });

    es.onerror = () => {
      // NOTE: EventSource 断开时会自动触发 onerror，
      //       浏览器原生也会尝试重连，但我们用自定义退避策略接管
      es.close();
      esRef.current = null;

      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => {
        // 指数退避：3s → 6s → 12s → ... → 上限 maxReconnectDelayMs
        reconnectDelayRef.current = Math.min(
          reconnectDelayRef.current * 2,
          maxReconnectDelayMs
        );
        connect();
      }, reconnectDelayRef.current);
    };
  }, [userId, maxReconnectDelayMs]);

  // userId 变化时重建连接
  useEffect(() => {
    if (!userId) return;
    connect();

    // 页面重新获得焦点时，如果连接已断开则主动重连
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !esRef.current) {
        reconnectDelayRef.current = 3_000; // 重置退避
        connect();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      esRef.current?.close();
      esRef.current = null;
    };
  }, [connect, userId]);
}
