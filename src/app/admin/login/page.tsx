import AdminLoginForm from "@/components/AdminLoginForm";
import { prisma } from "@/lib/prisma";

export default async function AdminLoginPage() {
  const settings = await prisma.setting.findMany({
    where: { id: { in: ['app_name', 'app_logo_url'] } }
  });
  const fixUrl = (u: string | undefined) => u && !u.startsWith("http") && !u.startsWith("/") ? "/" + u : (u || '');
  const appName = settings.find(s => s.id === 'app_name')?.value || 'OpenTick';
  const appLogoUrl = fixUrl(settings.find(s => s.id === 'app_logo_url')?.value);

  return <AdminLoginForm appName={appName} appLogoUrl={appLogoUrl} />;
}
