"use client";

import { usePathname, useRouter } from "next/navigation";

export default function AdminNavBar() {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === '/admin/login') {
    return null;
  }

  const handleLogout = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST" });
      window.location.href = "/admin/login";
    } catch (e) {
      console.error("Logout failed", e);
      window.location.href = "/admin/login";
    }
  };

  return (
    <div className="absolute top-4 right-4 z-50">
      <button
        onClick={handleLogout}
        className="text-[12px] px-3 py-1.5 shadow-sm text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors flex items-center gap-1.5 font-medium cursor-pointer"
      >
        <span>🚪</span> 退出登录
      </button>
    </div>
  );
}
