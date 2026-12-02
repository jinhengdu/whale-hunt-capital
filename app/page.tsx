import Link from "next/link";
import { ArrowUpRight, Activity, BrainCircuit, ShieldCheck, Waves } from "lucide-react";
import { MarketTicker } from "@/components/market-ticker";
import { HomeOverview, HomeEvents } from "@/components/home-overview";

const modules=[
  ["MARKET INTELLIGENCE","全球市场行情","追踪数字资产与跨资产市场变化。","/markets"],
  ["MACRO RESEARCH","宏观经济研究","围绕利率、通胀、就业和流动性建立研究框架。","/macro"],
  ["QUANT LAB","量化研究实验室","使用概率、统计和模拟方法检验交易假设。","/quant"],
  ["RISK CONTROL","风险管理","以仓位、回撤和情景分析约束风险。","/risk"]
];
export default function Home(){
 return <><section className="container hero"><div><div className="eyebrow">WHALE HUNT CAPITAL · INDEPENDENT RESEARCH</div><h1>捕捉概率，<br/>驾驭风险。</h1><p>以概率理解市场，以博弈分析行为，以风险管理保护资本。猎鲸资本致力于建立严谨、可验证、持续积累的金融研究体系。</p><div className="actions"><Link className="btn" href="/markets">进入市场终端 <ArrowUpRight size={15} style={{verticalAlign:"middle"}}/></Link><Link className="btn secondary" href="/reports">浏览研究报告</Link></div></div><div className="hero-art"><div className="whale">♆</div><div className="hero-art-label">DEEP SEA · CLEAR THINKING · DISCIPLINED RISK</div></div></section>
 <section className="container section"><div className="section-head"><div><div className="eyebrow">MARKET SNAPSHOT</div><h2>市场观察</h2></div><Link className="muted" href="/markets">查看全部 →</Link></div><MarketTicker/></section>
 <section className="container section"><div className="section-head"><div><div className="eyebrow">MARKET OVERVIEW</div><h2>市场概览</h2></div><Link className="muted" href="/markets">查看全部 →</Link></div><HomeOverview/></section>
 <section className="container section"><div className="section-head"><div><div className="eyebrow">UPCOMING EVENTS</div><h2>近期事件</h2></div><Link className="muted" href="/calendar">经济日历 →</Link></div><HomeEvents/></section>
 <section className="container section"><div className="section-head"><div><div className="eyebrow">RESEARCH FRAMEWORK</div><h2>研究体系</h2></div></div><div className="grid grid-4">{modules.map(([ey,title,desc,href],i)=><Link href={href} className="card" key={ey}><span className="tag">{ey}</span><h3>{title}</h3><p>{desc}</p><div className="gold" style={{marginTop:18,fontSize:12}}>探索模块 ↗</div></Link>)}</div></section>
 <section className="container section"><div className="grid grid-3"><div className="card"><Activity className="gold"/><h3>数据驱动</h3><p>区分市场事实、研究假设和分析结论，标注数据来源与更新时间。</p></div><div className="card"><BrainCircuit className="gold"/><h3>概率思维</h3><p>通过期望值、情景分析和历史检验评估策略，而非依赖单一预测。</p></div><div className="card"><ShieldCheck className="gold"/><h3>风险优先</h3><p>重视仓位、回撤、流动性与极端风险，明确每项观点的失效条件。</p></div></div></section>
 <section className="container"><div className="notice">数据说明：加密货币行情通过 Binance 公共市场数据接口获取。接口可用性、更新频率及公开展示权限以 Binance 现行条款为准。本站研究内容仅供信息与教育用途，不构成投资建议。</div></section></>;
}