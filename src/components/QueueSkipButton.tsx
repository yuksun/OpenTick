'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * 积压队列清零按钮组件
 * NOTE: 此操作将 last_sync_sid 直接跳跃到源库当前最大 IR_SID，
 *       丢弃所有积压数据，让 Worker 从最新数据重新开始。
 *       操作不可逆，因此需要二次确认。
 */
export default function QueueSkipButton({ dbName }: { dbName?: string }) {
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const [result, setResult] = useState<{
    success: boolean;
    totalSkipped?: number;
    databases?: { name: string; previousSid: number; newSid: number; skippedCount: number }[];
    error?: string;
  } | null>(null);

  const handleSkip = async () => {
    const targetMsg = dbName ? `源库【${dbName}】` : '所有源库';
    const confirmed = window.confirm(
      `⚠️ 警告：此操作将跳过${targetMsg}的积压数据，直接从最新条目开始处理。\n\n被跳过的数据将永久丢失，不可恢复。\n\n确定要继续吗？`
    );
    if (!confirmed) return;

    setIsLoading(true);
    setResult(null);

    try {
      const payload = dbName ? JSON.stringify({ dbName }) : undefined;
      const res = await fetch('/api/admin/queue', { 
        method: 'POST',
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload,
      });

      // NOTE: 防御性检查 Content-Type：当服务端崩溃时 Next.js 会返回 HTML 错误页，
      //       直接调用 .json() 会抛出 SyntaxError 并把 HTML 片段暴露给用户。
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setResult({
          success: false,
          error: `服务端内部错误（HTTP ${res.status}），请检查 Next.js 控制台日志`,
        });
        return;
      }

      const data = await res.json();

      if (data.success) {
        if (dbName) {
           alert(`✅ 成功跳过【${dbName}】的积压，共 ${data.data.totalSkipped?.toLocaleString() ?? 0} 条。`);
        } else {
          setResult({
            success: true,
            totalSkipped: data.data.totalSkipped,
            databases: data.data.databases,
          });
        }
        // 刷新页面状态
        router.refresh();
      } else {
        setResult({ success: false, error: data.error });
      }
    } catch (err: any) {
      setResult({ success: false, error: err.message || '网络请求失败' });
    } finally {
      setIsLoading(false);
    }
  };

  if (dbName) {
    return (
      <button
        onClick={handleSkip}
        disabled={isLoading}
        className="px-2 py-0.5 text-[10px] font-medium rounded border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-400 active:bg-amber-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
        title={`跳过 ${dbName} 的积压`}
      >
        {isLoading ? '...' : '⏩ 跳过'}
      </button>
    );
  }

  return (
    <div className="mt-3">
      <button
        id="queue-skip-btn"
        onClick={handleSkip}
        disabled={isLoading}
        className="w-full text-xs px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-400 active:bg-amber-200 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
      >
        {isLoading ? (
          <>
            <span className="inline-block w-3 h-3 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
            跳跃中...
          </>
        ) : (
          <>
            <span>⏩</span>
            跳过积压，从最新开始
          </>
        )}
      </button>

      {/* 操作结果反馈 */}
      {result && (
        <div
          className={`mt-2 text-xs rounded-md px-2 py-1.5 ${
            result.success
              ? 'bg-green-50 text-green-700 border border-green-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          {result.success ? (
            <>
              ✅ 已跳过合计 <strong>{result.totalSkipped?.toLocaleString()}</strong> 条积压
              {result.databases && result.databases.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[10px] text-green-600">
                  {result.databases.map((db) => (
                    <li key={db.name}>
                      {db.name}: SID {db.previousSid.toLocaleString()} → {db.newSid.toLocaleString()}
                      {db.skippedCount >= 0 && ` (跳过 ${db.skippedCount.toLocaleString()} 条)`}
                      {db.skippedCount < 0 && ' (连接失败)'}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>❌ 操作失败：{result.error}</>
          )}
        </div>
      )}
    </div>
  );
}
