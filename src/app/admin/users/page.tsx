"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

interface Subscription {
  id: number;
  type: string;
  targetId: string;
  createdAt: string;
}

interface User {
  id: number;
  openId: string;
  name: string | null;
  avatar: string | null;
  phone: string | null;
  isVIP: boolean;
  vipExpireAt: string | null;
  paymentAmount: number;
  paymentCount: number;
  paymentTime: string | null;
  createdAt: string;
  subscriptions: Subscription[];
}

/** 格式化日期为本地中文字符串 */
function fmtDate(dt: string | null): string {
  if (!dt) return "—";
  return new Date(dt).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

/** 判断 VIP 是否有效期内 */
function isVIPActive(user: User): boolean {
  if (!user.isVIP) return false;
  if (!user.vipExpireAt) return true; // 永久 VIP
  return new Date(user.vipExpireAt) > new Date();
}

/** 计算免费试用是否已过期 */
function isFreeTrialExpired(user: User): boolean {
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  return Date.now() - new Date(user.createdAt).getTime() > thirtyDaysMs;
}

// ── 权限编辑弹窗 ──────────────────────────────────────────────────────────────

interface EditModalProps {
  user: User;
  onClose: () => void;
  onSaved: (updated: User) => void;
}

function EditModal({ user, onClose, onSaved }: EditModalProps) {
  const [isVIP, setIsVIP]           = useState(user.isVIP);
  const [expireDate, setExpireDate] = useState<string>(
    user.vipExpireAt ? new Date(user.vipExpireAt).toISOString().split("T")[0] : ""
  );
  const [paymentAmount, setPaymentAmount] = useState<number>(user.paymentAmount || 0);
  const [paymentCount, setPaymentCount]   = useState<number>(user.paymentCount || 0);
  const [paymentTime, setPaymentTime]     = useState<string>(
    user.paymentTime ? new Date(user.paymentTime).toISOString().split("T")[0] : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState("");

  // 快捷设置到期时间
  const setExpireRelative = (days: number) => {
    const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    setExpireDate(d.toISOString().split("T")[0]);
    setIsVIP(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          isVIP,
          vipExpireAt: isVIP && expireDate ? `${expireDate}T23:59:59.999Z` : undefined,
          paymentAmount: Number(paymentAmount),
          paymentCount: Number(paymentCount),
          paymentTime: paymentTime ? `${paymentTime}T12:00:00.000Z` : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error ?? "保存失败");
      onSaved(data.user as User);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        {/* 弹窗头部 */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-600 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-white font-bold text-base">修改用户权限</h2>
            <p className="text-indigo-100 text-xs mt-0.5">{user.name || "匿名用户"} · ID {user.id}</p>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white transition-colors text-xl leading-none"
          >
            ×
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* VIP 开关 */}
          <div className="flex items-center justify-between p-4 bg-indigo-50 rounded-xl border border-indigo-100">
            <div>
              <p className="font-semibold text-indigo-900 text-sm">VIP 会员状态</p>
              <p className="text-xs text-indigo-500 mt-0.5">
                {isVIP ? "已开通，可设置到期时间" : "未开通，关注权限受限"}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isVIP}
              onClick={() => setIsVIP(!isVIP)}
              className={`relative w-12 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                isVIP ? "bg-indigo-600" : "bg-gray-300"
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  isVIP ? "translate-x-6" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* 到期时间 */}
          {isVIP && (
            <div className="space-y-3">
              <label className="block text-sm font-semibold text-slate-700">
                VIP 到期日期
              </label>
              <input
                type="date"
                value={expireDate}
                onChange={(e) => setExpireDate(e.target.value)}
                min={new Date().toISOString().split("T")[0]}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-400 outline-none"
              />
              {/* 快捷按钮 */}
              <div className="flex flex-wrap gap-2">
                {[
                  { label: "+1个月", days: 30 },
                  { label: "+3个月", days: 90 },
                  { label: "+6个月", days: 180 },
                  { label: "+1年",   days: 365 },
                ].map(({ label, days }) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setExpireRelative(days)}
                    className="px-3 py-1 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-full hover:bg-indigo-100 transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 付款信息 */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-700">付款信息</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">累计付款金额</label>
                <input
                  type="number"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(Number(e.target.value))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-400 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">付款次数</label>
                <input
                  type="number"
                  value={paymentCount}
                  onChange={(e) => setPaymentCount(Number(e.target.value))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-400 outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-500 mb-1">最后付款时间</label>
                <input
                  type="date"
                  value={paymentTime}
                  onChange={(e) => setPaymentTime(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-400 outline-none"
                />
              </div>
            </div>
          </div>

          {/* 错误提示 */}
          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              ❌ {error}
            </p>
          )}

          {/* 操作按钮 */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-2 text-sm font-medium text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              {saving ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  保存中
                </>
              ) : "保存权限"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 主页面 ─────────────────────────────────────────────────────────────────────

export default function AdminUsersPage() {
  const [users, setUsers]       = useState<User[]>([]);
  const [total, setTotal]       = useState(0);
  const [page, setPage]         = useState(1);
  const [search, setSearch]     = useState("");
  const [vipOnly, setVipOnly]   = useState(false);
  const [loading, setLoading]   = useState(true);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<User | null>(null);
  const [toastMsg, setToastMsg] = useState("");
  
  const [expireStart, setExpireStart] = useState("");
  const [expireEnd, setExpireEnd]     = useState("");
  const [paymentStart, setPaymentStart] = useState("");
  const [paymentEnd, setPaymentEnd]     = useState("");
  
  const [stats, setStats] = useState({
    totalAmount: 0,
    unpaidCount: 0,
    firstPaidCount: 0,
    renewedCount: 0,
    paidCount: 0,
    expiredCount: 0,
    notRenewedCount: 0,
    totalUsers: 0,
  });

  const PAGE_SIZE = 20;

  /** 拉取用户列表 */
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page:     String(page),
        pageSize: String(PAGE_SIZE),
        search,
        vipOnly:  String(vipOnly),
        ...(expireStart ? { expireStart } : {}),
        ...(expireEnd ? { expireEnd } : {}),
        ...(paymentStart ? { paymentStart } : {}),
        ...(paymentEnd ? { paymentEnd } : {}),
      });
      const res  = await fetch(`/api/admin/users?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setUsers(data.data);
        setTotal(data.total);
        if (data.stats) setStats(data.stats);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, vipOnly]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // 搜索时重置到第 1 页
  useEffect(() => {
    setPage(1);
  }, [search, vipOnly, expireStart, expireEnd, paymentStart, paymentEnd]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3000);
  };

  const handleSaved = (updated: User) => {
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    showToast("权限更新成功 ✅");
  };

  const handleDelete = async (user: User) => {
    try {
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error ?? "删除失败");
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setTotal((prev) => prev - 1);
      setDeleteConfirm(null);
      showToast("用户已删除 🗑️");
    } catch (e: any) {
      showToast("❌ " + e.message);
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen text-slate-800 font-sans">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-5 right-5 z-50 bg-slate-800 text-white text-sm px-4 py-2.5 rounded-xl shadow-xl animate-in fade-in slide-in-from-top-2">
          {toastMsg}
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-4">
        {/* 顶栏 */}
        <div className="flex items-center gap-4 border-b border-slate-200 pb-4">
          <Link
            href="/admin"
            className="px-3 py-1.5 text-sm font-medium text-slate-600 bg-white border border-slate-200/60 rounded-md hover:bg-slate-50 transition-colors shadow-sm"
          >
            ← 返回仪表盘
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">用户管理</h1>
            <p className="text-sm text-slate-400 mt-0.5">共 {total} 名用户</p>
          </div>
        </div>

        {/* 搜索与过滤栏 */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索姓名 / 手机号 / OpenID..."
              className="flex-1 bg-white border border-slate-200 rounded-lg px-4 py-2 text-sm focus:ring-2 focus:ring-indigo-400 outline-none shadow-sm"
            />
            <label className="flex items-center gap-2 px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors shadow-sm select-none shrink-0">
              <input
                type="checkbox"
                checked={vipOnly}
                onChange={(e) => setVipOnly(e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
              <span className="text-sm text-slate-700 font-medium">仅看 VIP</span>
            </label>
          </div>
          
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500">VIP到期:</span>
              <input type="date" value={expireStart} onChange={(e) => setExpireStart(e.target.value)} className="border border-slate-200 rounded-md px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-indigo-400" />
              <span className="text-slate-400">-</span>
              <input type="date" value={expireEnd} onChange={(e) => setExpireEnd(e.target.value)} className="border border-slate-200 rounded-md px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-indigo-400" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500">付款时间:</span>
              <input type="date" value={paymentStart} onChange={(e) => setPaymentStart(e.target.value)} className="border border-slate-200 rounded-md px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-indigo-400" />
              <span className="text-slate-400">-</span>
              <input type="date" value={paymentEnd} onChange={(e) => setPaymentEnd(e.target.value)} className="border border-slate-200 rounded-md px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-indigo-400" />
            </div>
            <button onClick={() => {
              setExpireStart(""); setExpireEnd(""); setPaymentStart(""); setPaymentEnd(""); setSearch(""); setVipOnly(false);
            }} className="text-xs text-indigo-600 hover:underline">
              重置条件
            </button>
          </div>
        </div>

        {/* 统计栏 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">查询条件下总用户数</span>
            <span className="text-xl font-bold text-slate-800">{stats.totalUsers || total}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">付费用户数</span>
            <span className="text-xl font-bold text-indigo-600">{stats.paidCount}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">过期用户数</span>
            <span className="text-xl font-bold text-red-600">{stats.expiredCount}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">未续费用户数</span>
            <span className="text-xl font-bold text-orange-600">{stats.notRenewedCount}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">未付费用户数</span>
            <span className="text-xl font-bold text-slate-600">{stats.unpaidCount}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">首次付费用户数</span>
            <span className="text-xl font-bold text-green-600">{stats.firstPaidCount}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">多次续费用户数</span>
            <span className="text-xl font-bold text-blue-600">{stats.renewedCount}</span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm flex flex-col">
            <span className="text-xs text-slate-500 mb-1">付款总额</span>
            <span className="text-xl font-bold text-indigo-600">¥{stats.totalAmount.toLocaleString()}</span>
          </div>
        </div>

        {/* 表格 */}
        <div className="bg-white rounded-xl border border-slate-200/60 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">用户</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">手机</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">状态</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">VIP 到期/期限</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">付款总额</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">付费情况</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">注册时间</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="text-center py-16 text-slate-400">
                      <div className="flex flex-col items-center gap-2">
                        <span className="w-6 h-6 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" />
                        加载中...
                      </div>
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-16 text-slate-400">
                      暂无用户数据
                    </td>
                  </tr>
                ) : (
                  users.map((user) => {
                    const active       = isVIPActive(user);
                    const trialExpired = isFreeTrialExpired(user);
                    const isExpired    = user.isVIP && user.vipExpireAt && new Date(user.vipExpireAt) < new Date();

                    return (
                      <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                        {/* 用户信息 */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full overflow-hidden bg-indigo-100 shrink-0 flex items-center justify-center text-indigo-500 font-bold text-xs border border-indigo-100">
                              {user.avatar ? (
                                <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                              ) : (
                                (user.name?.[0] ?? "?").toUpperCase()
                              )}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800 text-sm leading-tight">
                                {user.name || <span className="text-slate-400 font-normal">匿名用户</span>}
                              </p>
                              <p className="text-[10px] text-slate-400 font-mono truncate max-w-[120px]" title={user.openId}>
                                {user.openId.slice(0, 12)}…
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* 手机 */}
                        <td className="px-4 py-3 text-slate-500 text-xs font-mono">
                          {user.phone || "—"}
                        </td>

                        {/* 权限状态 */}
                        <td className="px-4 py-3 text-center">
                          {active ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-yellow-50 text-yellow-700 border border-yellow-200 rounded-full">
                              💎 VIP
                            </span>
                          ) : isExpired ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-red-50 text-red-600 border border-red-200 rounded-full">
                              ⛔ 已到期
                            </span>
                          ) : trialExpired ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-orange-50 text-orange-600 border border-orange-100 rounded-full">
                              ⏰ 试用到期
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-green-50 text-green-600 border border-green-100 rounded-full">
                              ✅ 试用中
                            </span>
                          )}
                        </td>

                        {/* VIP 到期时间及期限 */}
                        <td className="px-4 py-3 text-center">
                          <div className="text-xs text-slate-700">{fmtDate(user.vipExpireAt)}</div>
                          {user.vipExpireAt && user.isVIP && (
                            <div className="text-[10px] mt-0.5">
                              {new Date(user.vipExpireAt) > new Date() ? (
                                <span className="text-green-600">
                                  剩 {Math.ceil((new Date(user.vipExpireAt).getTime() - Date.now()) / 86400000)} 天
                                </span>
                              ) : (
                                <span className="text-red-500">已过期</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 付款总额 */}
                        <td className="px-4 py-3 text-center text-xs font-medium text-slate-700">
                          ¥{user.paymentAmount.toLocaleString()}
                        </td>

                        {/* 付费情况 */}
                        <td className="px-4 py-3 text-center">
                          {user.paymentCount === 0 ? (
                            <span className="text-[11px] text-slate-400">未付费</span>
                          ) : user.paymentCount === 1 ? (
                            <span className="text-[11px] text-green-600 font-medium">首次付费</span>
                          ) : (
                            <span className="text-[11px] text-orange-600 font-medium">续费 ({user.paymentCount}次)</span>
                          )}
                        </td>

                        {/* 注册时间 */}
                        <td className="px-4 py-3 text-center text-xs text-slate-400">
                          {fmtDate(user.createdAt)}
                        </td>

                        {/* 操作按钮 */}
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => setEditUser(user)}
                              className="px-3 py-1 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-full hover:bg-indigo-100 transition-colors"
                            >
                              编辑权限
                            </button>
                            <button
                              onClick={() => setDeleteConfirm(user)}
                              className="px-3 py-1 text-xs font-medium text-red-500 bg-red-50 border border-red-200 rounded-full hover:bg-red-100 transition-colors"
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 分页栏 */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50">
              <span className="text-xs text-slate-400">
                第 {page} / {totalPages} 页，共 {total} 条
              </span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="px-3 py-1 text-xs bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  上一页
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="px-3 py-1 text-xs bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 权限编辑弹窗 */}
      {editUser && (
        <EditModal
          user={editUser}
          onClose={() => setEditUser(null)}
          onSaved={handleSaved}
        />
      )}

      {/* 删除确认弹窗 */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6">
            <h3 className="text-base font-bold text-slate-800 mb-2">确认删除用户</h3>
            <p className="text-sm text-slate-500 mb-1">
              即将删除用户 <strong className="text-slate-700">{deleteConfirm.name || "匿名"}</strong>（ID: {deleteConfirm.id}）
            </p>
            <p className="text-xs text-red-500 mb-5">此操作不可撤销，关联的订阅关系也将一并删除。</p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                取消
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                className="flex-1 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-xl transition-colors"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
