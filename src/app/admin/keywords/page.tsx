import Link from "next/link";
import KeywordsManager from "@/components/KeywordsManager";

export const dynamic = "force-dynamic";

export default function AdminKeywordsPage() {
  return (
    <div className="p-4 md:p-6 bg-slate-50 min-h-screen text-slate-800 font-sans">
      <div className="max-w-6xl mx-auto space-y-6">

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
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">关键词管理</h1>
              <p className="text-xs text-slate-500 mt-1">
                管理 AI 管线的股票与行业过滤词表 · 修改即时生效，无需重启 Worker
              </p>
            </div>
          </div>
        </div>

        {/* 使用说明 */}
        <div className="bg-white border border-slate-200/60 rounded-lg p-4 text-xs text-slate-600 leading-relaxed shadow-sm">
          <p className="font-semibold mb-1">📌 关键词图谱的作用</p>
          <p>
            每条从源库抓取的新闻，会对其标题 + 摘要 + 内容进行<strong>全文触发词匹配</strong>。只有命中图谱中至少一个触发词，才会交由 AI 进行情感分析并入库；
            未命中的资讯将被视为<strong>噪音数据跳过</strong>，不消耗 AI Token。
          </p>
          <p className="mt-2">
            <strong>🏛️ 行业管理</strong>：定义行业板块及层级关系（如：科技 → 科技/互联网 → 人工智能）<br />
            <strong>📈 股票实体</strong>：定义公司实体，可关联多个行业板块，并配置词义消歧规则（防止"苹果丰收"误触发苹果股票）<br />
            <strong>🔑 触发词</strong>：定义实际匹配的文本关键词（别名/代码/产品/高管/概念词），命中后自动向上追溯所属股票和行业
          </p>
        </div>

        {/* 关键词管理主体（客户端组件） */}
        <KeywordsManager />

      </div>
    </div>
  );
}
