import AdminNavBar from "@/components/AdminNavBar";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-mode min-h-screen bg-slate-50 relative">
      <AdminNavBar />
      {children}
    </div>
  );
}
