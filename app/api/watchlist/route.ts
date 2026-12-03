import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 个人自选：登录用户把 crypto / 美股科技股 / A 股 / 全球品种（黄金、白银、指数）标的加星收藏。
// 只读自己名下的记录；market 取值 crypto | usstocks | ashares | global。
const MARKETS = new Set(["crypto", "usstocks", "ashares", "global"]);
const SYMBOL_RE = /^[A-Z0-9._-]{1,20}$/;
const WATCHLIST_MAX = 200; // 每人自选上限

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
    if (!symbol || !SYMBOL_RE.test(symbol) || !MARKETS.has(market)) {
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
    const { count } = await db
      .from("watchlist")
      .select("id", { count: "exact", head: true })
      .eq("member_id", user.id);
    if ((count ?? 0) >= WATCHLIST_MAX) {
      return NextResponse.json({ error: `自选最多 ${WATCHLIST_MAX} 个` }, { status: 400 });
    }
    const { error } = await db.from("watchlist").insert({ member_id: user.id, symbol, market });
    if (error) {
      // 幂等：并发下两次同时查到不存在、都插入，后一次撞唯一约束（23505）
      // 即视为已存在，不要报错。唯一约束由迁移 0015 保证。
      if ((error as { code?: string }).code === "23505") {
        return NextResponse.json({ ok: true, exists: true });
      }
      throw error;
    }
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
    if (!symbol || !SYMBOL_RE.test(symbol) || !MARKETS.has(market)) {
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
