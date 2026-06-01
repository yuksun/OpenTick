import Link from "next/link";
import RankingManager from "@/components/RankingManager";

export const dynamic = "force-dynamic";

export default function AdminRankingsPage() {
  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen text-slate-800 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* 页头 */}
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-4">
            <Link
              href="/admin"
              className="px-3 py-1.5 text-sm font-medium text-slate-600 bg-white border border-slate-200/60 rounded-md hover:bg-slate-50 transition-colors shadow-sm"
            >
              ← 返回仪表盘
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">关注度排行</h1>
              <p className="text-xs text-slate-500 mt-1">
                统计全平台各股票和行业由于被用户关注产生的热度排名。
              </p>
            </div>
          </div>
        </div>

        {/* 主体 */}
        <RankingManager />

      </div>
    </div>
  );
}
