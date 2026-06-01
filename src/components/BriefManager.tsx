"use client";

import { useState, useEffect } from "react";
import { Search, Trash2, RefreshCw, Eye, X } from "lucide-react";

interface BriefItem {
  id: number;
  userId: number;
  briefType: string;
  summary: string;
  stocks: string;
  industries: string;
  sentiment: string;
  aiModel: string | null;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  user?: { name: string | null, phone: string | null };
}

type BriefTypeFilter = "all" | "daily" | "hourly";

const TYPE_TABS: { key: BriefTypeFilter; label: string }[] = [
  { key: "all", label: "全部简报" },
  { key: "daily", label: "📄 日报" },
  { key: "hourly", label: "⏱️ 时报" },
];

export default function BriefManager() {
  const [data, setData] = useState<BriefItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const [typeFilter, setTypeFilter] = useState<BriefTypeFilter>("all");
  const [aiModelFilter, setAiModelFilter] = useState<string>("all");
  const [aiModels, setAiModels] = useState<string[]>([]);
  const [selectedBrief, setSelectedBrief] = useState<BriefItem | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        search: search,
        briefTypeFilter: typeFilter,
        aiModelFilter: aiModelFilter,
      });
      const res = await fetch(`/api/admin/briefs?${params.toString()}`);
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
        const res = await fetch("/api/admin/briefs/models");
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
  }, [page, search, typeFilter, aiModelFilter]);

  const handleDelete = async (id: number) => {
    if (!confirm("确定要删除这条简报吗？")) return;
    try {
      const res = await fetch(`/api/admin/briefs/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      fetchData();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="bg-white border text-sm text-slate-800 border-slate-200/60 rounded-lg shadow-sm flex flex-col min-h-[500px]">
      
      {/* Filters */}
      <div className="px-4 pt-4 pb-0 border-b border-slate-100 space-y-3">
        <div className="flex items-center gap-1.5 flex-wrap pb-3">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
            简报类型
          </span>
          {TYPE_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => { setTypeFilter(tab.key); setPage(1); }}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                typeFilter === tab.key
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {aiModels.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pb-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
              大模型生成源
            </span>
            <button
              onClick={() => { setAiModelFilter("all"); setPage(1); }}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                aiModelFilter === "all"
                  ? "bg-slate-700 text-white border-slate-700"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              全部模型
            </button>
            {aiModels.map((model) => (
              <button
                key={model}
                onClick={() => { setAiModelFilter(model); setPage(1); }}
                className={`px-3 py-1 rounded-full text-xs font-mono border transition-all ${
                  aiModelFilter === model
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {model.split('__key_')[0].split(' (key:')[0].split('/').pop() || model.split('__key_')[0].split(' (key:')[0]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="搜索摘要或标的..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => fetchData()}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-100 transition flex items-center gap-1.5 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left text-xs whitespace-nowrap">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3 font-medium">ID / 用户</th>
              <th className="px-4 py-3 font-medium">生成类型</th>
              <th className="px-4 py-3 font-medium max-w-xs">简报摘要</th>
              <th className="px-4 py-3 font-medium">生成模型</th>
              <th className="px-4 py-3 font-medium">生成时间</th>
              <th className="px-4 py-3 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">加载中...</td>
              </tr>
            )}
            {!loading && data.map((item) => {
              let parsedStocks = [];
              let parsedIndustries = [];
              try { parsedStocks = JSON.parse(item.stocks || "[]"); } catch (e) {}
              try { parsedIndustries = JSON.parse(item.industries || "[]"); } catch (e) {}
              
              return (
                <tr key={item.id} className="hover:bg-slate-50/50 transition">
                  <td className="px-4 py-3">
                    <div className="font-mono text-slate-600">#{item.id}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {item.user?.name || "匿名"} ({item.user?.phone || "无手机号"})
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] border font-medium ${
                      item.briefType === "daily" 
                        ? "bg-blue-50 text-blue-600 border-blue-100" 
                        : "bg-orange-50 text-orange-600 border-orange-100"
                    }`}>
                      {item.briefType === "daily" ? "日报" : "时报"}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-xs truncate" title={item.summary}>
                    <div className="font-medium text-slate-800 truncate">{item.summary}</div>
                    <div className="text-[10px] text-slate-500 mt-1 truncate">
                      标的: {parsedStocks.join(", ")} | {parsedIndustries.join(", ")}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {item.aiModel ? (
                      <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded font-mono" title={item.aiModel}>
                        🤖 {item.aiModel.split('__key_')[0].split(' (key:')[0].split('/').pop()}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(item.createdAt).toLocaleString("zh-CN")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setSelectedBrief(item)}
                        className="p-1 text-slate-400 hover:text-indigo-600 transition"
                        title="查看详情"
                      >
                        <Eye className="w-4 h-4" />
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
              )
            })}
            {!loading && data.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">暂无简报数据</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <div>共 <span className="font-semibold text-slate-700">{total}</span> 条简报，当前 {page}/{totalPages || 1} 页</div>
        <div className="flex gap-1.5">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-2.5 py-1.5 border rounded hover:bg-slate-50 disabled:opacity-50">上一页</button>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="px-2.5 py-1.5 border rounded hover:bg-slate-50 disabled:opacity-50">下一页</button>
        </div>
      </div>

      {/* Detail Modal */}
      {selectedBrief && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="font-bold text-slate-800 text-base">简报详情 #{selectedBrief.id}</h3>
              <button onClick={() => setSelectedBrief(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="text-[10px] font-semibold text-slate-400 uppercase">摘要</label>
                <div className="text-sm mt-1 text-slate-800 whitespace-pre-wrap leading-relaxed">{selectedBrief.summary}</div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase">分析周期</label>
                  <div className="text-xs mt-1 text-slate-600">
                    {new Date(selectedBrief.periodStart).toLocaleString()} - {new Date(selectedBrief.periodEnd).toLocaleString()}
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase">AI 模型</label>
                  <div className="text-xs mt-1 text-slate-600 font-mono">{selectedBrief.aiModel ? selectedBrief.aiModel.split('__key_')[0].split(' (key:')[0] : "未知"}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
