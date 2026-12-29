// A no, a don't-know, a flexible answer or "ASAP" IS the answer to a question about timing: it is
// never followed by another timing question. Free, offline. Regression cases: the real conversations
// of Saleh (2026-12-28), Hmido (2026-12-26) and Sam (2026-12-27), in scripts/_regression-conversations.ts.
import { REGRESSION, type RegressionTurn } from "./_regression-conversations";
import { asksItem, collectedItems, isTimingAnswer, nextLeadStep, reasked, requiredLeadItems, withoutReaskedItems, type LeadItem } from "../lib/lead-steps";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};

// 1. What counts as a timing answer, in the seven languages.
const ANSWERS = [
  "No", "no", "Nope", "No idea", "I don't know", "I dont know", "Still don't know", "Still in dont know", "Still i don’t know",
  "not sure", "Not decided", "Didn’t decide yet", "I haven't decided", "flexible", "ASAP", "asap", "whenever", "any time", "as soon as possible", "no rush", "next month", "March",
  "لا", "لا أعرف", "لسه ما قررت", "مرن", "في أقرب وقت", "أي وقت",
  "нет", "не знаю", "не уверен", "пока не решил", "как можно скорее", "когда угодно",
  "hayır", "bilmiyorum", "emin değilim", "henüz karar vermedim", "esnek", "en kısa zamanda", "fark etmez",
  "no", "no sé", "no estoy seguro", "aún no lo he decidido", "flexible", "lo antes posible", "cuando sea",
  "没有", "不知道", "不确定", "还没想好", "灵活", "尽快", "随时",
  "いいえ", "わかりません", "未定", "まだ決めていません", "いつでも", "できるだけ早く",
];
for (const a of ANSWERS) check(`a timing answer: "${a}"`, isTimingAnswer(a));
for (const a of ["ok", "okay", "yes", "thanks", "thank you", "نعم", "شكرا", "да", "tamam", "sí", "はい", "好的", "When do you open?", "؟"]) {
  check(`not a timing answer: "${a}"`, !isTimingAnswer(a));
}

// 2. The three conversations. At every visitor message that answered a timing question, the items given
//    include the timing, the next step is never the timing, and the real re-ask the model wrote loses its question.
const REQUIRED = requiredLeadItems(new Set(["dates", "photos"]));
const known = (h: RegressionTurn[]) => ({ name: true, contact: h.some((t) => t.role === "user" && /\+\d{8,}/.test(t.content)), photoSent: h.some((t) => t.role === "user" && /^\[Photo attached/.test(t.content)) });

function replay(label: string, convo: RegressionTurn[], expectStripped: number) {
  let stripped = 0;
  for (let i = 0; i < convo.length; i++) {
    const turn = convo[i];
    if (turn.role !== "assistant") continue;
    const history = convo.slice(0, i); // up to and including the visitor message this reply answers
    const collected = collectedItems(history, known(history));
    const timingAnswered = collected.includes("timing");
    const step = nextLeadStep({ history, required: REQUIRED, known: known(history), hesitating: false, hesitationRepeated: false, impatient: false, priceStepDue: false });
    if (timingAnswered) {
      check(`${label} reply ${i / 2 + 0.5 | 0}: the next step is not the timing`, step?.item !== "timing");
      const asksAgain = reasked(turn.content, ["timing" as LeadItem]).length > 0;
      if (asksAgain) {
        const kept = withoutReaskedItems(turn.content, collected);
        stripped++;
        check(`${label}: the timing question the model wrote is removed ("${turn.content.slice(-70).replace(/\n/g, " ")}")`, reasked(kept, ["timing"]).length === 0 && kept.trim().length > 0, kept);
      }
    }
  }
  check(`${label}: ${expectStripped} real re-ask(s) found and removed`, stripped === expectStripped, `found ${stripped}`);
}
replay("Saleh", REGRESSION.saleh, 2); // "Do you have a rough month in mind…?" and "Roughly when would you like to come?"
replay("Hmido", REGRESSION.hmido, 1); // "Is there a month you might be able to travel?"
replay("Sam", REGRESSION.sam, 1); // "What dates or month are you planning to travel to Istanbul?"

// The first ask of each is still an ask (the rule is about asking AGAIN).
check("Saleh's first timing question is detected as one", asksItem("timing", "Thank you. When are you planning to come to Istanbul—do you have dates or a month in mind?"));
check("Hmido's late question is detected as a timing question", asksItem("timing", "Is there a month you might be able to travel?"));
check("Sam's late question is detected as a timing question", asksItem("timing", "What dates or month are you planning to travel to Istanbul?"));
check("a duration question is not a timing question", !asksItem("timing", "How long would you be able to stay in Istanbul on each visit?") && !asksItem("timing", "How many months can you stay?"));
check("a statement about the visits is not an ask", !asksItem("timing", "Treatment takes two visits, with four months of healing between them."));

// 3. Asked-again phrases in the other languages are removed once the timing is given.
const OTHER_ASKS: [string, string][] = [
  ["ar", "شكراً لك. هل تفكر في شهر معين؟ متى تخطط للقدوم إلى إسطنبول؟"],
  ["ru", "Спасибо. Когда вы планируете приехать в Стамбул? Какие даты вам подходят?"],
  ["tr", "Teşekkürler. İstanbul’a ne zaman gelmeyi düşünüyorsunuz? Hangi ay uygun?"],
  ["es", "Gracias. ¿Cuándo piensas venir a Estambul? ¿Tienes fechas o un mes en mente?"],
  ["zh", "谢谢。您大概什么时候来伊斯坦布尔？有具体日期吗？"],
  ["ja", "ありがとうございます。いつ頃お越しの予定ですか？何月がご希望ですか？"],
];
for (const [lang, reply] of OTHER_ASKS) {
  const kept = withoutReaskedItems(reply, ["timing"]);
  check(`${lang}: the timing questions go once the timing is given`, reasked(reply, ["timing"]).length > 0 && reasked(kept, ["timing"]).length === 0, kept);
}
// A question about something else in the same reply stays.
check("another question in the same reply stays", withoutReaskedItems("Thank you. Do you have a rough month in mind? Could you share a photo of your teeth?", ["timing"]).includes("photo of your teeth"));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
