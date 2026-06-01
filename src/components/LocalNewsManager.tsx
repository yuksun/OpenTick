"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Plus, Edit2, Trash2, X, RefreshCw } from "lucide-react";

interface NewsItem {
  id: number;
  originalSid: string;
  url: string | null;
  title: string;
  siteName: string | null;
  sourceName: string | null;
  publishTime: string;
  content: string | null;
  sentimentScore: number | null;
  impact: string | null;
  reasoning: string | null;
  isHot: boolean;
  matchedStocks: string;
  matchedIndustry: string;
  aiModel: string | null;
  sourceDb: string | null;
  createdAt: string;
}

// 情感分类 Tab 定义
type ImpactFilter = "all" | "strong_bullish" | "bullish" | "neutral" | "bearish" | "strong_bearish" | "failed";
// 来源模式 Tab 定义
type SourceFilter = "all" | "rule_engine" | "ai" | "hot_generation";

interface ImpactTab {
  key: ImpactFilter;
  label: string;
  colorClass: string;
  activeClass: string;
}

interface SourceTab {
  key: SourceFilter;
  label: string;
  colorClass: string;
  activeClass: string;
}

const IMPACT_TABS: ImpactTab[] = [
  {
    key: "all",
    label: "全部",
    colorClass: "text-slate-600 border-slate-200 hover:bg-slate-50",
    activeClass: "bg-slate-700 text-white border-slate-700",
  },
  {
    key: "strong_bullish",
    label: "🔥 超利好",
    colorClass: "text-red-700 border-red-200 hover:bg-red-50",
    activeClass: "bg-red-700 text-white border-red-700",
  },
  {
    key: "bullish",
    label: "🔴 利好",
    colorClass: "text-red-500 border-red-100 hover:bg-red-50",
    activeClass: "bg-red-500 text-white border-red-500",
  },
  {
    key: "neutral",
    label: "⚪ 中性",
    colorClass: "text-slate-500 border-slate-200 hover:bg-slate-50",
    activeClass: "bg-slate-500 text-white border-slate-500",
  },
  {
    key: "bearish",
    label: "🟢 利空",
    colorClass: "text-emerald-500 border-emerald-100 hover:bg-emerald-50",
    activeClass: "bg-emerald-500 text-white border-emerald-500",
  },
  {
    key: "strong_bearish",
    label: "❄️ 超利空",
    colorClass: "text-emerald-700 border-emerald-200 hover:bg-emerald-50",
    activeClass: "bg-emerald-700 text-white border-emerald-700",
  },

  {
    key: "failed",
    label: "⚠️ 判定失败",
    colorClass: "text-amber-600 border-amber-100 hover:bg-amber-50",
    activeClass: "bg-amber-500 text-white border-amber-500",
  },
];

const SOURCE_TABS: SourceTab[] = [
  {
    key: "all",
    label: "所有来源",
    colorClass: "text-slate-500 hover:text-slate-700",
    activeClass: "text-slate-800 font-semibold border-b-2 border-slate-700",
  },
  {
    key: "rule_engine",
    label: "📖 规则词典直接生成",
    colorClass: "text-purple-500 hover:text-purple-700",
    activeClass: "text-purple-700 font-semibold border-b-2 border-purple-600",
  },
  {
    key: "ai",
    label: "🤖 AI 分析",
    colorClass: "text-indigo-500 hover:text-indigo-700",
    activeClass: "text-indigo-700 font-semibold border-b-2 border-indigo-600",
  },
  {
    key: "hot_generation",
    label: "🔥 热点生成",
    colorClass: "text-red-500 hover:text-red-700",
    activeClass: "text-red-700 font-semibold border-b-2 border-red-600",
  },
];

/** 根据 impact 字段返回徽章样式 */
function getImpactBadgeClass(impact: string | null): string {
  if (!impact) return "bg-slate-100 text-slate-500 border-slate-200";
  if (impact === "超利好") return "bg-red-100 text-red-700 border-red-200";
  if (impact === "利好") return "bg-red-50 text-red-600 border-red-100";
  if (impact === "超利空") return "bg-emerald-100 text-emerald-700 border-emerald-200";
  if (impact === "利空") return "bg-emerald-50 text-emerald-600 border-emerald-100";
  if (impact === "中性") return "bg-slate-100 text-slate-600 border-slate-200";
  if (impact === "__AI_FAILED__") return "bg-amber-50 text-amber-600 border-amber-200";
  return "bg-slate-100 text-slate-500 border-slate-200";
}

/** 格式化 impact 展示文字 */
function formatImpact(impact: string | null): string {
  if (!impact) return "—";
  if (impact === "__AI_FAILED__") return "判定失败";
  return impact;
}

/** 确保 URL 返回绝对路径，防止被当成相对路径出现 localhost:3000/admin/... */
function getAbsoluteUrl(url: string | null): string | undefined {
  if (!url) return undefined;
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return `https://${url}`;
  }
  return url;
}

export default function LocalNewsManager() {
  const [data, setData] = useState<NewsItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [loading, setLoading] = useState(false);

  const [impactFilter, setImpactFilter] = useState<ImpactFilter>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [aiModelFilter, setAiModelFilter] = useState<string>("all");
  const [aiModels, setAiModels] = useState<string[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<NewsItem | null>(null);
  const [formData, setFormData] = useState<Partial<NewsItem>>({});
  const [submitting, setSubmitting] = useState(false);

  // cleanup modal state
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupMode, setCleanupMode] = useState<"beforeDate" | "keepLatest">("keepLatest");
  const [cleanupValue, setCleanupValue] = useState<string>("10000");
  const [cleaning, setCleaning] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        search: search,
        impactFilter,
        sourceFilter,
        aiModelFilter,
      });
      const res = await fetch(`/api/admin/news?${params.toString()}`);
      if (res.ok) {
        const result = await res.json();
        setData(result.items);
        setTotal(result.total);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/models");
        if (res.ok) {
          const result = await res.json();
          setAiModels(result.models || []);
        }
      } catch (e) {}
    })();
  }, []);

  useEffect(() => {
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, impactFilter, sourceFilter, aiModelFilter]);

  /** 切换情感分类 Tab，同时重置页码 */
  const handleImpactTabChange = (key: ImpactFilter) => {
    setImpactFilter(key);
    setPage(1);
  };

  /** 切换来源 Tab，同时重置页码 */
  const handleSourceTabChange = (key: SourceFilter) => {
    setSourceFilter(key);
    if (key !== "ai") setAiModelFilter("all");
    setPage(1);
  };

  const handleOpenModal = (item?: NewsItem) => {
    if (item) {
      setEditingItem(item);
      setFormData({
        ...item,
        publishTime: new Date(item.publishTime).toISOString().slice(0, 16),
      });
    } else {
      setEditingItem(null);
      setFormData({
        title: "",
        content: "",
        originalSid: `manual_${Date.now()}`,
        publishTime: new Date().toISOString().slice(0, 16),
        impact: "中性",
        sentimentScore: 0,
        isHot: false,
        aiModel: "manual",
        matchedStocks: "[]",
        matchedIndustry: "[]",
      });
    }
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setFormData({});
    setEditingItem(null);
  };

  const handleSave = async () => {
    if (!formData.title) return alert("标题不能为空");
    setSubmitting(true);
    try {
      const method = editingItem ? "PUT" : "POST";
      const url = editingItem ? `/api/admin/news/${editingItem.id}` : "/api/admin/news";

      const payload = {
        ...formData,
        publishTime: formData.publishTime
          ? new Date(formData.publishTime).toISOString()
          : new Date().toISOString(),
      };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "操作失败");

      handleCloseModal();
      fetchData();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("确定要删除这条资讯吗？")) return;
    try {
      const res = await fetch(`/api/admin/news/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      fetchData();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleCleanup = async () => {
    if (!cleanupValue) return alert("请输入有效的值");
    if (!confirm(`确定要继续执行批量清理操作吗？此操作无法撤销。`)) return;
    setCleaning(true);
    try {
      const res = await fetch("/api/admin/news/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: cleanupMode, value: cleanupValue }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "清理失败");
      alert(`清理成功！共删除了 ${result.deletedCount} 条旧资讯。`);
      setCleanupModalOpen(false);
      fetchData();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setCleaning(false);
    }
  };

  const totalPages = Math.ceil(total / pageSize);
  const hasActiveFilter = impactFilter !== "all" || sourceFilter !== "all" || aiModelFilter !== "all";

  return (
    <div className="bg-white border text-sm text-slate-800 border-slate-200/60 rounded-lg shadow-sm flex flex-col min-h-[500px]">

      {/* ── 分类筛选区 ── */}
      <div className="px-4 pt-4 pb-0 border-b border-slate-100 space-y-3">
        {/* 第一行：情感分类 Tab */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
            情感判定
          </span>
          {IMPACT_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleImpactTabChange(tab.key)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                impactFilter === tab.key ? tab.activeClass : tab.colorClass
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 第二行：来源模式 Tab（下划线风格） */}
        <div className="flex items-center gap-4 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider shrink-0">
            信号来源
          </span>
          {SOURCE_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleSourceTabChange(tab.key)}
              className={`pb-2 text-xs whitespace-nowrap transition-all ${
                sourceFilter === tab.key ? tab.activeClass : tab.colorClass
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 如果选择了 AI 分析，展示模型子分类标签 */}
        {sourceFilter === "ai" && aiModels.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pb-2 pt-1 border-slate-100/50 pl-1">
            <span className="text-[10px] text-slate-400 mr-1">模型子分流</span>
            <button
              onClick={() => { setAiModelFilter("all"); setPage(1); }}
              className={`px-2 py-0.5 rounded text-[11px] transition-all border ${
                aiModelFilter === "all" ? "bg-indigo-100 text-indigo-700 border-indigo-200 font-medium" : "bg-transparent text-slate-500 border-transparent hover:bg-slate-50"
              }`}
            >
              全部分析明细
            </button>
            {aiModels.map((model) => (
              <button
                key={model}
                onClick={() => { setAiModelFilter(model); setPage(1); }}
                className={`px-2 py-0.5 rounded text-[11px] font-mono transition-all border ${
                  aiModelFilter === model ? "bg-indigo-100 text-indigo-700 border-indigo-200 font-medium" : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {model.split('__key_')[0].split(' (key:')[0].split('/').pop() || model.split('__key_')[0].split(' (key:')[0]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── 工具栏 ── */}
      <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="搜索标题、内容或SID..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setCleanupModalOpen(true)}
            className="px-3 py-1.5 bg-red-50 border border-red-100 text-red-600 rounded-md hover:bg-red-100 transition flex items-center gap-1.5 text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            批量清理
          </button>
          <button
            onClick={() => fetchData()}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-100 transition flex items-center gap-1.5 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新
          </button>
          <button
            onClick={() => handleOpenModal()}
            className="px-3 py-1.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition flex items-center gap-1.5 text-xs font-medium shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            新增资讯
          </button>
        </div>
      </div>

      {/* ── 当前筛选摘要栏（仅有激活筛选时显示） ── */}
      {hasActiveFilter && (
        <div className="px-4 py-2 bg-blue-50/50 border-b border-blue-100 flex items-center gap-2 text-[11px] text-blue-600">
          <span>当前筛选：</span>
          {impactFilter !== "all" && (
            <span className="px-2 py-0.5 bg-blue-100 rounded-full font-medium">
              {IMPACT_TABS.find((t) => t.key === impactFilter)?.label}
            </span>
          )}
          {sourceFilter !== "all" && (
            <span className="px-2 py-0.5 bg-blue-100 rounded-full font-medium">
              {SOURCE_TABS.find((t) => t.key === sourceFilter)?.label}
            </span>
          )}
          {aiModelFilter !== "all" && (
            <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full font-mono font-medium">
              模型: {aiModelFilter.split('__key_')[0].split(' (key:')[0].split('/').pop()}
            </span>
          )}
          <span className="ml-auto text-blue-500">共 {total} 条</span>
          <button
            onClick={() => {
              setImpactFilter("all");
              setSourceFilter("all");
              setAiModelFilter("all");
              setPage(1);
            }}
            className="text-blue-400 hover:text-blue-600 underline"
          >
            清除筛选
          </button>
        </div>
      )}

      {/* ── 表格区 ── */}
      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left text-xs whitespace-nowrap">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3 font-medium">ID / SID</th>
              <th className="px-4 py-3 font-medium min-w-[200px]">标题</th>
              <th className="px-4 py-3 font-medium">发布时间</th>
              <th className="px-4 py-3 font-medium">情感 / 影响</th>
              <th className="px-4 py-3 font-medium">来源模型</th>
              <th className="px-4 py-3 font-medium">信源库</th>
              <th className="px-4 py-3 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  加载中...
                </td>
              </tr>
            )}
            {!loading && data.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/50 transition">
                <td className="px-4 py-2.5">
                  <div className="font-mono text-slate-600">{item.id}</div>
                  <div className="text-[10px] text-slate-400">{item.originalSid}</div>
                </td>
                <td className="px-4 py-2.5 max-w-xs truncate" title={item.title}>
                  <div className="font-medium text-slate-800 truncate">
                    {item.url ? (
                      <a href={getAbsoluteUrl(item.url)} target="_blank" rel="noopener noreferrer" className="hover:text-blue-600 transition underline-offset-2 hover:underline">
                        {item.title}
                      </a>
                    ) : (
                      item.title
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5">
                    {item.isHot && <span className="text-red-500">🔥 热度升高</span>}
                  </div>
                </td>
                <td className="px-4 py-2.5 text-slate-500">
                  {new Date(item.publishTime).toLocaleString("zh-CN", {
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] border ${getImpactBadgeClass(item.impact)}`}
                    >
                      {formatImpact(item.impact)}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {(item.sentimentScore ?? 0) > 0 ? "+" : ""}
                      {item.sentimentScore}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-2.5">
                  {item.aiModel === "rule_engine" || !item.aiModel ? (
                    <span className="text-[10px] px-1.5 py-0.5 bg-purple-50 text-purple-600 border border-purple-100 rounded font-medium">
                      📖 规则词典
                    </span>
                  ) : item.aiModel === "error_or_timeout" ? (
                    <span className="text-[10px] px-1.5 py-0.5 bg-amber-50 text-amber-600 border border-amber-100 rounded font-medium">
                      ⚠️ 超时失败
                    </span>
                  ) : item.aiModel === "manual" ? (
                    <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-500 border border-slate-200 rounded font-medium">
                      ✏️ 手工录入
                    </span>
                  ) : (
                    <span
                      className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded font-mono max-w-[120px] truncate block"
                      title={item.aiModel ?? ""}
                    >
                      🤖 {item.aiModel?.split('__key_')[0].split(' (key:')[0].split("/").pop()}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  {item.sourceDb ? (
                    <span className="text-[10px] px-1.5 py-0.5 bg-orange-50 text-orange-600 border border-orange-100 rounded font-medium truncate block max-w-[80px]" title={item.sourceDb}>
                      🗄️ {item.sourceDb}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-300">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => handleOpenModal(item)}
                      className="p-1 text-slate-400 hover:text-blue-600 transition"
                      title="编辑"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="p-1 text-slate-400 hover:text-red-600 transition"
                      title="删除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && data.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  暂无数据
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ── 分页 ── */}
      <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <div>
          共 <span className="font-semibold text-slate-700">{total}</span> 条资讯，当前{" "}
          {page}/{totalPages || 1} 页
        </div>
        <div className="flex gap-1.5">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 transition"
          >
            上一页
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 transition"
          >
            下一页
          </button>
        </div>
      </div>

      {/* ── 编辑/新增弹窗 ── */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 bg-slate-50/50">
              <h3 className="font-bold text-slate-800 text-base">
                {editingItem ? "编辑资讯" : "新增资讯"}
              </h3>
              <button
                onClick={handleCloseModal}
                className="text-slate-400 hover:text-slate-600 transition p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    标题 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.title || ""}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm"
                    placeholder="请输入资讯标题"
                  />
                </div>

                <div className="col-span-2 space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    内容 / 摘要
                  </label>
                  <textarea
                    value={formData.content || ""}
                    onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm min-h-[100px] resize-y"
                    placeholder="正文或摘要内容"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    来源名称 (可选)
                  </label>
                  <input
                    type="text"
                    value={formData.sourceName || ""}
                    onChange={(e) => setFormData({ ...formData, sourceName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm"
                    placeholder="例如：财联社"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    发布时间
                  </label>
                  <input
                    type="datetime-local"
                    value={(formData.publishTime as string) || ""}
                    onChange={(e) => setFormData({ ...formData, publishTime: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    判定影响
                  </label>
                  <select
                    value={formData.impact || ""}
                    onChange={(e) => setFormData({ ...formData, impact: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm bg-white"
                  >
                    <option value="">未判定</option>
                    <option value="超利好">超利好</option>
                    <option value="利好">利好</option>
                    <option value="中性">中性</option>
                    <option value="利空">利空</option>
                    <option value="超利空">超利空</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    情感得分 (-1 到 1)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={formData.sentimentScore ?? ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        sentimentScore:
                          e.target.value === "" ? null : parseFloat(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm"
                    placeholder="例如：0.5"
                  />
                </div>

                <div className="col-span-2 space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    AI 判定理由
                  </label>
                  <textarea
                    value={formData.reasoning || ""}
                    onChange={(e) => setFormData({ ...formData, reasoning: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm min-h-[60px]"
                    placeholder="AI 给出的分析理由"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    唯一 SID (内部溯源)
                  </label>
                  <input
                    type="text"
                    value={formData.originalSid || ""}
                    onChange={(e) => setFormData({ ...formData, originalSid: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-blue-500 transition text-sm font-mono text-slate-600 bg-slate-50"
                  />
                </div>

                <div className="flex items-center gap-2 mt-7">
                  <input
                    type="checkbox"
                    id="isHot"
                    checked={formData.isHot || false}
                    onChange={(e) => setFormData({ ...formData, isHot: e.target.checked })}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                  />
                  <label htmlFor="isHot" className="text-sm font-medium text-slate-700 cursor-pointer">
                    标记为热点资讯 🔥
                  </label>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-5 py-4 flex justify-end gap-3">
              <button
                onClick={handleCloseModal}
                className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition shadow-sm"
              >
                取消
              </button>
              <button
                disabled={submitting}
                onClick={handleSave}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-lg hover:bg-blue-700 transition shadow-sm disabled:opacity-50"
              >
                {submitting ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 批量清理弹窗 ── */}
      {cleanupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm flex flex-col overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 bg-red-50/30">
              <h3 className="font-bold text-red-600 text-base flex items-center gap-2">
                <Trash2 className="w-4 h-4" /> 批量清理数据库
              </h3>
              <button
                disabled={cleaning}
                onClick={() => setCleanupModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 transition p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  清理模式
                </label>
                <select
                  value={cleanupMode}
                  onChange={(e) => {
                    setCleanupMode(e.target.value as any);
                    if (e.target.value === "keepLatest") setCleanupValue("10000");
                    else setCleanupValue(new Date().toISOString().slice(0, 16));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-red-500 transition text-sm bg-white"
                >
                  <option value="keepLatest">保留最新若干条资讯，其余删除</option>
                  <option value="beforeDate">删除指定时间之前的资讯</option>
                </select>
              </div>

              {cleanupMode === "keepLatest" ? (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    保留数量 (条)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={cleanupValue}
                    onChange={(e) => setCleanupValue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-red-500 transition text-sm"
                    placeholder="例如：10000"
                  />
                  <p className="text-[10px] text-slate-500">将按发布时间倒序保留最新的这部分数据。</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    时间临界点
                  </label>
                  <input
                    type="datetime-local"
                    value={cleanupValue}
                    onChange={(e) => setCleanupValue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded outline-none focus:border-red-500 transition text-sm"
                  />
                  <p className="text-[10px] text-slate-500">发布时间早于该时间的资讯将被永久删除。</p>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-5 py-4 flex justify-end gap-3">
              <button
                disabled={cleaning}
                onClick={() => setCleanupModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition shadow-sm"
              >
                取消
              </button>
              <button
                disabled={cleaning}
                onClick={handleCleanup}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 border border-transparent rounded-lg hover:bg-red-700 transition shadow-sm disabled:opacity-50"
              >
                {cleaning ? "清理中..." : "确定清理"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
