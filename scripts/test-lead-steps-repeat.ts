// A question the assistant already asked, and the visitor already replied
// to, is dropped from the reply; the reply still ends on a next step.
//
//   npx tsx scripts/test-lead-steps-repeat.ts
//
// FREE. Pure functions and source files; no model, no database.
// The fixture is the "Soso" conversation, the engaged run of 2026-12-15
// (docs/passive-visitor-2026-12-15.md): reply 8 asked "How many days would
// you be able to stay in Istanbul on each visit?", the visitor said "ok",
// and reply 10 asked "How many days could you stay in Istanbul on each
// visit?" again.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureLeads, ensureLeadStep, mustLead, requiredLeadItems, withoutRepeatedQuestion, type LeadStep } from "../lib/lead-steps";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};

type T = { role: string; content: string };
const A = (content: string): T => ({ role: "assistant", content });
const V = (content: string): T => ({ role: "user", content });
const drop = (reply: string, history: T[], step: LeadStep = null) => withoutRepeatedQuestion(reply, history, step);

// ── The Soso conversation, turns 1-9, as stored ─────────────────────
const soso: T[] = [
  V("Dental treatment"),
  A("At TEST — Prof Clinic (automated runs), our dental team combines advanced technology with gentle care. What would you like help with?"),
  V("implants"),
  A("We use Implant Swiss dental implants to replace missing teeth. What’s your name?"),
  V("Soso"),
  A("Thank you, Soso. Implants can support a crown, bridge, or denture to replace missing teeth. What's the main thing you're hoping to achieve, and how is the current situation affecting you?"),
  V("i want to get back my ability to eat and smile confidently"),
  A("You want to be able to eat comfortably again and smile with confidence. Are you missing several teeth or all of your teeth?"),
  V("yes"),
  A("We understand how important it is to feel comfortable eating and smiling again. Roughly when would you like to come to Istanbul for treatment?"),
  V("next month"),
  A("Next month is helpful to know, Soso. Our implant treatment usually involves two visits: five days for implant placement and temporary dentures, followed by a four-month healing period, then seven days for the crowns. Would you like to know more about what happens during the first visit?"),
  V("all"),
  A("Thank you for clarifying. What’s the best number to reach you on, in full international format with the country code? Our team may contact you from abroad."),
  V("+44 7911 123456"),
];
const ASK1 = "Thank you. How many days would you be able to stay in Istanbul on each visit?";
const REPLY10 = "That’s fine, Soso. You can share it later on WhatsApp. Implant treatment usually needs two visits, so the time you can stay matters for planning. How many days could you stay in Istanbul on each visit?";
const sosoTo10: T[] = [...soso, A(ASK1), V("ok"), A("A photo or X-ray of your teeth and gums would help our team give you a more accurate answer about your implant options. Could you share one?"), V("I'll send it on WhatsApp later")];

console.log("Soso replay");
check("reply 8, the first ask, is kept", drop(ASK1, soso).dropped.length === 0 && drop(ASK1, soso).reply === ASK1);
const r10 = drop(REPLY10, sosoTo10);
check("reply 10: the days question is dropped", r10.dropped.length === 1 && /How many days could you stay/.test(r10.dropped[0]) && !/days/i.test(r10.reply), JSON.stringify(r10));
check("reply 10: what else it said is kept", r10.reply.startsWith("That’s fine, Soso.") && /matters for planning\.$/.test(r10.reply), r10.reply);

// After the drop the reply must still end on a next step (route order: drop, ensureLeadStep, ensureLeads).
const required = requiredLeadItems(new Set(["dates", "photos"]));
void required;
const served = (history: T[], reply: string) => {
  const { reply: dropped } = drop(reply, history);
  const led = ensureLeadStep(dropped, null, { visitorMessages: history.filter((t) => t.role === "user").map((t) => t.content) });
  const leads = mustLead({ step: null, history, hesitationRepeated: false, impatient: false, priceStepDue: false });
  return leads ? ensureLeads(led.reply, { visitorMessages: history.filter((t) => t.role === "user").map((t) => t.content), previousReplies: history.filter((t) => t.role === "assistant").map((t) => t.content) }).reply : led.reply;
};
const final10 = served(sosoTo10, REPLY10);
check("reply 10: this turn must lead", mustLead({ step: null, history: sosoTo10, hesitationRepeated: false, impatient: false, priceStepDue: false }));
check("reply 10: served reply ends on a question, and it is not the days question", /[?？؟]\s*$/.test(final10) && !/days/i.test(final10), JSON.stringify(final10));

// ── Not a repeat ────────────────────────────────────────────────────
console.log("Not a repeat");
const askedDays: T[] = [V("hi"), A("Hello! How many days would you be able to stay in Istanbul on each visit?")];
check("the visitor answered with a question back: asking again is fine", drop("Sorry, I mean for each trip. How many days could you stay in Istanbul on each visit?", [...askedDays, V("what do you mean?")]).dropped.length === 0);
check("no reply to it yet (it is the latest assistant turn): not answered, kept", drop("How many days could you stay in Istanbul on each visit?", askedDays).dropped.length === 0);
const offered: T[] = [V("hi"), A("We offer a warranty on all work. Would you like to know more about the warranty?"), V("yes")];
check("a different offer in the same words is kept", drop("Would you like to know more about the hotel?", offered).dropped.length === 0);
check("a different question on the same trip is kept", drop("How many teeth are you missing?", [...askedDays, V("a week")]).dropped.length === 0);
check("the same question word for word is dropped", drop("Good. Would you like to know more about the warranty?", offered).dropped.length === 1);
const photoAsked: T[] = [V("hi"), A("Could you share a photo of your teeth?"), V("ok")];
check("the step's own question is kept (photo step asks again)", drop("Thank you. Could you share a photo of your teeth?", photoAsked, { item: "photo", disengaging: false }).dropped.length === 0);
check("without that step the same photo question is a repeat", drop("Thank you. Could you share a photo of your teeth?", photoAsked).dropped.length === 1);
const numberAsked: T[] = [V("hi"), A("What’s the best number to reach you on?"), V("+1222222222222222222")];
check("the number double-check is never dropped", drop("That number doesn't look quite right. Could you double-check it, including the country code?", numberAsked).dropped.length === 0);
check("a reply that is only the repeat is kept whole, never empty", drop("How many days could you stay in Istanbul on each visit?", [...askedDays, V("ok")]).reply === "How many days could you stay in Istanbul on each visit?" && drop("How many days could you stay in Istanbul on each visit?", [...askedDays, V("ok")]).dropped.length === 0);
check("our own WhatsApp line is not read as a question asked", drop("You can send the photo to us on WhatsApp: +90 542 150 2222", [V("hi"), A("You can send the photo to us on WhatsApp: +90 542 150 2222"), V("ok")]).dropped.length === 0);

// ── Other languages ─────────────────────────────────────────────────
console.log("Other languages");
const es: T[] = [V("Hola"), A("Hola, ¿cuántos días crees que podrías quedarte en cada visita?"), V("no sé")];
check("Spanish: the same question is dropped", drop("No te preocupes, Carlos. ¿Cuántos días crees que podrías quedarte en cada visita?", es).dropped.length === 1);
const ar: T[] = [V("مرحبا"), A("كم يوماً يمكنك البقاء في إسطنبول في كل زيارة؟"), V("لا أعرف")];
check("Arabic: the same question is dropped", drop("شكراً لك. كم يوماً يمكنك البقاء في إسطنبول في كل زيارة؟", ar).dropped.length === 1);
const zh: T[] = [V("你好"), A("每次来访您可以在伊斯坦布尔停留几天？"), V("不知道")];
check("Chinese: the same question is dropped", drop("没关系。每次来访您可以在伊斯坦布尔停留几天？", zh).dropped.length === 1);
check("Chinese: a different question is kept", drop("您想了解哪项治疗的价格？", zh).dropped.length === 0);

// ── Wiring ──────────────────────────────────────────────────────────
const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
check("the route drops it from the shaped reply, before the price and lead steps", route.indexOf("withoutRepeatedQuestion(timingKept") > 0 && route.indexOf("withoutRepeatedQuestion(timingKept") < route.indexOf("ensurePriceStep(shaped") && route.indexOf("ensurePriceStep(shaped") < route.indexOf("ensureLeadStep(priced.reply") && route.indexOf("ensureLeadStep(priced.reply") < route.indexOf("ensureLeads(beforeLeads"));
check("it is given the conversation and the step", /withoutRepeatedQuestion\(timingKept, turnsWithLatest, leadStep\)/.test(route));
check("the turn meta records what was dropped", /repeatedQuestionDropped: repeats\.dropped/.test(route));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\na question already asked and replied to is not asked again");
}
