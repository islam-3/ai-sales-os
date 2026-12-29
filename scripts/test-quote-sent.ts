// A price question after the number is in: we will send the quote to the number they gave, then a next step.
// Free, offline.
import { REGRESSION } from "./_regression-conversations";
import { ensureQuoteSent, QUOTE_NEXT_QUESTIONS, QUOTE_SENT_SENTENCES, QUOTE_TO_NUMBER } from "../lib/quote-sent";
import { decidePriceStep, priceStepLines } from "../lib/price-next-step";
import { photoAskedIn } from "../lib/lead-steps";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

const STEP = { kind: "quote_follows" } as const;
const CASE_ONLY = { kind: "case_only" } as const;
const ctx = { impatient: false, visitorMessages: ["Price"], chatLanguage: "en" };

// Sam's real reply (2026-12-27): the team will confirm, then a health question.
const sam = REGRESSION.sam[REGRESSION.sam.length - 1].content;
const fixed = ensureQuoteSent(sam, STEP, ctx);
check("Sam: the quote promise is added", fixed.outcome === "appended" && fixed.reply.includes(QUOTE_SENT_SENTENCES.en), fixed.reply);
check("Sam: the question stays last, with the promise before it", fixed.reply.trimEnd().endsWith("take any medication we should know about?") && fixed.reply.indexOf(QUOTE_SENT_SENTENCES.en) < fixed.reply.lastIndexOf("Do you have any health"), fixed.reply);

// Hmido's real reply to "How can i know the price?" already says it: left alone.
const hmido = REGRESSION.hmido.find((t) => t.role === "assistant" && /follow up with an accurate quote on the WhatsApp number/.test(t.content))!;
const kept = ensureQuoteSent(hmido.content, STEP, ctx);
check("Hmido: a reply that already promises it is not changed in its body", QUOTE_TO_NUMBER.test(hmido.content) && kept.reply.startsWith(hmido.content.trimEnd()), kept.reply);
check("Hmido: it ends with a next step question", /[?？؟]$/.test(kept.reply.trim()));

// No question, no promise: the promise, then one light question.
const bare = ensureQuoteSent("Our price depends on the case.", STEP, ctx);
check("no question: promise, then a light next-step question", bare.reply.includes(QUOTE_SENT_SENTENCES.en) && bare.reply.endsWith(QUOTE_NEXT_QUESTIONS.en), bare.reply);
// An impatient visitor: a statement only, no question.
const impatient = ensureQuoteSent("Our price depends on the case.", STEP, { ...ctx, impatient: true });
check("impatient: the promise only, no question", impatient.reply.includes(QUOTE_SENT_SENTENCES.en) && !/[?？؟]/.test(impatient.reply), impatient.reply);
// The case still has to be seen: the promise and the photo ask.
const co = ensureQuoteSent("Our price depends on the case.", CASE_ONLY, { ...ctx, photoAsk: "photos of your teeth" });
check("case still to be seen: the promise, then the photo ask", co.reply.includes(QUOTE_SENT_SENTENCES.en) && photoAskedIn(co.reply) && co.reply.includes("photos of your teeth"), co.reply);
check("case still to be seen: no second photo ask when the reply has one", (ensureQuoteSent("Could you share a photo of your teeth?", CASE_ONLY, ctx).reply.match(/photo/gi) ?? []).length === 1);
// Not a price step with the number in: nothing changes.
for (const kind of ["none", "case_and_contact", "details_and_contact"] as const) {
  check(`step "${kind}": nothing added`, ensureQuoteSent("Hello.", { kind } as never, ctx).reply === "Hello.");
}

// The seven languages: our sentence is recognised as the promise (so it is never added twice) and ends in a question.
const LANGS = [["en", "Price", "en"], ["ar", "كم السعر", "ar"], ["ru", "Сколько стоит", "ru"], ["tr", "Fiyat", "tr"], ["es", "Precio", "es"], ["zh", "多少钱", "zh"], ["ja", "料金は", "ja"]] as const;
for (const [lang, visitor, chat] of LANGS) {
  check(`${lang}: the fixed promise is recognised as the promise`, QUOTE_TO_NUMBER.test(QUOTE_SENT_SENTENCES[lang]), QUOTE_SENT_SENTENCES[lang]);
  const out = ensureQuoteSent("...", STEP, { impatient: false, visitorMessages: [visitor], chatLanguage: chat });
  check(`${lang}: added once, in the visitor's language, with a next step`, out.reply.includes(QUOTE_SENT_SENTENCES[lang]) && out.reply.includes(QUOTE_NEXT_QUESTIONS[lang]) && out.reply.split(QUOTE_SENT_SENTENCES[lang]).length === 2, out.reply);
  check(`${lang}: running it again changes nothing`, ensureQuoteSent(out.reply, STEP, { impatient: false, visitorMessages: [visitor], chatLanguage: chat }).reply === out.reply);
}
// Model-written promises in other words are recognised.
for (const t of [
  "Our team will send you the quote on the WhatsApp number you gave.",
  "We'll message the price to the number you shared.",
  "سيصلك عرض السعر على الرقم الذي أعطيتنا إياه.",
  "Мы отправим вам стоимость на указанный номер WhatsApp.",
  "Fiyat teklifini verdiğiniz numaraya göndereceğiz.",
  "Te enviaremos el presupuesto a tu número de WhatsApp.",
  "我们会把报价发到您留的号码。",
  "お見積りはお預かりした番号にお送りします。",
]) check(`recognised: ${t}`, QUOTE_TO_NUMBER.test(t));
check("a reply that only says the team will confirm is not a promise", !QUOTE_TO_NUMBER.test("Our team will confirm the price."));

// The state block tells the model, and the route runs the check after the price step.
check("quote_follows line says the quote goes to the number they gave", priceStepLines(decidePriceStep({ asksAboutPrice: true, hesitating: false, contactKnown: true, caseSeen: true, seeingTheCaseApplies: true }), false).join(" ").includes("send the quote to the number they gave"));
check("case_only line says it too", priceStepLines(CASE_ONLY, false).join(" ").includes("send the quote to the number they gave"));
check("the route runs it right after the price step and feeds the lead step with its result", /const quoted =[\s\S]{0,300}ensureQuoteSent\(priced\.reply, priceStep/.test(read("app/api/chat/route.ts")) && /ensureLeadStep\(quoted\.reply/.test(read("app/api/chat/route.ts")));
check("no industry word in the fixed sentences", !/dental|dentist|clinic|patient|implant|medical|treatment|teeth|hair/i.test(Object.values(QUOTE_SENT_SENTENCES).join(" ") + Object.values(QUOTE_NEXT_QUESTIONS).join(" ")));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
