import type { Metadata } from "next";
import "./globals.css";
import { SiteShell } from "@/components/site-shell";

export const metadata: Metadata = {
  title: "猎鲸资本 | WHALE HUNT CAPITAL",
  description: "以概率理解市场，以博弈分析行为，以风险管理保护资本。",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body><SiteShell>{children}</SiteShell></body></html>;
}