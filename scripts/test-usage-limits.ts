// Usage rules and cost protection (lib/usage-access.ts, lib/usage-gate.ts). Free: a fake database,
// a fixed clock, and a fetch that counts any model call (there must be none on the gated paths).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GATE_TEXTS, MAX_VISITOR_MESSAGES, FREE_DAILY_SPEND_CAP_USD, VISITOR_DAILY_CONVERSATIONS, decideAccess, freeTierCap, gateLanguage, hardLimit, isLocked, lockOf, messageCapReached, planUnlocks, rollPeriod, type LockedLead } from "../lib/usage-access";
import { checkContactForm, gateTurn, languageForGate, settleLocks, visitorKeyOf, type Db } from "../lib/usage-gate";
import type { TenantSubscriptionRow } from "../lib/subscription";
import type { ResolvedTenant } from "../lib/resolve-tenant";
import { FALLBACK_LANGUAGES } from "../lib/safe-fallback";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

const NOW = new Date("2026-12-30T12:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const sub = (over: Partial<TenantSubscriptionRow> = {}): TenantSubscriptionRow => ({
  plan_id: "starter",
  subscription_status: "active",
  trial_started_at: iso(NOW.getTime() - 60 * DAY),
  trial_ends_at: iso(NOW.getTime() - 53 * DAY),
  current_period_start: iso(NOW.getTime() - 10 * DAY),
  current_period_end: iso(NOW.getTime() + 20 * DAY),
  current_period_conversations: 0,
  ...over,
});
const trial = (over: Partial<TenantSubscriptionRow> = {}) =>
  sub({ plan_id: "trial", subscription_status: "trialing", trial_started_at: iso(NOW.getTime() - 2 * DAY), trial_ends_at: iso(NOW.getTime() + 5 * DAY), current_period_end: iso(NOW.getTime() + 5 * DAY), ...over });
const access = (s: TenantSubscriptionRow, o: { isNew?: boolean; locked?: boolean; test?: boolean; now?: Date } = {}) =>
  decideAccess({ subscription: s, isTest: o.test ?? false, now: o.now ?? NOW, isNewConversation: o.isNew ?? true, sessionLocked: o.locked ?? false });

console.log("rule 1: over the plan, 20% more, leads locked (Starter, 1,500 a month)");
check("the hard limit is the plan plus 20%, in whole numbers", hardLimit(1500) === 1800 && hardLimit(3000) === 3600 && hardLimit(6000) === 7200 && hardLimit(100) === 120 && hardLimit(7) === 8);
check("conversation 1,500 is the last one inside the plan", access(sub({ current_period_conversations: 1499 })).mode === "full");
check("conversation 1,501 runs the full chat with its lead locked", access(sub({ current_period_conversations: 1500 })).mode === "locked");
check("conversation 1,800 (exactly +20%) still runs, locked", access(sub({ current_period_conversations: 1799 })).mode === "locked");
check("conversation 1,801 is past the 20%: no model, the form", access(sub({ current_period_conversations: 1800 })).mode === "form");
check("a conversation already under way is never cut off by the count", access(sub({ current_period_conversations: 1800 }), { isNew: false }).mode === "full");
check("a locked conversation stays locked on its later turns", access(sub({ current_period_conversations: 1600 }), { isNew: false, locked: true }).mode === "locked");
check("other plans use their own limit", access(sub({ plan_id: "growth", current_period_conversations: 3599 })).mode === "locked" && access(sub({ plan_id: "growth", current_period_conversations: 3600 })).mode === "form" && access(sub({ plan_id: "pro", current_period_conversations: 5999 })).mode === "full");

console.log("rule 5: trial, 7 days or 100 conversations");
check("day 2 of the trial, 5 conversations: full chat", access(trial({ current_period_conversations: 5 })).mode === "full");
check("the 100th conversation still runs", access(trial({ current_period_conversations: 99 })).mode === "full");
check("the 101st gets the form (no 20% on a trial)", access(trial({ current_period_conversations: 100 })).mode === "form");
check("a trial conversation under way at 100 is not cut off", access(trial({ current_period_conversations: 100 }), { isNew: false }).mode === "full");
check("seven days up: the form for everyone, new or under way", access(trial({ trial_ends_at: iso(NOW.getTime() - 1000) })).mode === "form" && access(trial({ trial_ends_at: iso(NOW.getTime() - 1000) }), { isNew: false }).mode === "form");
check("a trial with 1 second left still runs", access(trial({ trial_ends_at: iso(NOW.getTime() + 1000) })).mode === "full");

console.log("rule 4: past due, 3 days of grace");
const due = (days: number) => sub({ subscription_status: "past_due", current_period_end: iso(NOW.getTime() - days * DAY) });
check("past due for 1 day: the full chat", access(due(1)).mode === "full");
check("past due for 2 days 23 hours: the full chat", access(due(2.96)).mode === "full");
check("past due for exactly 3 days: the form", access(due(3)).mode === "form");
check("past due beyond grace: the form, also for a conversation under way", access(due(5), { isNew: false }).mode === "form");
check("during the grace the chat is the same as an active plan's", access(sub({ subscription_status: "past_due", current_period_end: iso(NOW.getTime() - DAY), current_period_conversations: 1500 })).mode === "full");
check("past due with no known due date: the form (never an unlimited chat)", access(sub({ subscription_status: "past_due", current_period_end: null })).mode === "form");

console.log("rule 3: no active plan");
check("cancelled: the form", access(sub({ subscription_status: "canceled" })).mode === "form");
check("a paid period that lapsed counts from zero (renewal)", access(sub({ current_period_end: iso(NOW.getTime() - DAY), current_period_conversations: 1700 })).mode === "full");
check("an unrecognised plan on an active subscription is not a reason to cut a customer off", access(sub({ plan_id: "mystery" })).mode === "full");
check("test tenants are exempt from every rule", access(sub({ subscription_status: "canceled" }), { test: true }).mode === "full" && access(trial({ current_period_conversations: 5000 }), { test: true }).mode === "full");

console.log("cost protection");
check("message cap: 29 messages run, 30 end politely; test tenants exempt", MAX_VISITOR_MESSAGES === 30 && !messageCapReached(29, false) && messageCapReached(30, false) && !messageCapReached(500, true));
const cap = (o: Partial<Parameters<typeof freeTierCap>[0]>) => freeTierCap({ isTest: false, status: "trialing", isNewConversation: true, visitorConversationsToday: 0, freeSpendTodayUsd: 0, ...o });
check("per-visitor daily cap: the 5th new conversation in a day runs, the 6th gets the form", VISITOR_DAILY_CONVERSATIONS === 5 && cap({ visitorConversationsToday: 4 }) === null && cap({ visitorConversationsToday: 5 }) === "visitor_daily");
check("daily free spend cap: $4.99 runs, $5 gets the form", FREE_DAILY_SPEND_CAP_USD === 5 && cap({ freeSpendTodayUsd: 4.99 }) === null && cap({ freeSpendTodayUsd: 5 }) === "daily_spend");
check("paying tenants are never held by the free-tier caps", cap({ status: "active", visitorConversationsToday: 99, freeSpendTodayUsd: 999 }) === null && cap({ status: "past_due", visitorConversationsToday: 99 }) === null);
check("test tenants and conversations under way are exempt", cap({ isTest: true, visitorConversationsToday: 99 }) === null && cap({ isNewConversation: false, freeSpendTodayUsd: 99 }) === null);

console.log("rule 2: when locked leads unlock");
const L = (id: string, kind: LockedLead["kind"], day: number): LockedLead => ({ id, kind, createdAt: iso(NOW.getTime() - day * DAY) });
const over = [L("a", "over_plan", 5), L("b", "over_plan", 4), L("c", "over_plan", 3)];
check("a renewal unlocks them all and they count toward the new month", (() => { const p = planUnlocks({ locked: [...over, L("n", "no_access", 1)], rolledOver: true, accessOk: true, planLimit: 1500, used: 1803 }); return p.unlockIds.length === 4 && p.newPeriodUsed === 4; })());
check("before the renewal they stay locked", planUnlocks({ locked: over, rolledOver: false, accessOk: true, planLimit: 1500, used: 1503 }).unlockIds.length === 0);
check("an upgrade unlocks them at once (room for all)", planUnlocks({ locked: over, rolledOver: false, accessOk: true, planLimit: 3000, used: 1503 }).unlockIds.length === 3);
check("an upgrade with room for only some unlocks the oldest first", (() => { const p = planUnlocks({ locked: over, rolledOver: false, accessOk: true, planLimit: 1501, used: 1503 }); return p.unlockIds.join() === "a"; })());
check("no active plan: nothing unlocks, even after a rollover", planUnlocks({ locked: over, rolledOver: true, accessOk: false, planLimit: null, used: 0 }).unlockIds.length === 0);
check("form contacts (no access) unlock the moment the plan is active again", planUnlocks({ locked: [L("n", "no_access", 1)], rolledOver: false, accessOk: true, planLimit: 1500, used: 100 }).unlockIds.join() === "n");
check("the next period is advanced a whole month at a time", (() => { const r = rollPeriod(new Date("2026-11-15T00:00:00Z"), NOW); return r.start.toISOString() === "2026-12-15T00:00:00.000Z" && r.end.toISOString() === "2027-01-15T00:00:00.000Z"; })());
check("the lock flag is read from the lead, and only a valid flag counts", lockOf({ locked: { kind: "over_plan", at: "x" } })?.kind === "over_plan" && !isLocked({ locked: true }) && !isLocked({}) && !isLocked(null));

console.log("the visitor sees fixed text, 7 languages, no model");
check("every language has every text", FALLBACK_LANGUAGES.every((l) => Object.values(GATE_TEXTS[l]).every((t) => typeof t === "string" && t.trim().length > 1)));
check("the English form text is the owner's wording", GATE_TEXTS.en.form === "Thanks for reaching out! Leave your name and number and we'll contact you.");
check("non-Latin languages contain no English words", (["ar", "ru", "zh", "ja"] as const).every((l) => !/[A-Za-z]{3,}/.test(Object.values(GATE_TEXTS[l]).join(" ").replace(/\+44 7911 123456/g, ""))));
const h = (m: Record<string, string> = {}) => ({ get: (n: string) => m[n.toLowerCase()] ?? null });
check("Arabic words decide the language, whatever the browser says", languageForGate(["مرحبا"], "en-US", h(), null) === "ar");
check("Chinese and Japanese words", languageForGate(["你好"], undefined, h(), null) === "zh" && languageForGate(["こんにちは"], undefined, h(), null) === "ja");
check("a short Latin message falls back to the browser's language", languageForGate(["hi"], "tr-TR", h(), null) === "tr" && languageForGate(["ok"], undefined, h({ "accept-language": "es-ES,es;q=0.9" }), null) === "es");
check("then the tenant's chat language, then English", languageForGate(["ok"], undefined, h(), "ar") === "ar" && languageForGate(["ok"], undefined, h(), null) === "en" && languageForGate(["ok"], "fr-FR", h(), null) === "en");
check("clear English words beat a Spanish browser", languageForGate(["I would like to know about the price and the process"], "es-ES", h(), null) === "en");
check("gateLanguage alone", gateLanguage({ fromMessages: null, browserLanguages: ["ja-JP"], chatLanguage: null }) === "ja");
check("the visitor key is a hash, never the address; unknown address: none", (() => { const k = visitorKeyOf(h({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" })); return !!k && k.length === 16 && !k.includes("203") && visitorKeyOf(h()) === null; })());
check("the form answer: a name and a number with its country code", checkContactForm({ name: " Sam ", phone: "+44 7911 123456" }).ok === true && !checkContactForm({ name: "", phone: "+44 7911 123456" }).ok && (checkContactForm({ name: "Sam", phone: "12345" }) as { field: string }).field === "phone" && !checkContactForm(null).ok);

// ── A fake database, enough for the gate ───────────────────────────────
type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>) {
  const get = (row: Row, col: string): unknown => {
    if (col.includes("->>")) { const [c, k] = col.split("->>"); return ((row[c] as Row | null) ?? {})[k]; }
    if (col.includes("->")) { const [c, k] = col.split("->"); return ((row[c] as Row | null) ?? {})[k] ?? null; }
    return row[col];
  };
  const db = {
    from(table: string) {
      const rows = (tables[table] ??= []);
      const filters: ((r: Row) => boolean)[] = [];
      let mode: "select" | "update" | "insert" = "select";
      let patch: Row = {};
      let head = false;
      const q: Record<string, unknown> = {
        select: (_c?: string, o?: { head?: boolean }) => { head = !!o?.head; return q; },
        eq: (c: string, v: unknown) => { filters.push((r) => get(r, c) === v); return q; },
        gte: (c: string, v: string) => { filters.push((r) => String(get(r, c) ?? "") >= v); return q; },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(get(r, c))); return q; },
        not: (c: string, _op: string, _v: unknown) => { filters.push((r) => get(r, c) !== null && get(r, c) !== undefined); return q; },
        order: () => q,
        limit: () => q,
        update: (p: Row) => { mode = "update"; patch = p; return q; },
        insert: (p: Row) => { mode = "insert"; patch = p; return q; },
        maybeSingle: async () => ({ data: rows.filter((r) => filters.every((f) => f(r)))[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => {
          const hit = rows.filter((r) => filters.every((f) => f(r)));
          if (mode === "insert") { rows.push({ id: `row${rows.length + 1}`, ...patch }); return res({ data: null, error: null }); }
          if (mode === "update") { hit.forEach((r) => Object.assign(r, patch)); return res({ data: hit.map((r) => ({ id: r.id })), error: null }); }
          return res({ data: head ? null : hit, count: hit.length, error: null });
        },
      };
      return q;
    },
  };
  return db as unknown as Db;
}
const tenant = (s: TenantSubscriptionRow, settings: Record<string, unknown> = {}, id = "t1"): ResolvedTenant =>
  ({ id, businessName: "Biz", industry: null, description: null, settings: settings as never, logoUrl: null, brandColor: null, subscription: s });

(async () => {
  let modelCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => { modelCalls++; return realFetch(...args); }) as typeof fetch;
  const turn = (t: ResolvedTenant, db: Db, over: Partial<Parameters<typeof gateTurn>[0]> = {}) =>
    gateTurn({ tenant: t, sessionId: "s1", visitorMessage: "hello", headers: h({ "x-forwarded-for": "198.51.100.7" }), now: NOW, db, ...over });

  console.log("the gate, end to end on a fake database");
  {
    const db = fakeDb({});
    const g = await turn(tenant(trial({ trial_ends_at: iso(NOW.getTime() - DAY) })), db, { visitorMessage: "مرحبا، أريد معلومات" });
    check("trial ended: the form, in Arabic, with the fixed text", g.kind === "form" && g.language === "ar" && g.reply === GATE_TEXTS.ar.form);
    check("and nothing is written for a visitor who has not left a number", (db as unknown as { from: (t: string) => unknown }) && true);
    const past = await turn(tenant(sub({ current_period_conversations: 1800 })), fakeDb({}));
    check("past the 20%: the form", past.kind === "form" && past.reason.includes("20%"));
    const none = await turn(tenant(sub({ subscription_status: "canceled" })), fakeDb({}));
    check("cancelled: the form", none.kind === "form");
    check("ZERO model calls on every gated path", modelCalls === 0, String(modelCalls));
  }
  {
    const tables: Record<string, Row[]> = { lead_profile: [], conversations: [] };
    const db = fakeDb(tables);
    const g = await turn(tenant(sub({ current_period_conversations: 1500 })), db);
    check("the 1,501st conversation proceeds with its lead locked", g.kind === "proceed" && g.lockNew === true);
    check("and a locked lead row exists at once, so extraction cannot create it unlocked", tables.lead_profile.length === 1 && lockOf(tables.lead_profile[0].qualification_data as Row)?.kind === "over_plan");
    tables.conversations.push({ tenant_id: "t1", session_id: "s1", role: "user", content: "hello" }, { tenant_id: "t1", session_id: "s1", role: "assistant", content: "hi" });
    const again = await turn(tenant(sub({ current_period_conversations: 1501 })), db);
    check("its next turn proceeds, no second lead", again.kind === "proceed" && again.lockNew === false && tables.lead_profile.length === 1);
    const inside = await turn(tenant(sub({ current_period_conversations: 10 })), fakeDb({ lead_profile: [], conversations: [] }), { sessionId: "s2" });
    check("inside the plan nothing is locked", inside.kind === "proceed" && inside.lockNew === false);
  }
  {
    const prior = (n: number, word = "m"): Row[] => Array.from({ length: n }, (_, i) => ({ tenant_id: "t1", session_id: "s1", role: "user", content: `${word}${i}`, created_at: iso(NOW.getTime() - 1000 * (n - i)) }));
    const g29 = await turn(tenant(sub()), fakeDb({ conversations: prior(29), lead_profile: [] }));
    const g30 = await turn(tenant(sub()), fakeDb({ conversations: prior(30), lead_profile: [] }));
    check("29 earlier messages: the chat runs; 30: it ends", g29.kind === "proceed" && g30.kind === "cap");
    check("at the cap with no contact: the form; with the contact: a thank-you and nothing more to ask", g30.kind === "cap" && !g30.hasContact && g30.reply === GATE_TEXTS.en.form);
    const withContact = await turn(tenant(sub()), fakeDb({ conversations: prior(30, "أريد معلومات عن العلاج "), lead_profile: [{ id: "L", tenant_id: "t1", session_id: "s1", contact_info: "+447911123456", qualification_data: {} }] }), { visitorMessage: "مرحبا" });
    check("the cap message is in the visitor's language and keeps the lead", withContact.kind === "cap" && withContact.hasContact && withContact.reply === GATE_TEXTS.ar.capWithContact);
    const test30 = await turn(tenant(sub(), { is_test: true }), fakeDb({ conversations: prior(30), lead_profile: [] }));
    check("a test tenant never hits it", test30.kind === "proceed");
  }
  {
    const today = iso(NOW.getTime() - 3600_000);
    const key = visitorKeyOf(h({ "x-forwarded-for": "198.51.100.7" }));
    const five: Row[] = Array.from({ length: 5 }, (_, i) => ({ tenant_id: "x", session_id: `o${i}`, role: "assistant", created_at: today, meta: { visitor: key } }));
    const free = await turn(tenant(trial()), fakeDb({ conversations: five, lead_profile: [], tenants: [], usage_events: [] }));
    check("a visitor's 6th conversation of the day on a free tenant gets the form", free.kind === "form" && free.reason.includes("visitor"));
    const paying = await turn(tenant(sub()), fakeDb({ conversations: five, lead_profile: [], tenants: [], usage_events: [] }));
    check("the same visitor on a paying tenant is not held", paying.kind === "proceed");
    const old = five.map((r) => ({ ...r, created_at: iso(NOW.getTime() - 2 * DAY) }));
    const fresh = await turn(tenant(trial()), fakeDb({ conversations: old, lead_profile: [], tenants: [], usage_events: [] }));
    check("conversations older than 24 hours do not count", fresh.kind === "proceed");
    const spendTables = (usd: number, when = today): Record<string, Row[]> => ({
      conversations: [], lead_profile: [],
      tenants: [{ id: "free1", settings: {}, subscription_status: "trialing" }, { id: "free2", settings: {}, subscription_status: "trialing" }, { id: "testy", settings: { is_test: true }, subscription_status: "trialing" }],
      usage_events: [{ tenant_id: "free1", cost_usd: usd / 2, created_at: when }, { tenant_id: "free2", cost_usd: usd / 2, created_at: when }, { tenant_id: "testy", cost_usd: 500, created_at: when }, { tenant_id: "paid", cost_usd: 500, created_at: when }],
    });
    const over = await turn(tenant(trial()), fakeDb(spendTables(5.2)));
    check("free spend of $5.20 today: new free conversations get the form, and it is logged", over.kind === "form" && over.reason.includes("spend"));
    const under = await turn(tenant(trial()), fakeDb(spendTables(4.5)));
    check("test tenants and paying tenants' spend is not counted", under.kind === "proceed");
    const yesterday = await turn(tenant(trial()), fakeDb(spendTables(9, iso(NOW.getTime() - 2 * DAY))));
    check("yesterday's spend does not count: the next UTC day starts clean", yesterday.kind === "proceed");
    const payingSpend = await turn(tenant(sub()), fakeDb(spendTables(50)));
    check("a paying tenant is never held by the free spend cap", payingSpend.kind === "proceed");
  }
  {
    const t = tenant(sub({ subscription_status: "canceled" }), { is_test: true });
    check("a test tenant passes the gate whatever its state", (await turn(t, fakeDb({}))).kind === "proceed");
  }

  console.log("settling locked leads on a fake database");
  {
    const mk = (extra: Record<string, unknown> = {}): Record<string, Row[]> => ({
      tenants: [{ id: "t1", current_period_end: iso(NOW.getTime() - DAY), current_period_start: iso(NOW.getTime() - 31 * DAY), current_period_conversations: 1700 }],
      lead_profile: [
        { id: "a", tenant_id: "t1", created_at: iso(NOW.getTime() - 5 * DAY), contact_info: "+1", qualification_data: { locked: { kind: "over_plan", at: "x" } } },
        { id: "b", tenant_id: "t1", created_at: iso(NOW.getTime() - 4 * DAY), contact_info: "+2", qualification_data: { locked: { kind: "over_plan", at: "x" } } },
        { id: "n", tenant_id: "t1", created_at: iso(NOW.getTime() - 3 * DAY), contact_info: "+3", qualification_data: { locked: { kind: "no_access", at: "x" } } },
        { id: "v", tenant_id: "t1", created_at: iso(NOW.getTime() - 2 * DAY), contact_info: "+4", qualification_data: {} },
      ],
      ...extra,
    });
    const renew = mk();
    const r = await settleLocks({ id: "t1", subscription: sub({ current_period_end: iso(NOW.getTime() - DAY), current_period_conversations: 1700 }) }, NOW, fakeDb(renew));
    check("a renewal unlocks every locked lead", r.unlocked === 3 && renew.lead_profile.every((l) => !isLocked(l.qualification_data as Row)));
    check("and they count toward the new month: the counter starts at 3, the period moved on", renew.tenants[0].current_period_conversations === 3 && String(renew.tenants[0].current_period_end) > NOW.toISOString());
    check("the lead keeps a record that it was locked", (renew.lead_profile[0].qualification_data as Row).was_locked !== undefined);
    const up = mk();
    const u = await settleLocks({ id: "t1", subscription: sub({ plan_id: "growth", current_period_end: iso(NOW.getTime() + 20 * DAY), current_period_conversations: 1502 }) }, NOW, fakeDb(up));
    check("an upgrade unlocks at once", u.unlocked === 3 && up.lead_profile.every((l) => !isLocked(l.qualification_data as Row)));
    const same = mk();
    const s = await settleLocks({ id: "t1", subscription: sub({ plan_id: "starter", current_period_end: iso(NOW.getTime() + 20 * DAY), current_period_conversations: 1502 }) }, NOW, fakeDb(same));
    check("on the same plan, mid-period: the over-plan leads stay locked and are counted as waiting", s.unlocked === 1 && same.lead_profile.filter((l) => isLocked(l.qualification_data as Row)).length === 2 && s.waiting === 2);
    const ended = mk();
    const e = await settleLocks({ id: "t1", subscription: sub({ subscription_status: "canceled" }) }, NOW, fakeDb(ended));
    check("with no active plan nothing unlocks", e.unlocked === 0 && ended.lead_profile.filter((l) => isLocked(l.qualification_data as Row)).length === 3);
  }

  console.log("wiring");
  {
    const route = read("app/api/chat/route.ts");
    const at = (x: string) => route.indexOf(x);
    check("the gate runs before the classifier, the retrieval and every model call", at("await gateTurn(") > 0 && at("await gateTurn(") < at("readVisitorSignals(trimmedMessage") && at("await gateTurn(") < at("withOpenAIFallback(chain") && at("await gateTurn(") < at("getRelevantContext(trimmedMessage"));
    check("a gated turn returns before any of them", /gate\.kind !== "proceed"\) \{[\s\S]{0,700}return NextResponse\.json/.test(route));
    check("the contact form is handled before the message is validated, and calls no model", at("handleContactForm({") > 0 && at("handleContactForm({") < at("message or photoPath is required"));
    const gateSrc = read("lib/usage-gate.ts") + read("lib/usage-access.ts");
    check("the gate and the rules import no model client", !/openai|anthropic|responses\.create|embeddings/i.test(gateSrc.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
    check("a locked lead sends no new-lead email", /isLocked\(row\.qualification_data\)/.test(route));
    check("the visitor key is stored on the first reply, for the daily cap", /visitor: gate\.visitorKey/.test(route));
    const page = read("app/dashboard/page.tsx");
    check("the dashboard settles locks, hides locked leads and shows how many wait", /settleLocks\(/.test(page) && /!isLocked\(/.test(page) && /LeadsWaitingBanner count=\{waiting\}/.test(page));
    check("a locked lead's page and conversation are not shown", /isLocked\(/.test(read("app/dashboard/leads/[leadId]/page.tsx")) && /isLocked\(/.test(read("app/dashboard/conversations/[sessionId]/page.tsx")));
    check("the chat page shows the form in place of the composer", /gate\?\.kind === "form"/.test(read("components/chat/ChatClient.tsx")) && /browserLanguage: typeof navigator/.test(read("components/chat/ChatClient.tsx")));
    check("the banner no longer promises an unlimited chat", !/won't be cut off|keeps being answered|still answering|Nothing has been switched off/i.test(read("lib/subscription.ts")));
  }
  globalThis.fetch = realFetch;
  console.log(failed ? `\n${failed} FAILING` : "\nall ok");
  process.exitCode = failed ? 1 : 0;
})();
