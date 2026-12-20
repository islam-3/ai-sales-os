// "The team" is named only for a hand-off and the closing next step.
//
//   npx tsx scripts/test-team-mentions.ts
//
// FREE. Pure functions, stored receipts and source files; no model, no
// database. Live tests of 2026-12-18 (test-clinic, prof-clinic): "our team
// will assess…", "the team would need to confirm…" in nearly every reply.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LEAD_STEP_SENTENCES, LEAD_OFFERS, NEXT_STATED, WHATSAPP_SENTENCES } from "../lib/lead-steps";
import { PRICE_STEP_SENTENCES, priceStepLines } from "../lib/price-next-step";
import { handoffsSoFar, MAX_HANDOFF_REPLIES, teamLines, teamMentionCount, TEAM_MENTION, withoutTeamMentions } from "../lib/team-mentions";
import { shouldJudge } from "../lib/capture-gate";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};
const none = { handoff: false, closing: false };
const strip = (reply: string, allowed = none) => withoutTeamMentions(reply, allowed);

// ── What counts as a mention: any industry, seven languages ─────────
console.log("Detection");
const mentions: [string, string][] = [
  ["en team", "Our team will review your photo."], ["en doctor", "The doctor can advise you."], ["en dental team", "our dental team can consider your photo"],
  ["en specialists", "Our specialists will confirm."], ["en staff", "Our staff will help."], ["en agents (realty)", "One of our agents will call you."], ["en sales team", "The sales team will confirm the price."],
  ["en consultant", "A consultant will review it."], ["ar", "سيراجع فريقنا حالتك."], ["ar doctor", "سيقيّم الطبيب حالتك."], ["ru", "Наша команда проверит это."], ["ru doctor", "Врач оценит вашу ситуацию."],
  ["zh", "我们的团队会评估。"], ["zh doctor", "医生会评估您的情况。"], ["tr", "Ekibimiz değerlendirecek."], ["tr doctor", "Doktorumuz değerlendirecek."], ["es", "Nuestro equipo lo revisará."], ["es doctor", "El médico lo revisará."],
  ["ja", "チームが確認します。"], ["ja staff", "スタッフが対応します。"],
];
for (const [name, text] of mentions) check(`${name}: detected`, TEAM_MENTION.test(text), text);
for (const text of ["We'd like to help you explore your options.", "Steam rooms are available.", "Teaching hospitals are listed.", "Nos gustaría ayudarte.", "我们很乐意帮助您。", "Мы рады помочь."]) check(`not a mention: ${text}`, !TEAM_MENTION.test(text));
check("counts every mention", teamMentionCount("Our team and our doctors will help; the staff too.") === 3);

// ── (b) the closing sentence, (a) one hand-off; everything else is "we" or gone ──
console.log("Rules");
const closing = "Thank you. Our team will contact you on the number you gave.";
check("closing step: the next-step sentence stays", strip(closing, { handoff: false, closing: true }).reply === closing);
check("not the closing step: it goes", !TEAM_MENTION.test(strip(closing).reply) && strip(closing).dropped.length === 1, strip(closing).reply);
const handoff = "I can only stay 3 days. The team will confirm what is possible.";
check("a hand-off the visitor asked for stays", strip("Thank you for telling us. The team will confirm what is possible.", { handoff: true, closing: false }).reply === "Thank you for telling us. The team will confirm what is possible.");
check("only one hand-off stays", (strip("The team will confirm the dates. Our doctors will confirm the price.", { handoff: true, closing: false }).reply.match(/team|doctors/gi) ?? []).length === 1);
check("no hand-off allowed: it goes", !TEAM_MENTION.test(strip("Thank you for telling us. The team will confirm what is possible.").reply));
const caveat = strip("Implants can replace missing teeth. Our team would need to assess your jawbone first. We can explain the steps.");
check("a safety caveat stays, said as \"we\"", caveat.reply === "Implants can replace missing teeth. We would need to assess your jawbone first. We can explain the steps." && caveat.rewritten.length === 1, caveat.reply);
check("the dental team would need to see an X-ray: \"we\"", strip("Our dental team would need to see your X-ray before saying more.").reply === "We would need to see your X-ray before saying more.");
check("filler about the team is the only thing dropped, or said as \"we\"", !TEAM_MENTION.test(strip("Thanks, Soso. Our team combines advanced technology with gentle care. What would you like to change?").reply));
check("a team sentence no rule fits is kept, never dropped (a caveat or ask)", strip("Hazırlasın ekibimiz: +90 542 150 2222.").reply === "Hazırlasın ekibimiz: +90 542 150 2222.");
check("a question that names the team is said as \"us\"", strip("Good. Would you like our team to review your photo?").reply === "Good. Would you like us to review your photo?");
check("\"for our team to reach you\" is said as \"for us\"", strip("What number is best for our team to reach you on?").reply === "What number is best for us to reach you on?");
check("\"help our team assess\" is said as \"help us\"", strip("A photo would help our dental team assess your case.").reply === "A photo would help us assess your case.");
check("a reply that is only a team sentence is never empty", strip("Our team combines care and technology.").reply.length > 0);
check("a team sentence that can be said as \"we\" is: \"we will review your photo\"", strip("Our team will review your photo.").reply === "We will review your photo.");
check("paragraphs are kept", strip("Thank you.\n\nOur team will review your photo.\n\nWhat would you like to change?").reply === "Thank you.\n\nWe will review your photo.\n\nWhat would you like to change?");
for (const [lang, text, kept] of [
  ["Arabic", "شكراً لك. سيراجع فريقنا حالتك. ما الذي تود تغييره؟", "شكراً لك. سنراجع حالتك. ما الذي تود تغييره؟"],
  ["Russian", "Спасибо. Наша команда оценит ваш случай. Что бы вы хотели изменить?", "Спасибо. Мы оценим ваш случай. Что бы вы хотели изменить?"],
  ["Chinese", "谢谢。我们的团队会评估您的情况。您想改变什么？", "谢谢。我们会评估您的情况。您想改变什么？"],
  ["Turkish", "Teşekkürler. Ekibimiz durumunuzu değerlendirecek. Neyi değiştirmek istersiniz?", "Teşekkürler. Durumunuzu değerlendireceğiz. Neyi değiştirmek istersiniz?"],
  ["Spanish", "Gracias. Nuestro equipo evaluará tu caso. ¿Qué te gustaría cambiar?", "Gracias. Evaluaremos tu caso. ¿Qué te gustaría cambiar?"],
  ["Japanese", "ありがとうございます。チームが状況を確認します。何を変えたいですか？", "ありがとうございます。私たちが状況を確認します。何を変えたいですか？"],
] as const) check(`${lang}: the team sentence is said as "we", the rest stays`, strip(text).reply === kept, strip(text).reply);

// ── The state block ─────────────────────────────────────────────────
console.log("State block");
const base = teamLines(none).join("\n");
check("always: speak as 'we', no hand-off to the team", /Speak as "we"/.test(base) && /Do NOT mention the team/.test(base));
check("the safety caveat is kept, as 'we'", /we cannot promise a treatment is suitable until we have seen their case/.test(base));
check("no hand-off line unless it is allowed", !/cannot answer or decide/.test(base) && /cannot answer or decide/.test(teamLines({ handoff: true, closing: false }).join("\n")));
check("closing line only on the closing step", !/closing next-step/.test(base) && /closing next-step/.test(teamLines({ handoff: false, closing: true }).join("\n")));
const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
const state = readFileSync(join(__dirname, "../lib/conversation-state.ts"), "utf8");
check("the state block carries it", /if \(teamAllowed\) \{?\s*lines\.push\(\s*\.\.\.teamLines\(teamAllowed\)/.test(state));
check("a hand-off is allowed by the answer-gap gate (shouldJudge) and at most twice", /handoff:\s+shouldJudge\(signals\) &&[\s\S]{0,200}< MAX_HANDOFF_REPLIES/.test(route) && MAX_HANDOFF_REPLIES === 2);
check("the closing is the 'next' step, or the quote follow-up", /closing: leadStep\?\.item === "next" \|\| priceStep\.kind === "quote_follows"/.test(route));
check("the check runs on the shaped reply, before the price and lead steps", route.indexOf("withoutTeamMentions(statements.reply") > 0 && route.indexOf("withoutTeamMentions(statements.reply") < route.indexOf("ensurePriceStep(shaped") && route.indexOf("ensurePriceStep(shaped") < route.indexOf("ensureLeadStep(priced.reply"));
check("what was removed is recorded on the turn", /teamMentions: \{ dropped: teamChecked\.dropped, rewritten: teamChecked\.rewritten \}/.test(route));
check("shouldJudge: a question or request gates the hand-off", shouldJudge({ asking_for_information: true, direct_request: false }) && !shouldJudge({ asking_for_information: false, direct_request: false }));
check("handoffsSoFar counts replies that already handed off, not the closing sentence", handoffsSoFar(["The team will confirm.", "Our packages include a hotel.", "Our team will contact you on the number you gave.", "Our doctors will assess."]) === 2);

// ── The fixed sentences: no team, in any language, but the closing ──
console.log("Fixed sentences");
const fixed: [string, string][] = [];
for (const [lang, set] of Object.entries(LEAD_STEP_SENTENCES)) for (const [item, sentence] of Object.entries(set)) fixed.push([`lead ${lang}/${item}`, sentence]);
for (const [lang, set] of Object.entries(PRICE_STEP_SENTENCES)) for (const [item, sentence] of Object.entries(set)) fixed.push([`price ${lang}/${item}`, sentence]);
for (const [lang, [a, b]] of Object.entries(LEAD_OFFERS)) fixed.push([`offer ${lang}/1`, a], [`offer ${lang}/2`, b]);
for (const [lang, sentence] of Object.entries(WHATSAPP_SENTENCES)) fixed.push([`whatsapp ${lang}`, sentence]);
const offenders = fixed.filter(([name, sentence]) => TEAM_MENTION.test(sentence) && !name.endsWith("/next")).map(([name]) => name);
check(`no fixed sentence names the team except the closing "next" (${fixed.length} checked)`, offenders.length === 0, offenders.join(", "));
const nexts = Object.entries(LEAD_STEP_SENTENCES).map(([, set]) => set.next);
check("the closing sentence still names the team, in all seven languages (it is the allowed hand-off)", nexts.length === 7 && nexts.every((s) => TEAM_MENTION.test(s) && NEXT_STATED.test(s)));
const stateLines = ["case_and_contact", "details_and_contact", "case_only"].map((kind) => priceStepLines({ kind } as never, false).join(" "));
check("the price step's instruction lines say \"we\"", stateLines.every((l) => !/the team/i.test(l)), stateLines.join(" | "));

// ── The stored receipts of 2026-12-17: before and after ─────────────
console.log("Receipts");
const receipt = readFileSync(join(__dirname, "../docs/passive-visitor-2026-12-17.md"), "utf8").split("\n");
let before = 0, after = 0, replies = 0, closingKept = 0;
for (let i = 0; i < receipt.length; i++) {
  if (!/^\d+\. \*\*/.test(receipt[i])) continue;
  const reply = (receipt[i + 1] ?? "").replace(/^\s+/, "").replace(/ _\(asks: [^)]*\)_$/, "");
  replies++;
  const isClosing = NEXT_STATED.test(reply);
  before += teamMentionCount(reply);
  const out = strip(reply, { handoff: false, closing: isClosing }).reply;
  after += teamMentionCount(out);
  if (isClosing && TEAM_MENTION.test(out)) closingKept++;
}
check(`${replies} replies, ${before} mentions before: every one outside the closing step is gone`, before > 0 && after === closingKept && after <= 2, `${before} -> ${after}, closing kept ${closingKept}`);

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe team is named for a hand-off and the closing step, nowhere else");
}
