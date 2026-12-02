"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Anchor, BarChart3, BookOpen, CalendarDays, ChartNoAxesCombined, Compass, FlaskConical, Globe, Home, Info, ShieldCheck, Target } from "lucide-react";
import { AuthButton } from "./auth-button";

const links = [
  ["/","首页",Home],["/markets","市场行情",BarChart3],["/macro","宏观研究",ChartNoAxesCombined],
  ["/quant","量化研究",FlaskConical],["/game-theory","博弈研究",Compass],["/strategies","交易策略",Target],
  ["/risk","风险管理",ShieldCheck],["/reports","研究报告",BookOpen],["/planet","星球",Globe],["/calendar","经济日历",CalendarDays],
  ["/track-record","观点验证",Anchor],["/about","关于我们",Info]
] as const;

export function SiteShell({children}:{children:React.ReactNode}) {
  const path = usePathname();
  return <div className="app-shell">
    <header className="topbar">
      <Link href="/" className="brand"><span className="brand-mark">WH</span><span><b>猎鲸资本</b><small>WHALE HUNT CAPITAL</small></span></Link>
      <nav>{links.map(([href,label,Icon])=><Link key={href} href={href} className={path===href?"active":""}><Icon size={15}/>{label}</Link>)}</nav>
      <span className="top-status"><i/> PUBLIC RESEARCH</span>
      <AuthButton />
    </header>
    <main>{children}</main>
    <footer><div className="footer-brand">猎鲸资本 <span>WHALE HUNT CAPITAL</span></div><p>PROBABILITY · STRATEGY · RISK CONTROL</p><small>市场数据仅供研究参考。数据可能延迟或中断，不构成投资建议。</small></footer>
  </div>
}