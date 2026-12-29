// Checks conversations against docs/conversation-spec.md. Free, read-only:
// no model call, nothing written.
//
//   npx tsx scripts/check-conversation.ts --receipts             every docs/passive-visitor-*.md
//   npx tsx scripts/check-conversation.ts --receipts docs/x.md   one receipt
//   npx tsx scripts/check-conversation.ts --session <id>         one live session
//   npx tsx scripts/check-conversation.ts --tenant test-clinic,prof-clinic --since 2026-12-07 [--until 2026-12-21]
//
//   --json      machine-readable
//   --verbose   every violation (default: the table, and the violations of a single conversation)
//   --static    also scan lib/ and app/ for industry words (R19)
//
// Reads conversations (and the lead card, for live sessions) the way the
// dashboard does. Rules that need a model are marked "manual" in the
// table and are not checked: see RULES in lib/conversation-rules.ts.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { RULES, checkConversation, checkLeadCard, industryWordsInCode, type LeadRow, type TenantContext, type Turn, type Violation } from "../lib/conversation-rules";
import { parseTenantSettings } from "../lib/tenant-settings";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
};

type Conversation = { source: string; label: string; turns: Turn[]; lead?: LeadRow | null };

// ── Receipts ────────────────────────────────────────────────────────
function receiptConversations(file: string): Conversation[] {
  const out: Conversation[] = [];
  let label = "";
  let turns: Turn[] = [];
  let cur: { user: string; reply: string[] } | null = null;
  const flushTurn = () => {
    if (cur) turns.push({ role: "user", content: cur.user }, { role: "assistant", content: cur.reply.join("\n").replace(/ _\(asks: [^)]*\)_\s*$/, "").trim() });
    cur = null;
  };
  const flushConversation = () => {
    flushTurn();
    if (label && turns.length) out.push({ source: file.replace(/^.*docs\//, ""), label, turns });
    turns = [];
  };
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (/^### /.test(line)) {
      flushConversation();
      label = line.slice(4).replace(/\s*\([0-9a-f-]{36}\)\s*$/, "");
      continue;
    }
    if (!label) continue;
    const m = line.match(/^\d+\. \*\*(.*?)\*\*(?: _\(answering[^)]*\)_)?\s*$/);
    if (m) {
      flushTurn();
      cur = { user: m[1], reply: [] };
      continue;
    }
    if (cur && /^ {3}\S|^\s*$/.test(line)) cur.reply.push(line.replace(/^ {3}/, ""));
  }
  flushConversation();
  return out;
}

// ── Supabase (read-only) ────────────────────────────────────────────
async function liveConversations(): Promise<Conversation[]> {
  const { supabaseServer } = await import("../lib/supabase-server");
  const sessionId = value("session");
  const slugs = (value("tenant") ?? "").split(",").filter(Boolean);
  const since = value("since");
  const until = value("until");
  const tenantIds: Record<string, string> = {};
  for (const slug of slugs) {
    const { data } = await supabaseServer.from("tenants").select("id").eq("slug", slug).single();
    if (!data) throw new Error(`no tenant ${slug}`);
    tenantIds[data.id] = slug;
  }
  const rows: { session_id: string; role: string; content: string; created_at: string; tenant_id: string }[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabaseServer.from("conversations").select("session_id, role, content, created_at, tenant_id").order("created_at", { ascending: true }).range(from, from + 999);
    if (sessionId) q = q.eq("session_id", sessionId);
    if (slugs.length) q = q.in("tenant_id", Object.keys(tenantIds));
    if (since) q = q.gte("created_at", since);
    if (until) q = q.lt("created_at", until);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const bySession = new Map<string, typeof rows>();
  for (const r of rows) (bySession.get(r.session_id) ?? bySession.set(r.session_id, []).get(r.session_id)!).push(r);

  const ids = Array.from(bySession.keys());
  const leads = new Map<string, LeadRow>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabaseServer.from("lead_profile").select("session_id, name, contact_info, qualification_score, qualification_data").in("session_id", ids.slice(i, i + 100));
    for (const l of data ?? []) leads.set(l.session_id, l as unknown as LeadRow);
  }
  const out: Conversation[] = [];
  for (const [id, list] of Array.from(bySession.entries())) {
    // Sessions with a visitor message. (Sessions the API was driven for, such as the
    // smoke test's, store no greeting; a session cut by the start of the window is rare.)
    if (!list.some((r: { role: string }) => r.role === "user")) continue;
    out.push({
      source: `${tenantIds[list[0].tenant_id] ?? "session"} ${list[0].created_at.slice(0, 10)}`,
      label: id,
      turns: list.map((r: { role: string; content: string }) => ({ role: r.role, content: r.content })),
      lead: leads.get(id) ?? null,
    });
  }
  return out;
}

// ── Run ─────────────────────────────────────────────────────────────
async function main() {
  const conversations: Conversation[] = [];
  const receiptArg = value("receipts");
  if (flag("receipts")) {
    const dir = join(__dirname, "../docs");
    const files = receiptArg ? [receiptArg] : readdirSync(dir).filter((f) => /^passive-visitor.*\.md$/.test(f)).map((f) => join(dir, f));
    for (const f of files) if (existsSync(f) && statSync(f).isFile()) conversations.push(...receiptConversations(f));
  }
  if (value("session") || value("tenant")) conversations.push(...(await liveConversations()));
  if (conversations.length === 0 && !flag("static") && !value("tenant") && !value("session")) {
    console.log("nothing to check: give --receipts, --session <id> or --tenant <slug> --since <date>");
    process.exit(2);
  }

  // R23-R25 need the tenant: its industry, its photo answer and its rows (read-only).
  const tenants = new Map<string, TenantContext | null>();
  const CLINIC = /dental|dentist|medical|clinic|cosmetic|aesthetic|surgery|health|hospital|veterinar|hair|orthodont|dermat/i;
  const tenantOf = async (conv: Conversation): Promise<TenantContext | null> => {
    const slug = conv.label.match(/\[([a-z0-9-]+)\]/)?.[1] ?? conv.source.split(" ")[0];
    if (!/^[a-z0-9-]+$/.test(slug)) return null;
    if (!tenants.has(slug)) {
      const { supabaseServer } = await import("../lib/supabase-server");
      const { data } = await supabaseServer.from("tenants").select("industry, settings").eq("slug", slug).maybeSingle();
      const settings = data ? parseTenantSettings(data.settings) : null;
      tenants.set(slug, data && settings ? { clinic: CLINIC.test(String(data.industry ?? "")), photos: settings.ask_for_photo, photoRequests: settings.photo_requests } : null);
    }
    return tenants.get(slug) ?? null;
  };
  const tenantFor = new Map<Conversation, TenantContext | null>();
  for (const conv of conversations) tenantFor.set(conv, flag("static") || flag("no-tenant") ? null : await tenantOf(conv).catch(() => null));

  const all: { conv: Conversation; violations: Violation[] }[] = conversations.map((conv) => {
    const photoSent = conv.turns.some((t) => t.role === "user" && t.content.includes("[Photo attached:"));
    const violations = checkConversation(conv.turns, { photoSent, tenant: tenantFor.get(conv) ?? undefined });
    if (conv.lead !== undefined) violations.push(...checkLeadCard(conv.turns, conv.lead));
    return { conv, violations };
  });

  if (flag("static")) {
    const files: [string, string][] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f)) files.push([p.replace(/^.*ai-sales-os\//, ""), readFileSync(p, "utf8")]);
      }
    };
    for (const d of ["lib", "app"]) walk(join(__dirname, "..", d));
    const hits = industryWordsInCode(files.filter(([p]) => !/test-tenant|conversation-rules/.test(p)));
    all.push({ conv: { source: "static", label: "lib/ and app/", turns: [] }, violations: hits.map((h) => ({ rule: "R19", reply: h.line, detail: `${h.file}:${h.line} ${h.text}`, severity: "violation" as const })) });
  }

  if (flag("json")) {
    console.log(JSON.stringify(all.map(({ conv, violations }) => ({ source: conv.source, label: conv.label, violations })), null, 1));
    return;
  }

  const real = conversations.length;
  const replies = conversations.reduce((n, c) => n + c.turns.filter((t, i) => t.role === "assistant" && i > c.turns.findIndex((x) => x.role === "user")).length, 0);
  console.log(`${real} conversations, ${replies} replies checked\n`);
  console.log("rule  kind     violations  conversations  review  example (reply number, where)");
  for (const rule of RULES) {
    const mine = all.flatMap((a) => a.violations.filter((v) => v.rule === rule.id).map((v) => ({ ...v, conv: a.conv })));
    const real = mine.filter((v) => v.severity === "violation");
    const review = mine.length - real.length;
    const convs = new Set(real.map((v) => v.conv.source + v.conv.label)).size;
    const manual = rule.kind === "manual" ? "manual" : rule.kind === "partial" ? "partial" : rule.kind === "static" ? "static" : rule.kind === "lead" ? "lead" : "auto";
    const example = real[0] ? `reply ${real[0].reply}, ${real[0].conv.source} / ${real[0].conv.label.slice(0, 28)}: ${real[0].detail.slice(0, 120)}` : rule.kind === "manual" ? "not checked without a model" : "";
    console.log(`${rule.id.padEnd(5)} ${manual.padEnd(8)} ${String(real.length).padStart(10)}  ${String(convs).padStart(13)}  ${String(review).padStart(6)}  ${example}`);
  }
  if (flag("verbose") || real === 1) {
    for (const { conv, violations } of all) {
      if (!violations.length) continue;
      console.log(`\n${conv.source} / ${conv.label}`);
      for (const v of violations) console.log(`  ${v.rule} reply ${v.reply}${v.severity === "review" ? " (review)" : ""}: ${v.detail}`);
    }
  }
  // A report by default (old receipts hold known faults). --strict makes it a test: exit 1 on any real violation.
  if (flag("strict") && all.some((a) => a.violations.some((v) => v.severity === "violation"))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
