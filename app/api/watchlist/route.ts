import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 个人自选：登录用户把 crypto / 美股科技股 / A 股标的加星收藏。
// 只读自己名下的记录；market 取值 crypto | usstocks | ashares。
const MARKETS = new Set(["crypto", "usstocks", "ashares"]);

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("watchlist")
      .select("symbol, market, created_at")
      .eq("member_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch {
    return NextResponse.json({ error: "读取自选失败" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const symbol = String(body?.symbol ?? "").trim().toUpperCase();
    const market = String(body?.market ?? "").trim();
    if (!symbol || !MARKETS.has(market)) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { data: existing } = await db
      .from("watchlist")
      .select("id")
      .eq("member_id", user.id)
      .eq("symbol", symbol)
      .eq("market", market)
      .maybeSingle();
    if (existing) return NextResponse.json({ ok: true, exists: true });
    const { error } = await db.from("watchlist").insert({ member_id: user.id, symbol, market });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "加入自选失败" }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const symbol = String(body?.symbol ?? "").trim().toUpperCase();
    const market = String(body?.market ?? "").trim();
    if (!symbol || !MARKETS.has(market)) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { error } = await db
      .from("watchlist")
      .delete()
      .eq("member_id", user.id)
      .eq("symbol", symbol)
      .eq("market", market);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "移除自选失败" }, { status: 502 });
  }
}
