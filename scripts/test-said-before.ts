// A statement already made is not made again. Fixture: Nana, test-clinic,
// 2026-12-18 12:55 (read from the conversations table), and the replays of
// docs/passive-visitor-*.md.
//
//   npx tsx scripts/test-said-before.ts
//
// FREE. Pure functions, stored receipts and source files; no model, no database.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ensureLeads, LEAD_STEP_SENTENCES, NEXT_STATED } from "../lib/lead-steps";
import { saidLines, sameStatement, withoutRepeatedStatements } from "../lib/said-before";
import { SAFE_FALLBACK } from "../lib/safe-fallback";
import { splitSentences } from "../lib/punctuation";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};
type T = { role: string; content: string };
const A = (content: string): T => ({ role: "assistant", content });
const V = (content: string): T => ({ role: "user", content });
const drop = (reply: string, history: T[]) => withoutRepeatedStatements(reply, history);

const NANA: T[] = [
 {
  "role": "assistant",
  "content": "Hi! We're TEST — Prof Clinic (automated runs) in Istanbul. How can we help you today?"
 },
 {
  "role": "user",
  "content": "Dental treatment"
 },
 {
  "role": "assistant",
  "content": "We offer dental implants, whitening and personalised smile makeovers in Istanbul. What would you like help with?"
 },
 {
  "role": "user",
  "content": "Implants"
 },
 {
  "role": "assistant",
  "content": "We use Implant Swiss dental implants to replace missing teeth. What’s your name?"
 },
 {
  "role": "user",
  "content": "Nana"
 },
 {
  "role": "assistant",
  "content": "Nice to meet you, Nana. We understand that replacing missing teeth can make a real difference to daily life.\n\nWhat's the main thing you're hoping to achieve, and how is the current situation affecting you?"
 },
 {
  "role": "user",
  "content": "I cant eat or smile i dont have any teeth"
 },
 {
  "role": "assistant",
  "content": "Having no teeth means you can’t eat or smile as you want to. That sounds really difficult.\n\nWe can use implants to support dentures, though we’d need to see your case before we can say what’s suitable for you. Could you share a photo of your mouth so we can start to understand your situation?"
 },
 {
  "role": "user",
  "content": "No"
 },
 {
  "role": "assistant",
  "content": "That’s absolutely okay. You don’t have to share a photo. We can explain how implant treatment generally works instead, if you’d like.\n\nYou can send the photo to us on WhatsApp: (+90) 542 150 2222\n\nWould you like me to explain how the process works?"
 },
 {
  "role": "user",
  "content": "Yes"
 },
 {
  "role": "assistant",
  "content": "We usually plan implant treatment over two visits: the first is around 5 days for implant placement and temporary dentures. After about 4 months of healing, the second visit is around 7 days for the crowns. We’d need to see your case before confirming what’s suitable for you.\n\nRoughly when would you like to come to Istanbul?"
 },
 {
  "role": "user",
  "content": "Within 3 months"
 },
 {
  "role": "assistant",
  "content": "Within three months gives us a timeframe to work with, Nana. We’d need to see your case before confirming whether implants are suitable.\n\nHow long have you been without teeth?"
 },
 {
  "role": "user",
  "content": "Manu years"
 },
 {
  "role": "assistant",
  "content": "That’s a long time to manage without teeth. After many years, jawbone density can reduce, and bone grafting may sometimes be needed for implants. What’s the best number to reach you on, in full international format with the country code, as we may contact you from abroad?"
 },
 {
  "role": "user",
  "content": "+14749572693"
 },
 {
  "role": "assistant",
  "content": "Thank you. At TEST — Prof Clinic (automated runs), our implant treatment generally takes two visits: about 5 days for implants and temporary dentures, then about 7 days for crowns after healing.\n\nHow long could you stay in Istanbul on each visit?"
 },
 {
  "role": "user",
  "content": "3 days"
 },
 {
  "role": "assistant",
  "content": "Nana, our packages include a five-star hotel and VIP transport from the airport and to appointments. Do you have any health conditions or take any medication we should know about?"
 },
 {
  "role": "user",
  "content": "No"
 },
 {
  "role": "assistant",
  "content": "Thank you. Our usual first implant visit is around 5 days, so we’d need to see your case before confirming what’s possible in 3 days. Our team will contact you on the number you gave."
 },
 {
  "role": "user",
  "content": "Ok"
 },
 {
  "role": "assistant",
  "content": "Thanks. We understand that being able to eat and smile again matters a lot to you."
 }
];

// ── Nana ────────────────────────────────────────────────────────────
console.log("Nana");
const CAVEAT = /need to see your case/i;
const at = (i: number) => drop(NANA[i].content, NANA.slice(0, i));
check("reply 8 (the first time): untouched", at(8).dropped.length === 0);
check("reply 12: the caveat again is dropped, the process (first time) and the timing question stay", CAVEAT.test(NANA[12].content) && !CAVEAT.test(at(12).reply) && /5 days/.test(at(12).reply) && /when would you like to come/i.test(at(12).reply), at(12).reply);
check("reply 14: the caveat a third time is dropped, the question stays", !CAVEAT.test(at(14).reply) && /How long have you been without teeth\?/.test(at(14).reply), at(14).reply);
check("reply 18: the two-visit process, explained a second time, is dropped; the stay question stays", !/two visits|5 days/.test(at(18).reply) && /How long could you stay/.test(at(18).reply), at(18).reply);
check("reply 18 keeps a thank-you, so it is not just a question", /^Thank you/.test(at(18).reply));
check("reply 22: the new fact (5 days against 3) stays, and so does the closing", /3 days/.test(at(22).reply) && NEXT_STATED.test(at(22).reply), at(22).reply);
let repeats = 0;
for (let i = 2; i < NANA.length; i += 2) if (CAVEAT.test(at(i).reply)) repeats++;
check("the caveat is left in at most 2 of the replies that carried it (4 before)", repeats <= 2, String(repeats));
check("every reply of the conversation still has words and a next step or question", NANA.every((m, i) => i % 2 === 1 || i < 2 || (at(i).reply.trim().length > 0 && (/[?？؟]/.test(at(i).reply) || NEXT_STATED.test(at(i).reply) || i === NANA.length - 1))));

// ── What is never dropped ───────────────────────────────────────────
console.log("Never dropped");
const earlier: T[] = [
  V("hi"), A("We usually plan implant treatment over two visits: about 5 days first, then about 7 days after 4 months of healing. May we have your name? What is the best number to reach you on, with the country code? A photo of your teeth would help us give you an accurate answer."),
  V("ok"),
];
const keep = (reply: string) => drop(reply, earlier).reply === reply;
check("a question stays (the repeated statement before it goes)", drop("We usually plan implant treatment over two visits: about 5 days first, then about 7 days after 4 months of healing. How long could you stay?", earlier).reply === "How long could you stay?");
check("a photo ask stays", keep("A photo of your teeth would help us give you an accurate answer, if you can share one."));
check("the number ask stays", keep("What is the best number to reach you on, in full international format with the country code?"));
check("a WhatsApp number stays", keep("You can send the photo to us on WhatsApp: (+90) 542 150 2222"));
check("a fixed sentence stays", keep(LEAD_STEP_SENTENCES.en.photo));
check("the safe fallback stays", keep(SAFE_FALLBACK) && drop(SAFE_FALLBACK, [V("x"), A(SAFE_FALLBACK), V("y")]).dropped.length === 0);
check("the closing next step stays", keep("Our team will contact you on the number you gave."));
check("a reply that is only a repeat is kept, never empty", drop("We usually plan implant treatment over two visits: about 5 days first, then about 7 days after 4 months of healing.", earlier).reply.length > 0);
check("different figures are a different fact", keep("We usually plan implant treatment over two visits: about 3 days first, then about 9 days after 6 months of healing."));
check("no earlier replies, nothing to repeat", drop("We offer implants, whitening and smile makeovers.", [V("hi")]).dropped.length === 0);

// ── Said again when asked ───────────────────────────────────────────
console.log("Said again when asked");
const caveat = "We would need to see your case before confirming what is suitable for you.";
const said: T[] = [V("hi"), A(`${caveat} Could you share a photo?`), V("no")];
check("the caveat again, to a visitor who says 'Yes': dropped", drop(`${caveat} Roughly when would you like to come?`, [...said, V("yes")]).dropped.length === 1);
check("asked about suitability: said again", drop(`${caveat} Roughly when would you like to come?`, [...said, V("Am I suitable for implants?")]).dropped.length === 0);
check("asked about price: said again", drop(`${caveat} Roughly when would you like to come?`, [...said, V("how much will it cost?")]).dropped.length === 0);
check("asked about the same thing (the case): said again", drop(`${caveat} Roughly when would you like to come?`, [...said, V("what do you need to see of my case?")]).dropped.length === 0);
for (const [lang, q] of [["ar", "هل أنا مناسب؟"], ["ru", "Мне это подходит?"], ["tr", "Bana uygun mu?"], ["es", "¿Es adecuado para mí?"], ["zh", "适合我吗？"], ["ja", "私に向いていますか？"]] as const) {
  check(`asked about suitability in ${lang}: said again`, drop(`${caveat} Roughly when would you like to come?`, [...said, V(q)]).dropped.length === 0);
}

// ── After a drop: the reply still leads ─────────────────────────────
console.log("After a drop");
const dropped = drop("We usually plan implant treatment over two visits: about 5 days first, then about 7 days after 4 months of healing.\n\nThanks for that.", earlier);
check("only the repeat went", dropped.dropped.length === 1 && dropped.reply === "Thanks for that.", dropped.reply);
const lead = ensureLeads(dropped.reply, { visitorMessages: ["ok"], chatLanguage: "en", previousReplies: [] });
check("the must-lead fallback then adds something to answer", lead.outcome === "appended" && /\?\s*$/.test(lead.reply), lead.reply);

// ── The 6 examples from the receipts ────────────────────────────────
console.log("Receipts");
type Rec = { file: string; conv: string; replies: { user: string; reply: string }[] };
const dir = join(__dirname, "../docs");
function conversation(file: string, match: RegExp): T[][] {
  const out: { user: string; reply: string }[] = [];
  let on = false, cur: { user: string; reply: string[] } | null = null;
  const flush = () => { if (cur) out.push({ user: cur.user, reply: cur.reply.join("\n").replace(/ _\(asks: [^)]*\)_\s*$/, "").trim() }); cur = null; };
  for (const l of readFileSync(join(dir, file), "utf8").split("\n")) {
    if (/^### /.test(l)) { flush(); on = match.test(l); continue; }
    if (!on) continue;
    const m = l.match(/^\d+\. \*\*(.*?)\*\*(?: _\(answering[^)]*\)_)?\s*$/);
    if (m) { flush(); cur = { user: m[1], reply: [] }; continue; }
    if (cur && /^ {3}\S|^\s*$/.test(l)) cur.reply.push(l.replace(/^ {3}/, ""));
  }
  flush();
  return [out.flatMap((r) => [V(r.user), A(r.reply)])];
}
function replay(file: string, match: RegExp, replyNo: number) {
  const [turns] = conversation(file, match);
  const i = (replyNo - 1) * 2 + 1;
  return { before: turns[i].content, ...drop(turns[i].content, turns.slice(0, i)) };
}
void ({} as Rec);
const examples: [string, string, RegExp, number, RegExp, RegExp][] = [
  ["English, 12-14 engaged, reply 10: the two visits again", "passive-visitor-2026-12-14.md", /engaged/, 10, /5-day first visit/, /How long would you be able to stay/],
  ["English, 12-15, reply 8: the process again, the next offer stays", "passive-visitor-2026-12-15.md", /the 2026-11-29/, 8, /two visits/, /warranty/],
  ["English, 12-15 engaged, reply 39: a whole explanation, not half of it", "passive-visitor-2026-12-15.md", /engaged/, 39, /second visit is about 7 days/, /Roughly when/],
  ["Chinese, 12-04, reply 11: the two visits again", "passive-visitor-2026-12-04.md", /Chinese/, 11, /第一次约5天/, /停留多少天/],
  ["Turkish, 12-04, reply 10: the two visits again", "passive-visitor-2026-12-04.md", /Turkish/, 10, /ilki 5 gün/, /ne kadar kalma/],
  ["Russian, 12-04, reply 12: the empathy line again, the next step stays", "passive-visitor-2026-12-04.md", /Russian/, 12, /планировать поездки/, /свяжется с вами/],
];
for (const [name, file, match, n, gone, stays] of examples) {
  const r = replay(file, match, n);
  check(`${name}`, r.dropped.length >= 1 && !gone.test(r.reply) && stays.test(r.reply), r.reply);
  const q = (t: string) => (t.match(/[?？؟]/g) ?? []).length;
  check("   every question and number kept", q(r.reply) === q(r.before) && (r.before.match(/\+?\d[\d() ]{6,}/g) ?? []).every((x) => r.reply.includes(x)));
}

// ── Over every receipt: nothing needed is lost ──────────────────────
let lost: string[] = [], droppedAll = 0;
for (const f of readdirSync(dir).filter((x) => /^passive-visitor.*\.md$/.test(x))) {
  const text = readFileSync(join(dir, f), "utf8").split("\n");
  const convs: string[] = [];
  text.forEach((l, i) => { if (/^### /.test(l)) convs.push(l); });
  for (const head of convs) {
    const [turns] = conversation(f, new RegExp(head.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    for (let i = 1; i < turns.length; i += 2) {
      const r = drop(turns[i].content, turns.slice(0, i));
      droppedAll += r.dropped.length;
      for (const d of r.dropped) if (/[?？؟]|\d{5,}|\+\d|whatsapp/i.test(d) || NEXT_STATED.test(d)) lost.push(d);
      if (!r.reply.trim()) lost.push("EMPTY: " + turns[i].content);
    }
  }
}
check(`over every receipt (${droppedAll} sentences dropped): no question, number or closing lost, nothing emptied`, lost.length === 0, lost.join(" | "));

// ── The state block and the route ───────────────────────────────────
console.log("State block and route");
const lines = saidLines(NANA.slice(0, 19)).join("\n");
check("the state block lists what was said", /Already said/.test(lines) && /need to see your case/.test(lines) && /5 days/.test(lines), lines);
check("at most 6 lines, none a question", lines.split("\n").filter((l) => l.startsWith("- ")).length <= 6 && !/\?/.test(lines));
check("nothing said, no lines", saidLines([V("hi"), A("Hello!")]).length === 0);
const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
const state = readFileSync(join(__dirname, "../lib/conversation-state.ts"), "utf8");
check("the state block carries it", /saidLines\(history\)/.test(state));
check("the check runs after the repeated-question check and before the team check", route.indexOf("withoutRepeatedStatements(repeats.reply") > route.indexOf("withoutRepeatedQuestion(") && route.indexOf("withoutRepeatedStatements(repeats.reply") < route.indexOf("withoutTeamMentions(statements.reply"));
check("a drop makes the reply lead (the must-lead fallback)", /statements\.dropped\.length > 0 && !statesNextStep\(beforeLeads\)/.test(route));
check("what was dropped is recorded on the turn", /repeatedStatementsDropped: statements\.dropped/.test(route));
void sameStatement; void splitSentences;

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
