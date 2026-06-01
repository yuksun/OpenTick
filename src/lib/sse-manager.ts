/**
 * SSE 连接管理器（全局单例）
 * NOTE: 运行在 Next.js 进程中，跨请求共享。
 *       维护所有在线用户的 SSE 推流控制器，支持按用户精确推送事件。
 *
 * 连接生命周期：
 *   subscribe()   → 用户建立 SSE 连接时注册
 *   unsubscribe() → 用户断开（页面关闭/网络中断/超时）时注销
 *   push()        → 向指定用户推送事件
 *   broadcast()   → 向所有在线用户广播事件
 */

export interface SSEClient {
  userId: number;
  /** 该用户关注的 stock targetId 列表（字符串） */
  stocks: string[];
  /** 该用户关注的 industry targetId 列表（字符串） */
  industries: string[];
  /** 推送数据的函数（将数据序列化为 SSE 格式并写入流） */
  send: (event: SSEEvent) => void;
  /** 最后活跃时间，用于检测僵尸连接 */
  connectedAt: number;
}

export interface SSEEvent {
  /** 事件类型 */
  type: 'new_news' | 'new_brief' | 'heartbeat';
  /** 事件携带的数据（可选） */
  data?: Record<string, unknown>;
}

// NOTE: 使用 Map<userId, SSEClient[]> 支持同一用户多端（多个标签页）同时在线
const clients = new Map<number, SSEClient[]>();

/**
 * 注册一个新的 SSE 客户端连接
 */
export function subscribe(client: SSEClient): void {
  const existing = clients.get(client.userId) ?? [];
  existing.push(client);
  clients.set(client.userId, existing);
  console.log(`[SSE] User ${client.userId} connected. Total users: ${clients.size}, connections: ${getTotalConnections()}`);
}

/**
 * 注销一个 SSE 客户端连接（断开时调用）
 */
export function unsubscribe(userId: number, clientRef: SSEClient): void {
  const existing = clients.get(userId);
  if (!existing) return;
  const filtered = existing.filter((c) => c !== clientRef);
  if (filtered.length === 0) {
    clients.delete(userId);
  } else {
    clients.set(userId, filtered);
  }
  console.log(`[SSE] User ${userId} disconnected. Total users: ${clients.size}, connections: ${getTotalConnections()}`);
}

/**
 * 向指定用户的所有活跃连接推送事件
 */
export function pushToUser(userId: number, event: SSEEvent): void {
  const userClients = clients.get(userId);
  if (!userClients || userClients.length === 0) return;
  userClients.forEach((c) => {
    try {
      c.send(event);
    } catch (err) {
      console.warn(`[SSE] Failed to push to user ${userId}:`, err);
    }
  });
}

/**
 * 根据新资讯关联的股票和行业，找出所有相关订阅用户并推送
 * NOTE: 这是核心扇出逻辑：一条新闻 → 有哪些用户关注了其中任意一个标的
 *
 * @param matchedStocks   新资讯命中的股票名称列表（与 Subscription.targetId 匹配）
 * @param matchedIndustry 新资讯命中的行业名称列表（与 Subscription.targetId 匹配）
 * @param newsId          新资讯 DB id，用于前端标记
 */
export function fanOutNewsEvent(
  matchedStocks: string[],
  matchedIndustry: string[],
  newsId: number
): void {
  let notifiedCount = 0;

  clients.forEach((userClients, userId) => {
    if (userClients.length === 0) return;

    // 取第一个连接的订阅信息做判断（同一用户所有连接订阅相同）
    const { stocks, industries } = userClients[0];

    const isRelated =
      stocks.some((s) => matchedStocks.includes(s)) ||
      industries.some((ind) => matchedIndustry.includes(ind));

    if (isRelated) {
      const event: SSEEvent = {
        type: 'new_news',
        data: { newsId },
      };
      userClients.forEach((c) => {
        try {
          c.send(event);
        } catch (err) {
          console.warn(`[SSE] fanOut push failed for user ${userId}:`, err);
        }
      });
      notifiedCount++;
    }
  });

  if (notifiedCount > 0) {
    console.log(`[SSE] fanOutNewsEvent → notified ${notifiedCount} users for newsId=${newsId}`);
  }
}

/**
 * 向所有在线用户广播一个事件（例如心跳或全局公告）
 */
export function broadcast(event: SSEEvent): void {
  clients.forEach((userClients) => {
    userClients.forEach((c) => {
      try {
        c.send(event);
      } catch (err) {
        // 静默忽略推送错误，避免一个坏连接阻断广播
      }
    });
  });
}

/**
 * 更新指定用户所有连接的订阅信息（用户在 SSE 连接期间修改了订阅时调用）
 */
export function updateSubscriptions(
  userId: number,
  stocks: string[],
  industries: string[]
): void {
  const userClients = clients.get(userId);
  if (!userClients) return;
  userClients.forEach((c) => {
    c.stocks = stocks;
    c.industries = industries;
  });
}

/** 获取当前总连接数（调试用） */
export function getTotalConnections(): number {
  let total = 0;
  clients.forEach((list) => (total += list.length));
  return total;
}

/** 获取当前在线用户 ID 列表（调试用） */
export function getOnlineUserIds(): number[] {
  return [...clients.keys()];
}
