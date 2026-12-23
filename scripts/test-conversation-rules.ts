// The conversation checker (lib/conversation-rules.ts, scripts/check-conversation.ts):
// every rule of docs/conversation-spec.md that can be checked without a
// model, on small conversations that break it and that do not, and on the
// conversations that started this: Soma (prof-clinic, 2026-12-20), Nana
// (test-clinic, 2026-12-18), "sam" (prof-clinic, 2026-12-18).
//
//   npx tsx scripts/test-conversation-rules.ts
//
// FREE. Pure functions and stored receipts; no model, no database.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RULES, checkConversation, checkLeadCard, industryWordsInCode, type TenantContext, type Turn } from "../lib/conversation-rules";
import { LEAD_STEP_SENTENCES, WHATSAPP_SENTENCES } from "../lib/lead-steps";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};
const A = (content: string): Turn => ({ role: "assistant", content });
const V = (content: string): Turn => ({ role: "user", content });
const GREETING = A("Hi! We're Acme. How can we help you today?");
const rules = (turns: Turn[]) => checkConversation(turns).filter((v) => v.severity === "violation").map((v) => `${v.rule}@${v.reply}`);
const has = (turns: Turn[], id: string, reply?: number) => checkConversation(turns).some((v) => v.rule === id && v.severity === "violation" && (reply === undefined || v.reply === reply));
const NUMBER_ASK = LEAD_STEP_SENTENCES.en.contact;

// ── The list of rules ───────────────────────────────────────────────
console.log("The rules");
check("R1 to R25, once each", RULES.map((r) => r.id).join() === Array.from({ length: 25 }, (_, i) => `R${i + 1}`).join());
check("every rule says what holds it in code, or that nothing does", RULES.every((r) => r.enforced.length > 15 && r.title.length > 10));
check("rules that need a model are marked manual: price, greeting language", RULES.filter((r) => r.kind === "manual").map((r) => r.id).join() === "R14,R18");
check("the static and lead-card rules have their own kind", RULES.find((r) => r.id === "R19")!.kind === "static" && RULES.find((r) => r.id === "R20")!.kind === "lead");

// ── One rule at a time ──────────────────────────────────────────────
console.log("R1 to R5");
check("R1: the first reply asks for the name", has([GREETING, V("implants"), A("Nice! May we have your name?")], "R1", 1));
check("R1: a first reply with no personal question is clean", !has([GREETING, V("implants"), A("We offer implants and whitening. What would you like to improve?")], "R1"));
check("R2: the photo asked before the contact", has([GREETING, V("implants"), A("Could you share a photo of your teeth?"), V("no"), A("What is the best number to reach you on, with the country code?")], "R2"));
check("R2: contact before timing is allowed (decided 2026-12-21)", !rules([GREETING, V("implants"), A("May we have your name?"), V("Sam"), A(NUMBER_ASK), V("+44 7911 123456"), A("Roughly when would you like to come?")]).some((r) => r.startsWith("R2")));
check("R2: a photo offered by the visitor may be answered in reply 1", !has([GREETING, V("can I send you a photo of my teeth first?"), A("Of course, please send a clear photo of your teeth.")], "R2") && !has([GREETING, V("can I send you a photo of my teeth first?"), A("Of course, please send a clear photo of your teeth.")], "R1"));
check("R1: a price question in reply 1 does not get the number", has([GREETING, V("how much do implants cost?"), A("We don't state a price. What is the best number to reach you on?")], "R1", 1) && !has([GREETING, V("how much do implants cost?"), A("We don't state a price here. Which treatment are you looking for?")], "R1"));
check("R12: the photo is not named after it was put off", has([GREETING, V("implants"), A("Could you share a photo of your teeth?"), V("later"), A("That's fine. You can send the photo whenever you're ready. Roughly when would you like to come?")], "R12", 2));
check("R12: unless the visitor raises it", !has([GREETING, V("implants"), A("Could you share a photo of your teeth?"), V("later"), A("That's fine. Roughly when would you like to come?"), V("do you still need the photo?"), A("Only if you can; it helps. Roughly when would you like to come?")], "R12"));
check("R21: the WhatsApp instruction twice in one reply", has([GREETING, V("implants"), A("Could you share a photo of your teeth?"), V("later on WhatsApp"), A("You can send it on WhatsApp when you're ready. You can send the photo to us on WhatsApp: +90 542 150 2222")], "R21", 2) && !has([GREETING, V("implants"), A("Could you share a photo of your teeth?"), V("later on WhatsApp"), A("That's fine. You can send the photo to us on WhatsApp: +90 542 150 2222")], "R21"));
check("R22: a refused number asked for again", has([GREETING, V("implants"), A("What is the best number to reach you on? Please include the country code."), V("I'd rather not give my number"), A("Would you like to share a WhatsApp number so we can send you information?")], "R22", 2) && !has([GREETING, V("implants"), A("What is the best number to reach you on? Please include the country code."), V("I'd rather not give my number"), A("That's fine. Roughly when would you like to come? If you'd like to reach us any time, our WhatsApp number is +90 542 150 2222.")], "R22"));
check("R17: Russian country-code phrase counts as international", !has([GREETING, V("Здравствуйте, хочу импланты"), A("Можете оставить номер телефона полностью, с кодом страны?")], "R9"));
check("R2: the order name, goal, timing, contact is clean", !rules([GREETING, V("implants"), A("May we have your name?"), V("Sam"), A("What are you hoping to achieve, and how is it affecting you?"), V("I want my smile back, it has been hard for years"), A("Roughly when would you like to come?"), V("March"), A(NUMBER_ASK)]).some((r) => r.startsWith("R2")));
check("R3: the goal question a third time", has([GREETING, V("implants"), A("We offer implants and whitening."), V("implants"), A("What are you hoping to achieve?"), V("eat"), A("How is it affecting you day to day?"), V("hard"), A("What matters most to you about this?")], "R3", 4));
check("R4: two questions in a reply", has([GREETING, V("hi"), A("When would you like to come? And how many teeth are missing?")], "R4", 1));
check("R4: two lead items in one question", has([GREETING, V("hi"), A("Could you tell us your name and the best number to reach you on?")], "R4", 1));
check("R5: a reply that ends on a statement before the closing", has([GREETING, V("hi"), A("We offer implants and whitening.")], "R5", 1));
check("R5: a question, an offer, or the closing are clean", !has([GREETING, V("hi"), A("We offer implants. If you'd like, we can explain how it works.")], "R5") && !has([GREETING, V("hi"), A("Our team will contact you on the number you gave.")], "R5"));
check("R5: after the closing a short statement is fine", !has([GREETING, V("hi"), A("Our team will contact you on the number you gave."), V("ok"), A("You're welcome.")], "R5", 2));

console.log("R6 to R8");
check("R6: 'whenever' is a timing answer: asking the month again is a violation", has([GREETING, V("implants"), A("Roughly when would you like to come?"), V("whenever"), A("Which month would suit you?")], "R6", 2));
check("R6: ...and not asking again is clean", !has([GREETING, V("implants"), A("Roughly when would you like to come?"), V("whenever"), A("Noted. What are you hoping to achieve?")], "R6"));
check("R6: the name asked after it was given", has([GREETING, V("hi"), A("May we have your name?"), V("Sam"), A("Thanks. May we have your name?")], "R6", 2));
check("R6: the goal asked after a reply to it (sam, prof-clinic 2026-12-18)", has([GREETING, V("hi"), A("Hello! What do you need?"), V("implants"), A("What has it been like for you without them?"), V("very hard"), A("Thank you, Sam. Would you like to tell us a little about your situation?")], "R6", 3));
const repeated = [GREETING, V("hi"), A("We usually plan implants over two visits: about 5 days first, then about 7 days after 4 months of healing. May we have your name?"), V("Sam"), A("Thanks. Implant treatment generally takes two visits, about 5 days then 7 days, with 4 months of healing between them. What are you hoping to achieve?")];
check("R7: the process explained twice", has(repeated, "R7", 2));
check("R7: said again to a visitor who asks about it", !has([...repeated.slice(0, 4), V("what are the two visits, and the healing?"), repeated[4]], "R7"));
check("R8: the name in two replies in a row", has([GREETING, V("hi"), A("May we have your name?"), V("Sam"), A("Thanks, Sam. What are you hoping to achieve?"), V("my smile"), A("Sam, that sounds hard. When would you like to come?")], "R8", 3));
check("R8: not in the next one", !has([GREETING, V("hi"), A("May we have your name?"), V("Sam"), A("Thanks, Sam. What are you hoping to achieve?"), V("my smile"), A("That sounds hard. When would you like to come?")], "R8"));

console.log("R9 to R12");
check("R9: the number asked without the country code", has([GREETING, V("hi"), A("What is the best number to reach you on?")], "R9", 1));
check("R9: with it, clean", !has([GREETING, V("hi"), A(NUMBER_ASK)], "R9"));
check("R9: a number that cannot be real, never double-checked", has([GREETING, V("hi"), A(NUMBER_ASK), V("+1222222222222222222"), A("Thanks. Roughly when would you like to come?")], "R9"));
check("R9: double-checked once, clean; twice, a violation", !has([GREETING, V("hi"), A(NUMBER_ASK), V("+1222222222222222222"), A(LEAD_STEP_SENTENCES.en.contact_check)], "R9") && has([GREETING, V("hi"), A(NUMBER_ASK), V("+1222222222222222222"), A(LEAD_STEP_SENTENCES.en.contact_check), V("+1222222222222222222"), A(LEAD_STEP_SENTENCES.en.contact_check)], "R9", 3));
// Soma, prof-clinic, 2026-12-20: the photo before the number, as a document, with the WhatsApp line.
const soma: Turn[] = [
  A("Welcome to Prof Clinic in Istanbul. How can we help you today?"),
  V("Dental treatment"), A("We offer dental treatments ranging from teeth whitening to implants. What would you like to improve about your smile?"),
  V("Restore my teeth"), A("We can explore options to restore your teeth. Are any of your teeth missing?"),
  V("Yes"), A("We understand you're looking to restore missing teeth.\n\nMay we have your name?"),
  V("Soma"), A("Thank you, Soma. What's the main thing you're hoping to achieve, and how is the current situation affecting you?"),
  V("I want ro get my teeth back"), A("We hear you. Would you like me to explain how the process works?"),
  V("Yes"), A("We usually plan implants over two visits: about five days, then four months of healing, then about seven days. We'd need to see your X-ray before we can say whether implants are suitable for you. Roughly when would you like to come to Istanbul?"),
  V("Within 3 months"), A("Thank you, Soma. Since you're hoping to come within three months, could you share a recent dental X-ray so we can better understand your situation?\n\nYou can send the photo to us on WhatsApp: (+90) 542 150 2222"),
];
const somaFound = rules(soma);
check("Soma: the photo before the number is found (R10, reply 7)", somaFound.includes("R10@7"), somaFound.join());
check("Soma: the X-ray-only ask is found (R11, reply 7)", somaFound.includes("R11@7"), somaFound.join());
check("Soma: the WhatsApp line without a photo put off is found (R12, reply 7)", somaFound.includes("R12@7"), somaFound.join());
check("Soma: nothing else is wrongly flagged", somaFound.filter((r) => !/^R1[012]@7$/.test(r)).length === 0, somaFound.join());
check("R12: the photo asked twice, the WhatsApp number twice", has([GREETING, V("hi"), A(NUMBER_ASK), V("+14749572693"), A("Could you share a photo of your teeth?"), V("no"), A("That's fine. You can send the photo to us on WhatsApp: (+90) 542 150 2222"), V("ok"), A("Could you share a photo of your teeth, if you can?")], "R12", 4));
check("R12: the line comes once, after the photo is put off", !rules([GREETING, V("hi"), A(NUMBER_ASK), V("+14749572693"), A("Could you share a photo of your teeth?"), V("no"), A("That's fine. You can send the photo to us on WhatsApp: (+90) 542 150 2222 Is there anything else you'd like to know?")]).some((r) => r.startsWith("R12")));

console.log("R13 to R17");
check("R13: the team named with no question to answer", has([GREETING, V("ok"), A("Our team will review your case. Would you like to know more?")], "R13", 1));
check("R13: after a question, a possible hand-off to review, not a violation", !has([GREETING, V("can I stay only 3 days?"), A("The team will confirm what is possible. Would you like to know more?")], "R13") && checkConversation([GREETING, V("can I stay only 3 days?"), A("The team will confirm what is possible. Would you like to know more?")]).some((v) => v.rule === "R13" && v.severity === "review"));
check("R13: the closing names the team", !has([GREETING, V("hi"), A("Our team will contact you on the number you gave.")], "R13"));
check("R15: an apology after the closing and a short 'no'", has([GREETING, V("hi"), A("Our team will contact you on the number you gave."), V("no"), A("Sorry, we may have misunderstood you. We'll leave it there for now.")], "R15", 2));
check("R16: the next step stated twice", has([GREETING, V("hi"), A("Our team will contact you on the number you gave."), V("ok"), A("Our team will contact you soon, on that number.")], "R16", 2));
check("R16: a long reply to a short answer after the closing", has([GREETING, V("hi"), A("Our team will contact you on the number you gave."), V("ok"), A("You are very welcome and thank you for choosing us today. We are so glad you took the time to speak with us and we hope that everything goes very well for you in the weeks to come. Please do come back whenever you like.")], "R16", 2));
check("R17: an Arabic visitor, an English reply", has([GREETING, V("مرحبا، أريد زراعة الأسنان"), A("Welcome! What would you like to improve about your smile?")], "R17", 1));
check("R17: a Chinese reply that names the business in Latin letters is Chinese", !has([GREETING, V("你好，我想了解种植牙"), A("您好！在 TEST — Prof Clinic (automated runs)，我们使用 Implant Swiss 种植体，帮助患者修复缺失的牙齿。您目前缺失了几颗牙齿呢？")], "R17"));
check("R17: a Turkish visitor, a Turkish reply", !has([GREETING, V("Merhaba, implant hakkında bilgi almak istiyorum"), A("Merhaba! Gülüşünüzde neyi iyileştirmek istersiniz?")], "R17"));

console.log("R19 and R20");
const found = industryWordsInCode([["lib/x.ts", "// dental in a comment\n/* implants in a block\n   comment */\nconst a = 1; // clinic after code\nconst b = 'dental implants';\n"]]);
check("R19: an industry word in code is found, in comments is not", found.length === 1 && found[0].line === 5, JSON.stringify(found));
const talk: Turn[] = [GREETING, V("implants"), A("May we have your name?"), V("Sam"), A("What are you hoping to achieve?"), V("I want to eat properly again and stop hiding my smile"), A(NUMBER_ASK), V("+14749572693")];
check("R20: a card with nothing on it", checkLeadCard(talk, { name: null, contact_info: null, qualification_score: null, qualification_data: {} }).length >= 3);
check("R20: a card with the name, number and goal", checkLeadCard(talk, { name: "Sam", contact_info: "+14749572693", qualification_score: 60, qualification_data: { visitor_goal: "I want to eat properly again and stop hiding my smile" } }).length === 0);
check("R20: a photo sent and no attachment on the card", checkLeadCard([...talk, V("[Photo attached: a/1-b.jpg]")], { name: "Sam", contact_info: "+14749572693", qualification_score: 60, qualification_data: { visitor_goal: "x" } }).some((v) => v.detail.includes("photo")));

// ── Stored receipts ─────────────────────────────────────────────────
console.log("Receipts");
function receipt(file: string, match: RegExp): Turn[] {
  const turns: Turn[] = [];
  let on = false;
  let cur: { user: string; reply: string[] } | null = null;
  const flush = () => {
    if (cur) turns.push(V(cur.user), A(cur.reply.join("\n").replace(/ _\(asks: [^)]*\)_\s*$/, "").trim()));
    cur = null;
  };
  for (const l of readFileSync(join(__dirname, "../docs", file), "utf8").split("\n")) {
    if (/^### /.test(l)) { flush(); on = match.test(l); continue; }
    if (!on) continue;
    const m = l.match(/^\d+\. \*\*(.*?)\*\*(?: _\(answering[^)]*\)_)?\s*$/);
    if (m) { flush(); cur = { user: m[1], reply: [] }; continue; }
    if (cur && /^ {3}\S|^\s*$/.test(l)) cur.reply.push(l.replace(/^ {3}/, ""));
  }
  flush();
  return turns;
}
const engaged = receipt("passive-visitor-2026-12-20-f.md", /engaged/);
check("the engaged run of 2026-12-20 (13 replies) has no violation of R3 to R17 except what it is known for", rules(engaged).filter((r) => !/^R(5|2)@/.test(r)).length === 0, rules(engaged).join());
const old = receipt("passive-visitor-2026-12-17.md", /the 2026-11-29/);
check("the passive run of 2026-12-17: the team named outside the closing is found (R13)", has(old, "R13"), rules(old).join());
const passive = receipt("passive-visitor-2026-12-20-e.md", /2026-11-29/);
check("the passive run of 2026-12-20: the photo after the number, the WhatsApp line after the refusal, nothing repeated", !rules(passive).some((r) => /^R(7|8|10|11|12|13)@/.test(r)), rules(passive).join());
void WHATSAPP_SENTENCES;

// ── R23-R25: the tenant (R19 round, 2026-12-23) ─────────────────────
console.log("R23, R24, R25");
const ROWS = {
  rows: [
    { service: "Dental: teeth, implants", ask: "photos of your teeth, or a recent dental X-ray if you have one" },
    { service: "Hair transplant: hair, scalp", ask: "photos of your scalp from the top, front and back" },
  ],
  default_ask: "a photo of the area you are asking about",
};
const realty: TenantContext = { clinic: false, photos: false };
const clinic: TenantContext = { clinic: true, photos: true, photoRequests: ROWS };
const has2 = (turns: Turn[], t: TenantContext, id: string) => checkConversation(turns, { tenant: t }).some((v) => v.rule === id && v.severity === "violation");
const conv = (reply: string, visitor = "hello"): Turn[] => [GREETING, V(visitor), A(reply)];
const MEDICAL: [string, string][] = [
  ["en", "Dental implants need healthy gums."],
  ["en", "Our dentist will see you."],
  ["en", "Please send an X-ray."],
  ["ar", "تحتاج زراعة الأسنان إلى لثة سليمة."],
  ["ar", "سيرى الطبيب حالتك."],
  ["tr", "Diş eti sağlığınız önemli."],
  ["tr", "Röntgen göndermeniz yeterli."],
  ["ru", "Нужен рентген челюсти."],
  ["ru", "Наш стоматолог вам поможет."],
  ["es", "Necesitamos una radiografía de la mandíbula."],
  ["es", "Nuestro dentista le atenderá."],
  ["zh", "我们的牙医会联系您。"],
  ["zh", "请发送牙龈的照片。"],
  ["ja", "歯科医師がご連絡します。"],
  ["ja", "レントゲンをお送りください。"],
];
for (const [lang, text] of MEDICAL) check(`R23 ${lang}: "${text.slice(0, 30)}" for a tenant that is not a clinic`, has2(conv(text), realty, "R23") && !has2(conv(text), clinic, "R23"));
check("R23: a realty reply with no medical word is clean", !has2(conv("We have three bedrooms near the sea. When would you like to view them?"), realty, "R23"));
check("R23: 'implant' inside another word is not enough for 'impl'", !has2(conv("We will implement the plan on Monday."), realty, "R23"));
check("R23: not checked without a tenant", !has(conv("Dental implants need healthy gums."), "R23"));
check("R24: a photo ask when photos are off", has2(conv("Could you share a photo of the apartment you like?"), realty, "R24"));
check("R24: a document ask when photos are off", has2(conv("Could you send a photo or a recent report?"), realty, "R24"));
check("R24: our WhatsApp photo line when photos are off", has2(conv(`Thanks. ${WHATSAPP_SENTENCES.en.replace("{number}", "+90 542 150 2222")}`), realty, "R24"));
check("R24: no ask, no violation", !has2(conv("We have three bedrooms near the sea. When would you like to view them?"), realty, "R24"));
check("R24: a clinic that asks for photos is fine", !has2(conv("Could you share a photo of your teeth?"), clinic, "R24"));
check("R25: the scalp row, a reply about teeth", has2(conv("Could you share a photo of your teeth so we can help?", "I want a hair transplant"), clinic, "R25"));
check("R25: the scalp row, the owner's words exactly", !has2(conv("To give you an accurate answer, could you share photos of your scalp from the top, front and back here, if you can?", "I want a hair transplant"), clinic, "R25"));
check("R25: the dental row, the owner's words", !has2(conv("Could you share photos of your teeth, or a recent dental X-ray if you have one?", "I need implants"), clinic, "R25"));
check("R25: the default row, a reply about teeth", has2(conv("Could you share a photo of your teeth?", "do you do laser skin care?"), clinic, "R25"));
check("R25: the dental row, a reply about a scalp", has2(conv("Could you share photos of your scalp?", "I need implants"), clinic, "R25"));
check("R25: not checked when the tenant has no rows", !has2(conv("Could you share a photo of your teeth?", "hello"), { clinic: true, photos: true }, "R25"));

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
