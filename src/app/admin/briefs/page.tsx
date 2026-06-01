import Link from "next/link";
import BriefManager from "@/components/BriefManager";

export const dynamic = "force-dynamic";

export default function AdminBriefsPage() {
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
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">简报管理</h1>
              <p className="text-xs text-slate-500 mt-1">
                管理系统自动生成的市场简报，包括日报与时报。
              </p>
            </div>
          </div>
        </div>

        {/* 简报管理主体 */}
        <BriefManager />

      </div>
    </div>
  );
}
