"use client";

import { useState, useEffect } from "react";

interface AiStatItem {
  aiModel: string;
  total: number;
  recentCount: number;
  isOrphan: boolean; // 在 DB 有记录但不在当前配置中
  baseURL?: string; // 模型的API地址
  sortIndex?: number;
  displayName?: string; // 用于前端展示，隐藏 key 信息
}

interface AiModelStatsCardProps {
  stats: AiStatItem[];
}

/**
 * AI 模型处理分布卡片
 * 对「孤立模型」（曾经处理过数据但已从配置中移除）提供一键清除入口
 */
export default function AiModelStatsCard({ stats }: AiModelStatsCardProps) {
  const [items, setItems] = useState<AiStatItem[]>(stats);
  const [cleaning, setCleaning] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  // Sync state with props when data refreshes from server
  useEffect(() => {
    setItems(stats);
  }, [stats]);

  const handleClean = async (modelName: string, displayName: string) => {
    if (!confirm(`确认将 "${displayName}" 的所有 ${items.find(i => i.aiModel === modelName)?.total.toLocaleString()} 条历史标记清除？此操作不可逆。`)) return;

    setCleaning(modelName);
    try {
      const res = await fetch("/api/admin/cleanup-model", {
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
        <h3 className="text-sm font-bold text-gray-700">🧠 AI 模型处理分布</h3>
        {message && (
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${message.ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
            {message.text}
          </span>
        )}
      </div>

      {items.length > 0 ? (
        <div className="space-y-1.5">
          {items.map(stat => {
            const modelName = stat.aiModel || "未知模型";
            const displayName = stat.displayName || modelName;
            const isErrorPool = modelName === "error_or_timeout";
            const isActive = stat.recentCount > 0 && !isErrorPool;
            const modelShort = displayName.split("/").pop() ?? displayName;
            const isCleaning = cleaning === modelName;

            return (
              <div
                key={modelName}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                  isErrorPool ? "bg-red-50 border-red-100" :
                  stat.isOrphan ? "bg-amber-50 border-amber-200" :
                  "bg-gray-50 border-gray-100"
                }`}
              >
                {/* 状态指示点 */}
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isErrorPool ? "bg-red-400" :
                  stat.isOrphan ? "bg-amber-400" :
                  isActive ? "bg-green-400 animate-pulse" : "bg-gray-300"
                }`} />

                {/* 模型名称及 URL */}
                <div
                  className={`flex-1 min-w-0 flex flex-col justify-center ${
                    isErrorPool ? "text-red-600" :
                    stat.isOrphan ? "text-amber-700" : "text-gray-700"
                  }`}
                  title={displayName}
                >
                  <span className="font-medium truncate block">
                    {modelShort}
                    {stat.isOrphan && (
                      <span className="ml-1 text-[9px] bg-amber-100 text-amber-600 border border-amber-200 px-1 py-0.5 rounded-full font-semibold">已移除</span>
                    )}
                  </span>
                  {stat.baseURL && (
                    <span className="text-[9px] text-gray-400 font-mono truncate" title={stat.baseURL}>
                      {stat.baseURL}
                    </span>
                  )}
                </div>

                {/* 总数 */}
                <span className="shrink-0 text-gray-400 font-mono">{stat.total.toLocaleString()}</span>

                {/* 近1分钟 / 清除按钮 */}
                <div className="flex items-center gap-2">
                  <span className={`shrink-0 font-mono text-[10px] w-10 text-right ${isActive ? "text-green-600 font-bold" : "text-gray-300"}`}>
                    {isActive ? `+${stat.recentCount}` : "—"}
                  </span>
                  {stat.isOrphan && !isErrorPool && (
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
        <p className="text-xs text-gray-400 text-center py-4">暂无 AI 处理数据</p>
      )}
    </div>
  );
}
