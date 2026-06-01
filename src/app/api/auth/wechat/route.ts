import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";

/**
 * 读取后台配置的微信开放平台 AppID
 * 若未配置则返回 null（演示模式）
 */
async function getWechatWebConfig() {
  const settings = await prisma.setting.findMany({
    where: { id: { in: ["wechat_web_app_id", "wechat_web_app_secret"] } },
  });
  const map: Record<string, string> = {};
  settings.forEach((s) => { map[s.id] = s.value; });
  return {
    appId:     map["wechat_web_app_id"]     || null,
    appSecret: map["wechat_web_app_secret"] || null,
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  // ── 生成二维码 URL ──────────────────────────────────────────────────────────
  if (action === "qr") {
    const state     = randomUUID();
    const expiresAt = new Date(Date.now() + 3 * 60 * 1000); // 3 分钟有效

    await prisma.wechatState.create({ data: { state, expiresAt } });

    const { appId } = await getWechatWebConfig();

    if (appId) {
      // NOTE: 生产模式 — 使用微信开放平台 API 生成带参数二维码
      // 真实 URL 格式：https://open.weixin.qq.com/connect/qrconnect?appid=xxx&redirect_uri=xxx&response_type=code&scope=snsapi_login&state=xxx
      const redirectUri = encodeURIComponent(
        `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/auth/wechat/callback`
      );
      const qrUrl = `https://open.weixin.qq.com/connect/qrconnect?appid=${appId}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_login&state=${state}#wechat_redirect`;

      return NextResponse.json({ state, qrUrl, mode: "real" });
    }

    // NOTE: 演示模式 — 返回模拟二维码（UI 层渲染占位动画，state 仍登记有效）
    return NextResponse.json({ state, qrUrl: null, mode: "demo" });
  }

  // ── 轮询确认状态 ────────────────────────────────────────────────────────────
  if (action === "poll") {
    const state = searchParams.get("state");
    if (!state) {
      return NextResponse.json({ error: "缺少 state 参数" }, { status: 400 });
    }

    const record = await prisma.wechatState.findUnique({ where: { state } });

    if (!record) {
      return NextResponse.json({ status: "invalid" });
    }
    if (new Date() > record.expiresAt) {
      return NextResponse.json({ status: "expired" });
    }
    if (record.confirmed && record.userId) {
      // 已确认 — 返回用户信息
      const user = await prisma.user.findUnique({
        where: { id: record.userId },
        include: { subscriptions: true },
      });
      // 清理已确认的 state 记录
      await prisma.wechatState.delete({ where: { state } }).catch(() => {});
      return NextResponse.json({ status: "confirmed", user });
    }

    return NextResponse.json({ status: "pending" });
  }

  return NextResponse.json({ error: "无效的 action 参数" }, { status: 400 });
}
