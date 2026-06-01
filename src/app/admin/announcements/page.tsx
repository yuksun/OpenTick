"use client";

import { useState, useEffect, useCallback } from "react";

interface Announcement {
  id: number;
  title: string;
  content: string;
  isPublished: boolean;
  createdAt: string;
}

export default function AnnouncementsAdminPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Announcement | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formContent, setFormContent] = useState("");
  const [formPublished, setFormPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  const fetchAnnouncements = useCallback(async () => {
    try {
      const res = await fetch("/api/announcements?admin=1");
      const data = await res.json();
      setAnnouncements(data.announcements ?? []);
    } catch (e) {
      console.error("fetchAnnouncements error:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const openCreate = () => {
    setEditTarget(null);
    setFormTitle("");
    setFormContent("");
    setFormPublished(true);
    setShowForm(true);
  };

  const openEdit = (a: Announcement) => {
    setEditTarget(a);
    setFormTitle(a.title);
    setFormContent(a.content);
    setFormPublished(a.isPublished);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!formTitle.trim() || !formContent.trim()) {
      showToast("标题和内容不能为空");
      return;
    }
    setSaving(true);
    try {
      if (editTarget) {
        // 更新
        const res = await fetch(`/api/announcements/${editTarget.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: formTitle, content: formContent, isPublished: formPublished }),
        });
        if (!res.ok) throw new Error("更新失败");
        showToast("公告已更新");
      } else {
        // 新建
        const res = await fetch("/api/announcements", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: formTitle, content: formContent, isPublished: formPublished }),
        });
        if (!res.ok) throw new Error("创建失败");
        showToast("公告已发布");
      }
      setShowForm(false);
      await fetchAnnouncements();
    } catch (e: any) {
      showToast(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("确定要删除这条公告吗？")) return;
    try {
      await fetch(`/api/announcements/${id}`, { method: "DELETE" });
      showToast("已删除");
      await fetchAnnouncements();
    } catch (e) {
      showToast("删除失败");
    }
  };

  const handleTogglePublish = async (a: Announcement) => {
    try {
      await fetch(`/api/announcements/${a.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !a.isPublished }),
      });
      showToast(!a.isPublished ? "已发布" : "已转为草稿");
      await fetchAnnouncements();
    } catch {
      showToast("操作失败");
    }
  };

  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen font-sans">
      <div className="max-w-4xl mx-auto space-y-4">
        {/* 顶栏 */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">📣 通知公告管理</h1>
            <p className="text-xs text-slate-500 mt-0.5">发布的公告将展示在用户「我的」页面的通知公告入口</p>
          </div>
          <button
            onClick={openCreate}
            className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition"
          >
            + 发布新公告
          </button>
        </div>

        {/* 公告列表 */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex justify-center items-center py-12 text-slate-400 text-sm">
              加载中...
            </div>
          ) : announcements.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-400">
              <p className="text-4xl mb-3">📭</p>
              <p className="text-sm">暂无公告，点击右上角发布第一条</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-[40%]">标题</th>
                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">内容预览</th>
                  <th className="text-center px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">状态</th>
                  <th className="text-right px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-32">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {announcements.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 truncate max-w-[240px]">{a.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(a.createdAt).toLocaleString("zh-CN")}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-600 text-xs line-clamp-2 max-w-xs">{a.content}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          a.isPublished
                            ? "bg-green-50 text-green-600 border border-green-200"
                            : "bg-amber-50 text-amber-600 border border-amber-200"
                        }`}
                      >
                        {a.isPublished ? "已发布" : "草稿"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleTogglePublish(a)}
                          className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 rounded hover:bg-slate-200 transition"
                        >
                          {a.isPublished ? "撤稿" : "发布"}
                        </button>
                        <button
                          onClick={() => openEdit(a)}
                          className="px-2 py-1 text-[11px] text-indigo-600 bg-indigo-50 rounded hover:bg-indigo-100 transition"
                        >
                          编辑
                        </button>
                        <button
                          onClick={() => handleDelete(a.id)}
                          className="px-2 py-1 text-[11px] text-red-600 bg-red-50 rounded hover:bg-red-100 transition"
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* 编辑/新建弹窗 */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowForm(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-800">
                {editTarget ? "编辑公告" : "发布新公告"}
              </h2>
              <button
                onClick={() => setShowForm(false)}
                className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 hover:bg-slate-200 flex items-center justify-center text-lg leading-none transition"
              >
                ×
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">公告标题 *</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="简短、明确的标题"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-indigo-400 transition"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">公告内容 *</label>
                <textarea
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="公告正文，支持多行文本..."
                  rows={5}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-indigo-400 transition resize-none"
                />
              </div>
              <div className="flex items-center gap-2.5">
                <input
                  id="pub-toggle"
                  type="checkbox"
                  checked={formPublished}
                  onChange={(e) => setFormPublished(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                <label htmlFor="pub-toggle" className="text-sm text-slate-700 cursor-pointer">
                  立即发布（取消勾选则保存为草稿）
                </label>
              </div>
            </div>

            <div className="px-6 pb-5 flex justify-end gap-2.5">
              <button
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-sm text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition"
              >
                取消
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 text-sm text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition disabled:opacity-60"
              >
                {saving ? "保存中..." : editTarget ? "保存修改" : "发布公告"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[200] px-4 py-2 bg-slate-800 text-white text-sm rounded-full shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
