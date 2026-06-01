"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { MessageSquareWarning, User } from "lucide-react";

interface FeedbacksListProps {
  feedbacks: any[];
  currentFilter: string;
}

export default function FeedbacksList({ feedbacks, currentFilter }: FeedbacksListProps) {
  const router = useRouter();

  const handleFilterChange = (filter: string) => {
    router.push(`/admin/feedbacks?filter=${filter}`);
  };

  return (
    <div className="bg-white border text-sm text-slate-800 border-slate-200/60 rounded-lg shadow-sm flex flex-col">
      {/* 筛选分类 */}
      <div className="px-4 py-3 border-b border-slate-100 flex gap-2">
        <button
          onClick={() => handleFilterChange('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors border ${
            currentFilter === 'all'
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          全部反馈
        </button>
        <button
          onClick={() => handleFilterChange('withReason')}
          className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors border ${
            currentFilter === 'withReason'
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          有填写理由
        </button>
        <button
          onClick={() => handleFilterChange('withoutReason')}
          className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors border ${
            currentFilter === 'withoutReason'
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          无理由（仅标记）
        </button>
      </div>

      {/* 列表内容 */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs whitespace-nowrap">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3 font-medium w-16">ID</th>
              <th className="px-4 py-3 font-medium min-w-[250px]">关联资讯</th>
              <th className="px-4 py-3 font-medium min-w-[200px]">反馈理由</th>
              <th className="px-4 py-3 font-medium w-32">反馈用户</th>
              <th className="px-4 py-3 font-medium w-36">时间</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {feedbacks.map((fb) => (
              <tr key={fb.id} className="hover:bg-slate-50/50 transition">
                <td className="px-4 py-3 font-mono text-slate-500">{fb.id}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1 max-w-sm">
                    {fb.news ? (
                      <>
                        <Link 
                          href={`/admin/news?search=${fb.news.id}`} 
                          className="font-medium text-blue-600 hover:underline truncate"
                          title="点击查看资讯详情"
                        >
                          {fb.news.title}
                        </Link>
                        <div className="flex gap-2 text-[10px]">
                          <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                            {fb.news.impact || '无'}
                          </span>
                          <span className="font-mono text-slate-500">
                            {fb.news.sentimentScore || 0}
                          </span>
                        </div>
                      </>
                    ) : (
                      <span className="text-slate-400 italic">资讯已删除</span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 max-w-md">
                  {fb.reason ? (
                    <div className="flex items-start gap-1.5 text-slate-700 whitespace-pre-wrap">
                      <MessageSquareWarning className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
                      <span className="line-clamp-2" title={fb.reason}>{fb.reason}</span>
                    </div>
                  ) : (
                    <span className="text-slate-400 italic text-[11px]">未填写理由</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {fb.user ? (
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <User className="w-3.5 h-3.5" />
                      <span>{fb.user.name || fb.user.phone || '匿名用户'}</span>
                    </div>
                  ) : (
                    <span className="text-slate-400">游客</span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-500 font-mono">
                  {new Date(fb.createdAt).toLocaleString("zh-CN", {
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
              </tr>
            ))}
            {feedbacks.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                  暂无符合条件的反馈数据
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
