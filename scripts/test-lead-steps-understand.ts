// The understand question counts once the visitor has answered it, so it is
// not asked twice. Fixture: prof-clinic, 2026-12-18 10:22, visitor "sam".
//
//   npx tsx scripts/test-lead-steps-understand.ts
//
// FREE. Pure functions and source files; no model, no database.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ASKS, collectedItems, ensureLeads, ensureLeadStep, reasked, withoutReaskedItems, type LeadKnown } from "../lib/lead-steps";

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
const known = { name: null, contact: null, photoSent: false } as unknown as LeadKnown;

const sam: T[] = [
  V("hi"),
  A("Hello! How can we help?"),
  V("I want implants"),
  A("Welcome! What has it been like for you without them?"),
  V("very hard"),
  A("I'm sorry to hear that. What's your name?"),
  V("sam"),
];
const second = "Thank you, Sam. Would you like to tell us a little about your situation?";

check("the first question is recognised as the understand question", ASKS.understand.test("What has it been like for you without them?"));
check("the second wording is recognised too", ASKS.understand.test(second));
const collected = collectedItems(sam, known);
check("after 'very hard', understand is collected", collected.includes("understand"), collected.join(","));
check("and so is the name", collected.includes("name"));
check("the second question is flagged as a re-ask", reasked(second, collected).includes("understand"));
const dropped = withoutReaskedItems(`${second} What month would suit you?`, collected);
check("it is dropped, the timing question stays", !/situation/.test(dropped) && /month/.test(dropped), dropped);
check("a reply that is only the re-ask is never emptied", withoutReaskedItems(second, collected).trim().length > 0);

const asked: T[] = [V("hi"), A("What are you hoping to change?"), V("what does it cost?")];
check("answered with a question: not collected", !collectedItems(asked, known).includes("understand"));
check("asked only once and unanswered: not collected", !collectedItems([V("hi"), A("What are you hoping to change?")], known).includes("understand"));

for (const [lang, q] of [
  ["ar", "هل تود أن تخبرنا عن حالتك؟"],
  ["ru", "Расскажите нам о вашей ситуации."],
  ["es", "¿Quieres contarnos tu situación?"],
  ["zh", "您愿意告诉我们您的情况吗？"],
  ["ja", "ご状況について教えていただけますか？"],
] as const) check(`understand wording recognised in ${lang}`, ASKS.understand.test(q));

// The chain still ends on something to answer.
const lead = ensureLeads(dropped, { visitorMessages: ["sam"], chatLanguage: "en", previousReplies: [] });
check("the chain still ends on a question", /\?\s*$/.test(lead.reply.trim()), lead.reply);
void ensureLeadStep;

const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
check("the route drops re-asked items, not only timing", /withoutReaskedItems\(singleQuestion, collected\)/.test(route));

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
