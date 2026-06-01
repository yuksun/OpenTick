import { Suspense } from "react";
import LoginContent from "@/components/LoginContent";
import { prisma } from "@/lib/prisma";

export default async function LoginPage() {
  const settings = await prisma.setting.findMany({
    where: { id: { in: ['app_name', 'app_logo_url', 'app_desc', 'app_name_image_url'] } }
  });
  const fixUrl = (u: string | undefined) => u && !u.startsWith("http") && !u.startsWith("/") ? "/" + u : (u || '');
  const appName = settings.find(s => s.id === 'app_name')?.value || 'OpenTick';
  const appLogoUrl = fixUrl(settings.find(s => s.id === 'app_logo_url')?.value);
  const appNameImageUrl = fixUrl(settings.find(s => s.id === 'app_name_image_url')?.value);
  const appDesc = settings.find(s => s.id === 'app_desc')?.value || '实时 AI 财经情报';

  return (
    <Suspense>
      <LoginContent appName={appName} appLogoUrl={appLogoUrl} appNameImageUrl={appNameImageUrl} appDesc={appDesc} />
    </Suspense>
  );
}
