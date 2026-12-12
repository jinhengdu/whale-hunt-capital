import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Power BI 数据接口：把站内公开数据整理成扁平表，一次请求全部拿到，
// Power BI 用 Web 连接器连本接口即可（Json.Document + Table.FromRecords）。
// ?table=market|crypto|reports|summary 只取单表；不带参数返回全部。
// 数据全部来自站内既有接口（同一口径），不编造；单表失败时该表为空数组。
async function getJson(origin: string, path: string): Promise<any> {
  try {
    const r = await fetch(`${origin}${path}`, { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const table = url.searchParams.get("table") ?? "all";
  const now = new Date().toISOString();

  const [overview, crypto, reports] = await Promise.all([
    table === "all" || table === "market" || table === "summary" ? getJson(origin, "/api/overview") : null,
    table === "all" || table === "crypto" || table === "summary" ? getJson(origin, "/api/crypto") : null,
    table === "all" || table === "reports" || table === "summary" ? getJson(origin, "/api/reports") : null,
  ]);

  const market = (overview?.items ?? []).map((i: any) => ({
    id: i.id,
    name: i.label ?? i.name,
    symbol: i.symbol,
    price: i.price,
    changePercent: i.changePercent,
    currency: i.currency,
    source: i.source,
    status: i.status,
    marketTime: i.marketTime,
    fetchedAt: i.fetchedAt,
  }));

  const cryptoRows = (crypto?.items ?? []).map((i: any) => ({
    symbol: i.symbol,
    base: i.base,
    price: i.price,
    changePercent: i.changePercent,
    high: i.high,
    low: i.low,
    volume: i.volume,
    quoteVolume: i.quoteVolume,
    source: i.source,
    status: i.status,
    marketTime: i.marketTime,
    fetchedAt: i.fetchedAt,
  }));

  const reportRows = (reports?.items ?? []).map((r: any) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    visibility: r.visibility,
    eventDate: r.event_date,
    createdAt: r.created_at,
    bodyLength: typeof r.body === "string" ? r.body.length : 0,
  }));

  const btc = cryptoRows.find((r: any) => r.base === "BTC");
  const eth = cryptoRows.find((r: any) => r.base === "ETH");
  const gold = market.find((r: any) => r.id === "gold");
  const summary = [
    {
      asOf: now,
      btcPrice: btc?.price ?? null,
      btcChangePercent: btc?.changePercent ?? null,
      ethPrice: eth?.price ?? null,
      ethChangePercent: eth?.changePercent ?? null,
      goldPrice: gold?.price ?? null,
      goldChangePercent: gold?.changePercent ?? null,
      cryptoCount: cryptoRows.length,
      cryptoUp: cryptoRows.filter((r: any) => (r.changePercent ?? 0) > 0).length,
      cryptoDown: cryptoRows.filter((r: any) => (r.changePercent ?? 0) < 0).length,
      reportCount: reportRows.length,
      latestReportTitle: reportRows[0]?.title ?? null,
      latestReportDate: reportRows[0]?.eventDate ?? null,
    },
  ];

  const tables: Record<string, unknown> = { market, crypto: cryptoRows, reports: reportRows, summary };
  if (table !== "all") {
    if (!(table in tables)) {
      return NextResponse.json({ error: "table 参数应为 market|crypto|reports|summary" }, { status: 400 });
    }
    return NextResponse.json({ asOf: now, table, items: tables[table] });
  }
  return NextResponse.json({ asOf: now, ...tables });
}
