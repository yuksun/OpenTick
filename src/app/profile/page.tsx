"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  ChevronRight, Bookmark, Heart, Edit3,
  Bell, MessageSquare, RefreshCw, Info, Trash2, Check,
} from "lucide-react";
import * as Icons from "lucide-react";

// ── 类型定义 ──────────────────────────────────────────────────────────────────

interface Subscription {
  id: number;
  type: string;
  targetId: string;
  createdAt: string;
}

interface UserInfo {
  id: number;
  openId: string;
  name: string | null;
  avatar: string | null;
  phone: string | null;
  isVIP: boolean;
  vipExpireAt: string | null;
  createdAt: string;
  subscriptions: Subscription[];
}

type PayMethod = "wechat" | "alipay";
type PayPlan   = "month"  | "year";

// ── 工具函数 ──────────────────────────────────────────────────────────────────

function isVIPActive(user: UserInfo): boolean {
  if (!user.isVIP) return false;
  if (!user.vipExpireAt) return true;
  return new Date(user.vipExpireAt) > new Date();
}

function freeTrialDaysLeft(createdAt: string): number {
  const elapsed   = Date.now() - new Date(createdAt).getTime();
  const remaining = 30 * 24 * 60 * 60 * 1000 - elapsed;
  return Math.ceil(remaining / (24 * 60 * 60 * 1000));
}

// ── 登录弹窗 ──────────────────────────────────────────────────────────────────

interface LoginModalProps {
  appLogoUrl?: string;
  onClose: () => void;
  onLogin: (user: UserInfo) => void;
}

function LoginModal({ appLogoUrl, onClose, onLogin }: LoginModalProps) {
  const [name,    setName]    = useState("");
  const [phone,   setPhone]   = useState("");
  const [logging, setLogging] = useState(false);
  const [error,   setError]   = useState("");
  // NOTE: 直接从扫码步骤开始，无需二次点击
  const [step,    setStep]    = useState<"qr" | "confirming">("qr");

  const handleConfirm = async () => {
    if (!name.trim()) { setError("请输入姓名以完成注册"); return; }
    setStep("confirming");
    setLogging(true);
    setError("");
    await new Promise((r) => setTimeout(r, 1200));
    try {
      const mockOpenId = "wx_" + Math.random().toString(36).slice(2, 14);
      const res  = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          openId: mockOpenId,
          name:   name.trim(),
          phone:  phone.trim() || undefined,
          avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${mockOpenId}`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.user) throw new Error(data.error ?? "登录失败");
      localStorage.setItem("userId", String(data.user.id));
      onLogin(data.user as UserInfo);
      onClose();
    } catch (e: any) {
      setError(e.message);
      setStep("qr");
    } finally {
      setLogging(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm overflow-hidden"
        style={{ background: "var(--bg-surface)", border: "1px solid black" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 text-center border-b border-black dark:border-white">
          {appLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={appLogoUrl} alt="Logo" className="w-12 h-12 object-contain mx-auto mb-2 border border-black dark:border-white p-1" />
          ) : (
            <div className="w-12 h-12 border border-black dark:border-white flex items-center justify-center mx-auto mb-2 text-black dark:text-white bg-transparent">
              <svg viewBox="0 0 1024 1024" className="w-7 h-7 fill-current">
                <path d="M363.315 282.88c22.682 0 44.595 2.15 65.587 6.195-20.633 16.59-33.843 41.574-33.843 69.478 0 49.306 48.742 89.293 108.902 89.293 6.656 0 13.056-.512 19.302-1.485 24.32 39.885 68.608 66.867 119.347 66.867 74.803 0 135.424-49.818 135.424-111.309 0-61.44-60.621-111.36-135.424-111.36-13.824 0-27.238 1.843-39.782 5.171C568.166 211.302 473.446 153.6 363.315 153.6 200.294 153.6 68.25 259.072 68.25 389.12c0 74.086 39.834 140.237 101.99 184.269l-26.061 79.411 93.645-46.746c38.707 11.213 80.947 17.51 125.491 17.51 5.99 0 11.93-.205 17.818-.563-30.771-22.374-50.637-55.91-50.637-93.542 0-67.43 66.611-122.112 148.838-122.112z" />
              </svg>
            </div>
          )}
          <h2 className="text-black dark:text-white font-bold text-lg uppercase tracking-widest">微信扫码登录</h2>
          <p className="text-gray-500 text-xs mt-0.5 font-mono">扫描下方二维码完成授权</p>
        </div>

        <div className="p-5 space-y-4">
          {step === "confirming" ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <div className="w-10 h-10 border-2 border-transparent border-t-black dark:border-t-white rounded-full animate-spin" />
              <p className="text-sm font-bold uppercase tracking-widest text-black dark:text-white">正在验证身份...</p>
            </div>
          ) : (
            <>
              {/* 模拟微信二维码 */}
              <div className="flex justify-center">
                <div
                  className="p-4 border border-black dark:border-white"
                  style={{ background: "transparent" }}
                >
                  <div className="w-36 h-36 border border-black flex items-center justify-center relative overflow-hidden" style={{ background: "white" }}>
                    <div className="grid grid-cols-7 gap-0.5 p-1">
                      {Array.from({ length: 49 }).map((_, i) => (
                        <div key={i} className="w-4 h-4 rounded-none" style={{ background: [0,1,2,4,5,6,7,13,14,20,21,22,23,24,25,26,27,34,41,42,43,44,48].includes(i) ? "black" : "transparent" }} />
                      ))}
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-8 h-8 flex items-center justify-center text-white bg-black border border-white text-xs font-bold">微</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-center mt-2 uppercase tracking-widest text-black dark:text-white font-bold">请用微信扫描二维码</p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 uppercase text-black dark:text-white">姓名 *（首次登录需填写）</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="请输入您的姓名"
                  className="w-full py-2.5 px-3.5 text-sm outline-none transition font-mono border border-black dark:border-white text-black dark:text-white bg-transparent focus:ring-1 focus:ring-black dark:focus:ring-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 uppercase text-black dark:text-white">手机号（可选）</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="138****8888"
                  className="w-full py-2.5 px-3.5 text-sm outline-none transition font-mono border border-black dark:border-white text-black dark:text-white bg-transparent focus:ring-1 focus:ring-black dark:focus:ring-white"
                />
              </div>
              {error && (
                <p className="text-xs px-3 py-2 font-bold uppercase border border-black dark:border-white text-black dark:text-white bg-white dark:bg-black">! {error}</p>
              )}
              <button
                onClick={handleConfirm}
                disabled={logging}
                className="w-full py-3.5 text-white bg-black hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 font-bold text-sm uppercase tracking-widest transition border border-black dark:border-white disabled:opacity-50"
              >
                已扫码，确认登录
              </button>
              <button onClick={onClose} className="w-full text-sm font-bold uppercase text-gray-500 hover:text-black dark:hover:text-white transition-colors tracking-widest border border-transparent hover:border-black dark:hover:border-white py-2">暂不登录</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 支付弹窗 ──────────────────────────────────────────────────────────────────

interface PayModalProps {
  userId: number;
  priceMonth: number;
  priceYear: number;
  onClose: () => void;
  onPaid: (user: UserInfo) => void;
}

function PayModal({ userId, priceMonth, priceYear, onClose, onPaid }: PayModalProps) {
  const [plan,   setPlan]   = useState<PayPlan>("year");
  const [method, setMethod] = useState<PayMethod>("wechat");
  const [paying, setPaying] = useState(false);
  const [stage,  setStage]  = useState<"select" | "qrcode" | "success">("select");
  const [error,  setError]  = useState("");

  const price       = plan === "month" ? priceMonth : priceYear;
  const savedAmount = plan === "year" ? Math.round(priceMonth * 12 - priceYear) : 0;

  const handlePay = async () => {
    setStage("qrcode");
    await new Promise((r) => setTimeout(r, 2000));
    setPaying(true);
    try {
      const res  = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, plan, method }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error ?? "支付失败");
      onPaid(data.user as UserInfo);
      setStage("success");
    } catch (e: any) {
      setError(e.message);
      setStage("select");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden bg-white dark:bg-black border border-black dark:border-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 弹窗头部 */}
        <div className="px-5 py-4 flex items-center justify-between border-b border-black dark:border-white">
          <div>
            <h2 className="text-xl font-bold uppercase tracking-widest text-black dark:text-white font-[family-name:var(--font-nyt-serif)]">
              开通 PRO 会员
            </h2>
            <p className="text-[12px] mt-1 text-gray-500 font-mono">
              解锁无限关注 · 实时 AI 情报推送
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center text-xl leading-none border border-black dark:border-white text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors"
          >
            ×
          </button>
        </div>

        <div className="p-5 space-y-4">
          {stage === "success" ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="w-14 h-14 flex items-center justify-center text-2xl border-2 border-black dark:border-white text-black dark:text-white bg-transparent font-bold">
                ✓
              </div>
              <h3 className="font-bold text-lg uppercase tracking-widest text-black dark:text-white mt-2">
                开通成功
              </h3>
              <p className="text-sm font-mono text-gray-500">
                您已成为 {plan === "month" ? "连续包月" : "年度 PRO"} 会员
              </p>
              <button
                onClick={onClose}
                className="mt-4 px-8 py-3 text-sm font-bold uppercase tracking-widest text-white bg-black hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 transition-colors border border-black dark:border-white"
              >
                开始使用
              </button>
            </div>
          ) : stage === "qrcode" ? (
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="p-5 flex flex-col items-center gap-3 border border-black dark:border-white bg-transparent">
                {/* 模拟二维码 */}
                <div className="w-32 h-32 flex items-center justify-center relative overflow-hidden bg-white border border-black">
                  <div className="grid grid-cols-7 gap-0.5 p-1">
                    {Array.from({ length: 49 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-3.5 h-3.5 rounded-none"
                        style={{ background: Math.random() > 0.5 ? "black" : "transparent" }}
                      />
                    ))}
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-8 h-8 flex items-center justify-center text-white bg-black border border-white text-xs font-bold">
                      {method === "wechat" ? "微" : "支"}
                    </div>
                  </div>
                </div>
                <p className="text-[12px] text-center font-bold uppercase tracking-widest text-black dark:text-white">
                  请用{method === "wechat" ? "微信" : "支付宝"}扫码<br />完成 ¥{price} 支付
                </p>
              </div>
              <div className="flex items-center gap-2 text-[12px] font-mono text-gray-500">
                <span className="w-3.5 h-3.5 border-2 border-t-transparent border-gray-500 rounded-full animate-spin" />
                等待支付确认中...
              </div>
            </div>
          ) : (
            <>
              {/* 套餐选择 */}
              <div className="space-y-3">
                {/* 包月 */}
                <button
                  type="button"
                  onClick={() => setPlan("month")}
                  className={`w-full p-4 text-left transition-all border ${
                    plan === "month"
                      ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                      : "border-gray-300 text-black hover:border-black dark:border-gray-700 dark:text-white dark:hover:border-white"
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <div>
                      <p className="font-bold text-sm uppercase tracking-widest">连续包月</p>
                      <p className={`text-[11px] mt-1 font-mono ${plan === "month" ? "text-gray-300 dark:text-gray-600" : "text-gray-500"}`}>每月自动续费，随时可取消</p>
                    </div>
                    <div className="text-right">
                      <span className="text-2xl font-[family-name:var(--font-nyt-serif)] font-bold">
                        ¥{priceMonth}
                      </span>
                      <p className={`text-[11px] font-mono ${plan === "month" ? "text-gray-300 dark:text-gray-600" : "text-gray-500"}`}>/月</p>
                    </div>
                  </div>
                </button>

                {/* 包年（推荐）*/}
                <button
                  type="button"
                  onClick={() => setPlan("year")}
                  className={`w-full p-4 text-left transition-all border relative ${
                    plan === "year"
                      ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                      : "border-gray-300 text-black hover:border-black dark:border-gray-700 dark:text-white dark:hover:border-white"
                  }`}
                >
                  <div className={`absolute top-0 right-0 text-[10px] font-bold px-3 py-1 uppercase tracking-widest border-b border-l ${
                    plan === "year" 
                      ? "bg-white text-black border-white dark:bg-black dark:text-white dark:border-black" 
                      : "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white"
                  }`}>
                    省{savedAmount}元
                  </div>
                  <div className="flex justify-between items-center">
                    <div>
                      <p className="font-bold text-sm uppercase tracking-widest">年度 PRO 会员</p>
                      <p className={`text-[11px] mt-1 font-mono ${plan === "year" ? "text-gray-300 dark:text-gray-600" : "text-gray-500"}`}>
                        约¥{(priceYear / 12).toFixed(0)}/月 · 最优惠
                      </p>
                    </div>
                    <div className="text-right mt-3">
                      <span className="text-2xl font-[family-name:var(--font-nyt-serif)] font-bold">
                        ¥{priceYear}
                      </span>
                      <p className={`text-[11px] font-mono ${plan === "year" ? "text-gray-300 dark:text-gray-600" : "text-gray-500"}`}>/年</p>
                    </div>
                  </div>
                </button>
              </div>

              {/* 支付方式 */}
              <div>
                <p className="text-[11px] font-bold mb-2 uppercase tracking-widest text-black dark:text-white">
                  支付方式
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { id: "wechat" as PayMethod, label: "微信支付" },
                    { id: "alipay" as PayMethod, label: "支付宝" },
                  ] as const).map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMethod(id)}
                      className={`py-3 text-[13px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all border ${
                        method === id
                          ? "border-black bg-gray-100 text-black dark:border-white dark:bg-gray-800 dark:text-white"
                          : "border-gray-300 text-gray-500 hover:border-black dark:border-gray-700 dark:text-gray-400 dark:hover:border-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <p className="text-xs px-3 py-2 font-bold uppercase border border-black dark:border-white text-black dark:text-white bg-white dark:bg-black">
                  ! {error}
                </p>
              )}

              <button
                onClick={handlePay}
                disabled={paying}
                className="w-full py-4 font-bold text-white bg-black hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 text-sm uppercase tracking-widest transition-all disabled:opacity-50 border border-black dark:border-white mt-2"
              >
                立即支付 ¥{price}
              </button>
              <p className="text-center text-[10px] text-gray-500 font-mono">
                点击支付即代表同意《服务条款》和《隐私政策》
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 简约菜单行组件 ─────────────────────────────────────────────────────────────
interface MenuRowProps {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  last?: boolean;
  badge?: boolean;
}

function MenuRow({ icon, label, hint, onClick, last, badge }: MenuRowProps) {
  return (
    <>
      <button
        onClick={onClick}
        className="w-full flex items-center px-4 py-3.5 transition-colors hover:opacity-80 text-left"
        style={{ background: "var(--bg-surface)" }}
      >
        <span className="w-8 shrink-0 relative" style={{ color: "var(--text-muted)" }}>
          {icon}
          {badge && (
            <span
              className="absolute -top-1 left-3 w-2 h-2 rounded-full border-2"
              style={{ background: "#EF4444", borderColor: "var(--bg-surface)" }}
            />
          )}
        </span>
        <span className="flex-1 text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
          {label}
        </span>
        {hint && (
          <span className="text-[11px] mr-2" style={{ color: "var(--text-muted)" }}>
            {hint}
          </span>
        )}
        <ChevronRight className="w-4 h-4 shrink-0" style={{ color: "var(--text-muted)" }} />
      </button>
      {!last && (
        <div className="ml-12 h-px" style={{ background: "var(--border-subtle)" }} />
      )}
    </>
  );
}

// ── 主页面 ─────────────────────────────────────────────────────────────────────
export default function ProfilePage() {
  const [user,         setUser]         = useState<UserInfo | null>(null);
  const [priceMonth,   setPriceMonth]   = useState(89);
  const [priceYear,    setPriceYear]    = useState(899);
  const [appName,      setAppName]      = useState("OpenTick");
  const [appLogoUrl,   setAppLogoUrl]   = useState("");
  const [appNameImageUrl, setAppNameImageUrl] = useState("");
  const [appAbout,     setAppAbout]     = useState("做最懂中小股民的智能信息助手。\n多模型 AI 并发分析，实时情绪评分，精准追踪您关注的每一支股票和行业板块。");
  const [vipBenefits,  setVipBenefits]  = useState<Array<{icon: string, title: string, desc: string}>>([
    { icon: "BarChart2", title: "无限股票关注", desc: "不限数量，精准追踪心仪标的" },
    { icon: "Factory", title: "无限行业板块", desc: "全行业覆盖，宏观微观一网打尽" },
    { icon: "Bot", title: "实时 AI 情报", desc: "多模型并发分析，情绪评分秒出" },
    { icon: "Zap", title: "热点预警推送", desc: "第一时间获取异常波动提醒" },
    { icon: "Award", title: "专属 PRO 标识", desc: "彰显您的专业投资者身份" },
    { icon: "Ban", title: "纯净免广告", desc: "尊享无广告纯净阅读体验" }
  ]);
  const [loading,      setLoading]      = useState(true);
  const [showPay,      setShowPay]      = useState(false);
  const [showLogin,    setShowLogin]    = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [hasNewVersion, setHasNewVersion] = useState(false);
  // 各功能弹窗状态
  const [showFeedback,      setShowFeedback]      = useState(false);
  const [showAbout,         setShowAbout]         = useState(false);
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [showEditProfile,   setShowEditProfile]   = useState(false);
  // 公告列表
  const [announcements,     setAnnouncements]     = useState<Array<{ id: number; title: string; content: string; createdAt: string }>>([]);
  const [announcementLoaded, setAnnouncementLoaded] = useState(false);
  // 反馈表单
  const [feedbackText,   setFeedbackText]   = useState("");
  const [feedbackContact,setFeedbackContact]= useState("");
  const [feedbackSending,setFeedbackSending]= useState(false);
  // 编辑资料表单
  const [editName,  setEditName]  = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editSaving,setEditSaving]= useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const router = useRouter();

  const fetchUser = useCallback(async (userId: string) => {
    try {
      const res  = await fetch(`/api/user?userId=${userId}`);
      const data = await res.json();
      if (res.ok && data.user) setUser(data.user as UserInfo);
    } catch (e) {
      console.error("fetchUser error:", e);
    }
  }, []);

  const fetchPrices = useCallback(async () => {
    try {
      const res  = await fetch("/api/pay");
      const data = await res.json();
      if (res.ok) {
        setPriceMonth(data.priceMonth ?? 89);
        setPriceYear(data.priceYear   ?? 899);
      }
    } catch (e) {
      console.error("fetchPrices error:", e);
    }
  }, []);

  // 获取公告列表
  const fetchAnnouncements = useCallback(async () => {
    try {
      const res  = await fetch("/api/announcements");
      const data = await res.json();
      setAnnouncements(data.announcements ?? []);
      setAnnouncementLoaded(true);
    } catch (e) {
      console.error("fetchAnnouncements error:", e);
      setAnnouncementLoaded(true);
    }
  }, []);

  // NOTE: 依赖数组固定为 []，所有 fetch 逻辑内联，避免 useCallback 引用导致数组大小在热更新间变化
  useEffect(() => {
    const userId = localStorage.getItem("userId");
    const init = async () => {
      // 拉取价格配置
      try {
        const res  = await fetch("/api/pay");
        const data = await res.json();
        if (res.ok) {
          setPriceMonth(data.priceMonth ?? 89);
          setPriceYear(data.priceYear   ?? 899);
        }
      } catch (e) { console.error("fetchPrices error:", e); }

      // 拉取用户信息
      if (userId) {
        try {
          const res  = await fetch(`/api/user?userId=${userId}`);
          const data = await res.json();
          if (res.ok && data.user) setUser(data.user as UserInfo);
        } catch (e) { console.error("fetchUser error:", e); }
      }

      setHasNewVersion(localStorage.getItem("seenVersionUpdate") !== "true");
      setLoading(false);

      // 拉取系统配置（App名称和关于信息）
      try {
        const res  = await fetch("/api/config");
        const data = await res.json();
        if (res.ok && data.data) {
          if (data.data.app_name) setAppName(data.data.app_name);
          if (data.data.app_logo_url) {
            const url = data.data.app_logo_url;
            setAppLogoUrl(url && !url.startsWith("http") && !url.startsWith("/") ? "/" + url : url);
          }
          if (data.data.app_name_image_url) {
            const url = data.data.app_name_image_url;
            setAppNameImageUrl(url && !url.startsWith("http") && !url.startsWith("/") ? "/" + url : url);
          }
          if (data.data.app_about_text) setAppAbout(data.data.app_about_text);
          if (data.data.vip_benefits_json) {
            try {
              const parsed = JSON.parse(data.data.vip_benefits_json);
              if (Array.isArray(parsed) && parsed.length > 0) setVipBenefits(parsed);
            } catch (e) {
              console.error("Failed to parse vip_benefits_json:", e);
            }
          }
        }
      } catch (e) { console.error("fetchConfig error:", e); }

      // 拉取公告（静默，使徽章数量正确）
      try {
        const res  = await fetch("/api/announcements");
        const data = await res.json();
        setAnnouncements(data.announcements ?? []);
        setAnnouncementLoaded(true);
      } catch (e) { console.error("fetchAnnouncements error:", e); setAnnouncementLoaded(true); }
    };
    init();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("userId");
    setUser(null);
  };

  const handlePaid = (updatedUser: UserInfo) => { setUser(updatedUser); };

  const vipActive     = user ? isVIPActive(user) : false;
  const trialDaysLeft = user ? freeTrialDaysLeft(user.createdAt) : 30;
  const trialExpired  = trialDaysLeft <= 0;
  const savedAmount   = Math.round(priceMonth * 12 - priceYear);

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "var(--bg-base)" }}
      >
        <div
          className="w-7 h-7 rounded-full border-2 border-t-transparent animate-spin"
          style={{ borderColor: "var(--border-muted)", borderTopColor: "var(--accent)" }}
        />
      </div>
    );
  }

  return (
    <div
      className="w-full min-h-screen pb-24 transition-colors mx-auto max-w-[48rem] border-x shadow-sm"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-subtle)" }}
    >
      {/* ── 顶栏 ──────────────────────────────────────────────── */}
      <header
        className="sticky top-0 z-10 backdrop-blur-xl transition-colors"
        style={{
          background: "rgba(255,255,255,0.88)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div className="px-4 h-14 flex items-center">
          <h1 className="flex-1 text-center text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            我的
          </h1>
          <ThemeToggle />
        </div>
      </header>

      <div className="px-4 py-4 space-y-4">

        {/* ── 用户信息卡片 ─────────────────────────────────── */}
        {/* ── 用户信息卡片 ─────────────────────────────────── */}
        <div
          className={`p-5 relative overflow-hidden border ${vipActive ? "bg-black text-white dark:bg-white dark:text-black border-black dark:border-white" : "bg-transparent border-black dark:border-white text-black dark:text-white"}`}
        >
          <div className="relative flex items-center gap-4">
            {/* 头像 */}
            <div
              className={`w-14 h-14 overflow-hidden shrink-0 border ${vipActive ? "border-white dark:border-black" : "border-black dark:border-white"}`}
            >
              {user?.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.avatar} alt="avatar" className="w-full h-full object-cover" />
              ) : (
                <div
                  className={`w-full h-full flex items-center justify-center font-bold text-xl ${vipActive ? "bg-white text-black dark:bg-black dark:text-white" : "bg-black text-white dark:bg-white dark:text-black"}`}
                >
                  {user?.name?.[0]?.toUpperCase() ?? "?"}
                </div>
              )}
            </div>

            {/* 信息 */}
            <div className="flex-1 min-w-0">
              {user ? (
                <>
                  <h2 className="text-lg font-bold truncate uppercase tracking-widest font-[family-name:var(--font-nyt-serif)]">
                    {user.name || "用户"}
                  </h2>
                  {user.phone && (
                    <p className={`text-[12px] mt-0.5 font-mono ${vipActive ? "text-gray-400 dark:text-gray-600" : "text-gray-500"}`}>
                      {user.phone}
                    </p>
                  )}
                  {/* 身份标签 */}
                  <div className="mt-2">
                    {vipActive ? (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest border ${vipActive ? "border-white dark:border-black" : "border-black dark:border-white"}`}>
                        ✦ PRO · 到期 {new Date(user.vipExpireAt!).toLocaleDateString("zh-CN")}
                      </span>
                    ) : trialExpired ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest border border-black dark:border-white">
                        免费试用已到期
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest border border-black dark:border-white">
                        免费试用 · 剩余 {trialDaysLeft} 天
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold uppercase tracking-widest font-[family-name:var(--font-nyt-serif)]">未登录</h2>
                  <p className="text-[12px] mt-0.5 font-mono text-gray-500">登录后享受个性化 AI 资讯</p>
                </>
              )}
            </div>

            {/* 退出/登录按钮 */}
            {user ? (
              <button
                onClick={handleLogout}
                className="shrink-0 text-[12px] font-bold uppercase tracking-widest hover:underline"
              >
                退出
              </button>
            ) : (
              <button
                onClick={() => router.push("/login?redirect=/profile")}
                className="shrink-0 px-4 py-2 text-[12px] font-bold uppercase tracking-widest border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-transparent hover:text-black dark:hover:bg-transparent dark:hover:text-white transition-colors"
              >
                登录
              </button>
            )}
          </div>
        </div>

        {/* 未登录大按钮 */}
        {!user && (
          <button
            onClick={() => router.push("/login?redirect=/profile")}
            className="w-full py-4 mt-2 font-bold text-sm uppercase tracking-widest border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-transparent hover:text-black dark:hover:bg-transparent dark:hover:text-white transition-colors"
          >
            登录 / 注册账号
          </button>
        )}

        {/* ── 订阅方案区 ──────────────────────────────────── */}
        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider px-0.5" style={{ color: "var(--text-muted)" }}>
            订阅方案
          </p>

          {/* 权限受限提示 */}
          {!vipActive && (
            <div
              className="rounded-xl p-3.5"
              style={{
                background: "rgba(245,158,11,0.06)",
                border: "1px solid rgba(245,158,11,0.18)",
              }}
            >
              <p className="text-[12px] font-semibold mb-0.5" style={{ color: "#D97706" }}>
                当前权限受限
              </p>
              <p className="text-[11px] leading-relaxed" style={{ color: "#92400E" }}>
                {trialExpired
                  ? "免费试用期已结束。开通会员，解锁无限股票和行业板块关注。"
                  : `免费试用期剩余 ${trialDaysLeft} 天，仅可关注 1 支股票或 1 个行业板块。`}
              </p>
            </div>
          )}

          {/* 包月卡片 */}
          <div
            className="rounded-xl p-4 flex justify-between items-center transition-colors"
            style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
          >
            <div>
              <h4 className="font-semibold text-[13px]" style={{ color: "var(--text-primary)" }}>连续包月</h4>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>解锁无限关注 · 实时 AI 推送</p>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold" style={{ color: "var(--accent)" }}>
                ¥{priceMonth}
                <span className="text-[11px] font-normal ml-0.5" style={{ color: "var(--text-muted)" }}>/月</span>
              </div>
              {!vipActive && (
                <button
                  onClick={() => user ? setShowPay(true) : setShowLogin(true)}
                  className="mt-1.5 px-3.5 py-1 rounded-lg text-[11px] font-semibold text-white"
                  style={{ background: "var(--accent)" }}
                >
                  立即开通
                </button>
              )}
            </div>
          </div>

          {/* 包年卡片 */}
          <div
            className="rounded-xl p-4 flex justify-between items-center relative overflow-hidden transition-colors"
            style={{
              background: "rgba(245,158,11,0.06)",
              border: "1px solid rgba(245,158,11,0.25)",
            }}
          >
            <div
              className="absolute top-0 right-0 text-white text-[10px] font-bold px-2.5 py-1 rounded-bl-xl"
              style={{ background: "#D97706" }}
            >
              省{savedAmount}元
            </div>
            <div>
              <h4 className="font-semibold text-[13px]" style={{ color: "var(--text-primary)" }}>年度 PRO 会员</h4>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                约¥{(priceYear / 12).toFixed(0)}/月 · 最优惠
              </p>
            </div>
            <div className="text-right">
              <div className="text-xl font-bold" style={{ color: "#D97706" }}>
                ¥{priceYear}
                <span className="text-[11px] font-normal ml-0.5" style={{ color: "var(--text-muted)" }}>/年</span>
              </div>
              {!vipActive ? (
                <button
                  onClick={() => user ? setShowPay(true) : setShowLogin(true)}
                  className="mt-1.5 px-3.5 py-1 rounded-lg text-[11px] font-bold text-white"
                  style={{ background: "#D97706" }}
                >
                  立即开通
                </button>
              ) : (
                <button
                  onClick={() => setShowPay(true)}
                  className="mt-1.5 px-3.5 py-1 rounded-lg text-[11px] font-bold text-white"
                  style={{ background: "#D97706" }}
                >
                  续费
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── 会员权益 ─────────────────────────────────────── */}
        <div className="border border-black dark:border-white bg-transparent">
          <div className="px-5 py-4 border-b border-black dark:border-white">
            <h3 className="text-base font-bold uppercase tracking-widest font-[family-name:var(--font-nyt-serif)]">
              PRO 会员权益
            </h3>
          </div>
          <div className="p-5">
            <ul className="space-y-5">
              {vipBenefits.map(({ icon, title, desc }) => {
                const IconComp = (Icons as any)[icon] || Icons.Star;
                return (
                  <li key={title} className="flex items-start gap-4">
                    <div className="w-9 h-9 shrink-0 flex items-center justify-center border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black">
                      <IconComp className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[14px] font-bold uppercase tracking-widest font-[family-name:var(--font-nyt-serif)]">{title}</p>
                        <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 border ${vipActive ? "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white" : "bg-transparent text-gray-500 border-gray-300 dark:border-gray-600"}`}>
                          {vipActive ? "✓" : "PRO"}
                        </span>
                      </div>
                      <p className="text-[12px] mt-1 font-mono text-gray-500 leading-relaxed">{desc}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* ── 资料与互动 ────────────────────────────────────── */}
        <div
          className="rounded-xl overflow-hidden"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
        >
          <MenuRow
            icon={<Bookmark className="w-4 h-4" />}
            label="我的收藏"
            hint="暂无收藏"
            onClick={() => showToast("暂未收藏任何内容，在资讯流中点击书签图标即可收藏")}
          />
          <MenuRow
            icon={<Heart className="w-4 h-4" />}
            label="我的喜欢"
            hint="暂无喜欢"
            onClick={() => showToast("暂未喜欢任何内容，在资讯流中点击心形图标即可添加")}
          />
          <MenuRow
            icon={<Edit3 className="w-4 h-4" />}
            label="编辑资料"
            onClick={() => {
              setEditName(user?.name ?? "");
              setEditPhone(user?.phone ?? "");
              setShowEditProfile(true);
            }}
            last
          />
        </div>

        {/* ── 设置与服务 ───────────────────────────────────── */}
        <div
          className="rounded-xl overflow-hidden"
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)" }}
        >
          <MenuRow
            icon={<Bell className="w-4 h-4" />}
            label="通知公告"
            hint={announcements.length > 0 ? `${announcements.length} 条公告` : "暂无公告"}
            badge={announcements.length > 0}
            onClick={() => {
              if (!announcementLoaded) fetchAnnouncements();
              setShowAnnouncements(true);
            }}
          />
          <MenuRow
            icon={<MessageSquare className="w-4 h-4" />}
            label="用户反馈"
            onClick={() => { setFeedbackText(""); setFeedbackContact(""); setShowFeedback(true); }}
          />
          <MenuRow
            icon={<RefreshCw className="w-4 h-4" />}
            label="检查版本"
            hint="v1.0.0"
            onClick={() => {
              showToast("正在检查更新...");
              setTimeout(() => showToast("当前已是最新版本 (v1.0.0)"), 1000);
            }}
          />
          <MenuRow
            icon={<Trash2 className="w-4 h-4" />}
            label="清除缓存"
            onClick={() => {
              showToast("正在清除本地缓存...");
              setTimeout(() => showToast("已清除本地无用缓存"), 800);
            }}
          />
          <MenuRow
            icon={<Info className="w-4 h-4" />}
            label={`关于${appName}`}
            onClick={() => setShowAbout(true)}
            last
          />
        </div>
      </div>

      {/* 支付弹窗 */}
      {showPay && user && (
        <PayModal
          userId={user.id}
          priceMonth={priceMonth}
          priceYear={priceYear}
          onClose={() => setShowPay(false)}
          onPaid={handlePaid}
        />
      )}

      {/* 登录弹窗 */}
      {showLogin && (
        <LoginModal
          appLogoUrl={appLogoUrl}
          onClose={() => setShowLogin(false)}
          onLogin={(u) => { setUser(u); setShowLogin(false); }}
        />
      )}

      {/* 通知公告弹窗 */}
      {showAnnouncements && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowAnnouncements(false)}>
          <div className="w-full max-w-sm overflow-hidden border border-black dark:border-white bg-white dark:bg-black" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 flex items-center justify-between border-b border-black dark:border-white">
              <h2 className="text-base font-bold uppercase tracking-widest text-black dark:text-white">通知公告</h2>
              <button onClick={() => setShowAnnouncements(false)} className="w-8 h-8 flex items-center justify-center text-xl border border-transparent hover:border-black dark:hover:border-white text-black dark:text-white transition-colors">×</button>
            </div>
            <div className="p-4 max-h-80 overflow-y-auto space-y-4">
              {!announcementLoaded ? (
                <p className="text-center text-sm py-6 font-mono text-gray-500">加载中...</p>
              ) : announcements.length === 0 ? (
                <p className="text-center text-sm py-6 font-mono text-gray-500">暂无官方公告</p>
              ) : announcements.map((a) => (
                <div key={a.id} className="p-4 border border-black dark:border-white bg-transparent">
                  <p className="text-[13px] font-bold text-black dark:text-white uppercase">{a.title}</p>
                  <p className="text-xs mt-2 leading-relaxed whitespace-pre-wrap text-black dark:text-gray-300 font-serif">{a.content}</p>
                  <p className="text-[10px] mt-3 font-mono text-gray-500 uppercase">{new Date(a.createdAt).toLocaleDateString("zh-CN")}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 用户反馈弹窗 */}
      {showFeedback && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowFeedback(false)}>
          <div className="w-full max-w-sm overflow-hidden border border-black dark:border-white bg-white dark:bg-black" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 flex items-center justify-between border-b border-black dark:border-white">
              <h2 className="text-base font-bold uppercase tracking-widest text-black dark:text-white">用户反馈</h2>
              <button onClick={() => setShowFeedback(false)} className="w-8 h-8 flex items-center justify-center text-xl border border-transparent hover:border-black dark:hover:border-white text-black dark:text-white transition-colors">×</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5 uppercase text-black dark:text-white tracking-widest">反馈内容 *</label>
                <textarea value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} placeholder="请描述您遇到的问题或建议..." rows={4} className="w-full px-3.5 py-2.5 text-sm outline-none transition resize-none border border-black dark:border-white text-black dark:text-white bg-transparent focus:ring-1 focus:ring-black dark:focus:ring-white font-serif" />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 uppercase text-black dark:text-white tracking-widest">联系方式（可选）</label>
                <input type="text" value={feedbackContact} onChange={(e) => setFeedbackContact(e.target.value)} placeholder="手机号或微信号" className="w-full px-3.5 py-2.5 text-sm outline-none transition border border-black dark:border-white text-black dark:text-white bg-transparent focus:ring-1 focus:ring-black dark:focus:ring-white font-mono" />
              </div>
              <button
                disabled={feedbackSending}
                onClick={async () => {
                  if (!feedbackText.trim()) { showToast("请输入反馈内容"); return; }
                  setFeedbackSending(true);
                  try {
                    await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: feedbackText, contact: feedbackContact, userId: user?.id }) });
                    showToast("反馈已提交，感谢您的建议！");
                    setShowFeedback(false);
                  } catch { showToast("提交失败，请稍后重试"); }
                  finally { setFeedbackSending(false); }
                }}
                className="w-full py-3.5 text-white bg-black hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 font-bold text-sm uppercase tracking-widest transition border border-black dark:border-white disabled:opacity-50"
              >{feedbackSending ? "提交中..." : "提交反馈"}</button>
            </div>
          </div>
        </div>
      )}

      {/* 编辑资料弹窗 */}
      {showEditProfile && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowEditProfile(false)}>
          <div className="w-full max-w-sm overflow-hidden border border-black dark:border-white bg-white dark:bg-black" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 flex items-center justify-between border-b border-black dark:border-white">
              <h2 className="text-base font-bold uppercase tracking-widest text-black dark:text-white">编辑资料</h2>
              <button onClick={() => setShowEditProfile(false)} className="w-8 h-8 flex items-center justify-center text-xl border border-transparent hover:border-black dark:hover:border-white text-black dark:text-white transition-colors">×</button>
            </div>
            <div className="p-5 space-y-4">
              {!user ? (<p className="text-sm text-center py-4 font-mono text-gray-500">请先登录后再编辑资料</p>) : (<>
                <div>
                  <label className="block text-xs font-bold mb-1.5 uppercase text-black dark:text-white tracking-widest">姓名</label>
                  <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3.5 py-2.5 text-sm outline-none transition border border-black dark:border-white text-black dark:text-white bg-transparent focus:ring-1 focus:ring-black dark:focus:ring-white font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 uppercase text-black dark:text-white tracking-widest">手机号</label>
                  <input type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="w-full px-3.5 py-2.5 text-sm outline-none transition border border-black dark:border-white text-black dark:text-white bg-transparent focus:ring-1 focus:ring-black dark:focus:ring-white font-mono" />
                </div>
                <button
                  disabled={editSaving}
                  onClick={async () => {
                    if (!editName.trim()) { showToast("姓名不能为空"); return; }
                    setEditSaving(true);
                    try {
                      const res = await fetch("/api/user", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: user.id, name: editName.trim(), phone: editPhone.trim() || null }) });
                      if (res.ok) { const data = await res.json(); if (data.user) setUser(data.user); }
                      showToast("资料已更新"); setShowEditProfile(false);
                    } catch { showToast("保存失败"); }
                    finally { setEditSaving(false); }
                  }}
                  className="w-full py-3.5 text-white bg-black hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 font-bold text-sm uppercase tracking-widest transition border border-black dark:border-white disabled:opacity-50"
                >{editSaving ? "保存中..." : "保存修改"}</button>
              </>)}
            </div>
          </div>
        </div>
      )}

      {/* 关于弹窗 */}
      {showAbout && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowAbout(false)}>
          <div className="w-full max-w-sm overflow-hidden text-center border border-black dark:border-white bg-white dark:bg-black" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-8 space-y-4">
              {appLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={appLogoUrl} alt="Logo" className="w-16 h-16 object-contain mx-auto mb-3 border border-black dark:border-white p-1" />
              ) : (
                !appNameImageUrl && (
                  <div className="w-16 h-16 mx-auto flex items-center justify-center text-3xl border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black mb-3">
                    <span className="font-[family-name:var(--font-nyt-serif)]">A</span>
                  </div>
                )
              )}
              {appNameImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={appNameImageUrl} alt="App Name" className="h-8 object-contain mx-auto block mb-2" />
              ) : (
                <h2 className="text-xl font-bold uppercase tracking-widest text-black dark:text-white font-[family-name:var(--font-nyt-serif)]">{appName}</h2>
              )}
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-black dark:text-gray-300 font-serif border-y border-black dark:border-white py-3">{appAbout}</p>
              <div className="space-y-1 py-2 font-mono uppercase tracking-widest">
                <p className="text-[10px] text-gray-500">当前版本：v1.0.0</p>
                <p className="text-[10px] text-gray-500">© {new Date().getFullYear()} {appName}</p>
              </div>
              <button onClick={() => setShowAbout(false)} className="w-full py-3 font-bold text-sm uppercase tracking-widest transition text-black dark:text-white bg-transparent hover:bg-gray-100 dark:hover:bg-gray-900 border border-black dark:border-white">关闭</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMessage && (
        <div
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[110] px-4 py-2 rounded-full text-[13px] shadow-xl flex items-center gap-1.5 animate-in fade-in slide-in-from-bottom-2 duration-200 whitespace-nowrap"
          style={{ background: "var(--bg-elevated)", color: "var(--text-primary)", border: "1px solid var(--border-muted)" }}
        >
          <Check className="w-3.5 h-3.5" style={{ color: "#22C55E" }} />
          {toastMessage}
        </div>
      )}
    </div>
  );
}
