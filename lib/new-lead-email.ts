// The email to the business owner when a new lead leaves a contact number.
//
//   - one email per lead: the first time a contact is captured, recorded in
//     lead_profile.owner_notified_at, claimed atomically before sending, so
//     a later correction or a second turn never sends again;
//   - after the reply, fire-and-forget: it runs inside the lead extraction
//     that already runs after the response, and every failure is caught;
//   - never for an automated run (the smoke test, the persona suite, the
//     measure scripts, the health check): see isAutomatedRun;
//   - the owner's switch (default on) and address (default: the account
//     email) are in tenants.settings.notifications;
//   - the sender comes only from EMAIL_FROM, the key from RESEND_API_KEY:
//     if either is missing, nothing is sent and nothing is recorded.
//
// No model call. The template names no industry. The effects (database,
// mail API) are passed in, so the rules are tested without either.

import { describeSourceForEmail, sourceOfLead } from "./lead-source";
import { goalAndSituation, NOT_STATED } from "./lead-goal";
import { numberLooksInvalid, whatsappLink } from "./phone-number";
import { newLeadEmailOn, type NotificationSettings } from "./notification-settings";

export type LeadForEmail = {
  id: string;
  session_id: string | null;
  name: string | null;
  contact_info: string | null;
  qualification_score: number | null;
  qualification_data: Record<string, unknown> | null;
  /** When the lead was created: the month shown in the Source line. */
  created_at?: string | null;
};

/** The score as the lead card shows it: capped while the number looks invalid. */
const UNREACHABLE_SCORE_CAP = 40;

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The email goes out the moment the number is captured, before a photo or the rest may arrive. */
export const LATER_NOTE = "More details may arrive after this email; open the lead for the latest.";

/**
 * Runs one part of the email and falls back when it throws. A line that cannot
 * be built (an odd stored value) must cost the email that line, never the email.
 */
function safely<T>(part: string, fallback: T, fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    console.error("[lead-email] could not build a part of the email", { part, error: String((error as Error)?.message ?? error).slice(0, 160) });
    return fallback;
  }
}

/** The last line of every lead email. */
export const FOOTER_NOTE = "You get this because new-lead emails are on for your business; turn them off under Profile > Notifications.";

export type LeadEmail = { subject: string; html: string; text: string };

/** The email for one lead. Plain, short, English. */
export function buildLeadEmail(lead: LeadForEmail, ctx: { baseUrl: string; businessName?: string | null }): LeadEmail {
  const data = lead.qualification_data ?? {};
  const name = lead.name?.trim() || "Unknown";
  const number = lead.contact_info?.trim() || "";
  const invalid = numberLooksInvalid(number);
  const { goal, situation } = safely("goal", { goal: null, situation: null }, () => goalAndSituation(data, { name: lead.name, contact: lead.contact_info }));
  const timing = text(data.timeline);
  const attachments = data.attachments;
  const photo = Array.isArray(attachments) && attachments.length > 0;
  const modelScore = lead.qualification_score;
  const score = modelScore !== null && modelScore > UNREACHABLE_SCORE_CAP && invalid ? UNREACHABLE_SCORE_CAP : modelScore;
  const whatsapp = whatsappLink(number);
  // The lead's own page (the card, the photos, the link to the conversation).
  const open = `${ctx.baseUrl.replace(/\/+$/, "")}/dashboard/leads/${encodeURIComponent(lead.id)}`;

  const rows: [string, string][] = [
    ["Name", name],
    ["Number", number ? `${number}${invalid ? " (looks invalid, check it with the visitor)" : ""}` : "none"],
    ["Goal", goal ?? NOT_STATED],
    ["Situation", situation ?? NOT_STATED],
    ["Source", safely("source", "not available", () => describeSourceForEmail(sourceOfLead(data)))],
    ["Timing", timing || "not stated"],
    ["Photo sent", photo ? "yes" : "not yet"],
    ["Score", score === null ? "none" : String(score)],
  ];

  // The designed look (buttons, table, colours), restored at the owner's request on 2026-12-29 after
  // the plain version reached the Gmail inbox. If lead emails land in Promotions again, the buttons
  // are the likely trigger. The text part and the wording below are the plainer ones.
  const lines: string[] = [`A visitor left a phone number in your chat${ctx.businessName ? ` (${ctx.businessName})` : ""}.`];
  const details = rows.map(([k, v]) => `${k}: ${v}`);
  const links: [string, string][] = [["Open lead", open]];
  if (whatsapp) links.push(["WhatsApp", whatsapp]);
  const button = (href: string, label: string, color: string) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border-radius:8px;background:${color};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px">${escapeHtml(label)}</a>`;
  const html = [
    `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111827">`,
    `<p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7280">New lead${ctx.businessName ? ` · ${escapeHtml(ctx.businessName)}` : ""}</p>`,
    `<h1 style="margin:0 0 16px;font-size:22px">${escapeHtml(name)}</h1>`,
    `<table style="border-collapse:collapse;width:100%;font-size:14px">`,
    ...rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:6px 0">${escapeHtml(v)}</td></tr>`),
    `</table>`,
    `<p style="margin:20px 0 0">`,
    whatsapp ? button(whatsapp, "WhatsApp", "#16a34a") : "",
    button(open, "Open lead", "#111827"),
    `</p>`,
    `<p style="margin:16px 0 0;font-size:13px;color:#6b7280">${escapeHtml(LATER_NOTE)}</p>`,
    `<p style="margin:24px 0 0;font-size:12px;color:#9ca3af">Naroxe. You can turn these emails off under Profile → Notifications.</p>`,
    `</div>`,
  ].join("");
  const plain = [
    lines[0],
    "",
    ...details,
    "",
    ...links.map(([label, href]) => `${label}: ${href}`),
    "",
    LATER_NOTE,
    "",
    FOOTER_NOTE,
  ].join("\n");
  return { subject: ctx.businessName ? `New lead: ${name} (${ctx.businessName})` : `New lead: ${name}`, html, text: plain };
}

export type NotifyDecision = { send: true; to: string } | { send: false; reason: string };

/** Whether to email, and to whom. Pure; the owner's account email is passed in. */
export function decideNotify(input: {
  automated: boolean;
  settings: { notifications?: NotificationSettings } | null | undefined;
  contact: string | null | undefined;
  ownerEmail: string | null | undefined;
  env: { RESEND_API_KEY?: string; EMAIL_FROM?: string };
}): NotifyDecision {
  if (input.automated) return { send: false, reason: "automated run" };
  if (!newLeadEmailOn(input.settings)) return { send: false, reason: "switch off" };
  if (!input.contact?.trim()) return { send: false, reason: "no contact yet" };
  if (!input.env.RESEND_API_KEY) return { send: false, reason: "no RESEND_API_KEY" };
  if (!input.env.EMAIL_FROM) return { send: false, reason: "no EMAIL_FROM sender" };
  const to = input.settings?.notifications?.email_to || input.ownerEmail || "";
  if (!to) return { send: false, reason: "no address" };
  return { send: true, to };
}

/** Where the "Open lead" link points: APP_URL, else the production alias Vercel provides, else the known one. */
export function appBaseUrl(env: { APP_URL?: string; VERCEL_PROJECT_PRODUCTION_URL?: string }): string {
  if (env.APP_URL) return env.APP_URL;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "https://ai-sales-os-drab.vercel.app";
}

/** A claim older than this with the status still "sending" means the instance stopped before the send finished. */
export const STALE_SENDING_MS = 120_000;

/** The email status stored on the lead (qualification_data.lead_email), or undefined for a lead from before it existed. */
export function leadEmailStatus(data: Record<string, unknown> | null | undefined): { status?: string; reason?: string; at?: string } | undefined {
  const v = data?.lead_email;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as { status?: string; reason?: string; at?: string }) : undefined;
}

/**
 * A lead claimed for its email whose send never finished: the status is still "sending"
 * and the claim is old. Only a status written by this code counts, so a lead from before it
 * existed (claimed, no status) is never emailed a second time.
 */
export function staleSending(data: Record<string, unknown> | null | undefined, claimedAt: string | null | undefined, now: number = Date.now()): boolean {
  if (leadEmailStatus(data)?.status !== "sending" || !claimedAt) return false;
  const at = Date.parse(claimedAt);
  return Number.isFinite(at) && now - at > STALE_SENDING_MS;
}

export type NotifyDeps = {
  /** Claims the lead for notification: true only for the first caller (an atomic update where owner_notified_at is null). */
  claim: () => Promise<boolean>;
  /** Gives the claim back after a failed send, so a later turn can try again. */
  release: () => Promise<void>;
  /** Writes what happened on the lead, so "why no email?" is one database read. Best effort. */
  record?: (state: { status: "sending" | "sent" | "failed"; reason?: string }) => Promise<void>;
  /** Sends one email; resolves when the provider accepted it, rejects otherwise. */
  send: (mail: LeadEmail & { to: string; from: string }) => Promise<void>;
  log?: (message: string, detail?: unknown) => void;
};

export type NotifyOutcome = "sent" | "skipped" | "failed";

/**
 * The whole decision and the send, for one lead after a turn. Never throws:
 * a mail failure must never break the chat.
 */
export async function notifyNewLead(
  input: {
    automated: boolean;
    settings: { notifications?: NotificationSettings } | null | undefined;
    lead: LeadForEmail;
    ownerEmail: string | null | undefined;
    businessName?: string | null;
    env: { RESEND_API_KEY?: string; EMAIL_FROM?: string; APP_URL?: string; VERCEL_PROJECT_PRODUCTION_URL?: string };
  },
  deps: NotifyDeps
): Promise<{ outcome: NotifyOutcome; reason?: string }> {
  const log = deps.log ?? (() => {});
  const record = (state: { status: "sending" | "sent" | "failed"; reason?: string }) => (deps.record ? deps.record(state).catch(() => {}) : Promise.resolve());
  // True from the moment the claim is ours. Every way out after that either sent the
  // email or gave the claim back: a lead left claimed with nothing sent never gets
  // another try (the outer catch used to leave it so).
  let claimed = false;
  try {
    const decision = decideNotify({ automated: input.automated, settings: input.settings, contact: input.lead.contact_info, ownerEmail: input.ownerEmail, env: input.env });
    if (!decision.send) return { outcome: "skipped", reason: decision.reason };
    // One email per lead: the first caller to claim it sends; the column is
    // set before the send, so a second turn running at the same time cannot.
    if (!(await deps.claim())) return { outcome: "skipped", reason: "already notified" };
    claimed = true;
    await record({ status: "sending" });
    const mail = buildLeadEmail(input.lead, { baseUrl: appBaseUrl(input.env), businessName: input.businessName });
    await deps.send({ ...mail, to: decision.to, from: input.env.EMAIL_FROM as string });
    claimed = false;
    await record({ status: "sent" });
    return { outcome: "sent" };
  } catch (error) {
    const reason = String((error as Error)?.message ?? error).slice(0, 200);
    log("[lead-email] failed", error);
    if (claimed) await deps.release().catch(() => {});
    await record({ status: "failed", reason });
    return { outcome: "failed", reason };
  }
}

/** Resend's send API as a NotifyDeps.send. The key is the caller's; nothing is logged but the status. */
export function resendSender(apiKey: string, fetchImpl: typeof fetch = fetch): NotifyDeps["send"] {
  return async (mail) => {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: mail.from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
  };
}
