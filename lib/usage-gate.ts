// The effects around lib/usage-access.ts: read what the rules need, save what they decide.
// No model is called anywhere in this file.

import { createHash } from "node:crypto";
import { supabaseServer } from "./supabase-server";
import { fallbackLanguage, type FallbackLanguage } from "./safe-fallback";
import { latinLanguageOf } from "./lead-steps";
import { detectScript } from "./visitor-language";
import { hasValidPhone } from "./phone-number";
import { isTestTenant } from "./test-tenant";
import { resolveLanguageCode } from "./languages";
import type { ResolvedTenant } from "./resolve-tenant";
import type { TenantSubscriptionRow } from "./subscription";
import {
  FREE_DAILY_SPEND_CAP_USD,
  GATE_TEXTS,
  decideAccess,
  freeTierCap,
  gateLanguage,
  isLocked,
  lockOf,
  messageCapReached,
  planUnlocks,
  rollPeriod,
  type GateTexts,
  type LockedLead,
} from "./usage-access";

export type Gate =
  /** The full chat. `lockNew`: this conversation's lead is locked (it started over the plan). */
  | { kind: "proceed"; lockNew: boolean; visitorKey: string | null }
  /** No model call: the contact form. */
  | { kind: "form"; reason: string; language: FallbackLanguage; reply: string; texts: GateTexts }
  /** The conversation reached its message cap: no model call, the lead is kept. */
  | { kind: "cap"; language: FallbackLanguage; reply: string; texts: GateTexts; hasContact: boolean };

/** The database client; a fake in the tests. */
export type Db = typeof supabaseServer;

type Headers = { get(name: string): string | null };

/** A short hash of the visitor's address: enough to count their conversations, nothing to read back. Null when unknown. */
export function visitorKeyOf(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "";
  if (!forwarded) return null;
  return createHash("sha256").update(`naroxe|${forwarded}`).digest("hex").slice(0, 16);
}

/** The language of the fixed gate text: the visitor's words, then the browser, then the chat's language, then English. */
export function languageForGate(visitorMessages: string[], browserLanguage: string | undefined, headers: Headers, chatLanguage: string | null | undefined): FallbackLanguage {
  const text = visitorMessages.join(" ");
  // The script reader ignores messages under 8 characters ("ok" proves nothing), but a first message of
  // "مرحبا" or "你好" is all this visitor has said and its script is the best answer there is: repeated
  // until it is long enough to be read (a word of Latin letters stays undecided, as before).
  let padded = text.trim();
  while (padded.length > 0 && padded.length < 8) padded = `${padded} ${padded}`;
  const readable = padded ? [padded] : [];
  const latin = detectScript(readable) === "latin";
  const fromMessages = (latin ? latinLanguageOf(text) : null) ?? fallbackLanguage(readable, null);
  const header = (headers.get("accept-language") ?? "").split(",").map((p) => p.split(";")[0]);
  const chat = fallbackLanguage([], chatLanguage) ?? ((): FallbackLanguage | null => {
    const code = resolveLanguageCode(chatLanguage ?? "");
    return code && code in GATE_TEXTS ? (code as FallbackLanguage) : null;
  })();
  return gateLanguage({ fromMessages, browserLanguages: [browserLanguage ?? "", ...header].filter(Boolean), chatLanguage: chat });
}

// Free-tier totals are read once per new free conversation; a short memory keeps a burst from reading them each time.
let spendMemory: { at: number; usd: number } | null = null;
let spendWarnedOn = "";

/** Dollars spent today (UTC) by every free or trial tenant that is not a test tenant. */
export async function freeSpendTodayUsd(now: Date, db: Db = supabaseServer): Promise<number> {
  if (db === supabaseServer && spendMemory && now.getTime() - spendMemory.at < 30_000) return spendMemory.usd;
  const { data: tenants } = await db.from("tenants").select("id, settings").eq("subscription_status", "trialing");
  const ids = (tenants ?? []).filter((t) => !isTestTenant(t.settings as { is_test?: boolean })).map((t) => t.id as string);
  if (ids.length === 0) return 0;
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const { data } = await db.from("usage_events").select("cost_usd").in("tenant_id", ids).gte("created_at", since).limit(20000);
  const usd = (data ?? []).reduce((sum, r) => sum + Number((r as { cost_usd: number }).cost_usd ?? 0), 0);
  if (db === supabaseServer) spendMemory = { at: now.getTime(), usd };
  return usd;
}

/** Conversations this visitor started in the last 24 hours (counted on the first reply's meta). */
export async function visitorConversationsToday(visitorKey: string | null, now: Date, db: Db = supabaseServer): Promise<number> {
  if (!visitorKey) return 0;
  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const { count } = await db.from("conversations").select("id", { count: "exact", head: true }).eq("meta->>visitor", visitorKey).gte("created_at", since);
  return count ?? 0;
}

/**
 * The decision for this turn, before any model is called. Never throws: a failure to read the free-tier
 * totals lets the chat run (the plan rules, which need no read, still apply).
 */
export async function gateTurn(input: {
  tenant: ResolvedTenant;
  sessionId: string;
  visitorMessage: string;
  headers: Headers;
  browserLanguage?: string;
  now?: Date;
  /** Decide only: create nothing (the contact form checks that the form is what this visitor should see). */
  readOnly?: boolean;
  db?: Db;
}): Promise<Gate> {
  const db = input.db ?? supabaseServer;
  const now = input.now ?? new Date();
  const { tenant } = input;
  const isTest = isTestTenant(tenant.settings);
  if (isTest) return { kind: "proceed", lockNew: false, visitorKey: null };
  const visitorKey = visitorKeyOf(input.headers);

  const [{ data: rows }, { data: lead }] = await Promise.all([
    db.from("conversations").select("role, content").eq("tenant_id", tenant.id).eq("session_id", input.sessionId).order("created_at", { ascending: true }),
    db.from("lead_profile").select("id, contact_info, qualification_data").eq("tenant_id", tenant.id).eq("session_id", input.sessionId).maybeSingle(),
  ]);
  const history = rows ?? [];
  const isNew = history.length === 0;
  const lock = lockOf(lead?.qualification_data as Record<string, unknown> | null);
  const visitorMessages = history.filter((r) => r.role === "user").map((r) => r.content as string);

  let subscription = tenant.subscription;
  try {
    if (isNew) subscription = (await settleLocks({ id: tenant.id, subscription }, now, db)).subscription;
  } catch (error) {
    console.error("[usage] could not settle locked leads", { tenantId: tenant.id, error: String((error as Error)?.message ?? error).slice(0, 160) });
  }

  const language = () => languageForGate([...visitorMessages, input.visitorMessage].filter(Boolean), input.browserLanguage, input.headers, tenant.settings.chat_language);
  const form = (reason: string): Gate => {
    const l = language();
    console.warn("[usage] no model call: contact form", { tenantId: tenant.id, reason });
    return { kind: "form", reason, language: l, reply: GATE_TEXTS[l].form, texts: GATE_TEXTS[l] };
  };

  const access = decideAccess({ subscription, isTest, now, isNewConversation: isNew, sessionLocked: lock?.kind === "over_plan" });
  if (access.mode === "form") return form(access.reason);

  if (isNew && subscription.subscription_status === "trialing") {
    try {
      const [today, spend] = await Promise.all([visitorConversationsToday(visitorKey, now, db), freeSpendTodayUsd(now, db)]);
      const cap = freeTierCap({ isTest, status: subscription.subscription_status, isNewConversation: true, visitorConversationsToday: today, freeSpendTodayUsd: spend });
      if (cap === "daily_spend") {
        const day = now.toISOString().slice(0, 10);
        if (spendWarnedOn !== day) {
          spendWarnedOn = day;
          console.error("[usage] DAILY FREE SPEND CAP REACHED: new free conversations get the contact form until tomorrow (UTC)", { capUsd: FREE_DAILY_SPEND_CAP_USD, spentUsd: Number(spend.toFixed(4)) });
        }
        return form("daily free spend cap");
      }
      if (cap === "visitor_daily") return form("visitor daily conversation cap");
    } catch (error) {
      console.error("[usage] could not read the free-tier totals; the chat runs", { error: String((error as Error)?.message ?? error).slice(0, 160) });
    }
  }

  if (messageCapReached(visitorMessages.length, isTest)) {
    const l = language();
    const hasContact = Boolean(lead?.contact_info);
    console.warn("[usage] message cap reached: no model call", { tenantId: tenant.id, sessionId: input.sessionId, visitorMessages: visitorMessages.length });
    return { kind: "cap", language: l, reply: hasContact ? GATE_TEXTS[l].capWithContact : GATE_TEXTS[l].form, texts: GATE_TEXTS[l], hasContact };
  }

  const lockNew = isNew && access.mode === "locked";
  if (lockNew && !input.readOnly) await saveLockedLead({ tenantId: tenant.id, sessionId: input.sessionId, kind: "over_plan", now, db });
  return { kind: "proceed", lockNew, visitorKey };
}

/** Creates (or marks) this conversation's lead as locked. The flag lives in qualification_data, so extraction keeps it. */
export async function saveLockedLead(input: {
  tenantId: string;
  sessionId: string;
  /** Null: keep the lead visible (a conversation that reached its message cap) and only add the details. */
  kind: "over_plan" | "no_access" | null;
  now: Date;
  name?: string;
  contact?: string;
  firstMessage?: string;
  db?: Db;
}): Promise<void> {
  const db = input.db ?? supabaseServer;
  const { data: existing } = await db.from("lead_profile").select("id, qualification_data").eq("tenant_id", input.tenantId).eq("session_id", input.sessionId).maybeSingle();
  const qd: Record<string, unknown> = { ...((existing?.qualification_data as Record<string, unknown> | null) ?? {}), ...(input.kind ? { locked: { kind: input.kind, at: input.now.toISOString() } } : {}) };
  if (input.firstMessage) qd.first_message = input.firstMessage.slice(0, 500);
  const fields: Record<string, unknown> = { qualification_data: qd };
  if (input.name) fields.name = input.name;
  if (input.contact) fields.contact_info = input.contact;
  const { error } = existing
    ? await db.from("lead_profile").update(fields).eq("id", existing.id)
    : await db.from("lead_profile").insert({ tenant_id: input.tenantId, session_id: input.sessionId, ...fields });
  if (error) console.error("[usage] could not save the locked lead", { tenantId: input.tenantId, error: String(error.message).slice(0, 160) });
}

/** The contact form's answer: a name and a number that looks real, or the reason it does not. */
export function checkContactForm(value: unknown): { ok: true; name: string; phone: string } | { ok: false; field: "name" | "phone" } {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const name = typeof v.name === "string" ? v.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const phone = typeof v.phone === "string" ? v.phone.trim().slice(0, 40) : "";
  if (!name) return { ok: false, field: "name" };
  if (!hasValidPhone(phone)) return { ok: false, field: "phone" };
  return { ok: true, name, phone };
}

/**
 * Unlocks what may be unlocked now: after a renewal (all of them, counted into the new month) or an
 * upgrade / payment (as many as the plan has room for). Called when the owner opens the dashboard and
 * before a conversation starts. Returns the subscription as it stands afterwards.
 */
export async function settleLocks(tenant: { id: string; subscription: TenantSubscriptionRow }, now: Date, db: Db = supabaseServer): Promise<{ subscription: TenantSubscriptionRow; unlocked: number; waiting: number }> {
  const sub = tenant.subscription;
  const { data } = await db
    .from("lead_profile")
    .select("id, created_at, contact_info, qualification_data")
    .eq("tenant_id", tenant.id)
    .not("qualification_data->locked", "is", null);
  const locked = (data ?? []).filter((r) => isLocked(r.qualification_data as Record<string, unknown> | null));
  if (locked.length === 0) return { subscription: sub, unlocked: 0, waiting: 0 };

  const paid = sub.subscription_status === "active" || sub.subscription_status === "past_due";
  const periodEnd = sub.current_period_end ? new Date(sub.current_period_end) : null;
  const rolledOver = paid && periodEnd !== null && now.getTime() >= periodEnd.getTime();
  const accessOk = decideAccess({ subscription: { ...sub, current_period_conversations: 0 }, isTest: false, now, isNewConversation: true, sessionLocked: false }).mode !== "form";
  const { getPlan } = await import("./plans");
  const planLimit = getPlan(sub.plan_id)?.conversationLimit ?? null;
  const leads: LockedLead[] = locked.map((r) => ({ id: r.id as string, createdAt: String(r.created_at ?? ""), kind: lockOf(r.qualification_data as Record<string, unknown>)!.kind }));
  const plan = planUnlocks({ locked: leads, rolledOver, accessOk, planLimit, used: sub.current_period_conversations ?? 0 });

  let next = sub;
  if (rolledOver && periodEnd && plan.newPeriodUsed !== null) {
    const period = rollPeriod(periodEnd, now);
    const { data: moved } = await db
      .from("tenants")
      .update({ current_period_start: period.start.toISOString(), current_period_end: period.end.toISOString(), current_period_conversations: plan.newPeriodUsed })
      .eq("id", tenant.id)
      .eq("current_period_end", sub.current_period_end as string)
      .select("id");
    // Another request rolled it first: leave the leads for its pass.
    if (!moved || moved.length === 0) return { subscription: sub, unlocked: 0, waiting: locked.length };
    next = { ...sub, current_period_start: period.start.toISOString(), current_period_end: period.end.toISOString(), current_period_conversations: plan.newPeriodUsed };
  }
  const unlock = new Set(plan.unlockIds);
  for (const row of locked.filter((r) => unlock.has(r.id as string))) {
    const qd = { ...(row.qualification_data as Record<string, unknown>) };
    const was = lockOf(qd);
    delete qd.locked;
    qd.was_locked = { kind: was?.kind, at: was?.at, unlocked_at: now.toISOString() };
    await db.from("lead_profile").update({ qualification_data: qd }).eq("id", row.id);
  }
  const waiting = locked.filter((r) => !unlock.has(r.id as string) && Boolean(r.contact_info)).length;
  return { subscription: next, unlocked: plan.unlockIds.length, waiting };
}
