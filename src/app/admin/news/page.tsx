import { Suspense } from "react";
import Link from "next/link";
import LocalNewsManager from "@/components/LocalNewsManager";

export const dynamic = "force-dynamic";

export default function AdminNewsPage() {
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
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">本地资讯管理</h1>
              <p className="text-xs text-slate-500 mt-1">
                管理已清洗、已打标签的本地数据库资讯信息，支持手工录入和二次校对。
              </p>
            </div>
          </div>
        </div>

        {/* 资讯管理主体（客户端组件） */}
        <Suspense fallback={<div className="text-sm text-slate-500">加载中...</div>}>
          <LocalNewsManager />
        </Suspense>

      </div>
    </div>
  );
}
