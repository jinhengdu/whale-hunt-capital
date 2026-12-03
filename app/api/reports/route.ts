import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 研究报告：公开（public）对所有人可见；仅登录可见（internal）仅内部研究账号可见。
// 撰写/编辑/删除仅限 role=internal 的内部研究账号（内部账号由站长在后台配好，公开站不提供创建入口）。
// 2026-12-03 v2.4.2：新增 sources（来源引用 [{title, url}]）、applicable_assets（适用资产）、
// research_period（研究期限）；DELETE 改为软删除（deleted_at）；每次创建/修改写入
// report_versions 快照与 report_audit_log 审计记录，旧版本可追溯。
const COLUMNS =
  "id, kind, title, body, visibility, author_member_id, event_date, sources, applicable_assets, research_period, deleted_at, created_at, updated_at";

// kind 只允许这 8 类（与终端一致）；标题/正文长度上限；event_date 须为 YYYY-MM-DD。
const KINDS = new Set(["daily", "weekly", "monthly", "fomc", "nfp", "metals", "case", "macro"]);
const TITLE_MAX = 200;
const BODY_MAX = 100000;
const SOURCES_MAX = 20;
const ASSETS_MAX = 20;
const ASSET_MAX = 30;
const PERIOD_MAX = 100;

type Source = { title: string; url: string };

function isValidEventDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return !Number.isNaN(Date.parse(s));
}

function isValidUrl(u: string): boolean {
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(u) && u.length <= 2000;
}

// 解析 sources：undefined = 未提供（PATCH 时不改）；null = 校验失败。
function parseSources(v: unknown): Source[] | undefined | null {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > SOURCES_MAX) return null;
  const out: Source[] = [];
  for (const s of v) {
    const title = String((s as Record<string, unknown>)?.title ?? "").trim();
    const url = String((s as Record<string, unknown>)?.url ?? "").trim();
    if (!title || title.length > TITLE_MAX || !isValidUrl(url)) return null;
    out.push({ title, url });
  }
  return out;
}

// 解析 applicable_assets：undefined = 未提供；null = 校验失败。
function parseAssets(v: unknown): string[] | undefined | null {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > ASSETS_MAX) return null;
  const out = v.map((x) => String(x ?? "").trim()).filter(Boolean);
  if (out.some((a) => a.length > ASSET_MAX)) return null;
  return out;
}

function parsePeriod(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.length > PERIOD_MAX) return null;
  return s || null;
}

async function requireInternal() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  if (user.role !== "internal") {
    return { error: NextResponse.json({ error: "仅内部研究账号可撰写报告" }, { status: 403 }) };
  }
  return { user };
}

type ReportRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  visibility: string;
  event_date: string | null;
  sources: Source[];
  applicable_assets: string[];
  research_period: string | null;
};

async function nextVersionNo(reportId: string): Promise<number> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from("report_versions")
    .select("version_no")
    .eq("report_id", reportId)
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.version_no ?? 0) + 1;
}

async function writeVersion(row: ReportRow, versionNo: number, changedBy: string, changeNote: string) {
  const db = getSupabaseAdmin();
  const { error } = await db.from("report_versions").insert({
    report_id: row.id,
    version_no: versionNo,
    kind: row.kind,
    title: row.title,
    body: row.body,
    sources: row.sources ?? [],
    applicable_assets: row.applicable_assets ?? [],
    research_period: row.research_period ?? null,
    visibility: row.visibility,
    event_date: row.event_date ?? null,
    changed_by: changedBy,
    change_note: changeNote,
  });
  if (error) console.error("[reports] writeVersion failed", error.message);
}

async function writeAudit(reportId: string, action: string, actorId: string, detail: Record<string, unknown>) {
  const db = getSupabaseAdmin();
  const { error } = await db
    .from("report_audit_log")
    .insert({ report_id: reportId, action, actor_member_id: actorId, detail });
  if (error) console.error("[reports] writeAudit failed", error.message);
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id") || "";
    const user = await getSessionUser();
    const db = getSupabaseAdmin();

    // 内部账号专用：版本历史 / 审计记录（须带 id）。
    if (url.searchParams.get("versions") === "1" || url.searchParams.get("audit") === "1") {
      if (!user || user.role !== "internal") {
        return NextResponse.json({ error: "仅内部研究账号可查看" }, { status: 403 });
      }
      if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
      if (url.searchParams.get("versions") === "1") {
        const { data, error } = await db
          .from("report_versions")
          .select("*")
          .eq("report_id", id)
          .order("version_no", { ascending: false });
        if (error) throw error;
        return NextResponse.json({ items: data ?? [] });
      }
      const { data, error } = await db
        .from("report_audit_log")
        .select("*")
        .eq("report_id", id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return NextResponse.json({ items: data ?? [] });
    }

    let q = db.from("reports").select(COLUMNS).is("deleted_at", null).order("created_at", { ascending: false });
    if (id) q = q.eq("id", id);
    if (!user || user.role !== "internal") q = q.eq("visibility", "public");
    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch {
    return NextResponse.json({ error: "读取报告失败" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const title = String(b?.title ?? "").trim();
    const body = String(b?.body ?? "");
    if (!title) return NextResponse.json({ error: "标题必填" }, { status: 400 });
    if (title.length > TITLE_MAX) {
      return NextResponse.json({ error: `标题最多 ${TITLE_MAX} 字` }, { status: 400 });
    }
    if (body.length > BODY_MAX) {
      return NextResponse.json({ error: `正文最多 ${BODY_MAX} 字` }, { status: 400 });
    }
    const kind = String(b?.kind ?? "daily");
    if (!KINDS.has(kind)) {
      return NextResponse.json({ error: "报告类型不正确" }, { status: 400 });
    }
    const visibility = b?.visibility === "internal" ? "internal" : "public";
    const event_date = typeof b?.event_date === "string" && b.event_date ? b.event_date : null;
    if (event_date !== null && !isValidEventDate(event_date)) {
      return NextResponse.json({ error: "日期格式不正确（应为 YYYY-MM-DD）" }, { status: 400 });
    }
    const sources = parseSources(b?.sources ?? []);
    if (sources === null) {
      return NextResponse.json({ error: "来源格式不正确（每条须含标题与 http(s) 链接，最多 20 条）" }, { status: 400 });
    }
    const assets = parseAssets(b?.applicable_assets ?? []);
    if (assets === null) {
      return NextResponse.json({ error: "适用资产格式不正确（最多 20 项，每项最多 30 字）" }, { status: 400 });
    }
    const period = parsePeriod(b?.research_period ?? null);
    if (period === null && typeof b?.research_period === "string" && b.research_period.trim().length > PERIOD_MAX) {
      return NextResponse.json({ error: `研究期限最多 ${PERIOD_MAX} 字` }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("reports")
      .insert({
        kind,
        title,
        body,
        visibility,
        author_member_id: gate.user.id,
        event_date,
        sources: sources ?? [],
        applicable_assets: assets ?? [],
        research_period: period ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    const row: ReportRow = {
      id: data.id,
      kind,
      title,
      body,
      visibility,
      event_date,
      sources: sources ?? [],
      applicable_assets: assets ?? [],
      research_period: period ?? null,
    };
    await writeVersion(row, 1, gate.user.id, "创建");
    await writeAudit(data.id, "create", gate.user.id, { title });
    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: "保存报告失败" }, { status: 502 });
  }
}

export async function PATCH(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
    if (id.length > 100) return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    const db = getSupabaseAdmin();
    // 先读当前行：不存在或已软删除则拒绝；旧版本据此留档。
    const { data: old, error: readErr } = await db
      .from("reports")
      .select(COLUMNS)
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!old) return NextResponse.json({ error: "报告不存在或已被删除" }, { status: 404 });

    const row: Record<string, string | string[] | Source[] | null> = {
      updated_at: new Date().toISOString(),
    };
    const changed: string[] = [];
    for (const f of ["kind", "title", "body"] as const) {
      if (typeof b?.[f] === "string") {
        row[f] = b[f];
        if (b[f] !== (old as Record<string, unknown>)[f]) changed.push(f);
      }
    }
    if (row.kind !== undefined && typeof row.kind === "string" && !KINDS.has(row.kind)) {
      return NextResponse.json({ error: "报告类型不正确" }, { status: 400 });
    }
    if (row.title !== undefined && typeof row.title === "string" && (row.title.length === 0 || row.title.length > TITLE_MAX)) {
      return NextResponse.json({ error: `标题为 1–${TITLE_MAX} 字` }, { status: 400 });
    }
    if (row.body !== undefined && typeof row.body === "string" && row.body.length > BODY_MAX) {
      return NextResponse.json({ error: `正文最多 ${BODY_MAX} 字` }, { status: 400 });
    }
    if (b?.visibility === "public" || b?.visibility === "internal") {
      row.visibility = b.visibility;
      if (b.visibility !== old.visibility) changed.push("visibility");
    }
    if (typeof b?.event_date === "string") {
      if (b.event_date && !isValidEventDate(b.event_date)) {
        return NextResponse.json({ error: "日期格式不正确（应为 YYYY-MM-DD）" }, { status: 400 });
      }
      row.event_date = b.event_date || null;
      if ((b.event_date || null) !== old.event_date) changed.push("event_date");
    }
    const sources = parseSources(b?.sources);
    if (sources === null) {
      return NextResponse.json({ error: "来源格式不正确（每条须含标题与 http(s) 链接，最多 20 条）" }, { status: 400 });
    }
    if (sources !== undefined) {
      row.sources = sources;
      if (JSON.stringify(sources) !== JSON.stringify(old.sources ?? [])) changed.push("sources");
    }
    const assets = parseAssets(b?.applicable_assets);
    if (assets === null) {
      return NextResponse.json({ error: "适用资产格式不正确（最多 20 项，每项最多 30 字）" }, { status: 400 });
    }
    if (assets !== undefined) {
      row.applicable_assets = assets;
      if (JSON.stringify(assets) !== JSON.stringify(old.applicable_assets ?? [])) changed.push("applicable_assets");
    }
    const period = parsePeriod(b?.research_period);
    if (period === null && typeof b?.research_period === "string" && b.research_period.trim().length > PERIOD_MAX) {
      return NextResponse.json({ error: `研究期限最多 ${PERIOD_MAX} 字` }, { status: 400 });
    }
    if (period !== undefined) {
      row.research_period = period;
      if (period !== (old.research_period ?? null)) changed.push("research_period");
    }

    const { error } = await db.from("reports").update(row).eq("id", id).is("deleted_at", null);
    if (error) throw error;

    // 版本留档：若此前从无版本，先把修改前的旧内容存为 v1，再把新内容存为下一版；
    // 否则只存新内容为下一版。旧内容始终可查。
    const nextNo = await nextVersionNo(id);
    const newRow: ReportRow = {
      id,
      kind: "kind" in row ? (row.kind as string) : old.kind,
      title: "title" in row ? (row.title as string) : old.title,
      body: "body" in row ? (row.body as string) : old.body,
      visibility: "visibility" in row ? (row.visibility as string) : old.visibility,
      event_date: "event_date" in row ? (row.event_date as string | null) : old.event_date,
      sources: "sources" in row ? (row.sources as Source[]) : ((old.sources as Source[]) ?? []),
      applicable_assets:
        "applicable_assets" in row
          ? (row.applicable_assets as string[])
          : ((old.applicable_assets as string[]) ?? []),
      research_period:
        "research_period" in row ? (row.research_period as string | null) : (old.research_period ?? null),
    };
    if (nextNo === 1) {
      await writeVersion(old as ReportRow, 1, gate.user.id, "修改前版本");
      await writeVersion(newRow, 2, gate.user.id, `修改：${changed.join("、") || "无字段变化"}`);
    } else {
      await writeVersion(newRow, nextNo, gate.user.id, `修改：${changed.join("、") || "无字段变化"}`);
    }
    await writeAudit(id, "update", gate.user.id, { changed, title: newRow.title });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "更新报告失败" }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    if (!id || id.length > 100) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
    const db = getSupabaseAdmin();
    const { data: old, error: readErr } = await db
      .from("reports")
      .select("id, title")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!old) return NextResponse.json({ error: "报告不存在或已被删除" }, { status: 404 });
    // 软删除：只填 deleted_at，不硬删行；数据与版本历史保留，审计记录可查。
    const { error } = await db
      .from("reports")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", id)
      .is("deleted_at", null);
    if (error) throw error;
    await writeAudit(id, "delete", gate.user.id, { title: old.title });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "删除报告失败" }, { status: 502 });
  }
}
