import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// 日报自动发布接口：供站长的 Muse 日报定时任务调用，解决定时任务拿不到
// 内部账号登录态、日报连续多天无法发布的问题。
// 鉴权：请求头 x-report-secret 必须等于环境变量 REPORT_PUBLISH_SECRET；
// 未单独配置时回退到已部署双站的 CODE_ISSUE_SECRET（同一站长自动化信任域）。
// 密钥只放在站点环境变量与任务定义里，绝不写进代码或提交到 Git。
// 按标题去重：同标题已存在（未软删除）直接返回 duplicate，不重复发布。
const KINDS = new Set(["daily", "weekly", "monthly", "fomc", "nfp", "metals", "case", "macro"]);

function checkSecret(req: Request): "ok" | "unconfigured" | "forbidden" {
  const expected = process.env.REPORT_PUBLISH_SECRET || process.env.CODE_ISSUE_SECRET;
  if (!expected) return "unconfigured";
  const got = Buffer.from(req.headers.get("x-report-secret") ?? "");
  const want = Buffer.from(expected);
  if (got.length !== want.length) return "forbidden";
  return crypto.timingSafeEqual(got, want) ? "ok" : "forbidden";
}

// POST：{ title, body, kind?, visibility?, eventDate?, sources?, applicableAssets?, researchPeriod? }
export async function POST(req: Request) {
  const auth = checkSecret(req);
  if (auth !== "ok") {
    return NextResponse.json(
      { error: auth === "unconfigured" ? "自动发布接口未配置" : "无权访问" },
      { status: auth === "unconfigured" ? 503 : 403 },
    );
  }
  try {
    const b = await req.json().catch(() => ({}));
    const title = String(b?.title ?? "").trim();
    const body = String(b?.body ?? "");
    const kind = KINDS.has(String(b?.kind ?? "")) ? String(b.kind) : "daily";
    const visibility = b?.visibility === "internal" ? "internal" : "public";
    const eventDate =
      typeof b?.eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate) ? b.eventDate : null;
    if (!title || title.length > 200 || !body || body.length > 100000) {
      return NextResponse.json({ error: "标题或正文不正确" }, { status: 400 });
    }
    const sources = Array.isArray(b?.sources) ? b.sources.slice(0, 20) : [];
    const assets = Array.isArray(b?.applicableAssets)
      ? b.applicableAssets.map((x: unknown) => String(x).slice(0, 30)).slice(0, 20)
      : [];
    const period =
      typeof b?.researchPeriod === "string" && b.researchPeriod.trim()
        ? b.researchPeriod.trim().slice(0, 100)
        : null;

    const db = getSupabaseAdmin();
    const { data: existing } = await db
      .from("reports")
      .select("id")
      .eq("title", title)
      .is("deleted_at", null)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ ok: true, duplicate: true, id: existing.id });
    }
    const { data: author } = await db
      .from("members")
      .select("id")
      .eq("email", "jinghengdu8@gmail.com")
      .eq("role", "internal")
      .maybeSingle();
    if (!author) {
      return NextResponse.json({ error: "内部作者账号不存在" }, { status: 503 });
    }
    const { data, error } = await db
      .from("reports")
      .insert({
        kind,
        title,
        body,
        visibility,
        author_member_id: author.id,
        event_date: eventDate,
        sources,
        applicable_assets: assets,
        research_period: period,
      })
      .select("id")
      .single();
    if (error) throw error;
    await db.from("report_versions").insert({
      report_id: data.id,
      version_no: 1,
      kind,
      title,
      body,
      sources,
      applicable_assets: assets,
      research_period: period,
      visibility,
      event_date: eventDate,
      changed_by: author.id,
      change_note: "自动发布",
    });
    await db.from("report_audit_log").insert({
      report_id: data.id,
      action: "create",
      actor_member_id: author.id,
      detail: { title, via: "automation" },
    });
    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: "自动发布失败" }, { status: 502 });
  }
}
