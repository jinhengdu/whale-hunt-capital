const content:Record<string,{en:string;title:string;desc:string;items:string[]}>={
macro:{en:"MACRO RESEARCH",title:"宏观研究",desc:"追踪货币政策、通胀、就业、经济增长与全球流动性。",items:["美联储政策与利率路径","CPI / PCE 通胀数据","NFP 就业与工资","GDP 与经济周期","美元与美债收益率"]},
"game-theory":{en:"GAME THEORY",title:"博弈研究",desc:"从策略互动、信息不对称和市场参与者行为理解价格形成。",items:["多空策略互动","纳什均衡与市场行为","信息不对称","流动性与机构行为"]},
strategies:{en:"TRADING STRATEGIES",title:"交易策略",desc:"建立规则明确、可回测、具有失效条件的策略档案。",items:["趋势跟踪","均值回归","动量与突破","入场、退出与仓位规则"]},
risk:{en:"RISK MANAGEMENT",title:"风险管理",desc:"以风险预算、回撤控制和压力测试约束交易决策。",items:["单笔风险与仓位管理","最大回撤与恢复时间","波动率与风险敞口","情景分析与压力测试"]},
reports:{en:"RESEARCH REPORTS",title:"研究报告",desc:"沉淀宏观研究、跨资产分析和量化策略报告。",items:["每日市场观察","每周市场复盘","宏观专题研究","量化模型研究"]},
calendar:{en:"ECONOMIC CALENDAR",title:"经济日历",desc:"跟踪重要经济数据发布时间与市场影响。",items:["FOMC 利率决议","CPI / PCE","非农就业报告","GDP 与初请失业金"]},
"track-record":{en:"FORECAST TRACK RECORD",title:"观点验证",desc:"保留原始预测、时间戳、概率和失效条件，持续检验判断质量。",items:["预测发布与版本留痕","概率校准与 Brier Score","情景结果复核","策略表现与风险统计"]},
about:{en:"ABOUT WHC",title:"关于猎鲸资本",desc:"以概率理解市场，以博弈分析行为，以风险管理保护资本。",items:["独立金融研究","概率与统计方法","博弈论与市场结构","纪律化风险管理"]},
contact:{en:"CONTACT",title:"联系我们",desc:"商务合作、数据合作与研究交流。",items:["数据供应商合作","研究内容交流","平台技术合作"]}
};
export function generateStaticParams(){return Object.keys(content).map(section=>({section}));}
export default async function SectionPage({params}:{params:Promise<{section:string}>}){const {section}=await params;const c=content[section]??{en:"WHC",title:"研究模块",desc:"内容正在建设中。",items:["模块规划","数据接入","研究内容"]};return <div className="container"><div className="page-head"><div className="eyebrow">{c.en}</div><h1>{c.title}</h1><p>{c.desc}</p></div><div className="grid grid-2">{c.items.map((x,i)=><div className="card" key={x}><span className="tag">0{i+1}</span><h3>{x}</h3><p>该模块将在后续版本逐步接入数据、研究内容和交互功能。</p></div>)}</div><div className="notice">本页面为第一阶段功能框架，尚未接入对应的实时数据或完整研究内容。</div></div>}