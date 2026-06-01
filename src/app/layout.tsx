import type { Metadata } from "next";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

import { prisma } from "@/lib/prisma";

export async function generateMetadata(): Promise<Metadata> {
  let title = "OpenTick · 实时量化分析";
  let applicationName = "OpenTick";
  let icon = "/logo.png";
  let description = "专为中小股民打造的 AI 量化情绪分析平台，实时追踪市场动态、生成深度投资简报。";
  
  try {
    const settings = await prisma.setting.findMany({
      where: { id: { in: ['browser_title', 'browser_favicon_base64', 'app_name', 'app_desc'] } }
    });
    
    const titleSetting = settings.find((s: any) => s.id === 'browser_title');
    const iconSetting = settings.find((s: any) => s.id === 'browser_favicon_base64');
    const appNameSetting = settings.find((s: any) => s.id === 'app_name');
    const appDescSetting = settings.find((s: any) => s.id === 'app_desc');
    
    if (appNameSetting && appNameSetting.value) {
      applicationName = appNameSetting.value;
      title = `${appNameSetting.value} · 实时量化分析`;
    }
    if (appDescSetting && appDescSetting.value) {
      description = appDescSetting.value;
    }
    
    // browser_title overrides title and applicationName
    if (titleSetting && titleSetting.value) {
      title = titleSetting.value;
      applicationName = titleSetting.value;
    }
    if (iconSetting && iconSetting.value) {
      icon = iconSetting.value;
    }
  } catch(e) {
    console.error("Failed to fetch metadata from DB", e);
  }

  return {
    title,
    applicationName,
    description,
    icons: {
      icon,
    },
  };
}

import { TabBar } from "@/components/TabBar";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-CN"
      className="h-full antialiased font-sans"
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <TabBar />
        </ThemeProvider>
      </body>
    </html>
  );
}
