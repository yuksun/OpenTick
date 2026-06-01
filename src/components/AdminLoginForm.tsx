"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminLoginForm({ appName, appLogoUrl }: { appName: string, appLogoUrl: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (res.ok) {
        router.push("/admin");
        router.refresh();
      } else {
        const data = await res.json();
        setError(data.error || "登录失败");
      }
    } catch (err) {
      setError("网络错误，请稍后再试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-base)] p-4">
      <div className="w-full max-w-md p-8 bg-white border border-black dark:border-white dark:bg-[#121212]">
        <div className="text-center mb-8">
          {appLogoUrl ? (
            <img src={appLogoUrl} alt="Logo" className="w-12 h-12 object-contain mx-auto mb-4" />
          ) : (
            <div className="inline-flex items-center justify-center w-12 h-12 bg-black text-white dark:bg-white dark:text-black mb-4">
              <span className="text-2xl font-[family-name:var(--font-nyt-serif)]">A</span>
            </div>
          )}
          <h1 className="text-3xl font-bold text-black dark:text-white font-[family-name:var(--font-nyt-serif)] tracking-tight uppercase">{appName}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 tracking-widest uppercase border-t border-b border-gray-300 dark:border-gray-700 py-1 inline-block mx-auto">管理员后台</p>
        </div>
        
        {error && (
          <div className="mb-6 p-3 bg-white dark:bg-black text-black dark:text-white text-sm border border-black dark:border-white font-bold uppercase flex items-center gap-2">
            <span>!</span>
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block text-sm font-bold text-black dark:text-white uppercase tracking-widest mb-1.5">账号</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-2.5 bg-transparent border border-black dark:border-white text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-black dark:focus:ring-white transition-all font-mono"
              placeholder="请输入管理员账号"
              required
            />
          </div>
          
          <div>
            <label className="block text-sm font-bold text-black dark:text-white uppercase tracking-widest mb-1.5">密码</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 bg-transparent border border-black dark:border-white text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-black dark:focus:ring-white transition-all font-mono"
              placeholder="请输入密码"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-4 bg-black hover:bg-gray-800 text-white dark:bg-white dark:text-black dark:hover:bg-gray-200 font-bold uppercase tracking-widest border border-black dark:border-white transition-all disabled:opacity-50 flex justify-center items-center gap-2 mt-4"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-white/20 border-t-white dark:border-black/20 dark:border-t-black rounded-full animate-spin"></span>
                登录中...
              </>
            ) : (
              "安全登录"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
