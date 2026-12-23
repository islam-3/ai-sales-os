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
  NUMBER_CHECK,
  collectedItems,
  reasked,
  countNumber,
  ensureWhatsapp,
  photoDeferred,
  WHATSAPP_SENTENCES,
  withoutOwnLines,
  dropName,
  ensureLeads,
  isAcknowledgement,
  knownName,
  LEAD_OFFERS,
  mentionsName,
  mustLead,
  latinLanguageOf,
  statesNextStep,
  reflectionDue,
  reflects,
  sharedSituation,
  visitorGoal,
  sameWords,
  windDownReply,
  WIND_DOWN_ALTERNATE,
  nextLeadStep,
  replyAsksFor,
  requiredLeadItems,
  type LeadKnown,
} from "../lib/lead-steps";
import { assessCoverage, buildConversationStateBlock } from "../lib/conversation-state";
import { withPhotoSetting } from "../lib/coverage-relevance";
import { hasValidPhone, numberLooksInvalid } from "../lib/phone-number";
import { parseTenantSettings } from "../lib/tenant-settings";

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
check("name, understanding them, and contact are always needed", requiredLeadItems(undefined).join() === "name,understand,contact");
check("timing and the photo only where the business calls for them", all.join() === "name,understand,timing,contact,photo" && requiredLeadItems(new Set(["dates"])).join() === "name,understand,timing,contact");

// ── The owner's photo setting decides when set, both ways ───────────
const judged = new Set(["dates"] as const);
check("setting yes: the photo is asked although the material fell short", requiredLeadItems(withPhotoSetting(judged, true)).includes("photo"));
check("setting no: never asked although the material called for it", !requiredLeadItems(withPhotoSetting(new Set(["dates", "photos"] as const), false)).includes("photo"));
check("not set: the judgement from the material stands, either way", !requiredLeadItems(withPhotoSetting(judged, undefined)).includes("photo") && requiredLeadItems(withPhotoSetting(new Set(["photos"] as const), undefined)).includes("photo"));
check("the setting survives a save as a boolean, and anything else is 'not set'", parseTenantSettings({ ask_for_photo: true }).ask_for_photo === true && parseTenantSettings({ ask_for_photo: false }).ask_for_photo === false && parseTenantSettings({ ask_for_photo: "yes" }).ask_for_photo === undefined && !("ask_for_photo" in parseTenantSettings({ ask_for_photo: undefined })));

// ── Short answers and disengagement, in any script ──────────────────
for (const m of ["ok", "okay", "hard", "all", "nothing", "طيب", "لا شيء", "ок", "好", "没有", "tamam", "nada", "okkkk"]) check(`"${m}" is a short answer`, isShortAnswer(m));
for (const m of ["I lost them 5 years ago", "eating and smiling again", "+44 7911 123456", "how much?", "我五年前掉了所有的牙齿", "dental implants"]) check(`"${m}" is not`, !isShortAnswer(m));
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

// After the name: the turn that used to ask nothing asks about them.
const afterName = [...real, A("At Prof Clinic we use Implant Swiss implants. May I take your name?"), V("David")];
check("the name just given: the understand question, in the turn that asked nothing", step(afterName, { ...none, name: true })?.item === "understand", JSON.stringify(step(afterName, { ...none, name: true })));
const nextTurn = [...afterName, A("Thank you, David. What are you hoping to achieve?"), V("okay")];
check("asked once; 'okay' to it is drifting off, so timing comes", step(nextTurn, { ...none, name: true })?.item === "timing", JSON.stringify(step(nextTurn, { ...none, name: true })));
const realAnswer = [...afterName, A("Thank you, David. What are you hoping to achieve?"), V("I want to eat and smile again")];
check("a real answer to it: a turn to take it in, no new ask", step(realAnswer, { ...none, name: true }) === null);
check("never asked twice", step([...realAnswer, A("That matters."), V("ok")], { ...none, name: true })?.item === "timing");

// Disengagement moves to the next step, never to a close.
const drifting = [...nextTurn, A("Implants usually take two visits. Would that suit you?"), V("nothing")];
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
const numberJustGiven = [...nameJustGiven, A("What's the best number, with the country code?"), V("+44 7911 123456"), A("Thanks."), V("ok")];

// ── A number that cannot be real: asked once, never held on ─────────
const soma = [GREETING, V("Dental treatment"), A("May we have your name?"), V("soma"), A("What's the best number to reach you on, with the country code?"), V("+1222222222222222222")];
check("the 19-digit number of 2026-12-03: ask once to double-check it", step(soma, { ...none, name: true }, { required: ["name", "contact"] })?.item === "contact_check");
const checked = [...soma, A(LEAD_STEP_SENTENCES.en.contact_check), V("it's right")];
const afterCheck = step(checked, { ...none, name: true }, { required: ["name", "contact"] });
check("not corrected: never asked again, the conversation goes on", afterCheck?.item !== "contact_check" && afterCheck?.item !== "contact", JSON.stringify(afterCheck));
const fixed = [...soma, A(LEAD_STEP_SENTENCES.en.contact_check), V("sorry, +44 7911 123456"), A("Thank you."), V("ok")];
check("corrected: the contact is done", step(fixed, { ...none, name: true }, { required: ["name", "contact"] })?.item === "next");
check("no country code at all is also checked once", step([...soma.slice(0, -1), V("0532 111 2233")], { ...none, name: true }, { required: ["name", "contact"] })?.item === "contact_check");
check("an invalid number saved on the lead is checked too", step([GREETING, V("hi"), A("Welcome."), V("ok")], { ...none, name: true, contact: true, contactText: "+1222222222222222222" }, { required: ["name", "contact"] })?.item === "contact_check");
check("a valid number is not checked", step([...soma.slice(0, -1), V("+90 532 111 2233")], { ...none, name: true }, { required: ["name", "contact"] })?.item !== "contact_check");
for (const n of ["+44 7911 123456", "+90 532 111 2233", "+7 900 123 4567", "+86 138 0013 8000", "+34 612 345 678", "+49 151 2345 6789", "+966 50 123 4567", "٠٠٩٠ ٥٣٢ ١١١ ٢٢٣٣"]) check(`${n} is valid`, hasValidPhone(n));
for (const n of ["+1222222222222222222", "+44 7700 900123", "+90 532 111 223"]) check(`${n} is not`, !hasValidPhone(n));
check("the lead card flags the impossible number", numberLooksInvalid("+1222222222222222222") && !numberLooksInvalid("+44 7911 123456"));
check("and leaves a number without a country code to its own flag", !numberLooksInvalid("0532 111 2233") && !numberLooksInvalid("anna@example.com") && !numberLooksInvalid(null));

// ── Told unprompted: reflected back, never asked ───────────────────
const SHARE = "I lost most of my teeth years ago and I just want to eat and smile normally again";
const shared = [GREETING, V("Dental treatment"), A("What would you like to change?"), V(SHARE)];
check("a long message that answers no detail request is their situation", sharedSituation(shared) === SHARE);
check("and is due to be reflected this turn", reflectionDue(shared) === SHARE && reflectionDue([...shared, A("Thank you."), V("ok")]) === null);
check("an answer to a detail request is not a share", sharedSituation([GREETING, V("hi"), A("Roughly when would you like to come to Istanbul?"), V("sometime in the spring once my holidays are approved at work")]) === null);
const sharedThenName = [...shared, A("We hear you. May we have your name?"), V("Anna")];
check("so the understand question is skipped", step(sharedThenName, { ...none, name: true })?.item !== "understand");
check("a reply that takes up their words reflects them", reflects("Wanting to eat and smile normally again after years matters.", SHARE) && !reflects("Thank you for your message.", SHARE));
check("in Chinese, by a two-character run", reflects("想正常吃饭很重要。", "我想正常吃饭，不再遮着嘴笑，已经好几年了真的很难受"));
check("their goal for the lead: what they shared", visitorGoal(sharedThenName) === SHARE);
check("or their answer to the understand question", visitorGoal(realAnswer) === "I want to eat and smile again");
check("but not a short shrug", visitorGoal(nextTurn) === null);
const afterNumber = step(numberJustGiven, none, { required: ["name", "contact"] });
check("a number in the conversation counts as the contact", afterNumber?.item === "next", JSON.stringify(afterNumber));
check("'nothing really', once everything is in, is brief: the next step", step([...numberJustGiven.slice(0, -1), V("nothing really")], none, { required: ["name", "contact"] })?.item === "next");

// ── The production smoke run of 2026-12-14 ──────────────────────────
const SMOKE_12 = "No problem, David. Our implant package includes a five-star hotel. Do you have any medical conditions or take any medications that our dental team should know about?";
const nextAdded = ensureLeadStep(SMOKE_12, { item: "next", disengaging: true }, { visitorMessages: ["hi, looking into implants", "ok'"] });
check(
  "the next step added: the reply's own closing question goes, so it ends on the next step",
  nextAdded.reply === `No problem, David. Our implant package includes a five-star hotel.\n\n${LEAD_STEP_SENTENCES.en.next}`,
  nextAdded.reply
);
const nextOnlyQ = ensureLeadStep("هل لديك أي حالات صحية؟", { item: "next", disengaging: true }, { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان", "تمام"] });
check("a reply that was only a question: the next-step sentence alone", nextOnlyQ.reply === LEAD_STEP_SENTENCES.ar.next, nextOnlyQ.reply);
const nextStated = ensureLeadStep("Thanks, David. Our team will contact you on the number you gave. Anything else on your mind?", { item: "next", disengaging: true }, { visitorMessages: ["hi, looking into implants", "ok"] });
check("a reply that stated it itself is left alone", nextStated.outcome === "model_asked");
const nextStatement = ensureLeadStep("Thanks, David.", { item: "next", disengaging: true }, { visitorMessages: ["hi, looking into implants", "ok"] });
check("a reply with no question keeps all of itself", nextStatement.reply === `Thanks, David.\n\n${LEAD_STEP_SENTENCES.en.next}`);

// ── prof-clinic, 2026-12-14, visitor "Soso" (an engaged visitor) ────
const SOSO: T[] = [
  GREETING,
  V("Dental treatment"),
  A("We offer dental treatments including implants, crowns and teeth whitening. What are you hoping to change about your smile?"),
  V("implants"),
  A("Dental implants can replace missing teeth. May we have your name?"),
  V("soso"),
  A("Nice to meet you, Soso. What's the main thing you're hoping to achieve, and how is the current situation affecting you?"),
  V("i want to get back my applity to eat ad smile confindently"),
  A("You want to be able to eat comfortably again and smile with confidence, Soso. We understand how much that can matter in everyday life."),
  V("yes"),
  A("Getting back to enjoying food and smiling without worry is important. Roughly when would you like to come to Istanbul for treatment?"),
  V("next month"),
  A("Next month gives us a timeframe to work with, Soso. How many teeth are you missing?"),
  V("all"),
];
const sosoStep = step(SOSO, { ...none, name: true });
check("1. 'next month' answered timing: it is never asked again (it was, turn 7)", sosoStep?.item !== "timing", JSON.stringify(sosoStep));
check("a short answer can be an answer; an acknowledgement is not", !isAcknowledgement("next month") && !isAcknowledgement("March") && isAcknowledgement("ok") && isAcknowledgement("okkkk") && isAcknowledgement("طيب") && isAcknowledgement("好的") && isAcknowledgement("Yes!"));
check("'ok' to the timing question still leaves it open", step([...SOSO.slice(0, 11), V("ok"), A("Implants take two visits."), V("ok")], { ...none, name: true })?.item === "timing");

// Turn 14: everything in, "no" to a question that mentioned the photo. The next step, not a pause.
const sosoEnd = [...SOSO, A("What's the best number, with the country code?"), V("+44 7911 123456"), A("Could you share a photo here?"), V("[Photo attached: x.jpg]"), A("Thank you for sharing the photo, Soso. Are there any health conditions we should know about?"), V("no")];
check("2. everything in and a brief answer: the next step, even after a reply that mentioned the photo", step(sosoEnd, { name: true, contact: true, photoSent: true })?.item === "next", JSON.stringify(step(sosoEnd, { name: true, contact: true, photoSent: true })));

// The model's own wording of the next step.
const sosoFinal = "We're glad that sounds good, Soso. Our team will review your details and contact you on the number you gave.";
check("3. 'Our team will review your details and contact you…' is the next step stated", statesNextStep(sosoFinal));
check("so the fixed sentence is not added again", ensureLeadStep(sosoFinal, { item: "next", disengaging: true }, { visitorMessages: ["implants", "great"] }).outcome === "model_asked");
check("still not a mere 'our team will need to assess'", !statesNextStep("Our team will need to assess your case before confirming a treatment plan."));

// Dead ends: the reflection, the apology, the hotel reply.
const leadsCtx = { visitorMessages: ["implants", "soso", "i want to get back my ability to eat and smile confidently"], previousReplies: [] as string[] };
const reflectionTurn = ensureLeads("You want to be able to eat comfortably again and smile with confidence. We understand how much that can matter in everyday life.", leadsCtx);
check("4. a reply ending on a statement gets a light offer", reflectionTurn.outcome === "appended" && reflectionTurn.reply.endsWith(LEAD_OFFERS.en[0]), reflectionTurn.reply);
check("never the same offer twice running", ensureLeads("Thank you.", { ...leadsCtx, previousReplies: [reflectionTurn.reply] }).reply.endsWith(LEAD_OFFERS.en[1]));
check("a reply with a question is left alone", ensureLeads("Roughly when would you like to come?", leadsCtx).outcome === "not_needed");
check("in their language", ensureLeads("شكراً لك.", { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان"], previousReplies: [] }).reply.endsWith(LEAD_OFFERS.ar[0]));
for (const [lang, [a, b]] of Object.entries(LEAD_OFFERS)) check(`both ${lang} offers end on a question and differ`, /[?？؟]$/.test(a) && /[?？؟]$/.test(b) && a !== b);
const lead = (hist: T[], s: Parameters<typeof mustLead>[0]["step"] = null, extra = {}) => mustLead({ step: s, history: hist, hesitationRepeated: false, impatient: false, priceStepDue: false, ...extra });
check("must lead on a pause turn before the close", lead(SOSO));
check("not on the close itself, nor in the wind-down", !lead(SOSO, { item: "next", disengaging: true }) && !lead(SOSO, { item: "wind_down", disengaging: true }));
check("not once the next step has been stated", !lead([...SOSO, A(sosoFinal), V("great")]));
check("not when they asked for room twice, are impatient, or asked a price", !lead(SOSO, null, { hesitationRepeated: true }) && !lead(SOSO, null, { impatient: true }) && !lead(SOSO, null, { priceStepDue: true }));

// The name.
check("the name, from the lead or from the answer to the ask", knownName(SOSO, null) === "soso" && knownName(SOSO, "Soso") === "Soso" && knownName([GREETING, V("hi")], null) === null);
const prevTwo = ["Nice to meet you, Soso. What are you hoping for?", "You want to eat comfortably again, Soso."];
check("5. not in a reply when one of the two before used it", dropName("Next month gives us a timeframe to work with, Soso. How many teeth are you missing?", "soso", prevTwo).reply === "Next month gives us a timeframe to work with. How many teeth are you missing?");
check("at the start of a sentence, the next word is capitalised", dropName("Thank you. Soso, could you share a photo?", "Soso", prevTwo).reply === "Thank you. Could you share a photo?");
// The local run of 2026-12-15: "That's okay, David; we understand…" right after "That sounds hard, David".
check("a semicolon after the name", dropName("That’s okay, David; we understand you don’t have a photo.", "David", ["That sounds hard, David, especially…"]).reply === "That’s okay; we understand you don’t have a photo.");
check("an em dash after the name", dropName("You’re right, Soso—you already said next month.", "Soso", prevTwo).reply === "You’re right—you already said next month.");
check("Arabic: 'يا خالد'", dropName("شكراً يا خالد. هل لديك صورة؟", "خالد", ["أهلاً يا خالد"]).reply === "شكراً. هل لديك صورة؟");
check("Chinese: '王伟，'", dropName("王伟，您大概什么时候过来？", "王伟", ["好的，王伟。"]).reply === "您大概什么时候过来？");
// The 5-case run of 2026-12-14: "好的，王伟。" in reply after reply.
check("Chinese: '好的，王伟。'", dropName("好的，王伟。祝您今天愉快。", "王伟", ["不客气，王伟。"]).reply === "好的。祝您今天愉快。");
check("Chinese: '不客气，王伟，'", dropName("不客气，王伟，祝您一切顺利！", "王伟", ["好的，王伟。"]).reply === "不客气，祝您一切顺利！");
check("kept when neither of the two before used it, so the reply after it is learned keeps it", dropName("Nice to meet you, Soso.", "soso", ["May we have your name?", "Dental implants can replace missing teeth."]).dropped === false);
check("kept when it was used three replies back only", dropName("Thank you, Soso.", "Soso", ["Thanks, Soso.", "Next month works.", "How many teeth?"]).dropped === false);
check("a name with a regex character is matched literally", dropName("Thank you, J.R.", "J.R", ["Hello, J.R."]).dropped === true && !mentionsName("Thank you, JAR.", "J.R"));
check("a name inside a longer word is not the name", !mentionsName("Sosonia", "Soso"));

// ── Where to send the photo (re-check of 2026-12-14, turn 10) ───────
const WA = "(+90) 542 150 1222";
const askedPhoto = [GREETING, V("implants"), A("Thanks, Soso. Could you share a photo of your teeth so our team can give you a more accurate answer?")];
check("the photo asked for, and a message that is not one: deferred", photoDeferred([...askedPhoto, V("I'll send it on WhatsApp later")]));
check("whatever they wrote, without reading it", photoDeferred([...askedPhoto, V("i don't have")]) && photoDeferred([...askedPhoto, V("ok")]));
check("not when the photo arrived", !photoDeferred([...askedPhoto, V("[Photo attached: a/b.jpg]")]));
check("not when the last reply did not ask for one", !photoDeferred([GREETING, V("implants"), A("Thank you for sharing the photo."), V("ok")]));
const deferred = ensureWhatsapp("That's fine. How long would you be able to stay on each visit?", WA, { visitorMessages: ["implants", "I'll send it on WhatsApp later"] });
check("the reply gains the business's WhatsApp number", deferred.outcome === "appended" && countNumber(deferred.reply, WA) === 1 && deferred.reply.endsWith(WHATSAPP_SENTENCES.en.replace("{number}", WA)), deferred.reply);
check("once: a reply that gave it, in any spacing, is left alone", ensureWhatsapp("Send it to +90 542 150 1222 on WhatsApp.", WA, { visitorMessages: ["ok"] }).outcome === "model_gave");
check("never a number of our own: not set, nothing added", ensureWhatsapp("That's fine.", undefined, { visitorMessages: ["ok"] }).reply === "That's fine." && ensureWhatsapp("That's fine.", "", { visitorMessages: ["ok"] }).outcome === "not_set");
check("in their language", ensureWhatsapp("لا بأس.", WA, { visitorMessages: ["مرحبا، أفكر في زراعة الأسنان", "ما عندي"] }).reply.endsWith(WHATSAPP_SENTENCES.ar.replace("{number}", WA)));
check("counted however it is written, in any script", countNumber("واتساب: ‎+٩٠ ٥٤٢ ١٥٠ ١٢٢٢", WA) === 1 && countNumber("call 905421501222 or 905421501222", WA) === 2 && countNumber("+90 542 150 12223", WA) === 0);
for (const [lang, s] of Object.entries(WHATSAPP_SENTENCES)) check(`the ${lang} sentence carries the number once and asks nothing`, countNumber(s.replace("{number}", WA), WA) === 1 && !/[?？؟]/.test(s));

// The production smoke run of 2026-12-15: our own WhatsApp line ("send the photo")
// read as asking for a photo, so it was added to every reply and every step stalled.
const OWN = WHATSAPP_SENTENCES.en.replace("{number}", WA);
const looped = [
  GREETING, V("Dental treatment"), A("May we have your name?"), V("David"), A("What are you hoping to achieve?"), V("to eat properly"),
  A("Roughly when would you like to come?"), V("maybe in March"), A("Would you like to share an X-ray on WhatsApp?"), V("i don't have"),
  A(`That's okay. Are you missing all your teeth?\n\n${OWN}`), V("hard"),
];
check("after our WhatsApp line, the photo is not deferred again", !photoDeferred(looped));
const unstalled = step(looped, { ...none, name: true });
check("and the steps go on: the contact is asked", unstalled?.item === "contact", JSON.stringify(unstalled));
check("our line is ignored as an ask, in any language", !ASKS.photo.test(withoutOwnLines(`Thanks.\n\n${WHATSAPP_SENTENCES.ar.replace("{number}", WA)}`)) && withoutOwnLines(`Thanks.\n\n${OWN}`) === "Thanks.");
check("not after a photo arrived, though a later reply mentions it", !photoDeferred([...askedPhoto, V("[Photo attached: a/b.jpg]"), A("Thank you for sharing the photo. Any health conditions?"), V("no")]));
check("not a photo mentioned again later", !photoDeferred([...askedPhoto, V("later"), A("No need to send a photo now. Would you like to know more?"), V("ok")]));
const goalAnswered = [GREETING, V("Dental treatment"), A("What would you like to improve about your smile?"), V("implants"), A("May we have your name?"), V("David"), A("What's the main thing you're hoping to achieve, and how is it affecting you?"), V("I just want to eat properly and stop hiding my smile")];
check("a real answer about their goal still gets its turn to be taken in", step(goalAnswered, { ...none, name: true }) === null, JSON.stringify(step(goalAnswered, { ...none, name: true })));
check("the number is given once in the conversation, not once a turn", ensureWhatsapp("Are you missing all your teeth?", WA, { visitorMessages: ["ok"], previousReplies: [`That is okay.\n\n${OWN}`] }).outcome === "already_given");

// ── The production smoke run of 2026-12-15, engaged case ────────────
const quote = [GREETING, V("implants"), A("May we have your name?"), V("Soso"), A("Roughly when would you like to come?"), V("next month"), A("What's your WhatsApp number, with the country code?"), V("+44 7911 123456")];
const known7 = collectedItems(quote, none);
check("what was given is read from the conversation: name, number, timing", known7.join() === "name,contact,timing", known7.join());
check("'leave your name and full WhatsApp number' asks again for both", reasked("For an accurate quote, could you attach a photo of your mouth here and leave your name and full WhatsApp number with country code?", known7).join() === "name,contact");
check("asking to double-check the number is not a re-ask", reasked(LEAD_STEP_SENTENCES.en.contact_check, known7).length === 0);
check("a statement naming them is not a re-ask", reasked("Thanks for your name and number.", known7).length === 0);
check("our own WhatsApp line is not a re-ask", reasked(`Thanks.\n\n${WHATSAPP_SENTENCES.en.replace("{number}", WA)}`, known7).length === 0);
check("timing is known only once answered", !collectedItems([GREETING, V("hi"), A("Roughly when would you like to come?"), V("ok")], none).includes("timing"));
const knownBlock = buildConversationStateBlock(quote, [], null, undefined, undefined, undefined, [], null, null, false, known7) ?? "";
check("the state block says never to ask for them again", /never ask for it again/.test(knownBlock) && /their name, their phone\/WhatsApp number, when they would like to come/.test(knownBlock));
// "no" in the wind-down is an answer.
check("'Sorry, we may have misunderstood you. We'll leave it there for now.' after 'no': nothing of it is kept", windDownReply("Sorry, we may have misunderstood you. We'll leave it there for now.", "no") === "");
check("so the warm line replies", ensureLeadStep("Sorry, we may have misunderstood you. We'll leave it there for now.", { item: "wind_down", disengaging: true }, { visitorMessages: ["implants", "no"], previousReply: "Thank you." }).reply === LEAD_STEP_SENTENCES.en.wind_down);
check("a warm reply is kept", windDownReply("No problem at all. Take care!", "no") === "No problem at all. Take care!");
check("in Arabic too", windDownReply("عذراً على سوء الفهم. نتمنى لك يوماً طيباً.", "لا") === "نتمنى لك يوماً طيباً.");

// ── Found in the 9-case run of 2026-12-04 ───────────────────────────
check("a Chinese request for the number is not the next step stated", !statesNextStep("王伟，哪个号码最方便我们的团队联系您？请提供带国家代码的完整国际号码，因为团队可能从国外联系您。"));
check("the Chinese next-step sentence is", statesNextStep(LEAD_STEP_SENTENCES.zh.next));
for (const [lang, set] of Object.entries(LEAD_STEP_SENTENCES)) check(`no ${lang} contact request counts as the next step`, !statesNextStep(set.contact));
const spanish = ensureLeadStep("Mucho gusto, Carlos; nos alegra que nos hayas contado que estás interesado en implantes dentales.", { item: "understand", disengaging: false }, { visitorMessages: ["Tratamiento dental", "implantes dentales", "Carlos"], chatLanguage: "en" });
check("a Spanish visitor on an English-language tenant gets the Spanish sentence", spanish.reply.endsWith(LEAD_STEP_SENTENCES.es.understand), spanish.reply);
const turkish = ensureLeadStep("Memnun oldum Mehmet, implant tedavisi için size yardımcı olabiliriz.", { item: "understand", disengaging: false }, { visitorMessages: ["Diş tedavisi", "implant", "Mehmet"], chatLanguage: "en" });
check("and a Turkish one the Turkish sentence", turkish.reply.endsWith(LEAD_STEP_SENTENCES.tr.understand), turkish.reply);
check("an English reply stays English", latinLanguageOf("Nice to meet you, David. We use Implant Swiss implants for your treatment.") === "en");
check("too little to tell: no guess", latinLanguageOf("Carlos") === null);
const askedAnyway = [...shared, A("We hear you. What has that been like for you?"), V("same as I said")];
check("their goal: what they shared, even if asked anyway", visitorGoal(askedAnyway) === SHARE);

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
const withReflection = buildConversationStateBlock(shared, [], null, undefined, undefined, undefined, [], null, SHARE) ?? "";
check("the block asks to reflect their words back", withReflection.includes("reflecting it back specifically") && withReflection.includes(SHARE));
const withCheck = buildConversationStateBlock(history, [], null, undefined, undefined, undefined, [], { item: "contact_check", disengaging: false }) ?? "";
check("the check step says once, and not to hold the conversation", /Ask them once/.test(withCheck) && /Do not hold the conversation/.test(withCheck));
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
check("hands it to the state block, with the reflection, the lead rule and what is known", /businessFacts,\n\s+leadStep,\n\s+reflection,\n\s+leads && leadStep === null,\n\s+collected,\n\s+teamAllowed,\n\s+photoAsk\n\s+\);/.test(route));
check("a re-ask is recorded on the turn, not rewritten", /reasked: reasked\(reply, collected\)/.test(route));
check("every reply leads until the close, then the name rule, before the leak check", route.indexOf("ensureLeads(beforeLeads") > 0 && route.indexOf("dropName(") > route.indexOf("ensureLeads(beforeLeads") && route.indexOf("dropName(") < route.indexOf("containsInternalState(candidate"));
check("what they did is on the turn's meta", /leadsOutcome: ledOn\.outcome/.test(route) && /nameDropped: true/.test(route));
check("the route gives it after the lead step and before the lead rule", route.indexOf("ensureWhatsapp(led.reply") > route.indexOf("ensureLeadStep(") && route.indexOf("ensureWhatsapp(led.reply") < route.indexOf("ensureLeads(beforeLeads") && /tenant\.settings\.contact\?\.whatsapp/.test(route));
check("the photo setting decides over the judgement", /withPhotoSetting\([\s\S]{0,200}tenant\.settings\.ask_for_photo/.test(route));
check("the saved number reaches the validity check", /contactText: leadSoFar\?\.contact_info/.test(route));
check("their goal lands on the lead, from the transcript", /const goal = visitorGoal\(turns\);\n\s+if \(goal\) qualificationUpdates\.visitor_goal = goal;/.test(route));
check("whether the reply reflected them is recorded", /reflection: reflects\(reply, reflection\)/.test(route));
check("hands the check the reply just sent", /previousReply: \[\.\.\.\(history \?\? \[\]\)\]\.reverse\(\)\.find\(\(row\) => row\.role === "assistant"\)\?\.content/.test(route));
check("checks it after the reply, before the leak check", route.indexOf("ensureLeadStep(") > 0 && route.indexOf("ensureLeadStep(") < route.indexOf("containsInternalState(candidate"));
check("records what decided the turn on its row, apart from the insert", /\.update\(\{ meta \}\)\.eq\("id", assistantRowId\)/.test(route) && route.indexOf(".insert(rowsToInsert)") < route.indexOf(".update({ meta })"));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe next lead detail is decided in code, asked, and checked");
}
