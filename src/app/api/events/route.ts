import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { subscribe, unsubscribe, SSEClient } from '@/lib/sse-manager';

export const dynamic = 'force-dynamic';

/**
 * SSE 长连接端点
 *
 * 前端通过 EventSource 连接此接口，建立持久推送通道。
 * 服务端在此：
 *   1. 验证用户身份（userId 来自 query 参数，生产环境应改为 session cookie）
 *   2. 加载用户订阅信息，注册到 sse-manager
 *   3. 开启心跳（30s），保持连接不被中间代理/防火墙断开
 *   4. 连接关闭时（req.signal abort）自动注销
 *
 * NOTE: Next.js App Router 中 SSE 需通过 ReadableStream + TransformStream 实现，
 *       不能使用 response.write()。每个连接是独立的 HTTP 响应流。
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const userIdStr = searchParams.get('userId');

  if (!userIdStr) {
    return new Response('Missing userId', { status: 400 });
  }

  const userId = parseInt(userIdStr);
  if (isNaN(userId)) {
    return new Response('Invalid userId', { status: 400 });
  }

  // 加载该用户的订阅列表，注入到连接元数据中
  let stocks: string[] = [];
  let industries: string[] = [];
  try {
    const subs = await prisma.subscription.findMany({ where: { userId } });
    stocks = subs.filter((s) => s.type === 'STOCK').map((s) => s.targetId);
    industries = subs.filter((s) => s.type === 'INDUSTRY').map((s) => s.targetId);
  } catch (err) {
    console.error(`[SSE] Failed to load subscriptions for user ${userId}:`, err);
  }

  // 构造双工流：encoder → readable（发给客户端）
  const encoder = new TextEncoder();
  let sseClientRef: SSEClient | null = null;

  const stream = new ReadableStream({
    start(controller) {
      /**
       * 将 SSEEvent 序列化为标准 SSE 格式并写入流
       * SSE 协议格式：
       *   event: <type>\n
       *   data: <json>\n
       *   \n
       */
      const send = (event: import('@/lib/sse-manager').SSEEvent) => {
        try {
          const payload = `event: ${event.type}\ndata: ${JSON.stringify(event.data ?? {})}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          // 流已关闭，忽略写入错误
        }
      };

      sseClientRef = { userId, stocks, industries, send, connectedAt: Date.now() };
      subscribe(sseClientRef);

      // 首次连接立即发送一条确认消息，让前端确认连接成功
      send({ type: 'heartbeat', data: { message: 'connected', userId } });

      // 心跳定时器：每 30s 发一次，防止连接被中间件超时断开
      const heartbeatTimer = setInterval(() => {
        try {
          send({ type: 'heartbeat', data: { ts: Date.now() } });
        } catch {
          clearInterval(heartbeatTimer);
        }
      }, 30_000);

      // 监听客户端断开事件，清理资源
      req.signal.addEventListener('abort', () => {
        clearInterval(heartbeatTimer);
        if (sseClientRef) {
          unsubscribe(userId, sseClientRef);
          sseClientRef = null;
        }
        try {
          controller.close();
        } catch {
          // 流可能已经关闭
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // NOTE: 禁止 nginx/CDN 缓冲，确保事件实时到达客户端
      'X-Accel-Buffering': 'no',
    },
  });
}
