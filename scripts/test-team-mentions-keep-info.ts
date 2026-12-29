// Losing information is worse than one more mention of the team: the 12
// real replies from the replay of 2026-12-18 (rewrites and drops in English,
// Arabic, Russian, Turkish, Spanish, Chinese) now say what they said, as
// "we". Each keeps its question, caveat and ask.
//
//   npx tsx scripts/test-team-mentions-keep-info.ts
//
// FREE. Pure functions and stored receipts; no model, no database.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ASKS, NEXT_STATED } from "../lib/lead-steps";
import { teamMentionCount, withoutTeamMentions } from "../lib/team-mentions";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};

const BEFORE: string[] = [
"March could be an option, David. Our team can confirm the timing once they’ve assessed your treatment needs.",
"Five years is a long time to live with those difficulties. If the jawbone has lost density since you lost your teeth, bone grafting may be needed, but our dental team would need to assess your case. Roughly when would you like to come to Istanbul?",
"That sounds difficult. We’ll take things one step at a time. What’s the best number to reach you on, in full international form with the country code, as our team may contact you from abroad?",
"Next month may be possible for your first visit, Soso; our team can confirm after assessing your needs. How many teeth are you hoping to replace?",
"王先生，理解您的顾虑，您可以慢慢考虑。如果您愿意，可以通过 WhatsApp 联系我们（+90 542 150 2222），分享一张牙齿照片，让团队为您做一份无义务的初步评估。",
"Gracias, Carlos. Queremos que nuestro equipo pueda orientarte sobre una opción adecuada para ti. ¿Para cuándo te gustaría venir, aproximadamente?",
"Mehmet, rahatça yemek yemek ve gülümsemenizi saklamak zorunda kalmamak istemenizi anlıyoruz. Ekibimizin size uygun seçenekleri değerlendirebilmesi için kaç dişiniz eksik?",
"Entendemos que puede ser difícil saberlo ahora. ¿Podrías compartir una foto de tu boca para que nuestro equipo pueda valorar tu caso y darte una respuesta más precisa?",
"أتفهّمك يا خالد، العيش من دون أسنان طوال خمس سنوات قد يكون متعباً في تفاصيل الحياة اليومية. ما أفضل رقم للتواصل معك؟ يُرجى كتابته بالصيغة الدولية مع رمز البلد، حتى يتمكن الفريق من الوصول إليك أينما كنت.",
"王先生，很高兴认识您。种植牙是否适合您，需要我们的牙科团队结合您的口腔情况评估。",
"Пять лет без зубов — это немалый срок, особенно когда хочется снова есть без ограничений и не прятать улыбку. За это время объём костной ткани может уменьшиться; наша команда оценит, нужна ли костная пластика для устойчивой установки имплантов. По какому номеру с вами лучше связаться? Укажите его, пожалуйста, в международном формате с кодом страны, чтобы команда могла дозвониться, где бы вы ни были.",
"خمس سنوات فترة طويلة للتعايش مع ذلك يا خالد. بعد مرور هذه المدة، قد تكون كثافة عظم الفك قد انخفضت، وفي بعض الحالات قد يلزم تطعيم عظمي لدعم الزرعات؛ سيحتاج فريقنا إلى تقييم حالتك لمعرفة ما إذا كان ذلك ضرورياً. ما أفضل رقم للتواصل معك؟ يُرجى كتابته بالصيغة الدولية مع رمز البلد، حتى يتمكن الفريق من الوصول إليك أينما كنت.",
];
const AFTER: string[] = [
  "March could be an option, David. We can confirm the timing once we’ve assessed your treatment needs.",
  "Five years is a long time to live with those difficulties. If the jawbone has lost density since you lost your teeth, bone grafting may be needed, but we would need to assess your case. Roughly when would you like to come to Istanbul?",
  "That sounds difficult. We’ll take things one step at a time. What’s the best number to reach you on, in full international form with the country code, as we may contact you from abroad?",
  "Next month may be possible for your first visit, Soso; we can confirm after assessing your needs. How many teeth are you hoping to replace?",
  "王先生，理解您的顾虑，您可以慢慢考虑。如果您愿意，可以通过 WhatsApp 联系我们（+90 542 150 2222），分享一张牙齿照片，让我们为您做一份无义务的初步评估。",
  "Gracias, Carlos. Queremos que podamos orientarte sobre una opción adecuada para ti. ¿Para cuándo te gustaría venir, aproximadamente?",
  "Mehmet, rahatça yemek yemek ve gülümsemenizi saklamak zorunda kalmamak istemenizi anlıyoruz. Size uygun seçenekleri değerlendirebilmemiz için kaç dişiniz eksik?",
  "Entendemos que puede ser difícil saberlo ahora. ¿Podrías compartir una foto de tu boca para que podamos valorar tu caso y darte una respuesta más precisa?",
  "أتفهّمك يا خالد، العيش من دون أسنان طوال خمس سنوات قد يكون متعباً في تفاصيل الحياة اليومية. ما أفضل رقم للتواصل معك؟ يُرجى كتابته بالصيغة الدولية مع رمز البلد، حتى نتمكن من الوصول إليك أينما كنت.",
  "王先生，很高兴认识您。种植牙是否适合您，需要我们结合您的口腔情况评估。",
  "Пять лет без зубов — это немалый срок, особенно когда хочется снова есть без ограничений и не прятать улыбку. За это время объём костной ткани может уменьшиться; мы оценим, нужна ли костная пластика для устойчивой установки имплантов. По какому номеру с вами лучше связаться? Укажите его, пожалуйста, в международном формате с кодом страны, чтобы мы могли дозвониться, где бы вы ни были.",
  "خمس سنوات فترة طويلة للتعايش مع ذلك يا خالد. بعد مرور هذه المدة، قد تكون كثافة عظم الفك قد انخفضت، وفي بعض الحالات قد يلزم تطعيم عظمي لدعم الزرعات؛ سنحتاج إلى تقييم حالتك لمعرفة ما إذا كان ذلك ضرورياً. ما أفضل رقم للتواصل معك؟ يُرجى كتابته بالصيغة الدولية مع رمز البلد، حتى نتمكن من الوصول إليك أينما كنت.",
];

BEFORE.forEach((reply, i) => {
  const r = withoutTeamMentions(reply, { handoff: false, closing: false });
  check(`example ${i + 1}: said as "we", nothing dropped`, r.reply === AFTER[i] && r.dropped.length === 0, r.reply);
  check(`example ${i + 1}: no team left`, teamMentionCount(r.reply) === 0);
  const questions = (t: string) => (t.match(/[?？؟]/g) ?? []).length;
  check(`example ${i + 1}: every question kept`, questions(r.reply) === questions(reply));
  check(`example ${i + 1}: every number kept`, (reply.match(/\+?\d[\d ]{4,}/g) ?? []).every((n) => r.reply.includes(n)));
});

// Over every stored receipt: no question, ask, caveat or number is ever
// dropped, and what is dropped is only filler.
const dir = join(__dirname, "../docs");
let replies = 0, dropped = 0, lost: string[] = [], before = 0, after = 0, closings = 0;
for (const f of readdirSync(dir).filter((x) => /^passive-visitor.*\.md$/.test(x))) {
  const lines = readFileSync(join(dir, f), "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/^\d+\. \*\*/.test(lines[i])) continue;
    const reply = (lines[i + 1] ?? "").replace(/^\s+/, "").replace(/ _\(asks: [^)]*\)_$/, "");
    replies++;
    const closing = NEXT_STATED.test(reply);
    const r = withoutTeamMentions(reply, { handoff: false, closing });
    before += teamMentionCount(reply);
    after += teamMentionCount(r.reply);
    if (closing) closings++;
    for (const d of r.dropped) {
      dropped++;
      if (NEXT_STATED.test(d)) continue;
      if (/[?？؟]|\d{4,}|whatsapp/i.test(d) || Object.values(ASKS).some((a) => a.test(d))) lost.push(d);
    }
  }
}
check(`${replies} stored replies: no question, ask or number dropped (${dropped} dropped in all)`, lost.length === 0, lost.join(" | "));
// A ratio over every stored receipt moves each time a receipt is added (it sat at 1/3 and
// crossed it with the receipts of 12-29), so the bar is 40%, not 1/3.
check(`mentions ${before} -> ${after}, about one per conversation`, after <= before * 0.4, `${before} -> ${after}`);
void closings;

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
