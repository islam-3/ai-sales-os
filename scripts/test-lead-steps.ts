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
  sameWords,
  windDownReply,
  WIND_DOWN_ALTERNATE,
  nextLeadStep,
  replyAsksFor,
  requiredLeadItems,
  type LeadKnown,
} from "../lib/lead-steps";
import { assessCoverage, buildConversationStateBlock } from "../lib/conversation-state";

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
check("nothing left to ask and a real message: no step", step([...real.slice(0, 3), V("what does the warranty cover for implants?")], { name: true, contact: true, photoSent: true }, { required: ["name", "contact", "photo"] }) === null);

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

// ── After the next step is stated: the conversation may end ─────────
const stated = [...complete, A("Thanks. " + LEAD_STEP_SENTENCES.en.next), V("ok")];
const wd = step(stated, allKnown, { required: ["name", "contact", "photo"] });
check("the next step stated once: from then on, wind down", wd?.item === "wind_down", JSON.stringify(wd));
check("and the 'next' step is never due twice", step([...stated, A("You're welcome."), V("ok")], allKnown, { required: ["name", "contact", "photo"] })?.item === "wind_down");
check(
  "a wind-down reply loses the repeated next step and its new question",
  windDownReply("You're welcome, David. How many days could you stay? Our team will contact you on the number you gave.", "ok") === "You're welcome, David."
);
check("but keeps a question when they asked something real", windDownReply("It is covered for life. Would you like the details?", "what does the warranty cover for implants?") === "It is covered for life. Would you like the details?");
const emptied = ensureLeadStep("Our team will contact you on the number you gave. Anything else?", { item: "wind_down", disengaging: true }, { visitorMessages: ["hi, looking into implants", "ok"] });
check("nothing left of the reply: a short warm line instead", emptied.outcome === "trimmed" && emptied.reply === LEAD_STEP_SENTENCES.en.wind_down, emptied.reply);
const arWind = ensureLeadStep("شكرًا يا خالد. هل لديك أي حالات صحية؟ سيتواصل معك فريقنا على الرقم الذي شاركته.", { item: "wind_down", disengaging: true }, { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان", "تمام"] });
check("in Arabic too (؟)", arWind.reply === "شكرًا يا خالد.", arWind.reply);
for (const [lang, set] of Object.entries(LEAD_STEP_SENTENCES)) check(`the ${lang} wind-down line asks nothing and states nothing again`, windDownReply(set.wind_down, "ok") === set.wind_down);

// The wind-down of 2026-11-29: "👍", "👍", "Take care." four times.
const wdCtx = (previousReply: string) => ({ visitorMessages: ["hi, looking into implants", "ok"], previousReply });
const thumbs = ensureLeadStep("👍", { item: "wind_down", disengaging: true }, wdCtx("Take care, David."));
check("an emoji-only wind-down reply becomes a line in words", thumbs.reply === LEAD_STEP_SENTENCES.en.wind_down, thumbs.reply);
const again = ensureLeadStep("Take care, David.", { item: "wind_down", disengaging: true }, wdCtx("Take care, David!"));
check("the reply just sent is not sent again", again.reply === LEAD_STEP_SENTENCES.en.wind_down, again.reply);
const twiceFixed = ensureLeadStep("😊", { item: "wind_down", disengaging: true }, wdCtx(LEAD_STEP_SENTENCES.en.wind_down));
check("nor the fixed line twice running: the alternate", twiceFixed.reply === WIND_DOWN_ALTERNATE.en, twiceFixed.reply);
check("a fresh reply in words is left alone", ensureLeadStep("Take care, David.", { item: "wind_down", disengaging: true }, wdCtx("You're very welcome.")).outcome === "model_asked");
const arRose = ensureLeadStep("🌷", { item: "wind_down", disengaging: true }, { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان", "طيب"], previousReply: "بكل سرور يا خالد 🌷" });
check("in Arabic too", arRose.reply === LEAD_STEP_SENTENCES.ar.wind_down, arRose.reply);
for (const [lang, line] of Object.entries(WIND_DOWN_ALTERNATE)) check(`the ${lang} alternate differs from the first line and asks nothing`, !sameWords(line, LEAD_STEP_SENTENCES[lang as keyof typeof LEAD_STEP_SENTENCES].wind_down) && windDownReply(line, "ok") === line);

// The Arabic double question of 2026-11-29.
check("the model's Arabic timing wording counts as asking", replyAsksFor("متى تقريباً تودّ القدوم إلى إسطنبول للعلاج؟", "timing"));
const onlyQ = ensureLeadStep("كم سنّاً فقدت؟", { item: "timing", disengaging: true }, { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان", "تمام"] });
check("a reply that is only another question becomes the fixed sentence alone, one question", onlyQ.reply === LEAD_STEP_SENTENCES.ar.timing, onlyQ.reply);

// ── What the conversation shows counts, not only the saved lead ─────
const nameJustGiven = [GREETING, V("Dental treatment"), A("May we have your name?"), V("David"), A("Nice to meet you, David."), V("okay")];
check("a name given right after the ask is not asked again, before the lead is saved", step(nameJustGiven)?.item !== "name", JSON.stringify(step(nameJustGiven)));
const numberJustGiven = [...nameJustGiven, A("What's the best number, with the country code?"), V("+44 7700 900123"), A("Thanks."), V("ok")];
const afterNumber = step(numberJustGiven, none, { required: ["name", "contact"] });
check("a number in the conversation counts as the contact", afterNumber?.item === "next", JSON.stringify(afterNumber));
check("'nothing really', once everything is in, is brief: the next step", step([...numberJustGiven.slice(0, -1), V("nothing really")], none, { required: ["name", "contact"] })?.item === "next");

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
const withWind = buildConversationStateBlock(history, [], null, undefined, undefined, undefined, [], { item: "wind_down", disengaging: true }) ?? "";
check("the wind-down step says to ask nothing new", /ask nothing new/.test(withWind) && /do not say again/.test(withWind));
check("without a step, the block is as before", !/NEXT STEP/.test(buildConversationStateBlock(history, [], null) ?? ""));

// ── A coverage topic is asked at most twice ─────────────────────────
const stay = (n: number): T[] => Array.from({ length: n }, () => [A("How many days could you stay in Istanbul on each visit?"), V("ok")]).flat();
const gapsAfter = (n: number) => assessCoverage([GREETING, V("implants"), ...stay(n)], [], new Set(["duration"]), new Set()).gaps.map((g) => g.id);
check("how long they can stay, asked once and unanswered: still open", gapsAfter(1).includes("duration"));
check("asked twice: let go", !gapsAfter(2).includes("duration"));
const arStay = assessCoverage([GREETING, V("زراعة"), A("كم يومًا تستطيع البقاء؟"), V("طيب"), A("كم يومًا تستطيع البقاء في كل زيارة؟"), V("تمام")], [], new Set(["duration"]), new Set()).gaps.map((g) => g.id);
check("in Arabic too", !arStay.includes("duration"));

// ── The route ───────────────────────────────────────────────────────
const route = readFileSync(join(__dirname, "..", "app", "api", "chat", "route.ts"), "utf8").replace(/\r\n/g, "\n");
check("the route decides the step from the business's own needs and what the lead holds", /const leadStep = nextLeadStep\(\{[\s\S]{0,200}required: requiredLeadItems\(relevantFor\)/.test(route) && /from\("lead_profile"\)\s*\.select\("name, contact_info, qualification_data"\)/.test(route));
check("hands it to the state block", /businessFacts,\n\s+leadStep\n\s+\);/.test(route));
check("hands the check the reply just sent", /previousReply: \[\.\.\.\(history \?\? \[\]\)\]\.reverse\(\)\.find\(\(row\) => row\.role === "assistant"\)\?\.content/.test(route));
check("checks it after the reply, before the leak check", route.indexOf("ensureLeadStep(") > 0 && route.indexOf("ensureLeadStep(") < route.indexOf("containsInternalState(candidate"));
check("records what decided the turn on its row, apart from the insert", /\.update\(\{ meta \}\)\.eq\("id", assistantRowId\)/.test(route) && route.indexOf(".insert(rowsToInsert)") < route.indexOf(".update({ meta })"));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe next lead detail is decided in code, asked, and checked");
}
