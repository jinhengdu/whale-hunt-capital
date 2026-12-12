"use client";
import Link from "next/link";
import { ArrowUpRight, Activity, BrainCircuit, ShieldCheck } from "lucide-react";
import { MarketTicker } from "@/components/market-ticker";
import { HomeOverview, HomeEvents } from "@/components/home-overview";
import { ShareCard } from "@/components/share-card";
import { useLanguage, type DictKey } from "@/lib/i18n";

const modules: [string, DictKey, DictKey, string][] = [
  ["MARKET INTELLIGENCE", "home.mod1.title", "home.mod1.desc", "/markets"],
  ["MACRO RESEARCH", "home.mod2.title", "home.mod2.desc", "/macro"],
  ["QUANT LAB", "home.mod3.title", "home.mod3.desc", "/quant"],
  ["RISK CONTROL", "home.mod4.title", "home.mod4.desc", "/risk"]
];
export default function Home() {
  const { t } = useLanguage();
  return <><section className="container hero"><div><div className="eyebrow">WHALE HUNT CAPITAL · INDEPENDENT RESEARCH</div><h1>{t("home.hero.title1")}<br />{t("home.hero.title2")}</h1><p>{t("home.hero.sub")}</p><div className="actions"><Link className="btn" href="/markets">{t("home.hero.cta1")} <ArrowUpRight size={15} style={{ verticalAlign: "middle" }} /></Link><Link className="btn secondary" href="/reports">{t("home.hero.cta2")}</Link></div></div><div className="hero-art"><div className="whale">♆</div><div className="hero-art-label">DEEP SEA · CLEAR THINKING · DISCIPLINED RISK</div></div></section>
    <section className="container section"><div className="section-head"><div><div className="eyebrow">MARKET SNAPSHOT</div><h2>{t("home.snapshot")}</h2></div><Link className="muted" href="/markets">{t("home.viewAll")}</Link></div><MarketTicker /></section>
    <section className="container section"><div className="section-head"><div><div className="eyebrow">MARKET OVERVIEW</div><h2>{t("home.overview")}</h2></div><Link className="muted" href="/markets">{t("home.viewAll")}</Link></div><HomeOverview /></section>
    <section className="container section"><div className="section-head"><div><div className="eyebrow">UPCOMING EVENTS</div><h2>{t("home.events")}</h2></div><Link className="muted" href="/calendar">{t("home.viewCalendar")}</Link></div><HomeEvents /></section>
    <section className="container section"><div className="section-head"><div><div className="eyebrow">RESEARCH FRAMEWORK</div><h2>{t("home.framework")}</h2></div></div><div className="grid grid-4">{modules.map(([ey, titleKey, descKey, href]) => <Link href={href} className="card" key={ey}><span className="tag">{ey}</span><h3>{t(titleKey)}</h3><p>{t(descKey)}</p><div className="gold" style={{ marginTop: 18, fontSize: 12 }}>{t("home.explore")}</div></Link>)}</div></section>
    <section className="container section"><div className="grid grid-3"><div className="card"><Activity className="gold" /><h3>{t("home.card1.title")}</h3><p>{t("home.card1.desc")}</p></div><div className="card"><BrainCircuit className="gold" /><h3>{t("home.card2.title")}</h3><p>{t("home.card2.desc")}</p></div><div className="card"><ShieldCheck className="gold" /><h3>{t("home.card3.title")}</h3><p>{t("home.card3.desc")}</p></div></div></section>
    <section className="container section"><div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}><div><div className="eyebrow">SHARE</div><h3 style={{ margin: "6px 0" }}>{t("share.button")}</h3></div><ShareCard /></div></section>
    <section className="container"><div className="notice">{t("home.notice")}</div></section></>;
}
