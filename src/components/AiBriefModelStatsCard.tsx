"use client";

import { useState, useEffect } from "react";

interface AiBriefStatItem {
  aiModel: string;
  dailyCount: number;
  hourlyCount: number;
  recentCount: number;
  isOrphan?: boolean;
  baseURL?: string;
  sortIndex?: number;
  displayName?: string;
}

interface AiBriefModelStatsCardProps {
  stats: AiBriefStatItem[];
}

/**
 * 简报生成模型状态卡片
 */
export default function AiBriefModelStatsCard({ stats }: AiBriefModelStatsCardProps) {
  const [items, setItems] = useState<AiBriefStatItem[]>(stats);
  const [cleaning, setCleaning] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    setItems(stats);
  }, [stats]);

  const handleClean = async (modelName: string, displayName: string) => {
    if (!confirm(`确认将 "${displayName}" 的所有相关简报的历史标记清除？此操作不可逆。`)) return;

    setCleaning(modelName);
    try {
      const res = await fetch("/api/admin/briefs/cleanup-model", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelName }),
      });
      const data = await res.json();
      if (data.success) {
        setItems(prev => prev.filter(i => i.aiModel !== modelName));
        setMessage({ text: `已清除 ${data.updatedCount} 条记录`, ok: true });
      } else {
        setMessage({ text: data.error || "清除失败", ok: false });
      }
    } catch (err: any) {
      setMessage({ text: "请求异常：" + err.message, ok: false });
    } finally {
      setCleaning(null);
      setTimeout(() => setMessage(null), 4000);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex-1">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-gray-700">📑 简报生成模型状态</h3>
        {message && (
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${message.ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
            {message.text}
          </span>
        )}
      </div>

      {items.length > 0 ? (
        <div className="space-y-1.5">
          {items.map(stat => {
            const modelName = stat.aiModel === 'unknown' ? "未知模型" : stat.aiModel;
            const displayName = stat.displayName || modelName;
            const isActive = stat.recentCount > 0;
            const modelShort = displayName.split("/").pop() ?? displayName;
            const isCleaning = cleaning === modelName;

            return (
              <div
                key={modelName}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                  stat.isOrphan ? "bg-amber-50 border-amber-200" : "bg-gray-50 border-gray-100"
                }`}
              >
                {/* 状态指示点 */}
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  stat.isOrphan ? "bg-amber-400" :
                  isActive ? "bg-green-400 animate-pulse" : "bg-gray-300"
                }`} />

                {/* 模型名称 */}
                <div
                  className={`flex-1 min-w-0 flex flex-col justify-center ${
                    stat.isOrphan ? "text-amber-700" : "text-gray-700"
                  }`}
                  title={displayName}
                >
                  <span className="font-medium truncate block">
                    {modelShort}
                    {stat.isOrphan && (
                      <span className="ml-1 text-[9px] bg-amber-100 text-amber-600 border border-amber-200 px-1 py-0.5 rounded-full font-semibold">未配置</span>
                    )}
                  </span>
                  <span className="text-[9px] text-gray-400 truncate font-mono" title={stat.baseURL || displayName}>
                    {stat.baseURL || (displayName !== 'unknown' ? displayName : '')}
                  </span>
                </div>

                {/* 日报 / 时报 */}
                <div className="flex flex-col items-end shrink-0">
                  <span className="text-[10px] text-gray-500">
                    日: <span className="text-gray-700 font-mono">{stat.dailyCount.toLocaleString()}</span>
                  </span>
                  <span className="text-[10px] text-gray-500">
                    时: <span className="text-gray-700 font-mono">{stat.hourlyCount.toLocaleString()}</span>
                  </span>
                </div>

                {/* 近1分钟 / 清除按钮 */}
                <div className="flex items-center gap-2">
                  <span className={`shrink-0 font-mono text-[10px] w-12 text-right ${isActive ? "text-green-600 font-bold" : "text-gray-300"}`}>
                    {isActive ? `+${stat.recentCount}` : "—"}
                  </span>
                  {stat.isOrphan && (
                    <button
                      onClick={() => handleClean(modelName, displayName)}
                      disabled={isCleaning}
                      title={`清除 "${displayName}" 的所有历史记录标记`}
                      className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-300 hover:bg-red-100 hover:text-red-600 hover:border-red-300 transition-colors font-semibold disabled:opacity-50"
                    >
                      {isCleaning ? "清除中…" : "清除"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <p className="text-[10px] text-gray-300 text-right pt-1">总计 / 近1分钟</p>
        </div>
      ) : (
        <p className="text-xs text-gray-400 text-center py-4">暂无简报模型数据</p>
      )}
    </div>
  );
}
