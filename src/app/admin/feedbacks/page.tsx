import { prisma } from "@/lib/prisma";
import { unstable_noStore as noStore } from 'next/cache';
import Link from "next/link";
import FeedbacksList from "./FeedbacksList";

export const dynamic = "force-dynamic";

export default async function AdminFeedbacksPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  noStore();
  const searchParams = await props.searchParams;
  const filter = typeof searchParams?.filter === 'string' ? searchParams.filter : 'all'; // all, withReason, withoutReason
  
  const whereClause: any = {};
  if (filter === 'withReason') {
    whereClause.reason = { not: null };
  } else if (filter === 'withoutReason') {
    whereClause.reason = null;
  }

  const feedbacks = await prisma.aiFeedback.findMany({
    where: whereClause,
    include: {
      news: {
        select: { id: true, title: true, impact: true, sentimentScore: true }
      },
      user: {
        select: { id: true, name: true, phone: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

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
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">AI 判定反馈</h1>
              <p className="text-xs text-slate-500 mt-1">
                查看用户提交的关于“判定不准确”的反馈信息，支持按是否有理由分类筛选。
              </p>
            </div>
          </div>
        </div>

        {/* 反馈列表 */}
        <FeedbacksList feedbacks={feedbacks} currentFilter={filter} />

      </div>
    </div>
  );
}
