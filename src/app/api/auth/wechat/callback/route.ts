import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/auth/wechat/callback
 * 微信 OAuth 授权回调（由微信服务器重定向至此）
 *
 * 查询参数：code（微信授权码）、state（本系统生成的 UUID 用于防 CSRF）
 *
 * 生产流程：
 * 1. 用 code + AppID + AppSecret 换取 access_token + openid
 * 2. 用 access_token + openid 获取用户头像/昵称
 * 3. upsert User
 * 4. 更新 WechatState.confirmed = true，写入 userId
 * 5. 重定向到前端登录成功页
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code  = searchParams.get("code");
  const state = searchParams.get("state");

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";

  // 校验 state 防 CSRF
  if (!state) {
    return NextResponse.redirect(`${baseUrl}/login?error=invalid_state`);
  }

  const stateRecord = await prisma.wechatState.findUnique({ where: { state } });
  if (!stateRecord || new Date() > stateRecord.expiresAt) {
    return NextResponse.redirect(`${baseUrl}/login?error=state_expired`);
  }

  if (!code) {
    // 用户拒绝授权
    return NextResponse.redirect(`${baseUrl}/login?error=access_denied`);
  }

  try {
    let openId: string;
    let nickname: string | undefined;
    let avatar:   string | undefined;

    // 读取配置
    const settings = await prisma.setting.findMany({
      where: { id: { in: ["wechat_web_app_id", "wechat_web_app_secret"] } },
    });
    const cfg: Record<string, string> = {};
    settings.forEach((s) => { cfg[s.id] = s.value; });

    if (cfg["wechat_web_app_id"] && cfg["wechat_web_app_secret"]) {
      // ── 生产模式：用 code 换 access_token ──────────────────────────────────
      const tokenRes = await fetch(
        `https://api.weixin.qq.com/sns/oauth2/access_token?` +
        `appid=${cfg["wechat_web_app_id"]}&secret=${cfg["wechat_web_app_secret"]}` +
        `&code=${code}&grant_type=authorization_code`
      );
      const tokenData = await tokenRes.json();

      if (tokenData.errcode) {
        throw new Error(`微信 token 换取失败: ${tokenData.errmsg}`);
      }

      openId = tokenData.openid;

      // 获取用户信息
      const userInfoRes = await fetch(
        `https://api.weixin.qq.com/sns/userinfo?access_token=${tokenData.access_token}&openid=${openId}&lang=zh_CN`
      );
      const userInfoData = await userInfoRes.json();
      nickname = userInfoData.nickname;
      avatar   = userInfoData.headimgurl;
    } else {
      // ── 演示模式：生成虚拟微信用户 ─────────────────────────────────────────
      // NOTE: 演示模式下 code 作为随机 seed 使用
      openId   = `wx_demo_${code.slice(0, 12)}`;
      nickname = `微信用户_${code.slice(0, 6)}`;
      avatar   = `https://api.dicebear.com/7.x/avataaars/svg?seed=${openId}`;
    }

    // upsert 用户
    const user = await prisma.user.upsert({
      where: { openId },
      update: {
        name:   nickname,
        avatar: avatar,
      },
      create: {
        openId,
        name:      nickname,
        avatar:    avatar,
        loginType: "wechat",
      },
      include: { subscriptions: true },
    });

    // 标记 state 为已确认，写入 userId 供轮询接口读取
    await prisma.wechatState.update({
      where: { state },
      data: { confirmed: true, userId: user.id },
    });

    // 重定向到前端（带 userId 参数，前端写入 localStorage 后跳回目标页）
    return NextResponse.redirect(
      `${baseUrl}/login/wechat-success?userId=${user.id}`
    );
  } catch (error: any) {
    console.error("GET /api/auth/wechat/callback Error:", error);
    return NextResponse.redirect(`${baseUrl}/login?error=server_error`);
  }
}
