"use client";

import { useState, useEffect } from "react";
import { RefreshCw, TrendingUp } from "lucide-react";

type RankingType = "stock" | "industry";

interface RankingItem {
  targetId: string;
  count: number;
}

export default function RankingManager() {
  const [stocks, setStocks] = useState<RankingItem[]>([]);
  const [industries, setIndustries] = useState<RankingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<RankingType>("stock");

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/rankings");
      if (res.ok) {
        const result = await res.json();
        setStocks(result.stocks || []);
        setIndustries(result.industries || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const displayData = activeTab === "stock" ? stocks : industries;

  return (
    <div className="bg-white border text-sm text-slate-800 border-slate-200/60 rounded-lg shadow-sm flex flex-col min-h-[500px]">
      
      {/* Header & Tabs */}
      <div className="flex items-center justify-between p-4 border-b border-slate-100">
        <div className="flex gap-2 bg-slate-100 p-1 rounded-lg">
          <button
            onClick={() => setActiveTab("stock")}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeTab === "stock"
                ? "bg-white text-indigo-600 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            📈 股票/公司排行
          </button>
          <button
            onClick={() => setActiveTab("industry")}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeTab === "industry"
                ? "bg-white text-emerald-600 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            🏢 行业板块排行
          </button>
        </div>
        
        <button
          onClick={fetchData}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-100 transition flex items-center gap-1.5 text-xs font-medium"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          刷新
        </button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-y-auto">
        <table className="w-full text-left text-xs whitespace-nowrap">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider sticky top-0 z-10 hidden sm:table-header-group">
            <tr>
              <th className="px-4 py-3 font-medium w-24 text-center">排名</th>
              <th className="px-4 py-3 font-medium">{activeTab === "stock" ? "股票公司名称" : "行业板块名称"}</th>
              <th className="px-4 py-3 font-medium text-right w-32">关注用户数</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-slate-400">加载中...</td>
              </tr>
            )}
            {!loading && displayData.map((item, index) => (
              <tr key={index} className="hover:bg-slate-50/50 transition sm:table-row flex flex-col p-3 sm:p-0">
                <td className="px-4 py-3 font-mono font-medium text-center hidden sm:table-cell">
                  {index === 0 ? <span className="text-xl">🥇</span> : 
                   index === 1 ? <span className="text-xl">🥈</span> : 
                   index === 2 ? <span className="text-xl">🥉</span> : 
                   <span className="text-slate-400">#{index + 1}</span>}
                </td>
                <td className="px-4 py-3 sm:table-cell flex justify-between">
                  <div className="flex items-center gap-2">
                    <span className="sm:hidden text-slate-400 w-6 font-mono">#{index + 1}</span>
                    <span className="font-bold text-slate-800 text-sm">
                      {item.targetId}
                    </span>
                  </div>
                  <span className="sm:hidden font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                    {item.count} 人关注
                  </span>
                </td>
                <td className="px-4 py-3 text-right hidden sm:table-cell">
                  <div className="flex items-center justify-end gap-2 text-indigo-600 font-bold bg-indigo-50 px-3 py-1 rounded-full w-max ml-auto">
                    <TrendingUp className="w-3.5 h-3.5 opacity-70" />
                    {item.count} <span className="text-[10px] text-indigo-400 ml-1">关注</span>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && displayData.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-slate-500">暂无排行数据</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      
      <div className="p-3 border-t border-slate-100 text-xs text-slate-500 text-center">
        共统计 {displayData.length} 个关注实体
      </div>
    </div>
  );
}
