import type { Metadata } from "next";
import "./globals.css";
import { SiteShell } from "@/components/site-shell";

export const metadata: Metadata = {
  title: "猎鲸资本 | WHALE HUNT CAPITAL",
  description: "以概率理解市场，以风险管理保护资本。",
};

// 语言启动脚本：在 <head> 里同步执行、解析 HTML 时就读 localStorage 的语言选择，
// 写到 <html data-locale> 和 lang 上。React 水合前语言就已确定，首屏直接渲染
// 正确语言，不会先中文后切英文。localStorage 不可用时按浏览器语言回退。
const LOCALE_BOOT_SCRIPT = `(function(){try{var l=localStorage.getItem('whc-locale');if(l!=='zh'&&l!=='en'){l=(navigator.language||'').toLowerCase().indexOf('en')===0?'en':'zh';}document.documentElement.setAttribute('data-locale',l);document.documentElement.lang=l==='zh'?'zh-CN':'en';}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOCALE_BOOT_SCRIPT }} />
      </head>
      <body>
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}