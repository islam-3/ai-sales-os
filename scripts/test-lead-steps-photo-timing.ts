// Two lead-step bugs found live on test-clinic, 2026-12-16 (visitor "Naro"),
// replayed offline.
//
//   npx tsx scripts/test-lead-steps-photo-timing.ts
//
// FREE. Pure functions; no model, no database. The conversation below is
// the stored one, turn for turn.
//
//  1. A photo turn is stored as "[Photo attached: <tenant>/<session>/<Date.now()>-<name>]".
//     Its 13-digit timestamp read as a phone number: after a valid number a
//     photo became the "latest number" (contact_check), and a photo sent
//     before any number counted as the contact given.
//  2. "Whenever you want" answered the timing question, and the reply after
//     the number asked "Which month would you be able to come…?" anyway.
//     reasked() flagged it (meta.reasked = ["timing"]) but only recorded it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  collectedItems,
  ensureLeads,
  ensureLeadStep,
  mustLead,
  nextLeadStep,
  reasked,
  withoutReaskedTiming,
  requiredLeadItems,

  type LeadKnown,
} from "../lib/lead-steps";
import { hasContactDetails } from "../lib/conversation-state";
import { hasValidPhone, needsCountryCode } from "../lib/phone-number";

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
const required = requiredLeadItems(new Set(["dates", "photos"]));
const PHOTO = V("[Photo attached: 89535c40-d50c-4a3d-8cc9-e4c8ff4751a6/d8fcbb3e-a8ae-4097-811e-23e62aecf46f/1797416316277-image.jpg]");
const NUMBER = "+905521595286";

// What the route derives from the conversation before asking for a step.
const known = (history: T[]): LeadKnown => ({
  name: false,
  contact: hasContactDetails(history),
  photoSent: history.some((t) => t.role === "user" && t.content.includes("[Photo attached:")),
});
const stepAt = (history: T[]) =>
  nextLeadStep({ history, required, known: known(history), hesitating: false, hesitationRepeated: false, impatient: false, priceStepDue: false });

// The conversation up to the number, as stored.
const toNumber: T[] = [
  A("أهلاً! نحن TEST — Prof Clinic في اسطنبول. كيف يمكننا مساعدتك اليوم؟"),
  V("Hi"),
  A("Hi! Our team combines 15 years of medical experience with personalised care. What brought you to us today?"),
  V("My teeth"),
  A("We can help with a range of dental concerns, from missing teeth to improving a smile’s appearance.\n\nMay I take your name?"),
  V("Naro"),
  A("Nice to meet you, Naro. We understand you’d like help with your teeth.\n\nWhat are you hoping to change about your smile?"),
  V("My missing teth"),
  A("Missing teeth can affect everyday things like eating and smiling. Would you like me to explain how the process works?"),
  V("Yes"),
  A("Dental implants usually involve two visits: during the first 5-day visit, we place the implants and provide temporary dentures. After a 4-month healing period, you return for 7 days for the crowns. Roughly when would you like to come to Istanbul?"),
  V("Whenever you want"),
  A("That gives us flexibility, Naro. We’d first need to understand your dental situation so our team can assess the right options for you.\n\nHow many teeth are you missing?"),
  V("A lot"),
  A("Thank you for telling us. Missing a lot of teeth can make everyday things harder.\n\nWhat’s the best number to reach you on? Please include the full country code, as our team may contact you from abroad."),
  V(NUMBER),
];
const REASK = "Thank you. Which month would you be able to come to Istanbul for the first visit?";

// ── Bug 1: the photo marker is not a number ─────────────────────────
console.log("Bug 1: photo marker");
check("the number itself is valid (libphonenumber-js)", hasValidPhone(NUMBER));
check("a photo alone is not a number or contact details", !hasContactDetails([PHOTO]) && !hasValidPhone(PHOTO.content) && !needsCountryCode(PHOTO.content));

const afterPhoto = [...toNumber, A(REASK), V("Whenever you want"), A("Thank you, Naro. Could you share a photo here?"), PHOTO];
check("Naro: after a valid number, a photo does not trigger contact_check", stepAt(afterPhoto)?.item !== "contact_check", JSON.stringify(stepAt(afterPhoto)));
check("Naro: the contact stays given after the photo", collectedItems(afterPhoto, known(afterPhoto)).includes("contact"));
check("Naro: the number is not asked for again", stepAt(afterPhoto)?.item !== "contact");

const withCaption = [...toNumber.slice(0, -1), V(`${NUMBER}\n\n${PHOTO.content}`)];
check("a number and a photo in one message: still valid, no contact_check", stepAt([...withCaption, A("Thank you."), V("Ok")])?.item !== "contact_check");

// A photo BEFORE any number: contact is not given, so it is asked.
const photoFirst: T[] = [
  ...toNumber.slice(0, 11),
  V("Next month"),
  A("Lovely. If you can, a photo would help the team. Could you share one here?"),
  PHOTO,
];
check("photo first: contact is not counted as given", !collectedItems(photoFirst, known(photoFirst)).includes("contact"));
// The turn right after an answered ask is a breathing turn (null); the next one asks.
check("photo first: no contact_check on the photo turn", stepAt(photoFirst)?.item !== "contact_check", JSON.stringify(stepAt(photoFirst)));
const photoFirstNext = [...photoFirst, A("Thank you, the team will look at it."), V("Ok great")];
check("photo first: the number is asked for on the next turn", stepAt(photoFirstNext)?.item === "contact", JSON.stringify(stepAt(photoFirstNext)));
const photoFirstThenNumber = [...photoFirst, A("Thank you for the photo.\n\nWhat’s the best number to reach you on? Please include the full country code."), V(NUMBER)];
check("photo first, then a valid number: contact given, no contact_check", collectedItems(photoFirstThenNumber, known(photoFirstThenNumber)).includes("contact") && stepAt(photoFirstThenNumber)?.item !== "contact_check");

// ── Bug 2: a flexible answer counts, and the question is dropped ────
console.log("Bug 2: timing re-asked");
const collected = collectedItems(toNumber, known(toNumber));
check("Naro: timing is collected after 'Whenever you want'", collected.includes("timing"), collected.join());
check("Naro: reasked() flags the production reply", reasked(REASK, collected).includes("timing"));
const fixed = withoutReaskedTiming(REASK, collected);
check("Naro: the timing question is removed from that reply", !/month|when/i.test(fixed) && /Thank you/.test(fixed), JSON.stringify(fixed));
check("a reply that is only the timing question is not served empty", withoutReaskedTiming("Roughly when would you like to come?", collected).length > 0);
check("a timing question is kept while timing is not collected", withoutReaskedTiming(REASK, []) === REASK);
check("other questions in the reply are kept", withoutReaskedTiming("Thank you.\n\nWhich month suits you?\n\nDo you have any allergies?", collected).includes("allergies"));
check("a statement is kept", withoutReaskedTiming("Timing is flexible, noted. Thank you.", collected) === "Timing is flexible, noted. Thank you.");

// ── After the drop, the reply still ends on a next step ─────────────
// The route's order: drop the re-asked timing, ensureLeadStep (none this
// turn), then ensureLeads (the must-lead fallback).
console.log("After the drop");
const visitorOf = (h: T[]) => h.filter((t) => t.role === "user").map((t) => t.content);
const previousOf = (h: T[]) => h.filter((t) => t.role === "assistant").map((t) => t.content);
const servedAfterDrop = (history: T[], reply: string, chatLanguage?: string) => {
  const col = collectedItems(history, known(history));
  const step = stepAt(history);
  const dropped = withoutReaskedTiming(reply, col);
  const led = ensureLeadStep(dropped, step, { visitorMessages: visitorOf(history), chatLanguage });
  const leads = mustLead({ step, history, hesitationRepeated: false, impatient: false, priceStepDue: false });
  const final = leads ? ensureLeads(led.reply, { visitorMessages: visitorOf(history), chatLanguage, previousReplies: previousOf(history) }).reply : led.reply;
  return { dropped, leads, final };
};
const naro = servedAfterDrop(toNumber, REASK);
check("Naro: this turn must lead", naro.leads === true);
check("Naro: 'Thank you.' alone is what the drop leaves", naro.dropped === "Thank you.", JSON.stringify(naro.dropped));
check("Naro: the served reply keeps 'Thank you.' and ends on a question", /^Thank you\./.test(naro.final) && /[?？؟]\s*$/.test(naro.final), JSON.stringify(naro.final));
check("Naro: the served reply does not ask for the timing", !/month|when would you/i.test(naro.final));
const arHistory: T[] = [A("أهلاً! كيف يمكننا مساعدتك؟"), V("أسناني"), A("متى تقريباً تود القدوم إلى إسطنبول؟"), V("في أي وقت"), A("ما رقمك؟ يرجى إضافة رمز الدولة."), V("+905521595286")];
const ar = servedAfterDrop(arHistory, "شكراً لك. في أي شهر يمكنك القدوم؟", "ar");
check("Arabic: the timing question is dropped and the fallback offer is in Arabic", !/شهر/.test(ar.final) && /[؟?]\s*$/.test(ar.final) && /[\u0600-\u06FF]/.test(ar.final.split("\n").pop() ?? ""), JSON.stringify(ar.final));
const routeSrc = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
check("the route drops the question before the lead step and before the must-lead fallback", routeSrc.indexOf("withoutReaskedTiming(singleQuestion") > 0 && routeSrc.indexOf("withoutReaskedTiming(singleQuestion") < routeSrc.indexOf("ensureLeadStep(priced.reply") && routeSrc.indexOf("ensureLeadStep(priced.reply") < routeSrc.indexOf("ensureLeads(beforeLeads"));
check("a reply whose other question remains is not given a second one", servedAfterDrop(toNumber, "Thank you.\n\nWhich month suits you?\n\nAny allergies?").final.match(/[?？؟]/g)?.length === 1);

for (const answer of ["Whenever you want", "any time", "Anytime", "flexible", "I'm flexible", "not sure yet", "whenever"]) {
  const h: T[] = [
    V("Hi"), A("Hello! What brought you to us?"), V("My teeth"),
    A("Roughly when would you like to come to Istanbul?"), V(answer),
  ];
  check(`'${answer}' counts as timing answered`, collectedItems(h, known(h)).includes("timing") && stepAt(h)?.item !== "timing", JSON.stringify(stepAt(h)));
}

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe photo marker is not a number, and a given timing is not asked again");
}
