"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Anchor, BarChart3, BookOpen, CalendarDays, ChartNoAxesCombined, ChevronDown, FlaskConical, Globe, Home, Info, Newspaper, ShieldCheck, Target } from "lucide-react";
import { AuthButton } from "./auth-button";
import { LanguageProvider, useLanguage, type DictKey } from "@/lib/i18n";

const links: [string, DictKey, typeof Home][] = [
  ["/", "nav.home", Home], ["/macro", "nav.macro", ChartNoAxesCombined],
  ["/quant", "nav.quant", FlaskConical], ["/strategies", "nav.strategies", Target],
  ["/risk", "nav.risk", ShieldCheck], ["/reports", "nav.reports", BookOpen], ["/planet", "nav.planet", Globe], ["/calendar", "nav.calendar", CalendarDays],
  ["/track-record", "nav.track", Anchor], ["/about", "nav.about", Info]
];

const marketMenu: [string, DictKey][] = [
  ["/markets", "nav.marketOverview"],
  ["/markets#overview", "nav.metals"],
  ["/markets#fred", "nav.treasuries"],
  ["/markets#crypto", "nav.cryptoAll"],
  ["/markets#ashares", "nav.ashares"],
  ["/markets#usstocks", "nav.usTech"],
  ["/news", "nav.news"],
];

function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const path = usePathname();
  const [marketOpen, setMarketOpen] = useState(false);
  const marketActive = path === "/markets" || path.startsWith("/markets/") || path === "/news";
  return <div className="app-shell">
    <header className="topbar">
      <Link href="/" className="brand"><span className="brand-mark">WH</span><span><b>猎鲸资本</b><small>WHALE HUNT CAPITAL</small></span></Link>
      <nav>
        <Link href="/" className={path === "/" ? "active" : ""}><Home size={15} />{t("nav.home")}</Link>
        <span
          style={{ position: "relative" }}
          onMouseEnter={() => setMarketOpen(true)}
          onMouseLeave={() => setMarketOpen(false)}
        >
          <Link href="/markets" className={marketActive ? "active" : ""} onClick={() => setMarketOpen(false)}>
            <BarChart3 size={15} />{t("nav.markets")} <ChevronDown size={13} style={{ transition: "transform .15s", transform: marketOpen ? "rotate(180deg)" : "none" }} />
          </Link>
          {marketOpen ? (
            <span style={{ position: "absolute", top: "100%", left: 0, minWidth: 170, background: "#0d1319", border: "1px solid var(--line)", borderRadius: 8, padding: 6, display: "flex", flexDirection: "column", zIndex: 30 }}>
              {marketMenu.map(([href, key]) => (
                <Link key={href} href={href} onClick={() => setMarketOpen(false)} style={{ padding: "9px 10px", borderRadius: 7, color: "var(--muted)", fontSize: 12, whiteSpace: "nowrap" }}>{t(key)}</Link>
              ))}
            </span>
          ) : null}
        </span>
        <Link href="/news" className={path === "/news" ? "active" : ""}><Newspaper size={15} />{t("nav.news")}</Link>
        {links.slice(1).map(([href, key, Icon]) => <Link key={href} href={href} className={path === href ? "active" : ""}><Icon size={15} />{t(key)}</Link>)}
      </nav>
      <span className="top-status"><i /> PUBLIC RESEARCH</span>
      <AuthButton />
    </header>
    <main>{children}</main>
    <footer><div className="footer-brand">猎鲸资本 <span>WHALE HUNT CAPITAL</span></div><p>PROBABILITY · STRATEGY · RISK CONTROL</p><small>{t("footer.disclaimer")}</small></footer>
  </div>;
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  return <LanguageProvider><Shell>{children}</Shell></LanguageProvider>;
}
