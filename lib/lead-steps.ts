// Which detail of the lead to ask for THIS turn, decided in code.
//
// Found 2026-11-29 on prof-clinic (session e1a0bfc9): 17 turns of a
// visitor answering "ok", "hard", "all", "nothing", and the assistant
// never asked for a name, a number or travel timing. Nothing in code
// ever decided to ask. Everything that chases a missing detail (coverage,
// the close) switched on only after contact details had been given, and
// asking for them was left to the base prompt's "when the conversation
// feels comfortable". A passive visitor never makes it feel comfortable.
//
// So the order is decided here, in waves: name → timing → contact →
// photo. Name and contact are always needed. Timing and the photo are
// needed only where the business's own material calls for them (the
// meaning-based coverage relevance, "dates" and "photos"), so nothing
// here names an industry. One item a turn; a turn to breathe after an
// item was asked and answered; never the same item two turns running;
// an item asked twice and not given is let go.
//
// A visitor DISENGAGING ("ok" again, "nothing") moves to the next step;
// it never ends the conversation. The step goes into the state block as
// one fixed line, and after the reply ensureLeadStep checks it was asked
// and, if not, adds a fixed sentence in the visitor's language, the same
// way ensurePriceStep does.
//
// Pure. Tested in scripts/test-lead-steps.ts.

import { fallbackLanguage, type FallbackLanguage } from "./safe-fallback";
import { detectScript } from "./visitor-language";

export type LeadItem = "name" | "timing" | "contact" | "photo";
export const LEAD_ITEM_ORDER: readonly LeadItem[] = ["name", "timing", "contact", "photo"];

/**
 * How each item is asked for, by phrase, in the seven fallback languages.
 * Used to read what earlier replies asked, to check this reply, and by
 * the passive-visitor scenarios, so all three agree on what "asked" means.
 */
export const ASKS: Record<LeadItem, RegExp> = {
  name: /your (full )?name|what('s| is) your name|(may|can|could) I (have|ask|get|take) your name|who (am I|I'm) speaking|اسمك|اسم حضرتك|ما اسم|ваше имя|как вас зовут|как к вам (можно )?обращаться|您的名字|你的名字|怎么称呼|贵姓|姓名|adınız|isminiz|adını|ismini|size nasıl hitap|tu nombre|su nombre|cómo te llamas|cómo se llama|お名前/i,
  contact: /(phone|whatsapp|contact|mobile) number|your number|best number|reach you|how (can|could|should) (we|the team) (reach|contact)|رقمك|رقم (الهاتف|الجوال|واتساب|الواتساب|للتواصل)|ваш номер|по какому номеру|номер телефона|номер для связи|номер whatsapp|ваш телефон|电话|号码|手机|联系方式|numaranız|numaranızı|numara|telefon numara|whatsapp numara|tu número|su número|número para|número de (teléfono|whatsapp)|電話番号|連絡先/i,
  timing: /when (would|could|do|are) you (like to |planning to |thinking of |hoping to )?(come|travel|visit|fly)|which month|what month|when you('d| would) (be able to|like to) (come|travel)|timing|travel dates|متى (تفكر|تخطط|تنوي|يمكنك|تحب)|في أي شهر|أي شهر|когда (вы )?(планируете|хотели бы|сможете)|в каком месяце|什么时候(来|过来|方便|打算|计划)|哪个月|ne zaman (gelmeyi|gelmek|seyahat)|hangi ay|cuándo (te gustaría|podrías|piensas|planeas|quieres) (venir|viajar)|qué mes|いつ頃|いつごろ/i,
  photo: /photo|picture|x-?ray|panoramic|\bscan\b|صورة|صور |أشعة|фото|снимок|снимк|照片|图片|X光|片子|fotoğraf|röntgen|\bfoto|radiograf|imagen|写真/i,
};

/** A request for the number that also says it must be in international form. */
export const INTERNATIONAL = /country code|international|\+\d|رمز (البلد|الدولة)|كود الدولة|الصيغة الدولية|код страны|международн|国家代码|国际|区号|ülke kodu|uluslararası|código de país|prefijo|formato internacional|国番号|国際形式/i;

const QUESTION = /[?？؟]/;
const CJK = /[一-鿿぀-ヿ]/;

/**
 * A message that carries nothing new: short, with no question and no
 * figure. Measured by length, not by vocabulary, so it works in any
 * script: one word, or two of at most ten characters ("thank you",
 * "لا شيء"), or four characters in Chinese or Japanese. "dental
 * implants" is a topic, not a shrug.
 */
export function isShortAnswer(message: string): boolean {
  const m = message.trim();
  if (!m || QUESTION.test(m) || /\d/.test(m)) return false;
  if (CJK.test(m)) return m.replace(/[\s，。！、]/g, "").length <= 4;
  const words = m.split(/\s+/).length;
  return words === 1 || (words === 2 && m.length <= 10);
}

type Turn = { role: string; content: string };

/**
 * The visitor is not leading: a short answer after a question, or two
 * short answers running. "ok" to "what has that been like?", then
 * "nothing" to "what would you like to know?".
 */
export function isDisengaging(history: Turn[]): boolean {
  const visitor = history.filter((t) => t.role === "user");
  const latest = visitor[visitor.length - 1]?.content ?? "";
  if (!isShortAnswer(latest)) return false;
  const previousVisitor = visitor[visitor.length - 2]?.content;
  const lastReply = [...history].reverse().find((t) => t.role === "assistant")?.content ?? "";
  return (previousVisitor !== undefined && isShortAnswer(previousVisitor)) || QUESTION.test(lastReply);
}

/** What the business needs, in the order it is asked. */
export function requiredLeadItems(relevantFor: ReadonlySet<string> | undefined): LeadItem[] {
  return LEAD_ITEM_ORDER.filter(
    (item) =>
      item === "name" ||
      item === "contact" ||
      (item === "timing" && !!relevantFor && (relevantFor.has("dates") || relevantFor.has("duration"))) ||
      (item === "photo" && !!relevantFor && relevantFor.has("photos"))
  );
}

export type LeadKnown = { name: boolean; contact: boolean; photoSent: boolean };

export type LeadStep = { item: LeadItem; disengaging: boolean } | null;

/**
 * The next item to ask for this turn, or null.
 *
 * `history` includes the visitor's latest message. `known` is what is
 * already on the lead (the previous turn's extraction) and the
 * attachments.
 */
export function nextLeadStep(input: {
  history: Turn[];
  required: LeadItem[];
  known: LeadKnown;
  hesitating: boolean;
  hesitationRepeated: boolean;
  impatient: boolean;
  priceStepDue: boolean;
}): LeadStep {
  const { history, required, known } = input;
  const visitorTurns = history.filter((t) => t.role === "user").length;
  // The first reply opens about the business; asking starts from the second.
  if (visitorTurns < 2) return null;
  // Answering a price question, or someone frustrated, comes first.
  if (input.priceStepDue || input.impatient) return null;
  // A second step back is respected: no question at all (conversation-state).
  if (input.hesitating && input.hesitationRepeated) return null;

  const replies = history.filter((t) => t.role === "assistant");
  const askedCount = (item: LeadItem) => replies.filter((r) => ASKS[item].test(r.content)).length;
  const lastReply = replies[replies.length - 1]?.content ?? "";
  const askedLast = LEAD_ITEM_ORDER.filter((item) => ASKS[item].test(lastReply));
  // A short reply to a reply that asked for a lead item is an answer
  // ("David", "March"), not drifting off.
  const disengaging = isDisengaging(history) && askedLast.length === 0;

  // Answered: asked, and the next visitor message said something.
  const answeredAfterAsk = (item: LeadItem): boolean => {
    for (let i = 0; i < history.length; i++) {
      if (history[i].role !== "assistant" || !ASKS[item].test(history[i].content)) continue;
      const next = history.slice(i + 1).find((t) => t.role === "user");
      if (next && !isShortAnswer(next.content)) return true;
    }
    return false;
  };
  const done = (item: LeadItem): boolean => {
    if (askedCount(item) >= 2) return true; // asked twice, not given: let it go
    switch (item) {
      case "name": return known.name;
      case "contact": return known.contact;
      case "photo": return known.photoSent || askedCount("photo") >= 1; // asked once is enough
      case "timing": return answeredAfterAsk("timing");
    }
  };

  // Breathe after an ask the visitor answered, unless they are drifting off.
  if (askedLast.length > 0 && !disengaging) return null;

  // Someone stepping back without a number: the one thing that keeps them reachable.
  if (input.hesitating && !known.contact && required.includes("contact")) {
    return { item: "contact", disengaging };
  }
  // Someone drifting off moves on to the next item without a pause
  // (no breathing turn above); the waves keep their order.
  for (const item of required) {
    if (done(item) || askedLast.includes(item)) continue;
    return { item, disengaging };
  }
  return null;
}

/** The state block's line for a step. Fixed per item: what to ask, not how to sound. */
export function leadStepLines(step: NonNullable<LeadStep>): string[] {
  const ask: Record<LeadItem, string> = {
    name: "ask for their name, in one short question.",
    timing: "ask roughly when they would like to come.",
    contact:
      "ask for the best number to reach them, in full international form with the country code, and say why in passing: the team may contact them from abroad.",
    photo: "ask whether they can share a photo, as the way the team gives them an accurate answer. This is asked once only.",
  };
  return [
    "",
    step.disengaging
      ? "The visitor is giving short answers. Do NOT close or wind down the conversation, and do not wait for them to lead: respond briefly, then take the next step."
      : "Respond to what they said first, in a sentence; then take the next step.",
    `NEXT STEP, decided for this turn: ${ask[step.item]} End your message with that question.`,
  ];
}

/** Fixed sentences, added when the reply did not ask. Same languages as the safe fallback. */
export const LEAD_STEP_SENTENCES: Record<FallbackLanguage, Record<LeadItem, string>> = {
  en: {
    name: "May I take your name?",
    timing: "Roughly when would you like to come?",
    contact: "What is the best number to reach you on? Please include the country code, so the team can reach you wherever you are.",
    photo: "If you can, a photo would help the team give you an accurate answer. Could you share one here?",
  },
  ar: {
    name: "هل يمكنني معرفة اسمك؟",
    timing: "متى تفكر تقريباً في القدوم؟",
    contact: "ما أفضل رقم للتواصل معك؟ يُرجى كتابته بالصيغة الدولية مع رمز البلد، حتى يتمكن الفريق من الوصول إليك أينما كنت.",
    photo: "إن أمكن، ستساعد صورة الفريق على إعطائك إجابة دقيقة. هل يمكنك مشاركتها هنا؟",
  },
  ru: {
    name: "Как к вам можно обращаться?",
    timing: "Когда вы планируете приехать?",
    contact: "По какому номеру с вами лучше связаться? Укажите его, пожалуйста, в международном формате с кодом страны, чтобы команда могла дозвониться, где бы вы ни были.",
    photo: "Если можно, фото поможет команде дать вам точный ответ. Не могли бы вы прислать его сюда?",
  },
  tr: {
    name: "Adınızı öğrenebilir miyim?",
    timing: "Yaklaşık ne zaman gelmeyi düşünüyorsunuz?",
    contact: "Size ulaşabileceğimiz en iyi numara hangisi? Ekibin size nerede olursanız olun ulaşabilmesi için lütfen ülke koduyla birlikte uluslararası formatta yazın.",
    photo: "Mümkünse bir fotoğraf, ekibin size doğru bir yanıt vermesine yardımcı olur. Buradan paylaşabilir misiniz?",
  },
  es: {
    name: "¿Me podrías decir tu nombre?",
    timing: "¿Más o menos cuándo te gustaría venir?",
    contact: "¿Cuál es el mejor número para contactarte? Escríbelo, por favor, en formato internacional con el código de país, para que el equipo pueda localizarte estés donde estés.",
    photo: "Si puedes, una foto ayudaría al equipo a darte una respuesta precisa. ¿Podrías compartirla aquí?",
  },
  zh: {
    name: "请问怎么称呼您？",
    timing: "您大概打算什么时候过来？",
    contact: "方便留一个最容易联系到您的电话号码吗？请写成带国家代码的国际格式，这样团队无论您在哪里都能联系到您。",
    photo: "如果方便的话，一张照片能帮助团队给您更准确的答复。可以在这里发一张吗？",
  },
  ja: {
    name: "お名前を伺ってもよろしいですか？",
    timing: "だいたいいつ頃お越しになる予定ですか？",
    contact: "ご連絡に一番よい電話番号を教えていただけますか？どこにいらしてもチームから連絡できるよう、国番号付きの国際形式でお願いします。",
    photo: "可能でしたら、写真があるとチームがより正確にお答えできます。こちらで共有していただけますか？",
  },
};

export type LeadStepOutcome = "not_needed" | "model_asked" | "appended" | "skipped_no_language";

/** Does this reply ask for the item (the contact with its international form)? */
export function replyAsksFor(reply: string, item: LeadItem): boolean {
  if (!ASKS[item].test(reply)) return false;
  return item !== "contact" || INTERNATIONAL.test(reply);
}

/**
 * After the reply: was the step asked? If not, the fixed sentence in the
 * visitor's language, replacing the reply's own closing question if it
 * had one, so the message still asks one thing.
 */
export function ensureLeadStep(
  reply: string,
  step: LeadStep,
  context: { visitorMessages: string[]; chatLanguage?: string | null }
): { reply: string; outcome: LeadStepOutcome } {
  if (!step) return { reply, outcome: "not_needed" };
  if (replyAsksFor(reply, step.item)) return { reply, outcome: "model_asked" };
  // A passive visitor may have written nothing long enough to read a
  // script from ("ok", "طيب"), so the messages are also read together.
  const together = [context.visitorMessages.join(" ")];
  const language =
    fallbackLanguage(context.visitorMessages, context.chatLanguage) ??
    fallbackLanguage(together, context.chatLanguage) ??
    // A Latin-script visitor whose language the setting cannot decide: English.
    ((detectScript(context.visitorMessages) ?? detectScript(together)) === "latin" ? "en" : null);
  if (!language) return { reply, outcome: "skipped_no_language" };
  const sentence = LEAD_STEP_SENTENCES[language][step.item];
  // Drop a closing question of the reply's own, so the message asks one thing.
  const trimmed = reply.trimEnd().replace(/(^|[.!。！\n])[^.!?。！？؟\n]*[?？؟]\s*$/, "$1").trimEnd();
  return { reply: `${trimmed || reply.trimEnd()}\n\n${sentence}`, outcome: "appended" };
}
