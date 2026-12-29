// The new-lead email to the owner (lib/new-lead-email.ts). Free, offline: the
// database claim and the mail API are replaced by fakes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { degradedDatabaseTurn, degradedModelTurn } from "../lib/degraded-turn";
import { LATER_NOTE, buildLeadEmail, decideNotify, notifyNewLead, resendSender, type LeadForEmail, type NotifyDeps } from "../lib/new-lead-email";
import { isAutomatedRun } from "../lib/test-tenant";
import { newLeadEmailOn, parseNotificationSettings } from "../lib/notification-settings";
import { whatsappLink } from "../lib/phone-number";
import { parseTenantSettings } from "../lib/tenant-settings";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8").replace(/\r\n/g, "\n");

const ENV = { RESEND_API_KEY: "re_test", EMAIL_FROM: "Naroxe <onboarding@resend.dev>" };
const LEAD: LeadForEmail = {
  id: "l1", session_id: "s1", name: "Sara", contact_info: "+44 7911 123456", qualification_score: 72,
  qualification_data: { visitor_goal: "a brighter smile before my wedding", timeline: "in June", attachments: ["p1.jpg"] },
};

// A fake database + mail API: one lead row whose owner_notified_at is claimed once.
function world() {
  const sent: { to: string; from: string; subject: string }[] = [];
  let notified = false;
  let failSend = false;
  const deps: NotifyDeps = {
    claim: async () => (notified ? false : ((notified = true), true)),
    release: async () => { notified = false; },
    send: async (m) => { if (failSend) throw new Error("boom"); sent.push({ to: m.to, from: m.from, subject: m.subject }); },
  };
  return { sent, deps, isNotified: () => notified, failNext: () => { failSend = true; } };
}
const run = (w: ReturnType<typeof world>, over: Partial<Parameters<typeof notifyNewLead>[0]> = {}) =>
  notifyNewLead({ automated: false, settings: {}, lead: LEAD, ownerEmail: "owner@example.com", businessName: "Acme", env: ENV, ...over }, w.deps);

(async () => {
  console.log("one email per lead");
  {
    const w = world();
    const first = await run(w);
    const second = await run(w);
    const third = await run(w, { lead: { ...LEAD, contact_info: "+44 7911 999999" } }); // a later correction
    check("first capture sends", first.outcome === "sent" && w.sent.length === 1);
    check("second turn sends nothing", second.outcome === "skipped" && second.reason === "already notified");
    check("a corrected number does not resend", third.outcome === "skipped" && w.sent.length === 1);
    check("goes to the owner's account email by default", w.sent[0]?.to === "owner@example.com");
    check("sender is EMAIL_FROM exactly", w.sent[0]?.from === ENV.EMAIL_FROM);
    check("subject is New lead: <name> (<business>)", w.sent[0]?.subject === "New lead: Sara (Acme)");
  }
  {
    const w = world();
    const racing = await Promise.all([run(w), run(w), run(w)]);
    check("three turns racing send exactly one", w.sent.length === 1 && racing.filter((r) => r.outcome === "sent").length === 1);
  }
  {
    const w = world();
    const none = await run(w, { lead: { ...LEAD, contact_info: null } });
    check("no contact yet: nothing sent, nothing claimed", none.outcome === "skipped" && w.sent.length === 0 && !w.isNotified());
  }
  {
    const w = world();
    w.failNext();
    const failed1 = await run(w);
    check("a mail failure never throws and is reported", failed1.outcome === "failed" && w.sent.length === 0);
    check("a failed send gives the claim back, so the next turn can retry", !w.isNotified());
  }
  {
    const w = world();
    const throwing = await notifyNewLead(
      { automated: false, settings: {}, lead: LEAD, ownerEmail: "o@x.com", env: ENV },
      { ...w.deps, claim: async () => { throw new Error("db down"); } }
    );
    check("a database failure never throws", throwing.outcome === "failed");
  }

  console.log("no email for automated runs");
  {
    const w = world();
    const r = await run(w, { automated: true });
    check("automated: nothing sent, nothing claimed", r.outcome === "skipped" && r.reason === "automated run" && w.sent.length === 0 && !w.isNotified());
    check("a script on a test tenant is believed", isAutomatedRun(true, { is_test: true }) === true);
    check("a visitor of a real tenant cannot switch the owner's email off", isAutomatedRun(true, {}) === false && isAutomatedRun(true, null) === false);
    check("only a strict true counts", isAutomatedRun("true", { is_test: true }) === false && isAutomatedRun(1, { is_test: true }) === false);
    check("a manual chat on a test tenant sends", (await run(world(), { settings: { is_test: true } as never, automated: isAutomatedRun(undefined, { is_test: true }) })).outcome === "sent");
  }
  {
    const client = read("scripts/_chat-client.ts");
    check("the shared chat client marks every script conversation automated", /automated: true/.test(client));
    check("the live chat check marks itself automated", /automated: true/.test(read("scripts/check-chat-live.ts")));
    const route = read("app/api/chat/route.ts");
    check("the route believes the flag only through isAutomatedRun", /automated: isAutomatedRun\(automated, tenant\.settings\)/.test(route));
    check("an automated run never reads the owner's address and is claimed by nobody", /configured && !notify\.automated &&/.test(route));
    check("a skipped send says why in the log", /\[lead-email\] skipped/.test(route) && /result\.reason !== "already notified"/.test(route));
  }

  console.log("switch off sends nothing");
  {
    const w = world();
    const off = await run(w, { settings: { notifications: { new_lead_email: false } } });
    check("switch off: nothing sent, nothing claimed", off.outcome === "skipped" && off.reason === "switch off" && w.sent.length === 0 && !w.isNotified());
    check("switch off then on later still sends the first time", (await run(w)).outcome === "sent");
    check("default is on", newLeadEmailOn({}) === true && newLeadEmailOn(undefined) === true && newLeadEmailOn({ notifications: {} }) === true);
    check("only an explicit false turns it off", newLeadEmailOn({ notifications: { new_lead_email: false } }) === false);
  }

  console.log("address, configuration");
  {
    const w = world();
    await run(w, { settings: { notifications: { new_lead_email: true, email_to: "sales@example.com" } } });
    check("the owner's own address wins over the account email", w.sent[0]?.to === "sales@example.com");
    check("an invalid stored address is ignored", parseNotificationSettings({ email_to: "not an email" }) === undefined);
    check("settings survive a parse round trip", parseTenantSettings({ notifications: { new_lead_email: false, email_to: "a@b.co" } }).notifications?.email_to === "a@b.co");
    check("unrelated settings are kept next to them", parseTenantSettings({ ask_for_photo: true, notifications: { new_lead_email: false } }).ask_for_photo === true);
    for (const env of [{}, { RESEND_API_KEY: "k" }, { EMAIL_FROM: "x <a@b.co>" }]) {
      const ww = world();
      const r = await run(ww, { env });
      check(`missing key or sender (${Object.keys(env).join("+") || "neither"}): nothing sent or claimed`, r.outcome === "skipped" && ww.sent.length === 0 && !ww.isNotified());
    }
    const noAddr = world();
    check("no address anywhere: nothing sent", (await run(noAddr, { ownerEmail: null })).outcome === "skipped");
    check("the sender is read from EMAIL_FROM only", !/@resend\.dev|getnaroxe/.test(read("lib/new-lead-email.ts").replace(/\/\/.*$/gm, "")) && /EMAIL_FROM/.test(read("lib/new-lead-email.ts")));
  }

  console.log("skip reasons");
  {
    const reasonOf = (over: Parameters<typeof decideNotify>[0]) => { const d = decideNotify(over); return d.send ? "send" : d.reason; };
    const base = { automated: false, settings: {}, contact: "+1", ownerEmail: "o@x.com", env: ENV };
    check("no key says so", reasonOf({ ...base, env: { EMAIL_FROM: ENV.EMAIL_FROM } }) === "no RESEND_API_KEY");
    check("no sender says so", reasonOf({ ...base, env: { RESEND_API_KEY: "k" } }) === "no EMAIL_FROM sender");
    check("switch off says so", reasonOf({ ...base, settings: { notifications: { new_lead_email: false } } }) === "switch off");
    check("automated says so", reasonOf({ ...base, automated: true }) === "automated run");
    check("no address says so", reasonOf({ ...base, ownerEmail: null }) === "no address");
    check("nothing to skip: sends", reasonOf(base) === "send");
  }

  console.log("degraded turns");
  {
    const m = degradedModelTurn({ kind: "timeout", status: 504, retryable: true, detail: "x".repeat(500) }, { slug: "test-clinic", sessionId: "s1", message: "my secret words" });
    check("a model failure keeps kind, status, tenant slug, session", m.source === "model" && m.kind === "timeout" && m.status === 504 && m.slug === "test-clinic" && m.session_id === "s1");
    check("the detail is cut and the visitor's message is never stored", m.detail.length === 300 && !JSON.stringify(m).includes("secret"));
    const d = degradedDatabaseTurn({ message: "fetch failed" }, { slug: "test-clinic" });
    check("a database loss is recorded as such", d.source === "database" && d.kind === "database" && d.detail === "fetch failed" && d.session_id === null);
    check("junk slug and session are dropped", degradedModelTurn({ kind: "unknown", status: undefined, retryable: false, detail: "" }, { slug: 5, sessionId: {} }).slug === null);
    const route = read("app/api/chat/route.ts");
    check("both fallback paths record the turn after the reply, never awaited", (route.match(/keepAlive\(recordDegradedTurn\(/g) ?? []).length === 2);
    check("recording never throws", /async function recordDegradedTurn[\s\S]*?catch \(error\)/.test(route));
    const sql = read("supabase/migrations/20261226000000_degraded_turns.sql");
    check("the table is created, service-role only", /create table if not exists public\.degraded_turns/.test(sql) && /enable row level security/.test(sql) && !/create policy/.test(sql));
  }

  console.log("content");
  {
    const mail = buildLeadEmail(LEAD, { baseUrl: "https://app.example.com/", businessName: "Acme" });
    const all = mail.html + mail.text;
    check("name, number, goal, timing, photo, score all present", ["Sara", "+44 7911 123456", "a brighter smile before my wedding", "in June", "72"].every((x) => all.includes(x)) && /Photo sent: yes/.test(mail.text) && /Photo sent<\/td><td[^>]*>yes/.test(mail.html));
    check("WhatsApp is a plain link to wa.me with the digits", mail.html.includes('href="https://wa.me/447911123456"') && /WhatsApp: https:\/\/wa\.me\/447911123456/.test(mail.text) && />WhatsApp<\/a>/.test(mail.html));
    check("Open lead is a plain link to the lead's own page, not the conversation", mail.html.includes('href="https://app.example.com/dashboard/leads/l1"') && /Open lead: https:\/\/app\.example\.com\/dashboard\/leads\/l1/.test(mail.text) && !/conversations/.test(mail.html + mail.text));
    const noPhoto = buildLeadEmail({ ...LEAD, qualification_data: {} }, { baseUrl: "https://x.co" });
    check('no photo yet says "not yet", never "no"', /Photo sent<\/td><td[^>]*>not yet/.test(noPhoto.html) && /Photo sent: not yet/.test(noPhoto.text) && !/Photo sent: no\b/.test(noPhoto.text));
    check("one short line says more may arrive, in the html and the text", mail.html.includes(LATER_NOTE) && mail.text.includes(LATER_NOTE) && LATER_NOTE === "More details may arrive after this email; open the lead for the latest.");
    const bad = buildLeadEmail({ ...LEAD, contact_info: "+1222222222222222222", qualification_score: 80 }, { baseUrl: "https://x.co" });
    check("an invalid number is flagged, has no WhatsApp button, and the score is capped", /looks invalid/.test(bad.html) && !/wa\.me/.test(bad.html) && /Score: 40\b/.test(bad.text));
    const evil = buildLeadEmail({ ...LEAD, name: "<script>alert(1)</script>" }, { baseUrl: "https://x.co" });
    check("visitor text is escaped", !evil.html.includes("<script>") && evil.html.includes("&lt;script&gt;"));
    check("no industry words in the template", !/dental|dentist|clinic|patient|implant|medical|treatment|smile|realty|property/i.test(read("lib/new-lead-email.ts").replace(/\/\/.*$/gm, "")));
    check("a lead without a conversation still opens its own page", buildLeadEmail({ ...LEAD, session_id: null }, { baseUrl: "https://x.co" }).html.includes("/dashboard/leads/l1"));
    check("the email is still sent at once, not held for a photo", !/setTimeout|sleep|delay/.test(read("lib/new-lead-email.ts").replace(/\/\/.*$/gm, "")));
  }

  console.log("inbox placement (Primary, not Promotions)");
  {
    const mail = buildLeadEmail({ ...LEAD, qualification_data: { ...LEAD.qualification_data, source: { utm_source: "facebook", utm_medium: "paid", utm_campaign: "free-consultation" } } }, { baseUrl: "https://app.example.com", businessName: "Acme" });
    check("a plain-text part exists and carries the same content", mail.text.length > 40 && ["Sara", "+44 7911 123456", "Open lead:", "WhatsApp:", "Source: Facebook (paid), campaign: free-consultation"].every((x) => mail.text.includes(x)));
    check("no promotional words in the subject or the first lines", !/free|offer|discount|sale|deal|win|click|buy|now|limited|promo|%|!/i.test(mail.subject + " " + mail.text.split("\n").slice(0, 2).join(" ")), mail.subject);
    check("the html is the designed look: two coloured buttons, a table, the banner line, no images", /background:#16a34a/.test(mail.html) && /background:#111827/.test(mail.html) && /<table/.test(mail.html) && /text-transform:uppercase/.test(mail.html) && !/<img/i.test(mail.html));
    check("the lines come in the designed order", ["Name","Number","Goal","Situation","Source","Timing","Photo sent","Score"].map((k) => mail.html.indexOf(`>${k}</td>`)).every((v, i, a) => v > -1 && (i === 0 || v > a[i - 1])));
    check("the buttons are labelled WhatsApp and Open lead, WhatsApp first", mail.html.indexOf(">WhatsApp</a>") > -1 && mail.html.indexOf(">WhatsApp</a>") < mail.html.indexOf(">Open lead</a>"));
    check("the footer says how to turn the emails off", /You can turn these emails off under Profile → Notifications/.test(mail.html));
    const src = read("lib/new-lead-email.ts");
    const send = src.slice(src.indexOf("export function resendSender"));
    check("the send sets no tracking, no List-Unsubscribe, no marketing headers", !/List-Unsubscribe|track|tags|headers\s*:\s*\{[^}]*(Precedence|X-)/i.test(send.replace(/\/\/.*$/gm, "").replace(/Authorization|Content-Type/g, "")));
    check("Profile > Notifications tells the owner to add the sender to contacts", /add leads@getnaroxe\.com to your contacts/.test(read("components/dashboard/profile/NotificationsForm.tsx")));
  }

  console.log("Resend call");
  {
    let seen: { url: string; init: RequestInit } | null = null;
    const ok = resendSender("re_secret", (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response("{}", { status: 200 }); }) as never);
    await ok({ to: "o@x.com", from: "Naroxe <a@b.co>", subject: "s", html: "<p>h</p>", text: "t" });
    check("posts to the Resend API with a bearer key", seen !== null && (seen as { url: string }).url === "https://api.resend.com/emails" && /Bearer re_secret/.test(JSON.stringify((seen as { init: RequestInit }).init.headers)));
    const bad = resendSender("k", (async () => new Response("denied", { status: 403 })) as never);
    let threw = false;
    try { await bad({ to: "o@x.com", from: "f", subject: "s", html: "h", text: "t" }); } catch (e) { threw = /403/.test(String(e)) && !/\bk\b.*denied.*k/.test(String(e)); }
    check("a refusal throws (so the claim is released)", threw);
  }

  console.log("lead card WhatsApp");
  {
    check("valid international number: wa.me link", whatsappLink("+90 542 150 2222") === "https://wa.me/905421502222");
    check("00 prefix is read as +", whatsappLink("0044 7911 123456") === "https://wa.me/447911123456");
    check("no number: no button", whatsappLink(null) === null && whatsappLink("") === null && whatsappLink("name@example.com") === null);
    check("no country code: no button", whatsappLink("0532 123 4567") === null);
    check("invalid-looking number: no button", whatsappLink("+1222222222222222222") === null);
    const card = read("components/dashboard/LeadCard.tsx");
    check("the card shows a green WhatsApp button only through whatsappLink", /whatsappLink\(lead\.contact_info\) &&/.test(card) && /bg-green-600/.test(card));
  }

  console.log("wiring");
  {
    const route = read("app/api/chat/route.ts");
    check("sent from the extraction that already runs after the reply, inside its try/catch", /notifyOwnerOfNewLead\(sessionId, tenantId, notify\)\.catch\([\s\S]{0,260}"notifyOwnerOfNewLead"\s*\);\s*\} catch/.test(route));
    check("the claim is an update where owner_notified_at is null (or still the exact stale claim)", /update\(\{ owner_notified_at: new Date\(\)\.toISOString\(\) \}\)/.test(route) && /query\.is\("owner_notified_at", null\)/.test(route) && /query\.eq\("owner_notified_at", row\.owner_notified_at\)/.test(route));
    check("the migration adds the column", /add column if not exists owner_notified_at timestamptz/.test(read("supabase/migrations/20261224000000_lead_owner_notified.sql")));
    const leadPage = read("app/dashboard/leads/[leadId]/page.tsx");
    check("the lead page shows the card open, scoped to the owner's tenant", /<LeadCard lead=\{lead\} expanded/.test(leadPage) && /\.eq\("tenant_id", tenantId\)/.test(leadPage));
    check("a lead of another account gets a clear message, not an empty page", /This lead is not available in your account/.test(leadPage));
    check("the card links on to the conversation", /View conversation/.test(read("components/dashboard/LeadCard.tsx")));
    const profile = read("app/dashboard/profile/page.tsx");
    check("the Profile page shows the Notifications card", /<NotificationsForm/.test(profile));
  }

  console.log(failed === 0 ? "\nall ok" : `\n${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
})();
