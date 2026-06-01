import { NextRequest, NextResponse } from 'next/server';
import { fanOutNewsEvent, pushToUser } from '@/lib/sse-manager';

export const dynamic = 'force-dynamic';

/**
 * 内部通知端点（仅供同机 Worker 调用，不对外暴露）
 *
 * Worker 在成功写入新 News 后，POST 此接口传递资讯元数据。
 * Next.js 服务端根据 matchedStocks / matchedIndustry，
 * 找出所有有关注的在线用户并通过 SSE 实时推送，彻底消除客户端轮询。
 *
 * NOTE: 生产环境建议加一个 INTERNAL_SECRET 请求头校验，
 *       防止外部伪造通知请求。
 *
 * 请求体（JSON）：
 * {
 *   type: 'news' | 'brief'
 *   newsId?: number           // type=news 时必填
 *   matchedStocks?: string[]  // type=news 时必填
 *   matchedIndustry?: string[]// type=news 时必填
 *   userId?: number           // type=brief 时必填（简报是用户专属的）
 * }
 */
export async function POST(req: NextRequest) {
  // NOTE: 基础安全校验——仅允许本机调用（通过 x-internal-secret 头）
  const internalSecret = process.env.INTERNAL_SECRET;
  if (internalSecret) {
    const reqSecret = req.headers.get('x-internal-secret');
    if (reqSecret !== internalSecret) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  let body: {
    type: 'news' | 'brief';
    newsId?: number;
    matchedStocks?: string[];
    matchedIndustry?: string[];
    userId?: number;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (body.type === 'news') {
    const { newsId, matchedStocks, matchedIndustry } = body;
    if (!newsId || !matchedStocks || !matchedIndustry) {
      return NextResponse.json({ error: 'Missing news fields' }, { status: 400 });
    }

    // 扇出：一条资讯推送给所有关注了相关标的的在线用户
    fanOutNewsEvent(matchedStocks, matchedIndustry, newsId);
    return NextResponse.json({ success: true });

  } else if (body.type === 'brief') {
    const { userId } = body;
    if (!userId) {
      return NextResponse.json({ error: 'Missing userId for brief event' }, { status: 400 });
    }

    // 简报是用户专属的，只推送给对应用户
    pushToUser(userId, { type: 'new_brief', data: { userId } });
    return NextResponse.json({ success: true });

  } else {
    return NextResponse.json({ error: 'Unknown type' }, { status: 400 });
  }
}
