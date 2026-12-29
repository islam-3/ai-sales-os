// The new-lead email must always build, and a failure after the claim must give the claim back and say why.
// Regression for 2026-12-29 (prof-clinic, utm lead): claimed, no email. Free: nothing is sent.
import { STALE_SENDING_MS, buildLeadEmail, notifyNewLead, staleSending, type LeadForEmail } from "../lib/new-lead-email";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const ctx = { baseUrl: "https://x.test", businessName: "Biz" };
const base: LeadForEmail = { id: "l1", session_id: "s1", name: "Sam", contact_info: "+442071838750", qualification_score: 85, created_at: "2026-12-29T10:22:23Z", qualification_data: {} };
const lead = (qd: Record<string, unknown> | null, over: Partial<LeadForEmail> = {}): LeadForEmail => ({ ...base, qualification_data: qd, ...over });
const row = (text: string, label: string) => (text.match(new RegExp(`${label}\\W+([^\\n]*)`)) ?? [])[1]?.trim();

// The four cases asked for.
const full = buildLeadEmail(lead({ source: { utm_source: "facebook", utm_medium: "paid", utm_campaign: "free-consultation" }, main_concern: "Restore missing teeth", visitor_goal: "I want to eat and smile" }), ctx);
check("full source: Source line, and the rest of the email is intact", row(full.text, "Source") === "Facebook (paid), campaign: free-consultation" && row(full.text, "Goal") === "Restore missing teeth" && /Open lead/.test(full.text) && full.subject === "New lead: Sam (Biz)", full.text);
check("full source: the html has the same row and escapes", /Source: Facebook \(paid\), campaign: free-consultation/.test(full.html));
const refOnly = buildLeadEmail(lead({ source: { referrer_host: "google.com" } }), ctx);
check("only a referrer: 'Google'", row(refOnly.text, "Source") === "Google", refOnly.text);
const refOther = buildLeadEmail(lead({ source: { referrer_host: "blog.example.org" } }), ctx);
check("only another referrer: 'Referral: blog.example.org'", row(refOther.text, "Source") === "Referral: blog.example.org");
const direct = buildLeadEmail(lead({ main_concern: "x" }), ctx);
check("no source: Direct", row(direct.text, "Source") === "Direct", direct.text);
const emptySource = buildLeadEmail(lead({ source: {} }), ctx);
check("an empty source object: Direct", row(emptySource.text, "Source") === "Direct");
// An older lead: no source key, no created_at, fewer fields, null data.
const older = buildLeadEmail(lead({ main_concern: "Hair transplant", timeline: "May" }, { created_at: undefined }), ctx);
check("an older lead (no source, no created_at): builds, Direct", row(older.text, "Source") === "Direct" && row(older.text, "Timing") === "May");
const oldest = buildLeadEmail(lead(null, { created_at: null, qualification_score: null, name: null }), ctx);
check("null data, null date, null score, no name: builds", /Source\W+Direct/.test(oldest.text) && /Unknown/.test(oldest.text), oldest.text);
// Odd stored values must never stop the email.
for (const [label, source] of [["a string", "facebook"], ["an array", ["a"]], ["a number", 5], ["null", null], ["junk keys", { evil: "<script>", utm_source: 7 }], ["markup", { utm_campaign: "<img src=x onerror=1>" }], ["very long", { utm_campaign: "x".repeat(5000) }]] as const) {
  let built: ReturnType<typeof buildLeadEmail> | null = null;
  try { built = buildLeadEmail(lead({ source }), ctx); } catch (e) { check(`source stored as ${label}: builds`, false, String(e)); continue; }
  check(`source stored as ${label}: builds, no raw markup in the html`, !!built.text && !/<img src=x|<script>/.test(built.html));
}
check("a bad created_at does not stop it", (() => { try { return /Source/.test(buildLeadEmail(lead({ source: { utm_source: "facebook" } }, { created_at: "not a date" }), ctx).text); } catch { return false; } })());

// A part that throws costs that line, not the email.
const hostile = lead({ get source(): never { throw new Error("boom"); } } as unknown as Record<string, unknown>);
let hostileBuilt = "";
try { hostileBuilt = buildLeadEmail(hostile, ctx).text; } catch { /* checked below */ }
check("a throwing Source part gives 'not available' and the email still builds", /Source\W+not available/.test(hostileBuilt) && /Number\W+\+44/.test(hostileBuilt), hostileBuilt);

// The send path: claim, record, send; any failure after the claim gives it back and says why.
type State = { status: string; reason?: string };
function deps(over: Partial<Parameters<typeof notifyNewLead>[1]> = {}) {
  const log: string[] = []; const records: State[] = []; let released = 0; const sent: string[] = [];
  return { log, records, sent, get released() { return released; }, d: { claim: async () => true, release: async () => { released++; }, record: async (s: State) => { records.push(s); }, send: async (m: { subject: string }) => { sent.push(m.subject); }, log: (m: string) => { log.push(m); }, ...over } as Parameters<typeof notifyNewLead>[1] };
}
const input = (l: LeadForEmail) => ({ automated: false, settings: {}, lead: l, ownerEmail: "o@example.com", businessName: "Biz", env: { RESEND_API_KEY: "k", EMAIL_FROM: "f@example.com" } });
(async () => {
  const ok = deps();
  const r1 = await notifyNewLead(input(lead({ source: { utm_source: "facebook", utm_medium: "paid" } })), ok.d);
  check("sent: recorded sending then sent, nothing released", r1.outcome === "sent" && JSON.stringify(ok.records.map((s) => s.status)) === '["sending","sent"]' && ok.released === 0 && ok.sent.length === 1);
  const sendFails = deps({ send: async () => { throw new Error("Resend answered 403: domain not verified"); } });
  const r2 = await notifyNewLead(input(lead({})), sendFails.d);
  check("a failing send: released, recorded failed with the reason, logged", r2.outcome === "failed" && sendFails.released === 1 && sendFails.records.at(-1)?.status === "failed" && /403/.test(sendFails.records.at(-1)?.reason ?? "") && sendFails.log.length === 1, JSON.stringify([r2, sendFails.records]));
  // The old hole: something throws AFTER the claim and BEFORE the send (building the email). The claim was kept forever.
  const throwing = { ...base, get name(): string { throw new Error("cannot build"); }, qualification_data: {} } as unknown as LeadForEmail;
  const afterClaim = deps();
  const r3 = await notifyNewLead(input(throwing), afterClaim.d);
  check("a throw after the claim (while building) gives the claim back and records why", r3.outcome === "failed" && afterClaim.released === 1 && afterClaim.records.at(-1)?.status === "failed" && /cannot build/.test(r3.reason ?? ""), JSON.stringify([r3, afterClaim.records, afterClaim.released]));
  const notMine = deps({ claim: async () => false });
  const r4 = await notifyNewLead(input(lead({})), notMine.d);
  check("a claim that is not ours is not released (it belongs to the other turn) and nothing is sent", r4.outcome === "skipped" && notMine.released === 0 && notMine.sent.length === 0);
  const recordBroken = deps({ record: async () => { throw new Error("db down"); } });
  const r5 = await notifyNewLead(input(lead({})), recordBroken.d);
  check("a broken status write never stops the email", r5.outcome === "sent" && recordBroken.sent.length === 1);
  const none = await notifyNewLead({ ...input(lead({})), env: {} }, deps().d);
  check("skipped reasons are still returned (no key)", none.outcome === "skipped" && none.reason === "no RESEND_API_KEY");

  // A claim whose send never finished is retried once it is old enough.
  const now = Date.parse("2026-12-29T10:30:00Z");
  const claimedAt = "2026-12-29T10:24:29Z";
  check("stale: status 'sending' and an old claim", staleSending({ lead_email: { status: "sending" } }, claimedAt, now) && STALE_SENDING_MS === 120000);
  check("not stale: a claim from a moment ago (the send may still be running)", !staleSending({ lead_email: { status: "sending" } }, "2026-12-29T10:29:30Z", now));
  check("not stale: sent, failed, or no status (a lead from before this existed is never emailed twice)", !staleSending({ lead_email: { status: "sent" } }, claimedAt, now) && !staleSending({ lead_email: { status: "failed" } }, claimedAt, now) && !staleSending({}, claimedAt, now) && !staleSending(null, claimedAt, now) && !staleSending({ lead_email: "sending" }, claimedAt, now));
  check("not stale: unclaimed or an unreadable date", !staleSending({ lead_email: { status: "sending" } }, null, now) && !staleSending({ lead_email: { status: "sending" } }, "nope", now));

  // The route: logs a read error, retries a stale claim by compare-and-swap, records the status.
  const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
  check("route: a failed read of the lead is logged, not silent", /\[lead-email\] could not read the lead/.test(route));
  check("route: a stale claim is retried, swapping from that exact claim", /staleSending\(row\.qualification_data, row\.owner_notified_at\)/.test(route) && /query\.eq\("owner_notified_at", row\.owner_notified_at\)/.test(route));
  check("route: the status is written to the lead", /lead_email: \{ \.\.\.state, at:/.test(route) && /record: async \(state\)/.test(route));

  console.log(failed ? `\n${failed} FAILING` : "\nall ok");
  process.exitCode = failed ? 1 : 0;
})();
