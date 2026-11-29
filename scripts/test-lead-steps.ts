// The next lead detail, decided in code, and checked after the reply.
//
//   npx tsx scripts/test-lead-steps.ts
//
// FREE. Pure functions and source files; no model, no database.
// The fixture is the real prof-clinic conversation of 2026-11-29
// (e1a0bfc9), where a passive visitor was never asked for anything.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ASKS,
  ensureLeadStep,
  isDisengaging,
  isShortAnswer,
  LEAD_STEP_SENTENCES,
  NEXT_STATED,
  nextLeadStep,
  replyAsksFor,
  requiredLeadItems,
  type LeadKnown,
} from "../lib/lead-steps";
import { buildConversationStateBlock } from "../lib/conversation-state";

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
const none: LeadKnown = { name: false, contact: false, photoSent: false };
const all = requiredLeadItems(new Set(["dates", "photos"]));
const step = (history: T[], known: LeadKnown = none, extra: Partial<Parameters<typeof nextLeadStep>[0]> = {}) =>
  nextLeadStep({ history, required: all, known, hesitating: false, hesitationRepeated: false, impatient: false, priceStepDue: false, ...extra });

// ── What the business needs ─────────────────────────────────────────
check("name and contact are always needed", requiredLeadItems(undefined).join() === "name,contact");
check("timing and the photo only where the business's own material calls for them", all.join() === "name,timing,contact,photo" && requiredLeadItems(new Set(["dates"])).join() === "name,timing,contact");

// ── Short answers and disengagement, in any script ──────────────────
for (const m of ["ok", "okay", "hard", "all", "nothing", "طيب", "لا شيء", "ок", "好", "没有", "tamam", "nada", "okkkk"]) check(`"${m}" is a short answer`, isShortAnswer(m));
for (const m of ["I lost them 5 years ago", "eating and smiling again", "+44 7700 900123", "how much?", "我五年前掉了所有的牙齿", "dental implants"]) check(`"${m}" is not`, !isShortAnswer(m));
check("a short answer to a question is disengaging", isDisengaging([A("What has that been like for you?"), V("hard")]));
check("two short answers running are disengaging", isDisengaging([V("ok"), A("We understand."), V("ok")]));
check("a real answer is not", !isDisengaging([A("What has that been like?"), V("eating and smiling again")]));

// ── The real conversation of 2026-11-29 ─────────────────────────────
const GREETING = A("Welcome to Prof Clinic in Istanbul. We specialize in dental care, hair transplant, aesthetics, and bariatric treatment, bringing 15 years of specialized expertise to patients from around the world. How can we help you today?");
const real: T[] = [
  GREETING,
  V("Dental treatment"),
  A("We offer dental treatments ranging from whitening and smile makeovers to implants for missing teeth. What would you like help with?"),
  V("dental implants"),
];
check("turn 1 asks nothing yet: it opens about the business", step(real.slice(0, 2)) === null);
check("turn 2 of the real conversation: ask for the name", step(real)?.item === "name", JSON.stringify(step(real)));

// After the name was asked and given: breathe one turn, then timing.
const afterName = [...real, A("At Prof Clinic we use Implant Swiss implants. May I take your name?"), V("David")];
check("the name just given: breathe this turn", step(afterName, { ...none, name: true }) === null);
const nextTurn = [...afterName, A("Thank you, David. Treatment usually involves two visits."), V("okay")];
check("then timing, for a business whose material calls for it", step(nextTurn, { ...none, name: true })?.item === "timing");

// Disengagement moves to the next step, never to a close.
const drifting = [...nextTurn, A("What has that been like for you?"), V("nothing")];
const d = step(drifting, { ...none, name: true });
check("\"nothing\": the next step in the waves (timing), flagged as disengaging", d?.item === "timing" && d.disengaging === true, JSON.stringify(d));
const driftingLater = [...nextTurn, A("Roughly when would you like to come?"), V("maybe in March"), A("March works well."), V("nothing")];
const d2 = step(driftingLater, { ...none, name: true });
// (Not flagged as disengaging: this "nothing" follows a statement, not a question.)
check("and once timing is given, the contact", d2?.item === "contact", JSON.stringify(d2));

// Once asked twice and not given, an item is let go.
const twice = [GREETING, V("hi"), A("May I take your name?"), V("ok"), A("Sorry, may I take your name?"), V("ok")];
check("a name asked twice and not given is let go; the next item comes", step(twice)?.item !== "name");

// A photo is asked once.
const photoAsked = [...afterName, A("Could you share a photo of your teeth?"), V("i don't have"), A("No problem."), V("ok")];
// Asked once and so done; with everything in, a short answer gets the next step.
check("a photo is asked once only", step(photoAsked, { name: true, contact: true, photoSent: false }, { required: ["name", "contact", "photo"] })?.item === "next");

// What comes first.
check("a price question takes the turn", step(real, none, { priceStepDue: true }) === null);
check("so does impatience", step(real, none, { impatient: true }) === null);
check("a second step back is respected: no step", step(real, none, { hesitating: true, hesitationRepeated: true }) === null);
check("a first step back without a number: the contact", step(real, none, { hesitating: true })?.item === "contact");
check("nothing left to ask: no step", step(real, { name: true, contact: true, photoSent: true }, { required: ["name", "contact", "photo"] }) === null);

// ── When everything is collected: say what happens next ─────────────
const complete = [...afterName, A("Thank you. Any health conditions we should know about?"), V("nothing")];
const allKnown = { name: true, contact: true, photoSent: true };
check(
  "everything collected and a short answer: the 'next' step",
  step(complete, allKnown, { required: ["name", "contact", "photo"] })?.item === "next"
);
check("but not without a number to point to", step(complete, { name: true, contact: false, photoSent: true }, { required: ["name", "photo"] }) === null);
check("and not on a real answer", step([...afterName, A("Anything else?"), V("I would like to know more about the warranty please")], allKnown, { required: ["name", "contact", "photo"] }) === null);
const nextAppended = ensureLeadStep("Anladık Mehmet, not ettik. Teşekkür ederiz.", { item: "next", disengaging: true }, { visitorMessages: ["merhaba, implant tedavisi düşünüyorum", "hiçbir şey"], chatLanguage: "Turkish" });
check("a reply with no next step gets one, in the visitor's language", nextAppended.outcome === "appended" && nextAppended.reply.endsWith(LEAD_STEP_SENTENCES.tr.next), nextAppended.reply);
// The endings of the 2026-11-29 run, judged by hand: four state the next step, four do not.
for (const r of [
  "Наша команда в TEST — Prof Clinic (automated runs) сможет обсудить с вами восстановление зубов и дальнейшую оценку.",
  "سيواصل فريق TEST — Prof Clinic (automated runs) معك من هنا.",
  "Ekibimiz, implant tedavinizi değerlendirmek için sizinle iletişime geçecek.",
  "Nuestro equipo de TEST — Prof Clinic (automated runs) revisará tu caso para orientarte",
]) check(`states the next step: "${r.slice(0, 40)}…"`, NEXT_STATED.test(r));
for (const r of [
  "Anladık Mehmet, herhangi bir sağlık durumunuz veya kullandığınız ilaç olmadığını not ettik. Teşekkür ederiz.",
  "Thanks for letting us know, David. We’ll keep that in mind for your treatment assessment.",
  "We understand, Sarah. It’s okay not to have the travel details worked out yet.",
  "Thank you for clarifying, David. Our dental team will also need to assess your jawbone.",
]) check(`does not: "${r.slice(0, 40)}…"`, !NEXT_STATED.test(r));

// ── The check after the reply ───────────────────────────────────────
const asked = ensureLeadStep("Lovely to hear. May I take your name?", { item: "name", disengaging: false }, { visitorMessages: ["dental implants"] });
check("a reply that asked is left alone", asked.outcome === "model_asked" && asked.reply === "Lovely to hear. May I take your name?");
const missed = ensureLeadStep("Being able to eat comfortably matters. What else would you like to know?", { item: "name", disengaging: false }, { visitorMessages: ["dental implants"] });
check("a reply that did not ask gets the fixed sentence, replacing its own closing question", missed.outcome === "appended" && missed.reply.endsWith(LEAD_STEP_SENTENCES.en.name) && !missed.reply.includes("What else"), missed.reply);
const arabic = ensureLeadStep("شكراً لك.", { item: "contact", disengaging: true }, { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان", "لا شيء"], chatLanguage: "en" });
check("in the visitor's language (Arabic)", arabic.reply.endsWith(LEAD_STEP_SENTENCES.ar.contact));
const noIntl = ensureLeadStep("What's your WhatsApp number?", { item: "contact", disengaging: false }, { visitorMessages: ["hi, I'm looking into implants", "ok"] });
const onlyShort = ensureLeadStep("Thank you.", { item: "name", disengaging: true }, { visitorMessages: ["طيب", "نعم", "لا"] });
check("only short Arabic messages: still read as Arabic, together", onlyShort.reply.endsWith(LEAD_STEP_SENTENCES.ar.name), onlyShort.reply);
check("a number asked without its international form is completed", noIntl.outcome === "appended" && replyAsksFor(noIntl.reply, "contact"));
const latinOnArabicTenant = ensureLeadStep("Thank you.", { item: "name", disengaging: false }, { visitorMessages: ["hi, I'm looking into implants"], chatLanguage: "Arabic" });
check("an English visitor on an Arabic-language tenant gets the English sentence", latinOnArabicTenant.reply.endsWith(LEAD_STEP_SENTENCES.en.name));
check("no step, nothing changes", ensureLeadStep("Hello.", null, { visitorMessages: ["hi"] }).outcome === "not_needed");
for (const [lang, sentences] of Object.entries(LEAD_STEP_SENTENCES)) {
  check(`every ${lang} sentence passes its own check`, Object.entries(sentences).every(([item, s]) => replyAsksFor(s, item as keyof typeof ASKS)));
}

// ── The state block while a step is due ─────────────────────────────
const history = [GREETING, V("Dental treatment"), A("We offer dental treatments. What would you like help with?"), V("ok")];
const withStep = buildConversationStateBlock(history, [], null, undefined, undefined, undefined, [], { item: "name", disengaging: true }) ?? "";
const withNext = buildConversationStateBlock(history, [], null, undefined, undefined, undefined, [], { item: "next", disengaging: true }) ?? "";
check("the 'next' step says what happens next, and not to wind down", /say plainly what happens next/.test(withNext) && /Do NOT wind down/.test(withNext));
check("the block states the step", /NEXT STEP, decided for this turn: ask for their name/.test(withStep));
check("and says not to close on short answers", /Do NOT close or wind down the conversation/.test(withStep));
check("the offers rule no longer says to offer nothing", !/offer nothing/.test(withStep) && /The next step below is what to ask this turn/.test(withStep));
const shapeHistory = [GREETING, V("a"), A("One line, ending in a question?"), V("b"), A("Another line, ending in a question?"), V("hard")];
const shapeBlock = buildConversationStateBlock(shapeHistory, [], null, undefined, undefined, undefined, [], { item: "name", disengaging: true }) ?? "";
check("the shape rule never demands a statement while a step is due", !/end it on a statement/i.test(shapeBlock));
check("without a step, the block is as before", !/NEXT STEP/.test(buildConversationStateBlock(history, [], null) ?? ""));

// ── The route ───────────────────────────────────────────────────────
const route = readFileSync(join(__dirname, "..", "app", "api", "chat", "route.ts"), "utf8").replace(/\r\n/g, "\n");
check("the route decides the step from the business's own needs and what the lead holds", /const leadStep = nextLeadStep\(\{[\s\S]{0,200}required: requiredLeadItems\(relevantFor\)/.test(route) && /from\("lead_profile"\)\s*\.select\("name, contact_info, qualification_data"\)/.test(route));
check("hands it to the state block", /businessFacts,\n\s+leadStep\n\s+\);/.test(route));
check("checks it after the reply, before the leak check", route.indexOf("ensureLeadStep(") > 0 && route.indexOf("ensureLeadStep(") < route.indexOf("containsInternalState(candidate"));
check("records what decided the turn on its row, apart from the insert", /\.update\(\{ meta \}\)\.eq\("id", assistantRowId\)/.test(route) && route.indexOf(".insert(rowsToInsert)") < route.indexOf(".update({ meta })"));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe next lead detail is decided in code, asked, and checked");
}
