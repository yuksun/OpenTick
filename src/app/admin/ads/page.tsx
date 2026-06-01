"use client";

import { useState, useEffect, useCallback } from "react";

interface Ad {
  id: number;
  title: string;
  content: string;
  mediaUrl: string;
  mediaType: string;
  linkUrl: string;
  targetStocks: string;
  targetIndustries: string;
  isActive: boolean;
  createdAt: string;
}

export default function AdsAdminPage() {
  const [ads, setAds] = useState<Ad[]>([]);
  const [frequency, setFrequency] = useState("5");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Ad | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const [formTitle, setFormTitle] = useState("");
  const [formContent, setFormContent] = useState("");
  const [formMediaUrl, setFormMediaUrl] = useState("");
  const [formMediaType, setFormMediaType] = useState("image");
  const [formLinkUrl, setFormLinkUrl] = useState("");
  const [formStocks, setFormStocks] = useState("");
  const [formIndustries, setFormIndustries] = useState("");
  const [formActive, setFormActive] = useState(true);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  const fetchAds = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/ads");
      const data = await res.json();
      if (data.success && data.data) {
        setAds(data.data.ads ?? []);
        setFrequency(String(data.data.ad_frequency ?? 5));
      } else {
        showToast("加载失败: " + (data.error || "未知错误"));
        setAds([]);
      }
    } catch (e) {
      console.error("fetchAds error:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAds();
  }, [fetchAds]);

  const handleSaveFreq = async () => {
    try {
      await fetch("/api/admin/ads/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ad_frequency: parseInt(frequency) || 5 }),
      });
      showToast("展示频率已保存");
    } catch {
      showToast("保存失败");
    }
  };

  const openCreate = () => {
    setEditTarget(null);
    setFormTitle("");
    setFormContent("");
    setFormMediaUrl("");
    setFormMediaType("image");
    setFormLinkUrl("");
    setFormStocks("");
    setFormIndustries("");
    setFormActive(true);
    setShowForm(true);
  };

  const openEdit = (a: Ad) => {
    setEditTarget(a);
    setFormTitle(a.title);
    setFormContent(a.content || "");
    setFormMediaUrl(a.mediaUrl);
    setFormMediaType(a.mediaType);
    setFormLinkUrl(a.linkUrl || "");
    setFormStocks(JSON.parse(a.targetStocks || "[]").join(", "));
    setFormIndustries(JSON.parse(a.targetIndustries || "[]").join(", "));
    setFormActive(a.isActive);
    setShowForm(true);
  };

  const handleSaveAd = async () => {
    if (!formTitle.trim()) {
      showToast("标题不能为空");
      return;
    }
    setSaving(true);
    const stocksArray = formStocks.split(",").map(s => s.trim()).filter(Boolean);
    const indusArray = formIndustries.split(",").map(s => s.trim()).filter(Boolean);

    try {
      if (editTarget) {
        await fetch(`/api/admin/ads/${editTarget.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: formTitle,
            content: formContent,
            mediaUrl: formMediaUrl,
            mediaType: formMediaType,
            linkUrl: formLinkUrl,
            targetStocks: stocksArray,
            targetIndustries: indusArray,
            isActive: formActive,
          }),
        });
        showToast("广告已更新");
      } else {
        await fetch("/api/admin/ads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: formTitle,
            content: formContent,
            mediaUrl: formMediaUrl,
            mediaType: formMediaType,
            linkUrl: formLinkUrl,
            targetStocks: stocksArray,
            targetIndustries: indusArray,
            isActive: formActive,
          }),
        });
        showToast("广告已创建");
      }
      setShowForm(false);
      await fetchAds();
    } catch (e: any) {
      showToast(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("确定要删除这条广告吗？")) return;
    try {
      await fetch(`/api/admin/ads/${id}`, { method: "DELETE" });
      showToast("已删除");
      await fetchAds();
    } catch {
      showToast("删除失败");
    }
  };

  const handleToggleActive = async (a: Ad) => {
    try {
      await fetch(`/api/admin/ads/${a.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !a.isActive }),
      });
      showToast(!a.isActive ? "已启用" : "已停用");
      await fetchAds();
    } catch {
      showToast("操作失败");
    }
  };

  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen font-sans">
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">🏷️ 广告管理</h1>
            <p className="text-xs text-slate-500 mt-0.5">管理信息流中的广告，支持图文、视频、动画，并可定向投放。</p>
          </div>
          <button
            onClick={openCreate}
            className="px-4 py-2 bg-rose-600 text-white text-sm font-semibold rounded-lg hover:bg-rose-700 transition"
          >
            + 创建新广告
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-800">展示频率设置</h3>
            <p className="text-xs text-slate-500 mt-0.5">设置在免费用户的信息流中，每隔多少条资讯插入一条广告。</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600">每</span>
            <input
              type="number"
              min="1"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className="w-20 px-3 py-1.5 border border-slate-300 rounded-lg text-center"
            />
            <span className="text-sm text-slate-600">条资讯</span>
            <button
              onClick={handleSaveFreq}
              className="ml-2 px-3 py-1.5 bg-slate-800 text-white text-sm rounded hover:bg-slate-700"
            >
              保存
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex justify-center items-center py-12 text-slate-400 text-sm">加载中...</div>
          ) : ads.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-400">
              <p className="text-4xl mb-3">📭</p>
              <p className="text-sm">暂无广告配置</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase w-[30%]">广告素材</th>
                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase w-[30%]">定向信息</th>
                  <th className="text-center px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase">状态</th>
                  <th className="text-right px-4 py-3 text-[11px] font-semibold text-slate-400 uppercase w-32">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ads.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-3">
                        <div className="w-16 h-10 bg-slate-100 rounded overflow-hidden shrink-0 border border-slate-200 relative">
                          {a.mediaType === 'video' ? (
                            <span className="absolute inset-0 flex items-center justify-center text-xs">🎥</span>
                          ) : a.mediaUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={a.mediaUrl} alt="ad" className="w-full h-full object-cover" />
                          ) : (
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-400">纯文本</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">{a.title}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5 truncate">{a.mediaType}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[11px] text-slate-600 line-clamp-1">股票: {JSON.parse(a.targetStocks || "[]").join(", ") || "无"}</p>
                      <p className="text-[11px] text-slate-600 line-clamp-1">行业: {JSON.parse(a.targetIndustries || "[]").join(", ") || "无"}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        a.isActive ? "bg-green-50 text-green-600 border border-green-200" : "bg-slate-100 text-slate-500 border border-slate-200"
                      }`}>
                        {a.isActive ? "已启用" : "已停用"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button onClick={() => handleToggleActive(a)} className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 rounded hover:bg-slate-200">
                          {a.isActive ? "停用" : "启用"}
                        </button>
                        <button onClick={() => openEdit(a)} className="px-2 py-1 text-[11px] text-indigo-600 bg-indigo-50 rounded hover:bg-indigo-100">
                          编辑
                        </button>
                        <button onClick={() => handleDelete(a.id)} className="px-2 py-1 text-[11px] text-red-600 bg-red-50 rounded hover:bg-red-100">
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

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-slate-800">{editTarget ? "编辑广告" : "创建广告"}</h2>
              <button onClick={() => setShowForm(false)} className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 hover:bg-slate-200 flex items-center justify-center text-lg leading-none">×</button>
            </div>
            
            <div className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">广告标题 *</label>
                <input type="text" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">文字说明 (可选)</label>
                <textarea value={formContent} onChange={(e) => setFormContent(e.target.value)} rows={2} className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">素材类型</label>
                  <select value={formMediaType} onChange={(e) => setFormMediaType(e.target.value)} className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400 bg-white">
                    <option value="image">图片 (JPG/PNG)</option>
                    <option value="animation">动画 (GIF/Lottie)</option>
                    <option value="video">视频 (MP4)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">素材 URL (可选)</label>
                  <input type="text" value={formMediaUrl} onChange={(e) => setFormMediaUrl(e.target.value)} placeholder="https://..." className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">点击跳转链接 (可选)</label>
                <input type="text" value={formLinkUrl} onChange={(e) => setFormLinkUrl(e.target.value)} placeholder="https://..." className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">定向股票 (逗号分隔，留空表示不限)</label>
                <input type="text" value={formStocks} onChange={(e) => setFormStocks(e.target.value)} placeholder="宁德时代, 比亚迪" className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">定向行业 (逗号分隔，留空表示不限)</label>
                <input type="text" value={formIndustries} onChange={(e) => setFormIndustries(e.target.value)} placeholder="新能源汽车, 锂电池" className="w-full px-3.5 py-2 border rounded-lg text-sm outline-none focus:border-indigo-400" />
              </div>
              <div className="flex items-center gap-2.5">
                <input id="active-toggle" type="checkbox" checked={formActive} onChange={(e) => setFormActive(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                <label htmlFor="active-toggle" className="text-sm text-slate-700 cursor-pointer">启用此广告</label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2.5 shrink-0 bg-slate-50">
              <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600 bg-white border rounded-lg hover:bg-slate-50">取消</button>
              <button onClick={handleSaveAd} disabled={saving} className="px-5 py-2 text-sm text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-60">
                {saving ? "保存中..." : editTarget ? "保存修改" : "创建广告"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[200] px-4 py-2 bg-slate-800 text-white text-sm rounded-full shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
