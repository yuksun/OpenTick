"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Share2, Heart, Bookmark, Copy, X, Check, Flag } from "lucide-react";

interface NewsItemInfo {
  id: string;
  title: string;
  url?: string;
}

interface NewsActionBarProps {
  item: NewsItemInfo;
}

const SHARE_PLATFORMS = [
  { id: "wechat",  name: "微信",   bg: "#07C160" },
  { id: "moments", name: "朋友圈", bg: "#0A8F46" },
  { id: "weibo",   name: "微博",   bg: "#E6162D" },
  { id: "toutiao", name: "头条",   bg: "#E82F2F" },
  { id: "xueqiu",  name: "雪球",   bg: "#2B7BF5" },
  { id: "guba",    name: "股吧",   bg: "#F47C20" },
  { id: "ths",     name: "同花顺", bg: "#CC0000" },
];

// NOTE: 使用 Portal 将弹窗挂到 document.body，避免被 article 的 overflow 或层叠上下文裁切
function SharePortal({
  item,
  onClose,
  onShare,
}: {
  item: NewsItemInfo;
  onClose: () => void;
  onShare: (name: string) => void;
}) {
  // 锁定 body 滚动
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
      onPointerDown={onClose}  // 点击遮罩关闭
    >
      <div
        className="w-full max-w-lg rounded-t-2xl p-6 pb-10"
        style={{
          background: "var(--bg-surface)",
          animation: "slideUp 0.22s cubic-bezier(.22,.68,0,1.2) forwards",
        }}
        onPointerDown={(e) => e.stopPropagation()} // 阻止冒泡到遮罩
      >
        {/* 头部 */}
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            分享至
          </h3>
          <button
            type="button"
            aria-label="关闭分享"
            onPointerDown={(e) => { e.stopPropagation(); onClose(); }}
            className="w-8 h-8 flex items-center justify-center rounded-full transition-colors hover:opacity-70"
            style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 平台格栅 */}
        <div className="grid grid-cols-4 gap-5">
          {SHARE_PLATFORMS.map((platform) => (
            <button
              key={platform.id}
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); onShare(platform.name); }}
              className="flex flex-col items-center gap-2 group"
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-bold text-[16px] transition-transform group-hover:scale-105 group-active:scale-95"
                style={{ background: platform.bg }}
              >
                {platform.name[0]}
              </div>
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {platform.name}
              </span>
            </button>
          ))}
        </div>
      </div>

      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }
      `}</style>
    </div>,
    document.body
  );
}

function FeedbackPortal({
  onClose,
  onSubmit,
  isSubmitting,
}: {
  onClose: () => void;
  onSubmit: (reason: string) => void;
  isSubmitting: boolean;
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
      onPointerDown={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl p-5 shadow-2xl relative"
        style={{
          background: "var(--bg-surface)",
          animation: "zoomIn 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards",
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          style={{ color: "var(--text-secondary)" }}
        >
          <X className="w-4 h-4" />
        </button>
        <h3 className="text-base font-bold mb-2" style={{ color: "var(--text-primary)" }}>
          判定不准确反馈
        </h3>
        <p className="text-[13px] mb-4" style={{ color: "var(--text-secondary)" }}>
          请简要说明 AI 判定不准确的原因（选填），帮助我们持续优化策略。
        </p>
        <textarea
          className="w-full rounded-lg p-3 text-[14px] outline-none resize-none mb-4"
          style={{
            background: "var(--bg-base)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-primary)"
          }}
          rows={4}
          placeholder="请输入反馈理由..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex gap-3 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-[13px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: "var(--text-secondary)" }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onSubmit(reason)}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-white transition-opacity disabled:opacity-50"
            style={{ background: "#2563EB" }}
          >
            {isSubmitting ? "提交中..." : "提交反馈"}
          </button>
        </div>
      </div>
      <style>{`
        @keyframes zoomIn {
          from { opacity: 0; transform: scale(0.95); }
          to   { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>,
    document.body
  );
}

export function NewsActionBar({ item }: NewsActionBarProps) {
  const [isLiked,        setIsLiked]        = useState(false);
  const [isBookmarked,   setIsBookmarked]   = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showMenu,       setShowMenu]       = useState(false);
  const [toastMessage,   setToastMessage]   = useState<string | null>(null);
  const [isMounted,      setIsMounted]      = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // NOTE: Portal 必须在客户端挂载后才可用
  useEffect(() => { setIsMounted(true); }, []);

  // 点击外部关闭菜单
  useEffect(() => {
    if (!showMenu) return;
    const handleClickOutside = () => setShowMenu(false);
    document.addEventListener("pointerdown", handleClickOutside);
    return () => document.removeEventListener("pointerdown", handleClickOutside);
  }, [showMenu]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2200);
  };

  const handleCopy = async () => {
    const text = [item.title, item.url || ""].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("已复制标题和链接");
    } catch {
      showToast("复制失败，请手动复制");
    }
    setShowMenu(false);
  };

  const handleShareClick = async (platformName: string) => {
    const text = [`【${item.title}】`, item.url || ""].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast(`内容已复制，请打开${platformName}粘贴发布`);
    } catch {
      showToast("复制失败，请手动复制");
    }
    setShowShareModal(false);
  };

  const handleFeedbackSubmit = async (reason: string) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/news/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newsId: item.id, reason }),
      });
      if (!res.ok) throw new Error("Submit failed");
      showToast("反馈已提交，感谢您的建议");
      setShowFeedbackModal(false);
    } catch (err) {
      showToast("反馈提交失败");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative inline-flex items-center" onPointerDown={(e) => e.stopPropagation()}>
      {/* 更多（三个点）按钮 */}
      <button
        type="button"
        onClick={() => setShowMenu(!showMenu)}
        className="w-6 h-6 flex items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/10"
        style={{ color: "#888888" }}
        title="更多操作"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="1" />
          <circle cx="19" cy="12" r="1" />
          <circle cx="5" cy="12" r="1" />
        </svg>
      </button>

      {/* 下拉菜单 */}
      {showMenu && (
        <div
          className="absolute right-0 bottom-full mb-1 w-28 rounded-lg shadow-lg overflow-hidden z-[100] animate-in fade-in zoom-in-95 duration-100"
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div className="flex flex-col text-[12px]">
            {/* 分享 */}
            <button
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); setShowMenu(false); setShowShareModal(true); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: "var(--text-primary)" }}
            >
              <Share2 className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
              <span>分享</span>
            </button>
            <div className="h-px w-full" style={{ background: "var(--border-subtle)" }} />
            {/* 收藏 */}
            <button
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); setIsBookmarked(!isBookmarked); setShowMenu(false); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: isBookmarked ? "#D97706" : "var(--text-primary)" }}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? "fill-current" : ""}`} style={{ color: isBookmarked ? "#D97706" : "var(--text-muted)" }} />
              <span>{isBookmarked ? "已收藏" : "收藏"}</span>
            </button>
            <div className="h-px w-full" style={{ background: "var(--border-subtle)" }} />
            {/* 点赞 */}
            <button
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); setIsLiked(!isLiked); setShowMenu(false); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: isLiked ? "#EF4444" : "var(--text-primary)" }}
            >
              <Heart className={`w-3.5 h-3.5 ${isLiked ? "fill-current" : ""}`} style={{ color: isLiked ? "#EF4444" : "var(--text-muted)" }} />
              <span>{isLiked ? "已赞" : "点赞"}</span>
            </button>
            <div className="h-px w-full" style={{ background: "var(--border-subtle)" }} />
            {/* 复制 */}
            <button
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); handleCopy(); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: "var(--text-primary)" }}
            >
              <Copy className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
              <span>复制链接</span>
            </button>
            <div className="h-px w-full" style={{ background: "var(--border-subtle)" }} />
            {/* 判定不准确 */}
            <button
              type="button"
              onPointerDown={(e) => { e.stopPropagation(); setShowMenu(false); setShowFeedbackModal(true); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: "var(--text-primary)" }}
            >
              <Flag className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
              <span>判定不准确</span>
            </button>
          </div>
        </div>
      )}

      {/* 分享弹窗（Portal to body）*/}
      {isMounted && showShareModal && (
        <SharePortal
          item={item}
          onClose={() => setShowShareModal(false)}
          onShare={handleShareClick}
        />
      )}

      {/* 判定不准确反馈弹窗（Portal to body） */}
      {isMounted && showFeedbackModal && (
        <FeedbackPortal
          onClose={() => setShowFeedbackModal(false)}
          onSubmit={handleFeedbackSubmit}
          isSubmitting={isSubmitting}
        />
      )}

      {/* Toast 提示（Portal to body）*/}
      {isMounted && toastMessage && createPortal(
        <div
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[300] px-4 py-2 rounded-full text-[13px] shadow-xl flex items-center gap-1.5 whitespace-nowrap"
          style={{
            background: "var(--bg-elevated)",
            color: "var(--text-primary)",
            border: "1px solid var(--border-muted)",
            animation: "fadeInUp 0.2s ease forwards",
          }}
        >
          <Check className="w-3.5 h-3.5" style={{ color: "#22C55E" }} />
          {toastMessage}
          <style>{`
            @keyframes fadeInUp {
              from { opacity: 0; transform: translateX(-50%) translateY(8px); }
              to   { opacity: 1; transform: translateX(-50%) translateY(0); }
            }
          `}</style>
        </div>,
        document.body
      )}
    </div>
  );
}
