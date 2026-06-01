"use client";

import React, { useState, useEffect, useCallback } from "react";

// ============================================================
// 类型定义
// ============================================================
interface IndustryItem {
  id: number;
  name: string;
  description: string | null;
  relatedTerms: string[];
  excludeTerms: string[];
  stockCount: number;
  keywordCount: number;
  parents:  { id: number; name: string }[];
  children: { id: number; name: string }[];
}

interface StockItem {
  id: number;
  name: string;
  market: string | null;
  ticker: string | null;
  corpName: string | null;
  keyPersons:    string[];
  brandProducts: string[];
  relatedTerms:  string[];
  excludeTerms:  string[];
  requireTerms:  string[];
  requireMode: boolean;
  industries: { id: number; name: string }[];
  keywords:   { id: number; name: string; kwType: string }[];
}

type TabType = "stock" | "industry";
const MARKET_OPTIONS = ["A股", "港股", "美股", "宏观"];

// ============================================================
// 通用工具组件
// ============================================================

/** 气泡列表：展示多值字段（只读，带颜色） */
const BubbleList = ({ items, color }: { items: string[]; color: string }) => (
  <div className="flex flex-wrap gap-1">
    {items.length === 0
      ? <span className="text-gray-300 text-[11px]">—</span>
      : items.map((t) => (
          <span key={t} className={`text-[11px] px-1.5 py-0.5 rounded border ${color}`}>{t}</span>
        ))
    }
  </div>
);

/** 可编辑标签输入组件 */
const TagInput = ({
  tags, onRemove, onAdd, placeholder, color,
}: {
  tags: string[];
  onRemove: (t: string) => void;
  onAdd: (t: string) => void;
  placeholder: string;
  color: string;
}) => {
  const [input, setInput] = useState("");
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        {tags.map((t) => (
          <span key={t} className={`text-[11px] px-2 py-0.5 rounded border flex items-center gap-1 ${color}`}>
            {t}
            <button onClick={() => onRemove(t)} className="hover:opacity-60 font-bold leading-none">×</button>
          </span>
        ))}
        {tags.length === 0 && <span className="text-[11px] text-gray-300">（空）</span>}
      </div>
      <div className="flex gap-1.5">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && input.trim()) { onAdd(input.trim()); setInput(""); } }}
          placeholder={placeholder}
          className="text-xs border border-gray-200 rounded px-2 py-1 outline-none focus:ring-1 focus:ring-indigo-400 flex-1 min-w-0"
        />
        <button
          onClick={() => { if (input.trim()) { onAdd(input.trim()); setInput(""); } }}
          className="text-xs px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded text-gray-600 shrink-0"
        >+</button>
      </div>
    </div>
  );
};

// ============================================================
// 主组件
// ============================================================

/**
 * 关键词图谱管理主组件（两Tab页：股票实体 / 行业板块）
 * - Tab1: 📈 股票实体表 — 每行一只股票，触发词内嵌，直观全览
 * - Tab2: 🏛️ 行业板块表 — 每行一个行业，概念词内嵌
 */
export default function KeywordsManager() {
  const [activeTab, setActiveTab] = useState<TabType>("stock");
  const [syncStatus, setSyncStatus] = useState<"idle" | "running" | "success" | "error">("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [toast, setToast] = useState({ text: "", ok: true });

  const showToast = useCallback((text: string, ok = true) => {
    setToast({ text, ok });
    setTimeout(() => setToast({ text: "", ok: true }), 4000);
  }, []);

  const handleExport = () => { window.location.href = "/api/admin/keywords/export"; };

  // 轮询 Akshare 同步状态
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (syncStatus === "running") {
      interval = setInterval(async () => {
        try {
          const res  = await fetch("/api/admin/keywords/sync");
          const json = await res.json();
          if (json.success && json.data) {
            setSyncStatus(json.data.status);
            setSyncMessage(json.data.message);
            if (json.data.status === "success") {
              showToast(json.data.message);
              setTimeout(() => window.location.reload(), 2500);
            } else if (json.data.status === "error") {
              showToast(json.data.message, false);
            }
          }
        } catch {}
      }, 2000);
    }
    return () => clearInterval(interval);
  }, [syncStatus, showToast]);

  const handleSyncAkshare = async () => {
    if (!window.confirm("开始全自动从官方权威平台同步行业与沪深A股列表？(预计耗时1-2分钟，后台静默落库，不覆盖已有手工修改的数据)")) return;
    try {
      setSyncStatus("running");
      setSyncMessage("正在发送同步指令...");
      const res  = await fetch("/api/admin/keywords/sync", { method: "POST" });
      const json = await res.json();
      if (!json.success) { setSyncStatus("error"); showToast(json.error || "触发同步失败", false); }
    } catch {
      setSyncStatus("error");
      showToast("网络请求出错", false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mode = window.confirm("⚠️ 选择导入模式：\n\n点击【确定】使用「替换模式」（清空现有数据，极其危险！）\n点击【取消】使用「合并模式」（保留现有数据，仅插入新数据）")
      ? "replace" : "merge";
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const csvContent = ev.target?.result as string;
      if (!csvContent) return;
      try {
        const res  = await fetch("/api/admin/keywords/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ csvContent, mode }),
        });
        const json = await res.json();
        if (json.success) {
          showToast(`导入成功！行业: ${json.insertedIndustries} 股票: ${json.insertedStocks} 触发词: ${json.insertedKeywords}。跳过: ${json.skipped}`);
          setTimeout(() => window.location.reload(), 2500);
        } else {
          showToast(json.error || "导入失败", false);
        }
      } catch (err: any) {
        showToast(err.message || "网络请求出错", false);
      }
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  };

  return (
    <div className="space-y-5">
      {/* 顶部 Tab + 操作区 */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end border-b border-slate-200/60 gap-4 md:gap-0">
        <div className="flex">
          {(["stock", "industry"] as TabType[]).map((tab) => {
            const labels: Record<TabType, string> = {
              stock:    "📈 股票实体",
              industry: "🏛️ 行业板块",
            };
            return (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`px-5 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                  activeTab === tab
                    ? "border-slate-800 text-slate-900 bg-slate-100/50"
                    : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                }`}
              >
                {labels[tab]}
              </button>
            );
          })}
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center gap-2 pb-2 px-2 md:px-0">
          <button
            onClick={handleSyncAkshare}
            disabled={syncStatus === "running"}
            className="px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors rounded-md shadow-sm flex items-center gap-1.5"
          >
            <svg className={`w-3.5 h-3.5 ${syncStatus === "running" ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {syncStatus === "running" ? (syncMessage || "正在同步…") : "同步官方数据 (A股)"}
          </button>

          <div className="w-px h-4 bg-slate-300 mx-1" />

          <input type="file" accept=".csv" onChange={handleImport} className="hidden" id="import-csv-input" />
          <button onClick={() => document.getElementById("import-csv-input")?.click()}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors rounded-md shadow-sm flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            批量导入 CSV
          </button>
          <button onClick={handleExport}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors rounded-md shadow-sm flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            导出图谱 CSV
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast.text && (
        <div className={`text-sm px-4 py-2.5 rounded-xl font-medium border inline-block transition-all ${
          toast.ok ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200"
        }`}>
          {toast.text}
        </div>
      )}

      {/* Tab 内容 */}
      {activeTab === "stock"    && <StockTable    showToast={showToast} />}
      {activeTab === "industry" && <IndustryTable showToast={showToast} />}
    </div>
  );
}

// ============================================================
// Tab1: 股票实体表
// ============================================================
function StockTable({ showToast }: { showToast: (t: string, ok?: boolean) => void }) {
  const [stocks, setStocks]         = useState<StockItem[]>([]);
  const [industries, setIndustries] = useState<IndustryItem[]>([]);
  const [loading, setLoading]       = useState(true);
  const [searchQ, setSearchQ]       = useState("");
  const [showAdd, setShowAdd]       = useState(false);
  const [editingId, setEditingId]   = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [total, setTotal]       = useState(0);
  const [page, setPage]         = useState(1);
  const pageSize = 50;

  const emptyForm = () => ({
    name: "", market: "A股", ticker: "", corpName: "",
    keyPersons: [] as string[], brandProducts: [] as string[], relatedTerms: [] as string[],
    industryIds: [] as number[], excludeTerms: [] as string[], requireTerms: [] as string[],
    requireMode: false,
  });
  const [addForm, setAddForm]   = useState(emptyForm());
  const [editForm, setEditForm] = useState(emptyForm());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQ.trim()) params.set("q", searchQ.trim());
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      const [sr, ir] = await Promise.all([
        fetch(`/api/admin/stock?${params}`).then((r) => r.json()),
        fetch("/api/admin/industry").then((r) => r.json()),
      ]);
      if (sr.success) {
        setStocks(sr.data);
        setTotal(sr.total || 0);
      }
      if (ir.success) setIndustries(ir.data);
    } catch { showToast("加载失败", false); }
    finally { setLoading(false); }
  }, [searchQ, page, showToast]);

  useEffect(() => { load(); }, [load]);

  // 行业多选器
  const IndustryMultiSelect = ({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) => (
    <div className="border border-indigo-200 rounded px-2 py-1.5 bg-white min-h-[34px]">
      <div className="flex flex-wrap gap-1 mb-1">
        {industries.filter((i) => value.includes(i.id)).map((i) => (
          <span key={i.id} className="text-[11px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
            {i.name}
            <button onClick={() => onChange(value.filter((v) => v !== i.id))} className="hover:text-red-500 font-bold">×</button>
          </span>
        ))}
      </div>
      <select className="text-xs text-gray-400 outline-none w-full bg-transparent"
        onChange={(e) => { const id = Number(e.target.value); if (id && !value.includes(id)) onChange([...value, id]); e.target.value = ""; }}
        defaultValue=""
      >
        <option value="">+ 添加所属行业</option>
        {industries.map((i) => <option key={i.id} value={i.id} disabled={value.includes(i.id)}>{i.name}</option>)}
      </select>
    </div>
  );

  const handleAdd = async () => {
    if (!addForm.name.trim()) { showToast("股票名称不能为空", false); return; }
    const res  = await fetch("/api/admin/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: addForm.name.trim(), market: addForm.market,
        ticker: addForm.ticker || null, corpName: addForm.corpName || null,
        keyPersons: addForm.keyPersons, brandProducts: addForm.brandProducts,
        relatedTerms: addForm.relatedTerms, industryIds: addForm.industryIds,
        excludeTerms: addForm.excludeTerms, requireTerms: addForm.requireTerms,
        requireMode: addForm.requireMode,
      }),
    });
    const json = await res.json();
    if (json.success) { showToast(`股票 "${addForm.name}" 已添加`); setShowAdd(false); setAddForm(emptyForm()); load(); }
    else showToast(json.error || "添加失败", false);
  };

  const startEdit = (s: StockItem) => {
    setEditingId(s.id);
    setEditForm({
      name: s.name, market: s.market || "A股", ticker: s.ticker || "", corpName: s.corpName || "",
      keyPersons: [...s.keyPersons], brandProducts: [...s.brandProducts], relatedTerms: [...s.relatedTerms],
      industryIds: s.industries.map((i) => i.id),
      excludeTerms: [...s.excludeTerms], requireTerms: [...s.requireTerms],
      requireMode: s.requireMode,
    });
  };

  const saveEdit = async (id: number) => {
    const res  = await fetch("/api/admin/stock", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        market: editForm.market || null, ticker: editForm.ticker || null,
        corpName: editForm.corpName || null,
        keyPersons: editForm.keyPersons, brandProducts: editForm.brandProducts,
        relatedTerms: editForm.relatedTerms, industryIds: editForm.industryIds,
        excludeTerms: editForm.excludeTerms, requireTerms: editForm.requireTerms,
        requireMode: editForm.requireMode,
      }),
    });
    const json = await res.json();
    if (json.success) { showToast("已更新"); setEditingId(null); load(); }
    else showToast(json.error || "更新失败", false);
  };

  const handleDelete = async (id: number) => {
    const res  = await fetch("/api/admin/stock", {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const json = await res.json();
    if (json.success) { showToast("已删除"); setDeletingId(null); load(); }
    else showToast(json.error || "删除失败", false);
  };

  /** 股票表单面板（新增/编辑共用） */
  const StockFormPanel = ({
    form, setForm, onSave, onCancel, title,
  }: {
    form: ReturnType<typeof emptyForm>;
    setForm: (f: ReturnType<typeof emptyForm>) => void;
    onSave: () => void;
    onCancel: () => void;
    title: string;
  }) => (
    <div className="border border-indigo-200 bg-indigo-50 rounded-xl p-5 space-y-4">
      <h4 className="font-semibold text-indigo-900 text-sm">{title}</h4>
      {/* 基本信息行 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] text-gray-500 font-medium">股票名称 *</label>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="如：贵州茅台"
            className="border border-indigo-200 bg-white rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500 w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-gray-500 font-medium">股票代码</label>
          <input value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })}
            placeholder="600519.SH"
            className="border border-indigo-200 bg-white rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500 w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-gray-500 font-medium">市场</label>
          <select value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value })}
            className="border border-indigo-200 bg-white rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500 w-full">
            {MARKET_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-gray-500 font-medium">所属行业</label>
          <IndustryMultiSelect value={form.industryIds} onChange={(ids) => setForm({ ...form, industryIds: ids })} />
        </div>
      </div>

      {/* 触发词字段 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-white border border-slate-200 rounded-lg p-4">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">🏢 企业全称</label>
          <input value={form.corpName} onChange={(e) => setForm({ ...form, corpName: e.target.value })}
            placeholder="如：贵州茅台酒股份有限公司"
            className="border border-gray-200 bg-white rounded px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-indigo-400 w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">👤 主要人物</label>
          <TagInput tags={form.keyPersons} placeholder="输入姓名后回车"
            color="bg-pink-50 text-pink-700 border-pink-100"
            onAdd={(t) => { if (!form.keyPersons.includes(t)) setForm({ ...form, keyPersons: [...form.keyPersons, t] }); }}
            onRemove={(t) => setForm({ ...form, keyPersons: form.keyPersons.filter((x) => x !== t) })} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">🛍️ 品牌/产品</label>
          <TagInput tags={form.brandProducts} placeholder="输入品牌/产品后回车"
            color="bg-green-50 text-green-700 border-green-100"
            onAdd={(t) => { if (!form.brandProducts.includes(t)) setForm({ ...form, brandProducts: [...form.brandProducts, t] }); }}
            onRemove={(t) => setForm({ ...form, brandProducts: form.brandProducts.filter((x) => x !== t) })} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">🔗 相关词汇</label>
          <TagInput tags={form.relatedTerms} placeholder="输入关联词后回车"
            color="bg-blue-50 text-blue-700 border-blue-100"
            onAdd={(t) => { if (!form.relatedTerms.includes(t)) setForm({ ...form, relatedTerms: [...form.relatedTerms, t] }); }}
            onRemove={(t) => setForm({ ...form, relatedTerms: form.relatedTerms.filter((x) => x !== t) })} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-red-700">🚫 排除词</label>
          <TagInput tags={form.excludeTerms} placeholder="输入后回车（支持 /正则/）"
            color="bg-red-50 text-red-700 border-red-100"
            onAdd={(t) => { if (!form.excludeTerms.includes(t)) setForm({ ...form, excludeTerms: [...form.excludeTerms, t] }); }}
            onRemove={(t) => setForm({ ...form, excludeTerms: form.excludeTerms.filter((x) => x !== t) })} />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2 mb-1">
            <input type="checkbox" id={`rm-${form.name}`} checked={form.requireMode}
              onChange={(e) => setForm({ ...form, requireMode: e.target.checked })} />
            <label htmlFor={`rm-${form.name}`} className="text-[11px] font-semibold text-amber-800">启用强制确认模式</label>
          </div>
          <TagInput tags={form.requireTerms} placeholder="输入确认词后回车（支持 /正则/）"
            color="bg-amber-50 text-amber-700 border-amber-100"
            onAdd={(t) => { if (!form.requireTerms.includes(t)) setForm({ ...form, requireTerms: [...form.requireTerms, t] }); }}
            onRemove={(t) => setForm({ ...form, requireTerms: form.requireTerms.filter((x) => x !== t) })} />
        </div>
      </div>

      <div className="flex gap-2">
        <button onClick={onSave} className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700">
          {title.includes("新增") ? "确认添加" : "保存"}
        </button>
        <button onClick={onCancel} className="px-4 py-2 border border-gray-200 text-gray-500 text-sm rounded-lg hover:bg-gray-50">取消</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* 搜索 + 新增 */}
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z" />
            </svg>
            <input placeholder="搜索股票名/代码/人物/产品…" value={searchQ}
              onChange={(e) => { setSearchQ(e.target.value); setPage(1); }}
              className="pl-8 pr-4 py-2 border border-gray-200 rounded-lg text-sm bg-white shadow-sm focus:ring-2 focus:ring-indigo-500 outline-none w-56" />
          </div>
          <p className="text-[11px] text-slate-500">共 <strong className="text-slate-800">{total}</strong> 只股票</p>
        </div>
        <button onClick={() => setShowAdd(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded-md shadow-sm transition-colors">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          新增股票
        </button>
      </div>

      {/* 新增面板 */}
      {showAdd && (
        <StockFormPanel
          form={addForm} setForm={setAddForm} title="新增股票实体"
          onSave={handleAdd} onCancel={() => { setShowAdd(false); setAddForm(emptyForm()); }}
        />
      )}

      {/* 股票宽表格 */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200/60 overflow-x-auto">
        <table className="w-full text-sm min-w-[960px]">
          <thead className="bg-slate-50 border-b border-slate-200/60">
            <tr>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-8">#</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-28">股票名称</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-24">代码</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">企业名称</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">主要人物</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">品牌/产品</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">相关词汇</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-14">市场</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">所属行业</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-24">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={10} className="text-center py-12 text-gray-400">
                <div className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-gray-300 border-t-indigo-500 rounded-full animate-spin" />加载中…
                </div>
              </td></tr>
            ) : stocks.length === 0 ? (
              <tr><td colSpan={10} className="text-center py-12 text-gray-400 text-sm">暂无股票数据</td></tr>
            ) : stocks.map((s, idx) => (
              <React.Fragment key={s.id}>
                <tr className="hover:bg-gray-50/60 transition-colors group">
                  <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-gray-800 text-sm">{s.name}</div>
                    {s.requireMode && (
                      <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-100 px-1 py-0.5 rounded mt-0.5 inline-block">消歧</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s.ticker
                      ? <span className="text-[11px] bg-amber-50 text-amber-700 border border-amber-100 px-1.5 py-0.5 rounded font-mono">{s.ticker}</span>
                      : <span className="text-gray-300 text-xs">—</span>
                    }
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600 max-w-[140px] truncate" title={s.corpName || ""}>
                    {s.corpName || <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <BubbleList items={s.keyPersons} color="bg-pink-50 text-pink-700 border-pink-100" />
                  </td>
                  <td className="px-4 py-3">
                    <BubbleList items={s.brandProducts} color="bg-green-50 text-green-700 border-green-100" />
                  </td>
                  <td className="px-4 py-3">
                    <BubbleList items={s.relatedTerms} color="bg-blue-50 text-blue-700 border-blue-100" />
                  </td>
                  <td className="px-4 py-3">
                    {s.market
                      ? <span className="text-[11px] bg-gray-100 text-gray-600 border border-gray-200 px-1.5 py-0.5 rounded">{s.market}</span>
                      : <span className="text-gray-300 text-xs">—</span>
                    }
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {s.industries.map((i) => (
                        <span key={i.id} className="text-[11px] bg-purple-50 text-purple-600 border border-purple-100 px-1.5 py-0.5 rounded">{i.name}</span>
                      ))}
                      {s.industries.length === 0 && <span className="text-gray-300 text-xs">—</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {deletingId === s.id ? (
                      <span className="flex items-center justify-end gap-1.5 text-xs">
                        <span className="text-red-600 font-medium">确认删除？</span>
                        <button onClick={() => handleDelete(s.id)} className="px-2 py-1 bg-red-600 text-white rounded text-xs hover:bg-red-700">确认</button>
                        <button onClick={() => setDeletingId(null)} className="px-2 py-1 border border-gray-200 bg-white rounded text-xs text-gray-500">取消</button>
                      </span>
                    ) : editingId === s.id ? (
                      <span className="text-xs text-indigo-500">编辑中…</span>
                    ) : (
                      <span className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => startEdit(s)} className="px-2.5 py-1 border border-indigo-200 text-indigo-600 rounded text-xs font-medium hover:bg-indigo-50">编辑</button>
                        <button onClick={() => setDeletingId(s.id)} className="px-2.5 py-1 border border-red-200 text-red-500 rounded text-xs font-medium hover:bg-red-50">删除</button>
                      </span>
                    )}
                  </td>
                </tr>
                {/* 编辑面板（行内展开） */}
                {editingId === s.id && (
                  <tr key={`edit-${s.id}`}>
                    <td colSpan={10} className="px-4 pb-4 bg-indigo-50/40">
                      <StockFormPanel
                        form={editForm} setForm={setEditForm} title={`编辑：${s.name}`}
                        onSave={() => saveEdit(s.id)} onCancel={() => setEditingId(null)}
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {!loading && stocks.length > 0 && (
          <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <div>共 {total} 只股票 · 当前 {page}/{Math.ceil(total / pageSize) || 1} 页 · 修改后 Worker 下次心跳（约60秒）自动加载新图谱</div>
            <div className="flex gap-1.5">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1.5 bg-white border border-gray-200 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50">上一页</button>
              <button disabled={page >= Math.ceil(total / pageSize)} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1.5 bg-white border border-gray-200 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50">下一页</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Tab2: 行业板块表
// ============================================================
function IndustryTable({ showToast }: { showToast: (t: string, ok?: boolean) => void }) {
  const [industries, setIndustries] = useState<IndustryItem[]>([]);
  const [loading, setLoading]       = useState(true);
  const [searchQ, setSearchQ]       = useState("");
  const [showAdd, setShowAdd]       = useState(false);
  const [editingId, setEditingId]   = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const emptyForm = () => ({
    name: "", description: "", parentIds: [] as number[],
    relatedTerms: [] as string[], excludeTerms: [] as string[],
  });
  const [addForm, setAddForm]   = useState(emptyForm());
  const [editForm, setEditForm] = useState(emptyForm());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch("/api/admin/industry");
      const json = await res.json();
      if (json.success) {
        let data: IndustryItem[] = json.data;
        if (searchQ.trim()) {
          const q = searchQ.trim().toLowerCase();
          data = data.filter((ind) =>
            ind.name.toLowerCase().includes(q) ||
            ind.relatedTerms.some((t) => t.toLowerCase().includes(q)) ||
            ind.excludeTerms.some((t) => t.toLowerCase().includes(q))
          );
        }
        setIndustries(data);
      }
    } catch { showToast("加载失败", false); }
    finally { setLoading(false); }
  }, [searchQ, showToast]);

  useEffect(() => { load(); }, [load]);

  // 父行业多选器
  const ParentSelect = ({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) => (
    <div className="border border-indigo-200 rounded px-2 py-1.5 bg-white min-h-[34px]">
      <div className="flex flex-wrap gap-1 mb-1">
        {industries.filter((i) => value.includes(i.id)).map((i) => (
          <span key={i.id} className="text-[11px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
            {i.name}
            <button onClick={() => onChange(value.filter((v) => v !== i.id))} className="hover:text-red-500 font-bold">×</button>
          </span>
        ))}
      </div>
      <select className="text-xs text-gray-400 outline-none w-full bg-transparent"
        onChange={(e) => { const id = Number(e.target.value); if (id && !value.includes(id)) onChange([...value, id]); e.target.value = ""; }}
        defaultValue=""
      >
        <option value="">+ 选择父行业</option>
        {industries.map((i) => <option key={i.id} value={i.id} disabled={value.includes(i.id)}>{i.name}</option>)}
      </select>
    </div>
  );

  /** 行业表单面板 */
  const IndustryFormPanel = ({
    form, setForm, onSave, onCancel, title,
  }: {
    form: ReturnType<typeof emptyForm>;
    setForm: (f: ReturnType<typeof emptyForm>) => void;
    onSave: () => void;
    onCancel: () => void;
    title: string;
  }) => (
    <div className="border border-indigo-200 bg-indigo-50 rounded-xl p-5 space-y-4">
      <h4 className="font-semibold text-indigo-900 text-sm">{title}</h4>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-500">行业名称 *</label>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="如：人工智能"
            className="border border-indigo-200 bg-white rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500 w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-500">描述（可选）</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="简短描述"
            className="border border-indigo-200 bg-white rounded px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-indigo-500 w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-gray-500">父行业</label>
          <ParentSelect value={form.parentIds} onChange={(ids) => setForm({ ...form, parentIds: ids })} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white border border-slate-200 rounded-lg p-4">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">🔑 相关词汇（概念触发词）</label>
          <p className="text-[10px] text-gray-400 mb-1.5">匹配到这些词时，视为命中本行业</p>
          <TagInput tags={form.relatedTerms} placeholder="输入概念词后回车"
            color="bg-purple-50 text-purple-700 border-purple-100"
            onAdd={(t) => { if (!form.relatedTerms.includes(t)) setForm({ ...form, relatedTerms: [...form.relatedTerms, t] }); }}
            onRemove={(t) => setForm({ ...form, relatedTerms: form.relatedTerms.filter((x) => x !== t) })} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-red-700">🚫 排除词</label>
          <p className="text-[10px] text-gray-400 mb-1.5">出现这些词时，取消本行业命中（支持正则如 /pattern/）</p>
          <TagInput tags={form.excludeTerms} placeholder="输入排除词后回车"
            color="bg-red-50 text-red-700 border-red-100"
            onAdd={(t) => { if (!form.excludeTerms.includes(t)) setForm({ ...form, excludeTerms: [...form.excludeTerms, t] }); }}
            onRemove={(t) => setForm({ ...form, excludeTerms: form.excludeTerms.filter((x) => x !== t) })} />
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={onSave} className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700">
          {title.includes("新增") ? "确认添加" : "保存"}
        </button>
        <button onClick={onCancel} className="px-4 py-2 border border-gray-200 text-gray-500 text-sm rounded-lg hover:bg-gray-50">取消</button>
      </div>
    </div>
  );

  const handleAdd = async () => {
    if (!addForm.name.trim()) { showToast("行业名称不能为空", false); return; }
    const res  = await fetch("/api/admin/industry", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: addForm.name.trim(), description: addForm.description || null,
        parentIds: addForm.parentIds,
        relatedTerms: addForm.relatedTerms, excludeTerms: addForm.excludeTerms,
      }),
    });
    const json = await res.json();
    if (json.success) { showToast(`行业 "${addForm.name}" 已添加`); setShowAdd(false); setAddForm(emptyForm()); load(); }
    else showToast(json.error || "添加失败", false);
  };

  const startEdit = (ind: IndustryItem) => {
    setEditingId(ind.id);
    setEditForm({
      name: ind.name, description: ind.description || "",
      parentIds: ind.parents.map((p) => p.id),
      relatedTerms: [...ind.relatedTerms], excludeTerms: [...ind.excludeTerms],
    });
  };

  const saveEdit = async (id: number) => {
    const res  = await fetch("/api/admin/industry", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id, name: editForm.name, description: editForm.description || null,
        parentIds: editForm.parentIds,
        relatedTerms: editForm.relatedTerms, excludeTerms: editForm.excludeTerms,
      }),
    });
    const json = await res.json();
    if (json.success) { showToast("已更新"); setEditingId(null); load(); }
    else showToast(json.error || "更新失败", false);
  };

  const handleDelete = async (id: number) => {
    const res  = await fetch("/api/admin/industry", {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const json = await res.json();
    if (json.success) { showToast("已删除"); setDeletingId(null); load(); }
    else showToast(json.error || "删除失败", false);
  };

  return (
    <div className="space-y-4">
      {/* 搜索 + 新增 */}
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z" />
            </svg>
            <input placeholder="搜索行业/概念词…" value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              className="pl-8 pr-4 py-2 border border-gray-200 rounded-lg text-sm bg-white shadow-sm focus:ring-2 focus:ring-indigo-500 outline-none w-48" />
          </div>
          <p className="text-[11px] text-slate-500">共 <strong className="text-slate-800">{industries.length}</strong> 个板块</p>
        </div>
        <button onClick={() => setShowAdd(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded-md shadow-sm transition-colors">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          新增行业
        </button>
      </div>

      {/* 新增面板 */}
      {showAdd && (
        <IndustryFormPanel
          form={addForm} setForm={setAddForm} title="新增行业板块"
          onSave={handleAdd} onCancel={() => { setShowAdd(false); setAddForm(emptyForm()); }}
        />
      )}

      {/* 行业表格 */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200/60 overflow-x-auto">
        <table className="w-full text-sm min-w-[800px]">
          <thead className="bg-slate-50 border-b border-slate-200/60">
            <tr>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-8">#</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-28">行业名称</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">相关词汇（概念触发词）</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">排除词</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">父行业</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">子行业</th>
              <th className="text-center px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-14">股票数</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-24">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="text-center py-12 text-gray-400">
                <div className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-gray-300 border-t-indigo-500 rounded-full animate-spin" />加载中…
                </div>
              </td></tr>
            ) : industries.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-12 text-gray-400 text-sm">暂无行业数据</td></tr>
            ) : industries.map((ind, idx) => (
              <React.Fragment key={ind.id}>
                <tr className="hover:bg-gray-50/60 transition-colors group">
                  <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                  <td className="px-4 py-3 font-semibold text-gray-800">{ind.name}</td>
                  <td className="px-4 py-3">
                    <BubbleList items={ind.relatedTerms} color="bg-purple-50 text-purple-700 border-purple-100" />
                  </td>
                  <td className="px-4 py-3">
                    <BubbleList items={ind.excludeTerms} color="bg-red-50 text-red-700 border-red-100" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {ind.parents.length === 0
                        ? <span className="text-gray-300 text-xs">—</span>
                        : ind.parents.map((p) => (
                            <span key={p.id} className="text-[11px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded border border-gray-200">{p.name}</span>
                          ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {ind.children.length === 0
                        ? <span className="text-gray-300 text-xs">—</span>
                        : ind.children.map((c) => (
                            <span key={c.id} className="text-[11px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-100">{c.name}</span>
                          ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center text-gray-500 text-sm">{ind.stockCount}</td>
                  <td className="px-4 py-3 text-right">
                    {deletingId === ind.id ? (
                      <span className="flex items-center justify-end gap-1.5 text-xs">
                        <span className="text-red-600 font-medium">确认删除？</span>
                        <button onClick={() => handleDelete(ind.id)} className="px-2 py-1 bg-red-600 text-white rounded text-xs hover:bg-red-700">确认</button>
                        <button onClick={() => setDeletingId(null)} className="px-2 py-1 border border-gray-200 bg-white rounded text-xs text-gray-500">取消</button>
                      </span>
                    ) : editingId === ind.id ? (
                      <span className="text-xs text-indigo-500">编辑中…</span>
                    ) : (
                      <span className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => startEdit(ind)} className="px-2.5 py-1 border border-indigo-200 text-indigo-600 rounded text-xs font-medium hover:bg-indigo-50">编辑</button>
                        <button onClick={() => setDeletingId(ind.id)} className="px-2.5 py-1 border border-red-200 text-red-500 rounded text-xs font-medium hover:bg-red-50">删除</button>
                      </span>
                    )}
                  </td>
                </tr>
                {/* 编辑面板（行内展开） */}
                {editingId === ind.id && (
                  <tr key={`edit-${ind.id}`}>
                    <td colSpan={8} className="px-4 pb-4 bg-indigo-50/40">
                      <IndustryFormPanel
                        form={editForm} setForm={setEditForm} title={`编辑：${ind.name}`}
                        onSave={() => saveEdit(ind.id)} onCancel={() => setEditingId(null)}
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {!loading && industries.length > 0 && (
          <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 text-xs text-gray-400">
            共 {industries.length} 个行业板块 · 行业之间可设置层级关系（DAG）
          </div>
        )}
      </div>
    </div>
  );
}
