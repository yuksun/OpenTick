"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// ── 类型 ──────────────────────────────────────────────────────────────────────

type LoginTab  = "phone" | "wechat";
type WechatStatus = "idle" | "loading" | "pending" | "expired" | "confirmed";

// ── 工具 ──────────────────────────────────────────────────────────────────────

/** 检测是否为手机浏览器 */
function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

// ── 手机号登录面板 ────────────────────────────────────────────────────────────

interface PhonePanelProps {
  onSuccess: (userId: number) => void;
}

function PhonePanel({ onSuccess }: PhonePanelProps) {
  const [phone,       setPhone]       = useState("");
  const [code,        setCode]        = useState("");
  const [countdown,   setCountdown]   = useState(0);
  const [sending,     setSending]     = useState(false);
  const [verifying,   setVerifying]   = useState(false);
  const [error,       setError]       = useState("");
  const [demoCode,    setDemoCode]    = useState(""); // 演示模式展示验证码
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startCountdown = () => {
    setCountdown(60);
    timerRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) { clearInterval(timerRef.current!); return 0; }
        return c - 1;
      });
    }, 1000);
  };

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  const handleSendCode = async () => {
    setError("");
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      setError("请输入正确的11位手机号");
      return;
    }
    setSending(true);
    try {
      const res  = await fetch("/api/auth/sms", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "发送失败");

      startCountdown();
      // 演示模式：直接展示验证码
      if (data.demoCode) {
        setDemoCode(data.demoCode);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async () => {
    setError("");
    if (!code || code.length !== 6) { setError("请输入6位验证码"); return; }
    setVerifying(true);
    try {
      const res  = await fetch("/api/auth/sms", {
        method:  "PUT",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ phone, code }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error ?? "验证失败");

      localStorage.setItem("userId", String(data.user.id));
      onSuccess(data.user.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 手机号输入 */}
      <div className="flex items-center bg-transparent border border-black dark:border-white focus-within:ring-1 focus-within:ring-black dark:focus-within:ring-white transition">
        <span className="px-3 text-sm font-bold text-black dark:text-white border-r border-black dark:border-white py-3 bg-gray-100 dark:bg-gray-800 shrink-0">
          +86
        </span>
        <input
          type="tel"
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
          placeholder="请输入手机号"
          className="flex-1 px-3 py-3 text-sm bg-transparent text-black dark:text-white outline-none"
        />
      </div>

      {/* 验证码输入 */}
      <div className="flex gap-2">
        <input
          type="text"
          inputMode="numeric"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="6位验证码"
          className="flex-1 bg-transparent border border-black dark:border-white px-4 py-3 text-sm text-black dark:text-white outline-none focus:ring-1 focus:ring-black dark:focus:ring-white transition tracking-widest font-mono"
        />
        <button
          type="button"
          onClick={handleSendCode}
          disabled={sending || countdown > 0}
          className="shrink-0 px-4 py-3 text-sm font-bold text-white bg-black hover:bg-gray-800 disabled:bg-gray-300 dark:text-black dark:bg-white dark:hover:bg-gray-200 dark:disabled:bg-gray-700 transition-colors whitespace-nowrap border border-black dark:border-white"
        >
          {sending ? "发送中..." : countdown > 0 ? `${countdown}s` : "获取验证码"}
        </button>
      </div>

      {/* 演示模式验证码提示 */}
      {demoCode && (
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 border border-black dark:border-white px-4 py-2.5">
          <span className="text-black dark:text-white shrink-0 font-bold">INFO</span>
          <div className="text-xs text-black dark:text-white">
            <span className="font-semibold">演示模式验证码：</span>
            <span className="font-mono font-bold text-base ml-1 tracking-widest">{demoCode}</span>
          </div>
        </div>
      )}

      {/* 错误提示 */}
      {error && (
        <p className="text-xs text-white bg-black dark:bg-white dark:text-black border border-black dark:border-white px-3 py-2 font-bold uppercase">
          ERROR: {error}
        </p>
      )}

      {/* 登录按钮 */}
      <button
        type="button"
        onClick={handleVerify}
        disabled={verifying || !phone || !code}
        className="w-full py-3.5 text-sm font-bold uppercase tracking-widest text-white bg-black hover:bg-gray-800 disabled:opacity-50 dark:text-black dark:bg-white dark:hover:bg-gray-200 transition-colors border border-black dark:border-white"
      >
        {verifying ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white/30 border-t-white dark:border-black/30 dark:border-t-black rounded-full animate-spin" />
            验证中...
          </span>
        ) : "登录 / 注册"}
      </button>

      <p className="text-center text-xs text-gray-500 font-[family-name:var(--font-nyt-sans)]">
        未注册的手机号将自动创建账号
      </p>
    </div>
  );
}

// ── 微信登录面板（桌面：二维码 / 手机：授权按钮）──────────────────────────────

interface WechatPanelProps {
  onSuccess: (userId: number) => void;
  redirectPath: string;
}

function WechatPanel({ onSuccess, redirectPath }: WechatPanelProps) {
  const [isMobile,   setIsMobile]   = useState(false);
  const [qrState,    setQrState]    = useState("");
  const [status,     setStatus]     = useState<WechatStatus>("idle");
  const [demoMode,   setDemoMode]   = useState(false);
  const [countdown,  setCountdown]  = useState(0);
  const pollRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setIsMobile(isMobileBrowser());
  }, []);

  const stopPolling = () => {
    if (pollRef.current)  clearInterval(pollRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
  };

  useEffect(() => () => stopPolling(), []);

  /** 获取微信二维码（桌面端） */
  const fetchQr = useCallback(async () => {
    stopPolling();
    setStatus("loading");
    try {
      const res  = await fetch("/api/auth/wechat?action=qr");
      const data = await res.json();
      setQrState(data.state);
      setDemoMode(data.mode === "demo");
      setStatus("pending");

      // 3 分钟倒计时
      setCountdown(180);
      timerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            stopPolling();
            setStatus("expired");
            return 0;
          }
          return c - 1;
        });
      }, 1000);

      // 每 2 秒轮询登录状态
      pollRef.current = setInterval(async () => {
        try {
          const pr   = await fetch(`/api/auth/wechat?action=poll&state=${data.state}`);
          const poll = await pr.json();
          if (poll.status === "confirmed" && poll.user) {
            stopPolling();
            setStatus("confirmed");
            localStorage.setItem("userId", String(poll.user.id));
            onSuccess(poll.user.id);
          } else if (poll.status === "expired") {
            stopPolling();
            setStatus("expired");
          }
        } catch {}
      }, 2000);
    } catch {
      setStatus("idle");
    }
  }, [onSuccess]);

  /** 演示模式：模拟扫码确认（仅开发调试用） */
  const simulateScan = async () => {
    if (!qrState) return;
    try {
      // 演示模式下直接 POST 到 callback 接口传虚拟 code
      const callbackUrl = `/api/auth/wechat/callback?code=demo_${Date.now()}&state=${qrState}`;
      await fetch(callbackUrl);
      // 等待 poll 检测到 confirmed
    } catch {}
  };

  /** 手机端：构建微信 H5 OAuth 跳转 URL */
  const handleMobileWechat = async () => {
    const res     = await fetch("/api/auth/wechat?action=qr");
    const data    = await res.json();
    const appId   = ""; // 演示模式 AppID 为空

    if (!appId) {
      // 演示模式：直接模拟生成用户
      const callbackUrl = `/api/auth/wechat/callback?code=mobile_${Date.now()}&state=${data.state}`;
      const cbRes = await fetch(callbackUrl);
      // callback 会 redirect，此处为演示直接处理
      const pollRes  = await fetch(`/api/auth/wechat?action=poll&state=${data.state}`);
      const pollData = await pollRes.json();
      if (pollData.status === "confirmed" && pollData.user) {
        localStorage.setItem("userId", String(pollData.user.id));
        onSuccess(pollData.user.id);
      }
      return;
    }

    const baseUrl     = window.location.origin;
    const redirectUri = encodeURIComponent(`${baseUrl}/login/wechat-success?redirect=${redirectPath}`);
    const oauthUrl    = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${appId}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_userinfo&state=${data.state}#wechat_redirect`;
    window.location.href = oauthUrl;
  };

  // ── 手机端 UI ───────────────────────────────────────────────────────────────
  if (isMobile) {
    return (
      <div className="space-y-4">
        <div className="bg-transparent border border-black dark:border-white p-5 text-center space-y-3">
          <div className="w-14 h-14 bg-black dark:bg-white text-white dark:text-black flex items-center justify-center mx-auto border border-black dark:border-white">
            <svg viewBox="0 0 1024 1024" className="w-8 h-8 fill-current">
              <path d="M363.315 282.88c22.682 0 44.595 2.15 65.587 6.195-20.633 16.59-33.843 41.574-33.843 69.478 0 49.306 48.742 89.293 108.902 89.293 6.656 0 13.056-.512 19.302-1.485 24.32 39.885 68.608 66.867 119.347 66.867 74.803 0 135.424-49.818 135.424-111.309 0-61.44-60.621-111.36-135.424-111.36-13.824 0-27.238 1.843-39.782 5.171C568.166 211.302 473.446 153.6 363.315 153.6 200.294 153.6 68.25 259.072 68.25 389.12c0 74.086 39.834 140.237 101.99 184.269l-26.061 79.411 93.645-46.746c38.707 11.213 80.947 17.51 125.491 17.51 5.99 0 11.93-.205 17.818-.563-30.771-22.374-50.637-55.91-50.637-93.542 0-67.43 66.611-122.112 148.838-122.112z"/>
            </svg>
          </div>
          <p className="text-sm text-black dark:text-white font-bold">
            点击下方按钮，将跳转至微信进行授权
          </p>
        </div>

        <button
          type="button"
          onClick={handleMobileWechat}
          className="w-full py-4 text-sm font-bold tracking-widest uppercase text-white bg-black hover:bg-gray-800 dark:text-black dark:bg-white dark:hover:bg-gray-200 transition-colors flex items-center justify-center gap-2 border border-black dark:border-white"
        >
          <svg viewBox="0 0 1024 1024" className="w-5 h-5 fill-current">
            <path d="M363.315 282.88c22.682 0 44.595 2.15 65.587 6.195-20.633 16.59-33.843 41.574-33.843 69.478 0 49.306 48.742 89.293 108.902 89.293 6.656 0 13.056-.512 19.302-1.485 24.32 39.885 68.608 66.867 119.347 66.867 74.803 0 135.424-49.818 135.424-111.309 0-61.44-60.621-111.36-135.424-111.36-13.824 0-27.238 1.843-39.782 5.171C568.166 211.302 473.446 153.6 363.315 153.6 200.294 153.6 68.25 259.072 68.25 389.12c0 74.086 39.834 140.237 101.99 184.269l-26.061 79.411 93.645-46.746c38.707 11.213 80.947 17.51 125.491 17.51 5.99 0 11.93-.205 17.818-.563-30.771-22.374-50.637-55.91-93.542 0-67.43 66.611-122.112 148.838-122.112z"/>
          </svg>
          微信登录
        </button>
      </div>
    );
  }

  // ── 桌面端：二维码扫码 UI ───────────────────────────────────────────────────
  return (
    <div className="flex flex-col items-center gap-4">
      {status === "idle" && (
        <button
          type="button"
          onClick={fetchQr}
          className="px-8 py-3 text-sm font-bold uppercase tracking-widest text-white bg-black hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 transition-colors border border-black dark:border-white"
        >
          获取微信二维码
        </button>
      )}

      {status === "loading" && (
        <div className="w-40 h-40 border border-black dark:border-white flex items-center justify-center">
          <span className="w-8 h-8 border-2 border-transparent border-t-black dark:border-t-white rounded-full animate-spin" />
        </div>
      )}

      {(status === "pending" || status === "confirmed") && (
        <div className="flex flex-col items-center gap-3">
          {/* 二维码区域 */}
          <div className="relative w-44 h-44 bg-white border border-black flex items-center justify-center overflow-hidden">
            {demoMode ? (
              /* 演示模式：生成视觉上像二维码的图案 */
              <div className="relative w-36 h-36">
                {/* 三个定位角 */}
                {["top-0 left-0","top-0 right-0","bottom-0 left-0"].map((pos,i) => (
                  <div key={i} className={`absolute ${pos} w-8 h-8 border-4 border-black rounded-none`}>
                    <div className="absolute inset-1.5 bg-black rounded-none" />
                  </div>
                ))}
                {/* 随机点阵 */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="grid grid-cols-7 gap-0.5">
                    {Array.from({length:49}).map((_,i) => (
                      <div key={i} className={`w-3.5 h-3.5 rounded-none ${[2,5,8,9,12,15,18,20,22,25,27,29,32,35,38,41,44,47].includes(i) ? "bg-black" : "bg-transparent"}`} />
                    ))}
                  </div>
                </div>
                {/* 中间微信 Logo */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-9 h-9 bg-black text-white flex items-center justify-center border border-white">
                    <svg viewBox="0 0 1024 1024" className="w-5 h-5 fill-current">
                      <path d="M363.315 282.88c22.682 0 44.595 2.15 65.587 6.195-20.633 16.59-33.843 41.574-33.843 69.478 0 49.306 48.742 89.293 108.902 89.293 6.656 0 13.056-.512 19.302-1.485 24.32 39.885 68.608 66.867 119.347 66.867 74.803 0 135.424-49.818 135.424-111.309 0-61.44-60.621-111.36-135.424-111.36z"/>
                    </svg>
                  </div>
                </div>
              </div>
            ) : (
              /* 真实模式：嵌入微信官方二维码 iframe */
              <div className="text-xs text-center text-gray-500 px-4">
                微信二维码加载中...
              </div>
            )}
          </div>

          {/* 状态文字 */}
          <div className="text-center space-y-1">
            {status === "confirmed" ? (
              <p className="text-black dark:text-white font-bold text-sm uppercase">扫描成功，正在登录</p>
            ) : (
              <>
                <p className="text-black dark:text-white text-sm font-bold uppercase tracking-widest">
                  请用微信扫描上方二维码
                </p>
                <p className="text-gray-500 text-xs font-mono">
                  {Math.floor(countdown/60)}:{String(countdown%60).padStart(2,"0")} 后二维码失效
                </p>
              </>
            )}
          </div>

          {/* 演示模式：模拟扫码按钮 */}
          {demoMode && status === "pending" && (
            <button
              type="button"
              onClick={simulateScan}
              className="mt-1 px-4 py-2 text-xs font-bold text-white bg-black dark:bg-white dark:text-black hover:bg-gray-800 dark:hover:bg-gray-200 transition-colors uppercase"
            >
              演示：模拟扫码
            </button>
          )}
        </div>
      )}

      {status === "expired" && (
        <div className="flex flex-col items-center gap-3">
          <div className="w-40 h-40 border border-black dark:border-white flex flex-col items-center justify-center gap-2">
            <span className="text-3xl">X</span>
            <p className="text-xs font-bold uppercase text-black dark:text-white">二维码已失效</p>
          </div>
          <button
            type="button"
            onClick={fetchQr}
            className="px-6 py-2 text-sm font-bold uppercase tracking-widest text-white bg-black dark:bg-white dark:text-black border border-black dark:border-white"
          >
            刷新二维码
          </button>
        </div>
      )}

      <p className="text-xs text-gray-500 text-center font-[family-name:var(--font-nyt-sans)]">
        打开微信 → 扫一扫 → 扫描二维码
      </p>
    </div>
  );
}

// ── 主登录页 ─────────────────────────────────────────────────────────────────

export default function LoginContent({ appName, appLogoUrl, appNameImageUrl, appDesc }: { appName: string, appLogoUrl: string, appNameImageUrl?: string, appDesc?: string }) {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const redirect     = searchParams.get("redirect") ?? "/profile";
  const errorParam   = searchParams.get("error");

  const [tab, setTab] = useState<LoginTab>("phone");

  const handleSuccess = (userId: number) => {
    router.replace(redirect);
  };

  const errorMessages: Record<string, string> = {
    invalid_state:  "登录状态已失效，请重新扫码",
    state_expired:  "二维码已过期，请重新获取",
    access_denied:  "您取消了微信授权",
    server_error:   "服务器异常，请稍后重试",
  };

  return (
    <div className="min-h-screen bg-[var(--bg-base)] flex flex-col items-center justify-center px-4 py-12">

      <div className="w-full max-w-sm">
        {/* Logo 区域 */}
        <div className="text-center mb-8">
          {appLogoUrl ? (
            <img src={appLogoUrl} alt="Logo" className="w-16 h-16 object-contain mx-auto mb-4" />
          ) : (
            !appNameImageUrl && (
              <div className="w-16 h-16 bg-black dark:bg-white text-white dark:text-black flex items-center justify-center mx-auto mb-4">
                <span className="text-3xl font-[family-name:var(--font-nyt-serif)]">T</span>
              </div>
            )
          )}
          {appNameImageUrl ? (
            <img src={appNameImageUrl} alt="App Name" className="h-8 object-contain mx-auto block mb-2" />
          ) : (
            <h1 className="text-3xl font-bold text-black dark:text-white font-[family-name:var(--font-nyt-serif)] tracking-tight">{appName}</h1>
          )}
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 uppercase tracking-widest border-t border-b border-gray-300 dark:border-gray-700 py-1 inline-block mx-auto mt-3">{appDesc || "实时 AI 财经情报"}</p>
        </div>

        {/* 错误提示（来自微信回调） */}
        {errorParam && errorMessages[errorParam] && (
          <div className="mb-4 bg-white dark:bg-black border border-black dark:border-white px-4 py-3 text-sm text-black dark:text-white font-bold">
            ! {errorMessages[errorParam]}
          </div>
        )}

        {/* 登录卡片 */}
        <div className="bg-white dark:bg-[#121212] border border-black dark:border-white overflow-hidden">

          {/* 标签切换 */}
          <div className="flex border-b border-black dark:border-white">
            {([
              { key: "phone",  label: "手机号登录" },
              { key: "wechat", label: "微信登录"  },
            ] as const).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex-1 py-4 text-sm font-bold uppercase tracking-wider transition-colors border-r last:border-r-0 border-black dark:border-white ${
                  tab === key
                    ? "bg-black text-white dark:bg-white dark:text-black"
                    : "text-black dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 面板内容 */}
          <div className="p-6">
            {tab === "phone" ? (
              <PhonePanel onSuccess={handleSuccess} />
            ) : (
              <WechatPanel onSuccess={handleSuccess} redirectPath={redirect} />
            )}
          </div>
        </div>

        {/* 底部说明 */}
        <p className="text-center text-xs text-gray-500 mt-6 px-4 font-[family-name:var(--font-nyt-sans)]">
          登录即代表同意《服务条款》与《隐私政策》
        </p>
      </div>
    </div>
  );
}
