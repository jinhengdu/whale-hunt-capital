"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Anchor, BarChart3, BookOpen, CalendarDays, ChartNoAxesCombined, ChevronDown, Compass, FlaskConical, Globe, Home, Info, Newspaper, ShieldCheck, Target } from "lucide-react";
import { AuthButton } from "./auth-button";

const links = [
  ["/","首页",Home],["/macro","宏观研究",ChartNoAxesCombined],
  ["/quant","量化研究",FlaskConical],["/game-theory","博弈研究",Compass],["/strategies","交易策略",Target],
  ["/risk","风险管理",ShieldCheck],["/reports","研究报告",BookOpen],["/planet","星球",Globe],["/calendar","经济日历",CalendarDays],
  ["/track-record","观点验证",Anchor],["/about","关于我们",Info]
] as const;

const marketMenu = [
  ["/markets","市场行情总览"],
  ["/markets#overview","贵金属 · 指数"],
  ["/markets#fred","美债收益率"],
  ["/markets#crypto","Crypto 全市场"],
  ["/markets#ashares","A 股"],
  ["/markets#usstocks","美股科技股"],
  ["/news","市场新闻"],
] as const;

export function SiteShell({children}:{children:React.ReactNode}) {
  const path = usePathname();
  const [marketOpen, setMarketOpen] = useState(false);
  const marketActive = path === "/markets" || path === "/news";
  return <div className="app-shell">
    <header className="topbar">
      <Link href="/" className="brand"><span className="brand-mark">WH</span><span><b>猎鲸资本</b><small>WHALE HUNT CAPITAL</small></span></Link>
      <nav>
        <Link href="/" className={path==="/"? "active":""}><Home size={15}/>首页</Link>
        <span
          style={{ position: "relative" }}
          onMouseEnter={() => setMarketOpen(true)}
          onMouseLeave={() => setMarketOpen(false)}
        >
          <Link href="/markets" className={marketActive ? "active" : ""} onClick={() => setMarketOpen(false)}>
            <BarChart3 size={15}/>市场数据 <ChevronDown size={13} style={{ transition: "transform .15s", transform: marketOpen ? "rotate(180deg)" : "none" }} />
          </Link>
          {marketOpen ? (
            <span style={{ position: "absolute", top: "100%", left: 0, minWidth: 170, background: "#0d1319", border: "1px solid var(--line)", borderRadius: 8, padding: 6, display: "flex", flexDirection: "column", zIndex: 30 }}>
              {marketMenu.map(([href, label]) => (
                <Link key={href} href={href} onClick={() => setMarketOpen(false)} style={{ padding: "9px 10px", borderRadius: 7, color: "var(--muted)", fontSize: 12, whiteSpace: "nowrap" }}>{label}</Link>
              ))}
            </span>
          ) : null}
        </span>
        <Link href="/news" className={path==="/news"?"active":""}><Newspaper size={15}/>市场新闻</Link>
        {links.slice(1).map(([href,label,Icon])=><Link key={href} href={href} className={path===href?"active":""}><Icon size={15}/>{label}</Link>)}
      </nav>
      <span className="top-status"><i/> PUBLIC RESEARCH</span>
      <AuthButton />
    </header>
    <main>{children}</main>
    <footer><div className="footer-brand">猎鲸资本 <span>WHALE HUNT CAPITAL</span></div><p>PROBABILITY · STRATEGY · RISK CONTROL</p><small>市场数据仅供研究参考。数据可能延迟或中断，不构成投资建议。</small></footer>
  </div>
}