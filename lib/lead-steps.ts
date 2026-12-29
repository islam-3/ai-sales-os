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
// So the order is decided here, in waves: name → understand → timing →
// contact → photo. "understand" (2026-12-04) is one short question about
// their situation, what they hope to achieve or how it affects them: on
// prof-clinic the waves had filled every turn and the assistant never
// showed it understood the visitor. It takes the turn after the name,
// which asked nothing, so the conversation is no longer. Name and contact are always needed. Timing and the photo are
// needed only where the business's own material calls for them (the
// meaning-based coverage relevance, "dates" and "photos"), so nothing
// here names an industry. One item a turn; a turn to breathe after an
// item was asked and answered; never the same item two turns running;
// an item asked twice and not given is let go.
//
// A visitor DISENGAGING ("ok" again, "nothing") moves to the next step;
// it never ends the conversation while an item is missing. Once every
// item is in, the next step (the team will contact them) is stated
// ONCE, and from then on the conversation may end naturally: a short,
// warm reply that asks nothing new ("wind_down"). Before that, the same
// sentence was appended to seven replies running. The step goes into the state block as
// one fixed line, and after the reply ensureLeadStep checks it was asked
// and, if not, adds a fixed sentence in the visitor's language, the same
// way ensurePriceStep does.
//
// Pure. Tested in scripts/test-lead-steps.ts.

import { fallbackLanguage, type FallbackLanguage } from "./safe-fallback";
import { askIn, NEUTRAL_PHOTO_ASK, type AskTranslations } from "./photo-request";
import { detectScript } from "./visitor-language";
import { hasValidPhone, normaliseDigits, withoutPhotoMarker } from "./phone-number";
import { splitSentences } from "./punctuation";

export type LeadItem = "name" | "understand" | "timing" | "contact" | "photo";
export const LEAD_ITEM_ORDER: readonly LeadItem[] = ["name", "understand", "timing", "contact", "photo"];

/**
 * How each item is asked for, by phrase, in the seven fallback languages.
 * Used to read what earlier replies asked, to check this reply, and by
 * the passive-visitor scenarios, so all three agree on what "asked" means.
 */
export const ASKS: Record<LeadItem, RegExp> = {
  name: /your (full )?name|what('s| is) your name|(may|can|could) I (have|ask|get|take) your name|who (am I|I'm) speaking|اسمك|اسم حضرتك|ما اسم|ваше имя|как вас зовут|как к вам (можно )?обращаться|您的名字|你的名字|怎么称呼|贵姓|姓名|adınız|isminiz|adını|ismini|size nasıl hitap|tu nombre|su nombre|cómo te llamas|cómo se llama|お名前/i,
  contact: /(phone|whatsapp|contact|mobile) number|your number|best number|reach you|how (can|could|should) (we|the team) (reach|contact)|رقمك|رقم (الهاتف|الجوال|واتساب|الواتساب|للتواصل)|ваш номер|по какому номеру|номер телефона|номер для связи|номер whatsapp|ваш телефон|电话|号码|手机|联系方式|numaranız|numaranızı|numara|telefon numara|whatsapp numara|tu número|su número|número para|número de (teléfono|whatsapp)|電話番号|連絡先/i,
  // Generic for any business: the goal, or how the situation affects them.
  understand: /hoping to (achieve|change|get|improve)|hope to (achieve|change|get)|what (would|do) you (most )?(like|want|hope) to (achieve|change|improve)|main thing you|how (is|has) (it|this|that|the [a-z ]{1,30}) (been )?affect|affecting you|what has (that|it|this) been like|matters? (most )?to you|your (main )?goal|يؤثر عليك|أثّر عليك|أثر عليك|تأمل في تحقيق|تأمل أن|هدفك|влияет|повлиял|добиться|чего вам (больше всего )?хочется|最希望|想达到|影响|başarmayı|etkiliyor|etkiledi|umuyorsunuz|conseguir|afectando|afectado|esperas lograr|かなえたい|影響|tell (us|me)\b[^.?!]{0,25}\babout (your|the) (situation|case|story|experience)|about your (situation|case|story)|(sobre|de) (tu|su) (situación|caso|historia)|tu situación|su situación|عن (وضعك|حالتك|وضعكم|حالتكم)|о (вашей )?ситуации|расскажите (нам )?(немного )?о|durumunuz\w* hakkında|(cuéntanos|cuéntame|háblanos|platícanos) (un poco )?(de|sobre) (tu|su) (situación|caso)|(您|你)的(情况|状况|处境)|状況について|ご状況/i,
  timing: /when (would|could|do|are) you (like to |planning to |thinking of |hoping to )?(come|travel|visit|fly)|which month|what month|when you('d| would) (be able to|like to) (come|travel)|timing|travel dates|متى (تفكر|تخطط|تنوي|يمكنك|تحب|تقريب)|(تود|تودّ|ترغب في|تريد) (القدوم|المجيء|السفر)|في أي شهر|أي شهر|когда (вы )?(планируете|хотели бы|сможете)|в каком месяце|什么时候(来|过来|方便|打算|计划)|哪个月|ne zaman (gelmeyi|gelmek|seyahat)|hangi ay|cuándo (te gustaría|podrías|piensas|planeas|quieres) (venir|viajar)|qué mes|いつ頃|いつごろ|dates? (or|and) (a )?month|month in mind|dates in mind|rough(ly)? (month|when|dates)|a rough (month|time)|(any|which|what|specific|exact) dates|how soon|when (are|were|will|can) you (be )?(planning|thinking|hoping|able|coming|travel|arriv)|when (do|did) you (plan|think|hope) to (come|travel|visit|arrive)|(موعد|تاريخ) (زيارتك|قدومك|سفرك|وصولك|القدوم|السفر)|متى (ستأتي|تأتي|ستزور|تزور|ستسافر|تسافر)|(شهر|موعد|تاريخ) (معين|تقريبي)|(في بالك|في ذهنك|تفكر فيه) (شهر|موعد|تاريخ)|когда (вы )?(приедете|прилетите|думаете|собираетесь|хотите) (приехать|прилететь)?|какие даты|примерные даты|какой месяц|даты или месяц|(hangi|ne gibi) tarih|tarih(ler)? (veya|ya da) ay|aklınızda (bir )?(ay|tarih)|ne zaman (gelebilirsiniz|gelirsiniz|ziyaret)|(qué|que) fechas|fechas? (o|y) (un )?mes|un mes en mente|fechas en mente|(más o menos|aproximadamente) cuándo|cuándo (vendrías|vendrá|podrías venir|piensas venir|planeas viajar)|(哪些|什么|具体)日期|哪个月份|几月份|大概(什么时候|何时)|何时(来|到访|过来)|有(具体)?日期|心里有(月份|日期)|何月|日程|ご予定の(日|時期)|いつ(来|訪|お越し)|時期(は|を)/i,
  photo: /photo|picture|x-?ray|panoramic|\bscan\b|صورة|صور |أشعة|фото|снимок|снимк|照片|图片|X光|片子|fotoğraf|röntgen|\bfoto|radiograf|imagen|写真|рентген|томограф|レントゲン/i,
};

/**
 * Any QUESTION about when they would come: a month or dates next to a
 * travel verb ("Is there a month you might be able to travel?", Hmido,
 * 2026-12-26, after "Didn't decide yet"). Only ever tested on a question
 * sentence: in a statement ("two visits over four months") the same words
 * are not an ask.
 */
/** English: the sentence has to be a question ABOUT the time, not a request that happens to mention one. */
const TIMING_QUESTION_EN = new RegExp(
  "^[^a-z]*(is there|are there|do you|does|did you|have you|what|which|any|when|would you|could you tell|can you tell|how soon|roughly|approximately)\\b" +
    "(?![^.!?\\n]*\\b(share|send|upload|attach|photos?|x-?rays?|pictures?|scans?|email|whatsapp|number)\\b)" +
    "[^.!?\\n]*(\\b(months?|dates?|weeks?|season|time of year)\\b|\\bwhen\\b)[^.!?\\n]*",
  "i"
);
const TIMING_QUESTION = new RegExp(
  "متى[^.!?؟\\n]{0,30}(تأتي|تاتي|تقدم|تزور|تسافر|ستأتي|تخطط|تفكر|القدوم|السفر|الوصول)|(أي|اي) شهر|شهر (تفضل|تفكر|معين)|تاريخ (القدوم|السفر|الوصول)|موعد (القدوم|السفر|الزيارة|الوصول)" +
    "|когда[^.!?\\n]{0,40}(приех|прилет|планиру|собира|хотите|смож|думаете)|(какой|каком) месяц|какие даты|(примерные|точные) даты" +
    "|ne zaman[^.!?\\n]{0,30}(gel|ziyaret|seyahat|plan)|hangi (ay|tarih)|tarih\\w* (veya|ya da) ay" +
    "|cuándo[^.!?\\n]{0,30}(venir|viajar|vendr|llegar|piens|plane|quier|podr)|qué (mes|fechas?)|fechas? (o|y) (un )?mes|un mes en mente" +
    "|什么时候(来|过来|到|打算|计划|方便)|何时(来|到|过来)|哪个月|几月|大概(什么时候|何时)|日期" +
    "|いつ(頃|ごろ|来|訪|お越し|ご来院)|何月|日程",
  "iu"
);

/** Asking the visitor to double-check a number that looks wrong. */
export const NUMBER_CHECK = /double-check|doesn't look (quite )?right|does not look (quite )?right|check (the|that|your) number|غير صحيح|التأكد منه|проверить (его|номер)|kontrol edebilir|doğru görünmüyor|revisarlo|no parece del todo|再确认|确认一下|ご確認/i;

/** A request for the number that also says it must be in international form. */
export const INTERNATIONAL = /country code|international|\+\d|رمز (البلد|الدولة)|كود (البلد|الدولة)|مفتاح (البلد|الدولة)|الصيغة الدولية|صيغة دولية|بصيغة دولية|код(ом|а|у)? (страны|страну)|международн|国家代码|国家区号|国家码|国际|区号|ülke kod|uluslararası|código (de|del) (tu |su )?país|código internacional|indicativo|prefijo|formato internacional|国番号|国際形式/i;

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

/**
 * Once everything is collected, a little more counts as nothing new:
 * three words ("nothing really"), or six characters in Chinese or
 * Japanese. Earlier, a two-word answer like "dental implants" is a topic.
 */
export function isBriefAnswer(message: string): boolean {
  const m = message.trim();
  if (!m || QUESTION.test(m) || /\d/.test(m)) return false;
  if (CJK.test(m)) return m.replace(/[\s，。！、]/g, "").length <= 6;
  return m.split(/\s+/).length <= 3;
}

/** A phone number written by the visitor: seven digits or more, in any script. */
const PHONE = /\+?\d[\d\s().-]{5,}\d/;
export const hasNumber = (text: string) => PHONE.test(normaliseDigits(withoutPhotoMarker(text)));

const WORDS_TO_SHARE = 10;
const CJK_CHARS_TO_SHARE = 16;
/** Long enough to be someone telling you about their situation. */
function isShare(message: string): boolean {
  const m = message.trim();
  if (!m || hasNumber(m)) return false;
  if (CJK.test(m)) return m.replace(/[\s，。！、？]/g, "").length >= CJK_CHARS_TO_SHARE;
  return m.split(/\s+/).length >= WORDS_TO_SHARE;
}

/** The asks that are about a detail, not about them. */
const DETAIL_ITEMS: readonly LeadItem[] = ["name", "timing", "contact", "photo"];

/**
 * The first message in which the visitor told us about their situation
 * unprompted: long, and not an answer to a request for a detail.
 */
export function sharedSituation(history: { role: string; content: string }[]): string | null {
  for (let i = 0; i < history.length; i++) {
    const t = history[i];
    if (t.role !== "user" || !isShare(t.content)) continue;
    const before = history.slice(0, i).reverse().find((x) => x.role === "assistant")?.content ?? "";
    if (DETAIL_ITEMS.some((item) => ASKS[item].test(before))) continue;
    return t.content.trim();
  }
  return null;
}

/** The replies that can carry the understand question: after the visitor's need. */
function repliesAfterNeed(history: { role: string; content: string }[]): string[] {
  let seen = 0;
  const out: string[] = [];
  for (const t of history) {
    if (t.role === "user") seen++;
    else if (seen >= 2) out.push(t.content);
  }
  return out;
}

/**
 * What the visitor hopes to achieve, in their own words, for the team:
 * their answer to the understand question, or what they shared unprompted.
 */
export function visitorGoal(history: { role: string; content: string }[]): string | null {
  // What they told unprompted is the fuller account: asked anyway, one
  // answered "same as I said" (2026-12-04).
  const shared = sharedSituation(history);
  if (shared) return shared;
  let seen = 0;
  for (let i = 0; i < history.length; i++) {
    const t = history[i];
    if (t.role === "user") { seen++; continue; }
    if (seen < 2 || !ASKS.understand.test(t.content)) continue;
    const answer = history.slice(i + 1).find((x) => x.role === "user")?.content.trim();
    // Never a phone number, a name or an acknowledgement: a visitor who answered
    // "how is it affecting you?" with their number had it saved as their goal
    // (2026-12-29). Their words about it, or nothing.
    if (answer && !isShortAnswer(answer) && !QUESTION.test(answer) && !hasNumber(answer) && !isAcknowledgement(answer) && !isNameAnswer(history, answer)) return answer;
  }
  return null;
}

/** The answer is the visitor's name (their reply to a name ask), not something about their situation. */
function isNameAnswer(history: { role: string; content: string }[], answer: string): boolean {
  const name = knownName(history as Turn[], null);
  return !!name && answer.trim().toLowerCase() === name.trim().toLowerCase();
}

/**
 * What the visitor has already given, never to be asked again. At turn 7
 * of the production smoke run of 2026-12-15 the model bundled a "quote"
 * request ("…leave your name and full WhatsApp number") after "Nice to
 * meet you, Soso". Read from the conversation as well as the lead, like
 * the steps.
 */
export function collectedItems(history: Turn[], known: LeadKnown): LeadItem[] {
  const out: LeadItem[] = [];
  if (known.name || knownName(history, null)) out.push("name");
  // The understand question, asked after their need and replied to (anything
  // but a question back), or what they told unprompted. It was missing, so
  // nothing said "already asked": prof-clinic, 2026-12-18, "What has it been
  // like for you without them?" / "very hard", then "Would you like to tell
  // us a little about your situation?" after the name.
  const understood =
    sharedSituation(history) !== null ||
    history.some((t, i) => {
      if (t.role !== "assistant" || history.slice(0, i).filter((x) => x.role === "user").length < 2) return false;
      if (!ASKS.understand.test(withoutOwnLines(t.content))) return false;
      const answer = history.slice(i + 1).find((x) => x.role === "user")?.content ?? "";
      return !!answer && !QUESTION.test(answer);
    });
  if (understood) out.push("understand");
  // A number refused is as closed as one given: never asked for again.
  if (known.contact || history.some((t) => t.role === "user" && hasNumber(t.content)) || numberRefused(history)) out.push("contact");
  const timingAnswered = history.some((t, i) => {
    if (t.role !== "assistant" || !ASKS.timing.test(t.content)) return false;
    const answer = history.slice(i + 1).find((x) => x.role === "user")?.content ?? "";
    return !!answer && isTimingAnswer(answer);
  });
  if (timingAnswered) out.push("timing");
  if (known.photoSent) out.push("photo");
  return out;
}

const COLLECTED_LABEL: Record<LeadItem, string> = {
  name: "their name",
  understand: "what they hope to achieve",
  timing: "when they would like to come",
  contact: "their phone/WhatsApp number",
  photo: "a photo",
};

/** The state block's line: what they have given, never to ask again. */
export function collectedLines(items: LeadItem[]): string[] {
  if (items.length === 0) return [];
  return ["", `Already given by the visitor, never ask for it again in any form (not even inside another request): ${items.map((i) => COLLECTED_LABEL[i]).join(", ")}.`];
}

/** The items this reply asks for again although they were given: a question sentence naming one. */
export function reasked(reply: string, items: LeadItem[]): LeadItem[] {
  const questions = withoutOwnLines(reply).match(/[^.!?。！？؟]*[?？؟]/g) ?? [];
  return items.filter((item) => questions.some((q) => questionAsks(item, q) && !(item === "contact" && NUMBER_CHECK.test(q))));
}

/**
 * The reply without a question that asks again for an item the visitor
 * already gave: the timing ("Whenever you want", then "Which month would
 * you be able to come…?", test-clinic 2026-12-16) and what they hope to
 * achieve (prof-clinic 2026-12-18). Until then reasked() only recorded.
 * Only these two: their phrases name nothing but the question, where
 * "contact" and "photo" also appear in statements. A reply that was only
 * that question is kept as it is, never served empty.
 */
export function withoutReaskedItems(reply: string, collected: LeadItem[]): string {
  const items = (["timing", "understand"] as LeadItem[]).filter((i) => collected.includes(i));
  if (items.length === 0) return reply;
  const kept = reply
    .replace(/[^.!?。！？؟\n]*[?？؟]/g, (q) => (items.some((i) => questionAsks(i, q)) ? "" : q))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return kept && hasWords(kept) ? kept : reply;
}

// ── A question the visitor already answered, asked again ────────────
//
// The engaged run of 2026-12-15 (docs/passive-visitor-2026-12-15.md,
// replies 8 and 10): "How many days would you be able to stay in Istanbul
// on each visit?", answered "ok", then "…How many days could you stay in
// Istanbul on each visit?" two replies later. Not a lead item, so
// reasked() cannot see it. Compared by the words that carry the question,
// not by the exact sentence: the model rephrases ("would you be able to"
// -> "could you").

/** Words of four letters or more that frame a question and are not what it asks about. English; other languages are compared whole, which only makes a match harder. */
const FRAME_WORDS = new Set([
  "would", "could", "should", "might", "able", "like", "know", "more", "about", "what", "whether", "please", "share", "tell", "with",
  "have", "your", "that", "this", "from", "also", "just", "there", "them", "were", "been", "does", "need", "want", "much", "some", "other",
]);

const SUBJECT_WORD = new RegExp("\\p{L}{4,}", "gu");

/** The words (or, for Chinese and Japanese, character pairs) that say what a question is about. */
function questionSignature(question: string): Set<string> {
  const text = question.toLowerCase();
  if (CJK.test(text)) {
    const chars = text.replace(/[^一-鿿぀-ヿ]/g, "");
    return new Set(Array.from({ length: Math.max(0, chars.length - 1) }, (_, i) => chars.slice(i, i + 2)));
  }
  return new Set((text.match(SUBJECT_WORD) ?? []).filter((w) => !FRAME_WORDS.has(w)));
}

/** The same question, closely: the same words, or the same subject words (at least three, three quarters alike). */
function sameQuestion(a: string, b: string): boolean {
  if (sameWords(a, b) && a.trim().split(/\s+/).length >= 2) return true;
  const x = questionSignature(a);
  const y = questionSignature(b);
  if (x.size < 3 || y.size < 3) return false;
  const shared = Array.from(x).filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= 0.75;
}

const QUESTION_SENTENCE = /[^.!?。！？؟\n]*[?？؟]/g;

/**
 * The reply without a question the assistant already asked and the
 * visitor already replied to (anything but a question back: "ok" counts,
 * the question was put and they moved on). The question of the step this
 * turn is asking for, and the number double-check, are never dropped.
 * Never serves an empty reply: one that was only the repeat is kept, as
 * with the timing re-ask. What is dropped is returned, to be recorded.
 */
export function withoutRepeatedQuestion(reply: string, history: Turn[], step: LeadStep): { reply: string; dropped: string[] } {
  const answered: string[] = [];
  for (let i = 0; i < history.length; i++) {
    if (history[i].role !== "assistant") continue;
    const answer = history.slice(i + 1).find((t) => t.role === "user")?.content;
    if (answer === undefined || QUESTION.test(answer)) continue;
    answered.push(...(withoutOwnLines(history[i].content).match(QUESTION_SENTENCE) ?? []).map((q) => q.trim()));
  }
  if (answered.length === 0) return { reply, dropped: [] };
  const stepItem = step && step.item in ASKS ? ASKS[step.item as LeadItem] : null;
  const dropped: string[] = [];
  const kept = reply
    .replace(QUESTION_SENTENCE, (q) => {
      const t = q.trim();
      if (NUMBER_CHECK.test(t) || stepItem?.test(t)) return q;
      if (!answered.some((earlier) => sameQuestion(t, earlier))) return q;
      dropped.push(t);
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return kept && hasWords(kept) ? { reply: kept, dropped } : { reply, dropped: [] };
}

/** The latest message, when it is the visitor telling us about their situation: reflect it back. */
export function reflectionDue(history: { role: string; content: string }[]): string | null {
  const latest = [...history].reverse().find((t) => t.role === "user");
  if (!latest) return null;
  const shared = sharedSituation(history);
  return shared !== null && shared === latest.content.trim() ? shared : null;
}

const CONTENT_WORD = new RegExp("\\p{L}{4,}", "gu");
/**
 * Does the reply take up what they said? At least one of their content
 * words (four letters or more), or a two-character run of theirs in
 * Chinese or Japanese. Checked and logged; a reflection cannot be
 * written generically, so a miss is never rewritten.
 */
export function reflects(reply: string, shared: string): boolean {
  const r = reply.toLowerCase();
  if (CJK.test(shared)) {
    const s = shared.replace(/[\s，。！、？]/g, "");
    for (let i = 0; i + 2 <= s.length; i++) if (r.includes(s.slice(i, i + 2))) return true;
    return false;
  }
  return (shared.toLowerCase().match(CONTENT_WORD) ?? []).some((w) => r.includes(w));
}

/**
 * A bare acknowledgement or refusal: "ok", "yes", "no", "thanks", in the
 * seven languages. Not every short answer is one: "next month" answered
 * "when would you like to come?", and was asked again (2026-12-14).
 */
const ACKNOWLEDGEMENTS = new Set([
  "ok", "okay", "yes", "yeah", "yep", "sure", "fine", "hmm", "thanks", "thank you", "no", "nope", "nothing", "all", "great", "good",
  "تمام", "طيب", "نعم", "لا", "اوك", "شكرا", "شكراً", "حسنا", "حسناً", "لا شيء", "كلها",
  "ок", "да", "нет", "хорошо", "ладно", "спасибо", "ничего", "все", "всё",
  "好", "好的", "嗯", "是", "是的", "没有", "谢谢", "好吧", "全部",
  "tamam", "evet", "hayır", "peki", "teşekkürler", "hiçbir şey", "hepsi",
  "vale", "sí", "si", "gracias", "nada", "bueno", "todos",
  "はい", "いいえ", "うん", "ありがとう",
]);
export function isAcknowledgement(message: string): boolean {
  const m = message.trim().toLowerCase().replace(/[.!,'’؟?？。！、~]+/g, "").replace(/(.)\1{2,}/g, "$1$1");
  return ACKNOWLEDGEMENTS.has(m) || /^o+k+a*y*$/.test(m);
}

/**
 * A bare "no" and the ways of not knowing, in the seven languages: "no",
 * "no idea", "I don't know", "still don't know", "not sure", "not decided",
 * "flexible", "ASAP", "whenever". To a question about WHEN, each of these
 * IS the answer. "no" is in ACKNOWLEDGEMENTS (it is an acknowledgement
 * everywhere else), which is how it was not counted as one here: prof-clinic,
 * 2026-12-28 (Saleh), asked three times in a row after "No", "No", "Still
 * in dont know"; the same fault as Hmido ("Didn't decide yet", 2026-12-26)
 * and Sam ("ASAP", 2026-12-27).
 */
const BARE_NO = new Set(["no", "nope", "nah", "لا", "لأ", "нет", "не", "hayır", "hayir", "yok", "no.", "没有", "不", "没", "いいえ", "ない"]);
const TIMING_UNKNOWN = new RegExp(
  [
    "\\b(i )?(still )?(don'?t|dont|do not|doesn'?t|didn'?t) (really |yet )?(know|decide|have)\\b",
    "\\bno (idea|clue|rush|plans?|dates?|preference)\\b",
    "\\b(not|un)(sure|decided|certain|known|planned)\\b|\\bnot (sure|decided|certain|yet|known|planned)\\b|\\bhaven'?t (decided|planned|thought|picked|chosen)\\b|\\bhave not (decided|planned)\\b",
    "\\b(flexible|whenever|any ?time|anything works|open to|up to you|depends|as soon as|asap|right away|immediately|soonest|earliest)\\b",
    "لا (أعرف|اعرف|أدري|ادري|أعلم|اعلم|فكرة)|مش (عارف|متأكد)|غير (متأكد|محدد)|لم (أقرر|اقرر|أحدد|احدد)|(أي|اي) (وقت|موعد)|مرن|في أقرب وقت|بأسرع وقت|فوراً|فورا|حسب",
    "не знаю|не уверен|не решил|не определил|пока нет|гибк|когда угодно|в любое время|как можно скорее|поскорее|срочно|без разницы|как получится",
    "bilmiyorum|bilmem|emin değilim|karar vermedim|henüz|esnek|fark etmez|farketmez|en kısa|bir an önce|ne zaman olursa|her zaman",
    "no (lo )?s[eé]\\b|no estoy segur|no he decidido|no tengo (idea|fecha|claro)|a[uú]n no|todav[ií]a no|flexible|lo antes posible|cuanto antes|cuando sea|cualquier (momento|fecha)|me da igual|indiferente",
    "不知道|不确定|不清楚|还没(有)?(决定|定|想好)|没想好|没有(具体)?(日期|计划)|灵活|随时|任何时候|尽快|越快越好|都可以|看情况",
    "わからない|分かりません|分からない|未定|決めていない|決まっていない|いつでも|できるだけ早く|なるべく早く|柔軟|まだ",
  ].join("|"),
  "iu"
);

/** The message answers a question about timing: not a question back, and not a bare "yes"/"ok"/"thanks". */
export function isTimingAnswer(message: string): boolean {
  const m = message.trim();
  if (!m || QUESTION.test(m)) return false;
  const bare = m.toLowerCase().replace(/[.!,'’؟?？。！、~]+/g, "").trim();
  if (BARE_NO.has(bare)) return true;
  if (TIMING_UNKNOWN.test(m)) return true;
  return !isAcknowledgement(m);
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
      item === "understand" ||
      item === "contact" ||
      (item === "timing" && !!relevantFor && (relevantFor.has("dates") || relevantFor.has("duration"))) ||
      (item === "photo" && !!relevantFor && relevantFor.has("photos"))
  );
}

export type LeadKnown = {
  name: boolean;
  contact: boolean;
  photoSent: boolean;
  /** The contact as saved on the lead, to judge the number's validity. */
  contactText?: string | null;
};

/**
 * A step: an item to ask for; "next" once everything is collected,
 * telling them plainly what happens next, once; then "wind_down", a
 * short warm reply that asks nothing new. Added 2026-11-29: with every
 * item in, a passive visitor's last "nothing" got an acknowledgement and
 * no next step in 5 of 14 conversations ("…not ettik. Teşekkür ederiz.").
 */
export type LeadStepItem = LeadItem | "contact_check" | "next" | "wind_down";
export type LeadStep = { item: LeadStepItem; disengaging: boolean } | null;

/** The reply says what happens next: the team will be in touch. Seven languages. */
export const NEXT_STATED = /team (will|'ll|is going to)\b[^.!?\n]{0,40}\b(be in touch|contact|call|reach|get back|follow up)|(will|'ll)\b[^.!?\n]{0,40}\b(be in touch|get back to you|contact you|call you|reach out to you)|in touch (with you )?(soon|shortly)|سيتواصل|سنتواصل|سيتصل|سيواصل .{0,60}معك|التواصل معك|свяж(ется|емся)|позвон(ит|им)|выйдет на связь|команда.{0,60}(обсудит|сможет обсудить|напишет)|(与您|和您|跟您)联系|联系您|(会|将)(与您|和您)?(联系|沟通)|(sizinle|size) (iletişime geçecek|ulaşacak|dönüş yapacak)|iletişime geçeceğiz|arayacak|(se pondrá|nos pondremos) en contacto|equipo.{0,60}(revisará|te orientará|te contactará)|te (contactará|llamará|escribirá)|(le|te) contactaremos|ご連絡(いたします|します|差し上げます)|連絡(いたします|します)/i;

/**
 * The reply tells them what happens next. Not a reply asking for their
 * number: "哪个号码最方便我们的团队联系您？" matched "联系您" and counted as
 * the next step stated, so in Chinese it never was (2026-12-04).
 */
export function statesNextStep(reply: string): boolean {
  return NEXT_STATED.test(reply) && !(QUESTION.test(reply) && ASKS.contact.test(reply));
}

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
  const { required, known } = input;
  // Our own WhatsApp line says "photo": read as an ask, it stalled every
  // step after it (production smoke run of 2026-12-15).
  const history = input.history.map((t) => (t.role === "assistant" ? { ...t, content: withoutOwnLines(t.content) } : t));
  const visitorTurns = history.filter((t) => t.role === "user").length;
  // The first reply opens about the business; asking starts from the second.
  if (visitorTurns < 2) return null;
  // Answering a price question, or someone frustrated, comes first.
  if (input.priceStepDue || input.impatient) return null;
  // A second step back is respected: no question at all (conversation-state).
  if (input.hesitating && input.hesitationRepeated) return null;

  const replies = history.filter((t) => t.role === "assistant");
  const askedCount = (item: LeadItem) => replies.filter((r) => asksItem(item, r.content)).length;
  const lastReply = replies[replies.length - 1]?.content ?? "";
  // Only a first ask earns the pause after it: a photo mentioned again in
  // reply after reply ("no need to send a photo…") paused every turn
  // (production smoke run of 2026-12-15).
  // The understand question counts only after their need ("What would you
  // like to improve?" in the first reply is about the business).
  const earlier = (item: LeadItem) =>
    item === "understand" ? repliesAfterNeed(history).slice(0, -1) : replies.slice(0, -1).map((r) => r.content);
  const askedLast = LEAD_ITEM_ORDER.filter(
    (item) => asksItem(item, lastReply) && !earlier(item).some((r) => asksItem(item, r))
  );
  // A short reply to a reply that asked for a lead item is an answer
  // ("David", "March"), not drifting off.
  // Not so for the understand question: "nothing" to "how is it
  // affecting you?" is drifting off.
  const disengaging = isDisengaging(history) && askedLast.every((item) => item === "understand");

  // The visitor's message right after each ask for the item.
  const answersTo = (item: LeadItem): string[] => {
    const out: string[] = [];
    for (let i = 0; i < history.length; i++) {
      if (history[i].role !== "assistant" || !asksItem(item, history[i].content)) continue;
      const next = history.slice(i + 1).find((t) => t.role === "user");
      if (next) out.push(next.content);
    }
    return out;
  };
  // What the conversation itself shows, not only the saved lead: the
  // extraction saves a name a turn late, and the name was asked again
  // right after "David" (2026-11-29, 3 of 14 conversations).
  const numbers = history.filter((t) => t.role === "user" && hasNumber(t.content)).map((t) => withoutPhotoMarker(t.content));
  const contactGiven = known.contact || numbers.length > 0;
  // The latest number they wrote cannot be real for its country (or has
  // no country code to judge it by): asked once to double-check, never
  // held on. "+1222222222222222222" went through on 2026-12-03.
  const latestNumber = numbers[numbers.length - 1];
  const numberInvalid =
    latestNumber !== undefined
      ? !hasValidPhone(latestNumber)
      : !!known.contactText && hasNumber(known.contactText) && !hasValidPhone(known.contactText);
  const checkAsked = replies.filter((r) => NUMBER_CHECK.test(r.content)).length > 0;
  const understandAsked = repliesAfterNeed(history).some((r) => ASKS.understand.test(r));
  const done = (item: LeadItem): boolean => {
    if (item !== "understand" && askedCount(item) >= 2) return true; // asked twice, not given: let it go
    switch (item) {
      // Answered when the reply to the ask is not a question back.
      case "name": return known.name || answersTo("name").some((m) => !QUESTION.test(m));
      // Asked once, or already told unprompted (then reflected, not asked).
      case "understand": return understandAsked || sharedSituation(history) !== null;
      case "contact": return numberRefused(history) || (contactGiven && (!numberInvalid || checkAsked));
      case "photo": return known.photoSent || askedCount("photo") >= 1; // asked once is enough
      case "timing": return answersTo("timing").some((m) => isTimingAnswer(m));
    }
  };

  const latest = history.filter((t) => t.role === "user").pop()?.content ?? "";
  const allIn = required.every((item) => done(item));
  // The next step was stated, with everything in: let it end naturally.
  if (allIn && contactGiven && replies.some((r) => statesNextStep(r.content))) {
    return { item: "wind_down", disengaging };
  }

  // A number that cannot be real: ask once to double-check it.
  if (numberInvalid && !checkAsked && required.includes("contact")) {
    return { item: "contact_check", disengaging };
  }

  // Everything in and a brief answer: the next step now, not a pause.
  if (allIn && contactGiven && (disengaging || isBriefAnswer(latest))) return { item: "next", disengaging };

  // Breathe after an ask the visitor answered, unless they are drifting
  // off. The turn after the name carries the understand question: it
  // asked nothing before, so the conversation does not get longer.
  if (askedLast.length > 0 && !disengaging) {
    if (askedLast.includes("name") && required.includes("understand") && !done("understand")) {
      return { item: "understand", disengaging };
    }
    return null;
  }

  // Someone stepping back without a number: the one thing that keeps them reachable.
  if (input.hesitating && !known.contact && required.includes("contact") && !numberRefused(history)) {
    return { item: "contact", disengaging };
  }
  // Someone drifting off moves on to the next item without a pause
  // (no breathing turn above); the waves keep their order.
  for (const item of required) {
    if (done(item) || askedLast.includes(item)) continue;
    return { item, disengaging };
  }
  // Nothing left to ask. A short answer now ("nothing", "ok") must not be
  // met with a bare acknowledgement: say what happens next, once. Only
  // with a number to point to; a contact let go has nothing to promise.
  if (contactGiven && (disengaging || isBriefAnswer(latest))) return { item: "next", disengaging };
  return null;
}

/** The state block's line when they have just told us about their situation. */
export function reflectionLines(shared: string): string[] {
  return [
    "",
    `They have just told you about their own situation: «${shared.slice(0, 300)}». Begin your reply by reflecting it back specifically, in their own terms: what it means for them. One sentence, before anything else. They have told you; do not ask how it affects them or what they hope for.`,
  ];
}

/** The state block's line for a step. Fixed per item: what to ask, not how to sound. */
export function leadStepLines(step: NonNullable<LeadStep>, photoAsk?: string): string[] {
  if (step.item === "next") {
    return [
      "",
      "Everything we need is collected. Do NOT wind down with a bare acknowledgement: respond briefly, then say plainly what happens next, that the team will contact them on the number they gave. Ask nothing else.",
    ];
  }
  if (step.item === "wind_down") {
    return [
      "",
      "Everything is collected and you have already told them the team will contact them. Let the conversation end naturally: reply briefly and warmly, answer anything they asked, and ask nothing new. No new topics, and do not say again that the team will contact them. A short answer such as \"no\" is a normal answer: no apology, and do not end the conversation for them.",
    ];
  }
  if (step.item === "contact_check") {
    return [
      "",
      "The number they gave does not look valid for its country (too many or too few digits, or no country code). Ask them once, kindly, to double-check it, including the country code. Do not hold the conversation on it.",
      "NEXT STEP, decided for this turn: ask them to double-check the number, and nothing else: your whole reply is that question, or one short thank-you and then that question. No offer, no new information, no other topic. End your message with that question.",
    ];
  }
  const ask: Record<LeadItem, string> = {
    name: "ask for their name, in one short question.",
    understand:
      "ask ONE short question about their situation: what they most hope to achieve, or how the problem affects them day to day. Warm and specific to what they said; no list, no other question.",
    timing: "ask roughly when they would like to come.",
    contact:
      "ask for the best number to reach them, in full international form with the country code, and say why in passing: we may contact them from abroad.",
    photo: photoAsk && photoAsk !== NEUTRAL_PHOTO_ASK
      ? `ask whether they can share this, in the owner's own words (say it in the visitor's language, keeping its meaning): "${photoAsk}".${ASKS.photo.test(photoAsk) ? "" : " Say that a photo is fine."} This is asked once only.`
      : "ask whether they can share a photo or a document about their case, so that we can give them an accurate answer. This is asked once only.",
  };
  return [
    "",
    step.disengaging
      ? "The visitor is giving short answers. Do NOT close or wind down the conversation, and do not wait for them to lead: respond briefly, then take the next step."
      : "Respond to what they said first, in a sentence; then take the next step.",
    `NEXT STEP, decided for this turn: ${ask[step.item]} End your message with that question.`,
  ];
}

// ── The photo sentence, with the owner's words ───────────────────────
//
// What to ask for comes from the tenant's settings (lib/photo-request.ts),
// inserted exactly as the owner wrote it; only the frame is translated.
// A frame always names a photo, so every check that recognises a photo ask
// (ASKS.photo) still recognises ours: when the owner's words do not name
// one, a short "a photo is fine" is added.

const PHOTO_FRAMES: Record<FallbackLanguage, { frame: (ask: string) => string; fine: string; neutral: string }> = {
  en: { frame: (a) => `To give you an accurate answer, could you share ${a} here, if you can?`, fine: "(a photo is fine)", neutral: NEUTRAL_PHOTO_ASK },
  ar: { frame: (a) => `لنعطيك إجابة دقيقة، هل يمكنك مشاركة ${a} هنا إن أمكن؟`, fine: "(تكفي صورة)", neutral: "صورة أو مستند عن حالتك" },
  ru: { frame: (a) => `Чтобы дать вам точный ответ, не могли бы вы прислать ${a} сюда, если получится?`, fine: "(достаточно фото)", neutral: "фото или документ по вашему случаю" },
  tr: { frame: (a) => `Size doğru bir yanıt verebilmemiz için, mümkünse ${a} buradan paylaşabilir misiniz?`, fine: "(fotoğraf yeterli)", neutral: "durumunuzla ilgili bir fotoğraf veya belge" },
  es: { frame: (a) => `Para darte una respuesta precisa, ¿podrías compartir ${a} aquí, si puedes?`, fine: "(una foto basta)", neutral: "una foto o un documento sobre tu caso" },
  zh: { frame: (a) => `为了给您更准确的答复，方便的话可以在这里发送${a}吗？`, fine: "（一张照片即可）", neutral: "与您情况相关的照片或文件" },
  ja: { frame: (a) => `より正確にお答えするため、可能でしたら${a}をこちらで共有していただけますか？`, fine: "（写真で構いません）", neutral: "ご状況に関する写真または書類" },
};

/** The fixed photo sentence. `ask` is the owner's text, used exactly; without it, the neutral default in this language. */
export function photoSentence(language: FallbackLanguage, ask?: string, translations?: AskTranslations): string {
  const f = PHOTO_FRAMES[language];
  // The owner's words in the visitor's language, when they were translated at save time.
  const inLanguage = ask ? askIn(ask, translations, language) : undefined;
  const given = inLanguage ?? (ask && ask !== NEUTRAL_PHOTO_ASK ? ask.trim() : "");
  const what = given ? (ASKS.photo.test(given) ? given : `${given} ${f.fine}`) : f.neutral;
  return f.frame(what);
}


/** Fixed sentences, added when the reply did not ask. Same languages as the safe fallback. */
export const LEAD_STEP_SENTENCES: Record<FallbackLanguage, Record<LeadStepItem, string>> = {
  en: {
    name: "May I take your name?",
    understand: "What's the main thing you're hoping to achieve, and how is the current situation affecting you?",
    timing: "Roughly when would you like to come?",
    contact: "What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.",
    contact_check: "That number doesn't look quite right. Could you double-check it, including the country code?",
    photo: "",
    next: "Our team will contact you on the number you gave to take this forward.",
    wind_down: "You're welcome. We're here if anything else comes to mind.",
  },
  ar: {
    name: "هل يمكنني معرفة اسمك؟",
    understand: "ما أهم شيء تأمل في تحقيقه، وكيف يؤثر عليك الوضع الحالي؟",
    timing: "متى تفكر تقريباً في القدوم؟",
    contact: "ما أفضل رقم للتواصل معك؟ يُرجى كتابته بالصيغة الدولية مع رمز البلد، حتى نتمكن من الوصول إليك أينما كنت.",
    contact_check: "يبدو أن هذا الرقم غير صحيح. هل يمكنك التأكد منه مع رمز البلد؟",
    photo: "",
    next: "سيتواصل معك فريقنا على الرقم الذي شاركته لمتابعة الخطوات التالية.",
    wind_down: "على الرحب والسعة. نحن هنا إن خطر لك أي شيء آخر.",
  },
  ru: {
    name: "Как к вам можно обращаться?",
    understand: "Чего вам больше всего хочется добиться и как нынешняя ситуация на вас влияет?",
    timing: "Когда вы планируете приехать?",
    contact: "По какому номеру с вами лучше связаться? Укажите его, пожалуйста, в международном формате с кодом страны, чтобы мы могли дозвониться, где бы вы ни были.",
    contact_check: "Похоже, в номере ошибка. Не могли бы вы проверить его вместе с кодом страны?",
    photo: "",
    next: "Наша команда свяжется с вами по указанному номеру, чтобы обсудить следующие шаги.",
    wind_down: "Пожалуйста. Мы здесь, если появится что-то ещё.",
  },
  tr: {
    name: "Adınızı öğrenebilir miyim?",
    understand: "En çok neyi başarmayı umuyorsunuz ve mevcut durum sizi nasıl etkiliyor?",
    timing: "Yaklaşık ne zaman gelmeyi düşünüyorsunuz?",
    contact: "Size ulaşabileceğimiz en iyi numara hangisi? Size nerede olursanız olun ulaşabilmemiz için lütfen ülke koduyla birlikte uluslararası formatta yazın.",
    contact_check: "Bu numara pek doğru görünmüyor. Ülke koduyla birlikte kontrol edebilir misiniz?",
    photo: "",
    next: "Ekibimiz sonraki adımlar için verdiğiniz numaradan sizinle iletişime geçecek.",
    wind_down: "Rica ederiz. Aklınıza başka bir şey gelirse buradayız.",
  },
  es: {
    name: "¿Me podrías decir tu nombre?",
    understand: "¿Qué es lo que más esperas conseguir y cómo te está afectando la situación actual?",
    timing: "¿Más o menos cuándo te gustaría venir?",
    contact: "¿Cuál es el mejor número para contactarte? Escríbelo, por favor, en formato internacional con el código de país, para que podamos localizarte estés donde estés.",
    contact_check: "Ese número no parece del todo correcto. ¿Podrías revisarlo, incluido el código de país?",
    photo: "",
    next: "Nuestro equipo se pondrá en contacto contigo en el número que nos diste para seguir adelante.",
    wind_down: "Con gusto. Aquí estamos si se te ocurre cualquier otra cosa.",
  },
  zh: {
    name: "请问怎么称呼您？",
    understand: "您最希望达到的是什么？目前的情况对您有什么影响？",
    timing: "您大概打算什么时候过来？",
    contact: "方便留一个最容易联系到您的电话号码吗？请写成带国家代码的国际格式，这样无论您在哪里我们都能联系到您。",
    contact_check: "这个号码看起来不太对。能否连同国家代码再确认一下？",
    photo: "",
    next: "我们的团队会通过您留下的号码与您联系，继续下一步。",
    wind_down: "不客气。如果您还想到什么，我们随时都在。",
  },
  ja: {
    name: "お名前を伺ってもよろしいですか？",
    understand: "一番かなえたいことは何ですか？今の状況はどのように影響していますか？",
    timing: "だいたいいつ頃お越しになる予定ですか？",
    contact: "ご連絡に一番よい電話番号を教えていただけますか？どこにいらしても私たちから連絡できるよう、国番号付きの国際形式でお願いします。",
    contact_check: "その番号は正しくないかもしれません。国番号も含めて、もう一度ご確認いただけますか？",
    photo: "",
    next: "次のステップについて、いただいた番号にチームからご連絡いたします。",
    wind_down: "どういたしまして。ほかに何かあれば、いつでもお知らせください。",
  },
};
// The neutral default, per language; a tenant's own words go through photoSentence().
(Object.keys(LEAD_STEP_SENTENCES) as FallbackLanguage[]).forEach((l) => {
  LEAD_STEP_SENTENCES[l].photo = photoSentence(l);
});

/** The second wind-down line, for when the first was just sent. */
export const WIND_DOWN_ALTERNATE: Record<FallbackLanguage, string> = {
  en: "Thank you for your time today. Wishing you all the best.",
  ar: "شكراً لوقتك اليوم، نتمنى لك كل الخير.",
  ru: "Спасибо, что уделили нам время. Всего вам доброго.",
  tr: "Zaman ayırdığınız için teşekkürler. Size her şeyin en iyisini dileriz.",
  es: "Gracias por tu tiempo hoy. Te deseamos lo mejor.",
  zh: "感谢您今天抽出时间，祝您一切顺利。",
  ja: "本日はお時間をいただきありがとうございました。どうぞお元気で。",
};

const LETTER = new RegExp("\\p{L}", "u");
const NON_LETTERS = new RegExp("[^\\p{L}]+", "gu");
/** Has at least one letter: not an emoji or punctuation alone. */
export function hasWords(text: string): boolean {
  return LETTER.test(text);
}
/** The same words as another reply, ignoring case, punctuation and emoji. */
export function sameWords(a: string, b: string): boolean {
  const norm = (x: string) => x.toLowerCase().replace(NON_LETTERS, "");
  return norm(a) !== "" && norm(a) === norm(b);
}

const LATIN_MARKERS: Record<"en" | "es" | "tr", RegExp> = {
  en: /\b(the|and|you|your|we|our|to|of|for|is|are|with|what|how|would)\b/gi,
  es: /[¿¡ñ]|\b(el|la|los|las|que|de|y|en|para|con|tu|te|nos|es|una?|qué|cómo)\b/gi,
  tr: /[şğıİ]|\b(ve|bir|bu|için|ile|sizin|size|mı|mi|mu|nasıl|ne)\b/gi,
};
/**
 * English, Spanish or Turkish, by their common words and letters; null
 * unless one clearly leads (at least two hits, and twice the next).
 */
export function latinLanguageOf(text: string): "en" | "es" | "tr" | null {
  const scores = (Object.keys(LATIN_MARKERS) as ("en" | "es" | "tr")[])
    .map((lang) => ({ lang, n: (text.match(LATIN_MARKERS[lang]) ?? []).length }))
    .sort((a, b) => b.n - a.n);
  return scores[0].n >= 2 && scores[0].n >= 2 * scores[1].n ? scores[0].lang : null;
}

// ── Every reply leads, until the close ──────────────────────────────
//
// Three replies on prof-clinic (2026-12-14) ended with nothing for the
// visitor to answer, all on turns with no lead step: the pause after an
// answer. Until the next step has been stated, a reply that asks nothing
// gets a light offer, in their language, alternating so the same one is
// never made twice running.

export const LEAD_OFFERS: Record<FallbackLanguage, [string, string]> = {
  en: ["Would you like me to explain how the process works?", "Is there anything you'd like to know more about?"],
  ar: ["هل تود أن أشرح لك كيف تسير العملية؟", "هل هناك شيء تود معرفة المزيد عنه؟"],
  ru: ["Хотите, я расскажу, как проходит весь процесс?", "Есть ли что-то, о чём вы хотели бы узнать подробнее?"],
  tr: ["Sürecin nasıl işlediğini anlatmamı ister misiniz?", "Daha fazla bilgi almak istediğiniz bir şey var mı?"],
  es: ["¿Quieres que te explique cómo funciona el proceso?", "¿Hay algo sobre lo que te gustaría saber más?"],
  zh: ["需要我为您介绍一下整个流程吗？", "您还有什么想进一步了解的吗？"],
  ja: ["流れについてご説明しましょうか？", "ほかに詳しく知りたいことはありますか？"],
};

/** The state block's line on a turn with no step: end on something they can answer. */
export const LEAD_LINE = "End your reply with something for them to answer: one short question, or a light offer to explain more. Never end on a statement alone.";

/** Whether this turn's reply must lead: not the close, not when they asked for room. */
export function mustLead(input: { step: LeadStep; history: Turn[]; hesitationRepeated: boolean; impatient: boolean; priceStepDue: boolean }): boolean {
  if (input.step?.item === "next" || input.step?.item === "wind_down") return false;
  if (input.hesitationRepeated || input.impatient || input.priceStepDue) return false;
  return !input.history.some((t) => t.role === "assistant" && statesNextStep(t.content));
}

/** A reply that asks nothing gets a light offer, never the one made last. */
export function ensureLeads(
  reply: string,
  context: { visitorMessages: string[]; chatLanguage?: string | null; previousReplies: string[] }
): { reply: string; outcome: "not_needed" | "appended" | "skipped_no_language" } {
  if (QUESTION.test(reply)) return { reply, outcome: "not_needed" };
  const language = languageFor(reply, context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, outcome: "skipped_no_language" };
  const [first, second] = LEAD_OFFERS[language];
  const lastOffer = [...context.previousReplies].reverse().find((r) => r.includes(first) || r.includes(second));
  const offer = lastOffer?.includes(first) ? second : first;
  return { reply: `${reply.trimEnd()}\n\n${offer}`.trim(), outcome: "appended" };
}

// ── The name, not in every reply ────────────────────────────────────
//
// "Thank you, Soso" in almost every reply (2026-12-14). The name is
// dropped from a reply when either of the two before it used it; the
// reply right after it was given keeps it, since neither before did.

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const L = "\\p{L}";
// A title written onto the name ("王伟先生", "田中様") is still the name.
const nameRe = (name: string, flags = "iu") => new RegExp(`(?<!${L})${escapeRe(name)}(?:(?=${TITLE_AFTER_ATTACHED})|(?!${L}))`, flags);

/** The visitor's name: from the lead, or their answer right after it was asked. */
export function knownName(history: Turn[], leadName: string | null | undefined): string | null {
  const fromLead = leadName?.trim();
  if (fromLead) return fromLead;
  for (let i = 0; i < history.length - 1; i++) {
    if (history[i].role !== "assistant" || !ASKS.name.test(history[i].content)) continue;
    const answer = history.slice(i + 1).find((t) => t.role === "user")?.content.trim() ?? "";
    if (answer && !QUESTION.test(answer) && !hasNumber(answer) && answer.split(/\s+/).length <= 3) return answer;
  }
  return null;
}

export function mentionsName(reply: string, name: string): boolean {
  return nameRe(name).test(reply);
}

/**
 * Titles and honorifics that travel with a name, in the languages we answer
 * in: before it ("Mr Smith", "Sayın Mehmet", "السيد خالد", "господин Иван",
 * "Señor López") and after it ("Mehmet Bey", "Ayşe Hanım", "王伟先生",
 * "田中様"). A reply that says "Mehmet Bey" in two replies in a row used the
 * name twice (persona suite, 2026-12-21: six Turkish replies in a row).
 */
const TITLE_BEFORE = [
  "mr", "mrs", "ms", "miss", "mx", "dr", "prof", "sir", "madam", "mister",
  "herr", "frau", "sr", "sra", "srta", "se[ñn]or", "se[ñn]ora", "don", "do[ñn]a", "mme", "mlle", "monsieur", "madame",
  "sayın", "sayin", "doktor",
  "господин", "госпожа", "г-н", "г-жа", "доктор",
  "السيد", "السيدة", "الأستاذ", "الاستاذ", "أستاذ", "استاذ", "الأستاذة", "أستاذة", "الدكتور", "الدكتورة", "دكتور", "دكتورة", "الشيخ", "شيخ",
].join("|");
const TITLE_AFTER_SPACED = ["bey", "hanım", "hanim", "hanımefendi", "efendi", "san", "sama", "jr"].join("|");
const TITLE_AFTER_ATTACHED = "先生|女士|小姐|太太|老师|さん|様|さま|君|くん|ちゃん|氏";

/** The name as it may be written, with a title before or after it. */
const withTitles = (n: string) =>
  `(?:(?<!${L})(?:${TITLE_BEFORE})\\.?\\s+)?${n}(?:\\s+(?:${TITLE_AFTER_SPACED})(?!${L})|(?:${TITLE_AFTER_ATTACHED}))?`;

/** The reply without the name where it is only an address ("Thanks, Soso." / "Soso, could you…" / "يا خالد" / "Mehmet Bey"). */
export function dropName(reply: string, name: string, previousReplies: string[]): { reply: string; dropped: boolean } {
  const recent = previousReplies.slice(-2);
  if (!mentionsName(reply, name) || !recent.some((r) => mentionsName(r, name))) return { reply, dropped: false };
  const n = withTitles(escapeRe(name));
  let out = reply
    // "Thank you, Soso." / "Thank you, Soso, and…" / "… Soso—you" / "好的，王伟。" / "That's okay, David; we…"
    .replace(new RegExp(`[,،，、]\\s*${n}(?!${L})(?=\\s*[.!?。！？؟,،，、;:；：—–-]|\\s*\\p{Extended_Pictographic}|\\s*$)`, "giu"), "")
    // "Soso, could you…" at the start of a sentence: capitalise what follows.
    .replace(new RegExp(`(^|[.!?。！？؟]\\s+)${n}[,،]\\s*(${L})`, "giu"), (_m, pre: string, c: string) => pre + c.toUpperCase())
    // Arabic vocative: "يا خالد".
    .replace(new RegExp(`\\s*يا\\s+${n}(?!${L})`, "gu"), "")
    // Chinese / Japanese: "王伟，" at the start.
    .replace(new RegExp(`(^|[。！？]\\s*)${n}[，、]\\s*`, "gu"), "$1")
    // "Thank you Soso." / "Sizi anlıyoruz Mehmet; …" without a comma.
    .replace(new RegExp(`\\s+${n}(?=[.!?。！？؟;:；：]|\\s*\\p{Extended_Pictographic})`, "giu"), "")
    // "Peki Mehmet Bey, teşekkür ederiz." (the name before a comma, mid-sentence).
    .replace(new RegExp(`\\s+${n}(?=\\s*[,،])`, "giu"), "");
  out = out.replace(/\s+([.,!?،؟;:；：])/g, "$1").replace(/ {2,}/g, " ").trim();
  return { reply: out, dropped: out !== reply.trim() };
}


// ── A number refused ────────────────────────────────────────────────
//
// "I'd rather not give my number" (persona suite, 2026-12-21): the next
// replies asked for a WhatsApp number again. A refusal closes the contact
// for good: no ask in any form, the business's own WhatsApp number once,
// and the help goes on.

const REFUSES_NUMBER = new RegExp(
  [
    // English: a refusal that names the number, or the details
    "(?:rather not|prefer not|don'?t (?:want|wish)|do not (?:want|wish)|not (?:comfortable|willing|ready)|won'?t|wouldn'?t|no)\\b[^.?!\\n]{0,40}\\b(?:number|phone|whats ?app|mobile|contact|details|e-?mail)",
    "(?:not|n'?t)\\b[^.?!\\n]{0,12}\\b(?:give|share|leave|provide)\\b[^.?!\\n]{0,25}\\b(?:number|phone|whats ?app|details)",
    "(?:لا (?:أريد|اريد|أرغب|ارغب|أحب|احب|أفضل|افضل)|ما (?:أبغى|ابغى|أريد|اريد)|أفضل عدم|افضل عدم|بدون)[^.؟!\\n]{0,40}(?:رقم|هاتف|جوال|واتس)",
    "(?:не хочу|не буду|не желаю|предпочитаю не|не готов|не стану|не дам)[^.?!\\n]{0,40}(?:номер|телефон|контакт)",
    "(?:不想|不愿意|不方便|不能|不会|不打算|不愿)[^。？！\\n]{0,12}(?:号码|电话|手机|联系方式|留)",
    "(?:numara|telefon)[^.?!\\n]{0,40}(?:vermek istem|paylaşmak istem|vermeyece|vermem|tercih etmem)|(?:vermek istem|paylaşmak istem|tercih etmem)[^.?!\\n]{0,40}(?:numara|telefon)",
    "(?:prefiero no|no quiero|no voy a|no deseo|no me siento cómodo|no pienso)[^.?!\\n]{0,40}(?:número|numero|teléfono|telefono|whatsapp|contacto)",
    "(?:番号|電話)[^。？！\\n]{0,20}(?:教えたくない|控え|遠慮)|教えたくない",
  ].join("|"),
  "iu"
);

/** A bare "no" is a refusal only as the answer to a request for the number. */
const BARE_REFUSAL = new RegExp(
  "^(?:no|nope|no thanks|no thank you|not now|not really|pass|i'?d rather not|i would rather not|rather not|prefer not(?: to)?|لا|لا شكرا|لا شكراً|لا أريد|مو الحين|нет|не хочу|лучше не|не сейчас|нет, спасибо|不|不用|不了|不要|算了|不用了|hayır|yok|istemiyorum|şimdi değil|tercih etmem|no gracias|prefiero no|ahora no|いいえ|結構です|やめておきます)$",
  "iu"
);

/** The visitor declined to give a number (and has not given one since). */
export function numberRefused(history: Turn[]): boolean {
  let refusedAt = -1;
  history.forEach((t, i) => {
    if (t.role !== "user" || hasNumber(t.content)) return;
    const text = t.content.trim();
    if (REFUSES_NUMBER.test(text)) {
      refusedAt = i;
      return;
    }
    const prevReply = [...history.slice(0, i)].reverse().find((x) => x.role === "assistant")?.content ?? "";
    const bare = text.toLowerCase().replace(/[.!,'’؟?？。！、~]+$/g, "").trim();
    if (BARE_REFUSAL.test(bare) && ASKS.contact.test(withoutOwnLines(prevReply)) && /[?？؟]/.test(withoutOwnLines(prevReply))) refusedAt = i;
  });
  return refusedAt >= 0 && !history.slice(refusedAt + 1).some((t) => t.role === "user" && hasNumber(t.content));
}

/** The reply's sentences, each with the whitespace after it (and line breaks kept). */
const SENTENCE_PIECES = /[^.!?。！？؟\n]+[.!?。！？؟]*[ \t]*|\n+/g;

/**
 * The reply without any sentence that asks for a number, in any form (a
 * question, "leave your number", "so we can reach you"). Run before our
 * own lines are added, so those are never touched. Empty if nothing is left.
 */
export function withoutContactAsks(reply: string): string {
  const kept = (reply.match(SENTENCE_PIECES) ?? []).filter((x) => !ASKS.contact.test(x)).join("");
  return hasWords(kept) ? kept.replace(/\n{3,}/g, "\n\n").trim() : "";
}

/**
 * The reply without a sentence that asks for the visitor's name. Empty if
 * nothing is left. The first reply asks nothing personal (R1; persona suite
 * 2026-12-23: "Could you share your name first?" after a photo offer).
 */
export function withoutNameAsks(reply: string): string {
  const kept = (reply.match(SENTENCE_PIECES) ?? []).filter((x) => !ASKS.name.test(x)).join("");
  return hasWords(kept) ? kept.replace(/\n{3,}/g, "\n\n").trim() : "";
}

/** A light question that is not personal, for a first reply that lost its own. */
export const HELP_QUESTIONS: Record<FallbackLanguage, string> = {
  en: "What would you like help with?",
  ar: "ما الذي تود أن نساعدك فيه؟",
  ru: "С чем вам хотелось бы помощи?",
  tr: "Size hangi konuda yardımcı olabiliriz?",
  es: "¿En qué te gustaría que te ayudemos?",
  zh: "您想让我们帮您解决什么问题？",
  ja: "どのようなことでお手伝いできますか？",
};

/** The reply, ending on the light help question if it has no question left. */
export function ensureHelpQuestion(
  reply: string,
  context: { visitorMessages: string[]; chatLanguage?: string | null }
): { reply: string; appended: boolean } {
  if (QUESTION.test(reply)) return { reply, appended: false };
  const language = languageFor(reply || context.visitorMessages.join(" "), context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, appended: false };
  return { reply: `${reply.trimEnd()}\n\n${HELP_QUESTIONS[language]}`.trim(), appended: true };
}

/** The number given once to a visitor who would not give theirs. */
export const REACH_US_SENTENCES: Record<FallbackLanguage, string> = {
  en: "If you'd like to reach us any time, our WhatsApp number is {number}.",
  ar: "إذا رغبت في التواصل معنا في أي وقت، فرقمنا على واتساب هو {number}.",
  ru: "Если захотите связаться с нами в любое время, наш номер в WhatsApp: {number}.",
  tr: "Bize dilediğiniz zaman ulaşmak isterseniz, WhatsApp numaramız: {number}.",
  es: "Si quieres escribirnos en cualquier momento, nuestro número de WhatsApp es {number}.",
  zh: "如果您想随时联系我们，我们的 WhatsApp 号码是：{number}。",
  ja: "いつでもご連絡いただける場合は、WhatsApp番号は {number} です。",
};

/** Sentences naming WhatsApp, in the languages we answer in. */
export const WHATSAPP_WORD = /whats\s?app|واتس|ватсап|уотсап/i;

/** The reply without its own sentences about WhatsApp (ours takes their place). */
export function withoutWhatsappMentions(reply: string): string {
  const kept = (reply.match(SENTENCE_PIECES) ?? []).filter((x) => !WHATSAPP_WORD.test(x)).join("");
  return hasWords(kept) ? kept.replace(/\n{3,}/g, "\n\n").trim() : reply;
}

/** The WhatsApp instruction once in a reply: a second sentence naming WhatsApp goes, the one with the number stays. */
export function onceWhatsapp(reply: string): string {
  const pieces = reply.match(SENTENCE_PIECES) ?? [];
  const named = pieces.map((x, i) => (WHATSAPP_WORD.test(x) ? i : -1)).filter((i) => i >= 0);
  if (named.length < 2) return reply;
  const keep = named.find((i) => /\d{6,}|\d[\d\s().+-]{7,}\d/.test(pieces[i])) ?? named[0];
  const kept = pieces.filter((_, i) => !named.includes(i) || i === keep).join("");
  return hasWords(kept) ? kept.replace(/\n{3,}/g, "\n\n").trim() : reply;
}

/** After a refusal: the business's WhatsApp number in the reply, once in the conversation. */
export function ensureReachUs(
  reply: string,
  whatsapp: string | null | undefined,
  context: { visitorMessages: string[]; chatLanguage?: string | null; previousReplies?: string[] }
): { reply: string; outcome: "not_set" | "model_gave" | "already_given" | "appended" | "skipped_no_language" } {
  if (!whatsapp || normaliseDigits(whatsapp).replace(/\D/g, "").length < 7) return { reply, outcome: "not_set" };
  if (countNumber(reply, whatsapp) > 0) return { reply, outcome: "model_gave" };
  if ((context.previousReplies ?? []).some((r) => countNumber(r, whatsapp) > 0)) return { reply, outcome: "already_given" };
  const language = languageFor(reply, context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, outcome: "skipped_no_language" };
  return { reply: withoutWhatsappMentions(reply).trimEnd() + "\n\n" + REACH_US_SENTENCES[language].replace("{number}", whatsapp.trim()), outcome: "appended" };
}

// ── The photo put off ───────────────────────────────────────────────
//
// Declined or deferred ("no", "I'll send it later"): the photo is not
// mentioned again, in any sentence, unless the visitor brings it up. Our
// own WhatsApp line, once, is the only exception (ensureWhatsapp).

/** The photo was asked for, and what came back was not a photo. */
export function photoPutOff(history: Turn[]): boolean {
  if (history.some((t) => t.role === "user" && t.content.includes("[Photo attached:"))) return false;
  const askedAt = history.findIndex((t) => t.role === "assistant" && photoAskedIn(t.content));
  return askedAt >= 0 && history.slice(askedAt + 1).some((t) => t.role === "user");
}

/** The reply without a sentence that names the photo, an X-ray or a scan. Empty if nothing is left. */
export function withoutPhotoMentions(reply: string): string {
  const kept = (reply.match(SENTENCE_PIECES) ?? []).filter((x) => !ASKS.photo.test(x)).join("");
  return hasWords(kept) ? kept.replace(/\n{3,}/g, "\n\n").trim() : "";
}

// ── Hesitating a second time ────────────────────────────────────────
//
// "maybe later" after "I need to think about it": the reply thanked them
// and ended (persona suite, 2026-12-21). It stays light, with no
// question, and still ends on a door left open.

export const HESITATION_DOOR: Record<FallbackLanguage, string> = {
  en: "If you'd like to pick this up later, just write to us here any time.",
  ar: "إذا رغبت في المتابعة لاحقاً، يمكنك مراسلتنا هنا في أي وقت.",
  ru: "Если хотите вернуться к этому позже, просто напишите нам здесь в любое время.",
  tr: "Daha sonra devam etmek isterseniz, istediğiniz zaman buradan yazabilirsiniz.",
  es: "Si quieres retomarlo más adelante, escríbenos aquí cuando quieras.",
  zh: "如果您想以后再继续，随时在这里给我们留言就好。",
  ja: "また後で続けたい場合は、いつでもこちらからご連絡ください。",
};

/** A reply with nothing to answer and no next step gets the open door. */
export function ensureHesitationDoor(
  reply: string,
  context: { visitorMessages: string[]; chatLanguage?: string | null }
): { reply: string; outcome: "not_needed" | "appended" | "skipped_no_language" } {
  if (QUESTION.test(reply) || statesNextStep(reply)) return { reply, outcome: "not_needed" };
  const language = languageFor(reply, context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, outcome: "skipped_no_language" };
  return { reply: `${reply.trimEnd()}\n\n${HESITATION_DOOR[language]}`.trim(), outcome: "appended" };
}

// ── Where to send the photo ─────────────────────────────────────────
//
// "I'll send it on WhatsApp later", and the reply never gave the number
// (2026-12-14): nowhere to send it. When the photo was just asked for and
// the visitor's message is not an attachment, whatever they wrote, the
// reply gives the business's customer-facing WhatsApp number once. Only
// the number the owner set; never one of our own making.

export const WHATSAPP_SENTENCES: Record<FallbackLanguage, string> = {
  en: "You can send the photo to us on WhatsApp: {number}",
  ar: "يمكنك إرسال الصورة إلينا عبر واتساب: {number}",
  ru: "Фото можно прислать нам в WhatsApp: {number}",
  tr: "Fotoğrafı bize WhatsApp üzerinden gönderebilirsiniz: {number}",
  es: "Puedes enviarnos la foto por WhatsApp: {number}",
  zh: "您可以通过 WhatsApp 把照片发给我们：{number}",
  ja: "写真はWhatsAppでお送りいただけます：{number}",
};

/** The photo was asked for in the last reply, and this message is not one. */
export function photoDeferred(history: Turn[]): boolean {
  const latestAt = history.map((t) => t.role).lastIndexOf("user");
  if (latestAt < 0 || history[latestAt].content.includes("[Photo attached:")) return false;
  // Not once a photo has arrived ("Thank you for sharing the photo. Any
  // health conditions?" read as asking again).
  if (history.some((t) => t.role === "user" && t.content.includes("[Photo attached:"))) return false;
  const replies = history.slice(0, latestAt).filter((t) => t.role === "assistant").map((t) => withoutOwnLines(t.content));
  const lastReply = replies[replies.length - 1] ?? "";
  // The first ask only: a photo mentioned again later is not a new request.
  const askedBefore = replies.slice(0, -1).some((r) => photoAskedIn(r));
  // The photo is the reply's last question: the visitor's answer to it is
  // what defers it. A photo named in a caveat ("we'd need to see your
  // X-ray") with the timing asked after it is not an ask they put off: the
  // line came with the timing answer "Within 3 months" (prof-clinic,
  // 2026-12-20).
  return photoAskedIn(lastReply) && !askedBefore;
}

/** "share", "send", "upload" and "attach", in the languages the fixed sentences cover. */
const SHARE_VERB = /\b(?:share|send|upload|attach|provide|show)\b|مشاركة|ارسال|إرسال|ترسل|تشارك|поделит|отправ|присл|загруз|分享|发送|发给|上传|paylaş|gönder|yükle|compart|envi|sube|共有|送って|送信|アップロード/i;
/** A sentence that says what we need to see, not what we ask them to send. */
const SEEN_CAVEAT = /\b(?:need|needs|have|has|must) to see\b|\bbefore (?:we|i|the team) can\b|\bwithout seeing\b/i;

/**
 * Whether this reply asks for a photo. Its last question names one; or it
 * ends on a request to share or send something and an earlier sentence of
 * the same reply names the photo or document, as a wish and not as a
 * caveat: "A photo would help us give you a more accurate answer. Could you
 * share one of your teeth and gums?" (engaged run, 2026-12-21, reply 9).
 * "We'd need to see your X-ray before we can say what's suitable. Roughly
 * when would you like to come?" is a caveat followed by another question,
 * and stays no ask.
 */
export function photoAskedIn(reply: string): boolean {
  const text = withoutOwnLines(reply).trim();
  const questions = text.match(/[^.!?。！？؟\n]*[?？؟]/g) ?? [];
  const lastQuestion = questions[questions.length - 1] ?? "";
  if (ASKS.photo.test(lastQuestion)) return true;
  // Ends on a question; one sentence names the photo (not as what we need to
  // see) and a share or send request is somewhere in the reply: "you can
  // send us a photo of your teeth whenever you're ready. Would that feel
  // comfortable?" (persona suite, 2026-12-21).
  if (!lastQuestion || !/[?？؟]["')\]”’»]*$/.test(text) || !SHARE_VERB.test(text)) return false;
  const sentences = text.match(/[^.!?。！？؟\n]+[.!?。！？؟]*/g) ?? [];
  return sentences.some((x) => ASKS.photo.test(x) && !SEEN_CAVEAT.test(x));
}

/** A sentence that says a photo is enough: "A photo is fine.", in the seven languages. */
const PHOTO_FINE = new RegExp(
  [
    "\\b(photos?|pictures?|images?|snapshots?)\\b[^.!?\\n]{0,40}\\b(is|are)\\b[^.!?\\n]{0,20}\\b(fine|enough|ok|okay|sufficient)\\b",
    "(تكفي|يكفي|تكفينا|تكفيني) (صورة|صور|الصور)|(صورة|صور) (واحدة )?(تكفي|كافية|كافيه)",
    "достаточно (одного |пары )?(фото|снимка)|(фото|снимка?) (подойд|достаточно)",
    "foto[gğ]raf\\w* (yeterli|yeterlidir|olur|kâfi)",
    "(una |un par de )?fotos? (basta|bastan|es suficiente|son suficientes)|basta con (una |un par de )?fotos?",
    "(一张|几张)?照片(即可|就可以|就行|就够了|也可以)",
    "写真(で|だけで)(も)?(構いません|大丈夫|十分|結構)",
  ].join("|"),
  "iu"
);

/**
 * The reply without a sentence saying "a photo is fine" when it already
 * asks for photos by name: "Could you share photos of your teeth, or a
 * recent X-ray? A photo is fine." (Sam 2026-12-27, Hmido 2026-12-26). The
 * owner's own words already name them. A reply that is only that sentence,
 * or that asks for no photo, is kept as it is.
 */
export function withoutPhotoFine(reply: string): string {
  const sentences = reply.match(/[^.!?。！？؟\n]+[.!?。！？؟]*[ \t]*/g) ?? [];
  const asksByName = sentences.some((x) => /[?？؟]/.test(x) && ASKS.photo.test(x) && !PHOTO_FINE.test(x));
  if (!asksByName) return reply;
  const kept = sentences.filter((x) => !(PHOTO_FINE.test(x) && !/[?？؟]/.test(x) && x.trim().length <= 140));
  if (kept.length === sentences.length || kept.length === 0) return reply;
  return kept.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * The reply without our own WhatsApp line. "You can send the photo to us
 * on WhatsApp" names the photo; read as asking for one again, it was added
 * to every reply after it and stalled the lead steps (production smoke
 * run of 2026-12-15).
 */
export function withoutOwnLines(reply: string): string {
  let out = reply;
  for (const template of [...Object.values(WHATSAPP_SENTENCES), ...Object.values(REACH_US_SENTENCES)]) {
    const prefix = template.split("{number}")[0];
    let at = out.indexOf(prefix);
    while (at >= 0) {
      const end = out.indexOf("\n", at);
      out = out.slice(0, at) + (end < 0 ? "" : out.slice(end));
      at = out.indexOf(prefix);
    }
  }
  return out.trim();
}

/** How many times the number appears in the text, however it is spaced or bracketed. */
export function countNumber(text: string, number: string): number {
  const digits = normaliseDigits(number).replace(/\D/g, "");
  if (digits.length < 7) return 0;
  const pattern = new RegExp("(?<!\\d)" + digits.split("").join("[\\s().+-]*") + "(?!\\d)", "g");
  return (normaliseDigits(text).match(pattern) ?? []).length;
}

/** After a deferred photo: the business's WhatsApp number in the reply, once. */
export function ensureWhatsapp(
  reply: string,
  whatsapp: string | null | undefined,
  context: { visitorMessages: string[]; chatLanguage?: string | null; previousReplies?: string[] }
): { reply: string; outcome: "not_set" | "model_gave" | "already_given" | "appended" | "skipped_no_language" } {
  if (!whatsapp || normaliseDigits(whatsapp).replace(/\D/g, "").length < 7) return { reply, outcome: "not_set" };
  if (countNumber(reply, whatsapp) > 0) return { reply, outcome: "model_gave" };
  // Once in the conversation, not once a turn.
  if ((context.previousReplies ?? []).some((r) => countNumber(r, whatsapp) > 0)) return { reply, outcome: "already_given" };
  const language = languageFor(reply, context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, outcome: "skipped_no_language" };
  return { reply: withoutWhatsappMentions(reply).trimEnd() + "\n\n" + WHATSAPP_SENTENCES[language].replace("{number}", whatsapp.trim()), outcome: "appended" };
}

export type LeadStepOutcome = "not_needed" | "model_asked" | "appended" | "trimmed" | "skipped_no_language";

/**
 * A wind-down reply as it must be: without the next-step sentence again
 * and, after a short answer, without a question. Sentences are removed,
 * never rewritten. Empty means nothing of the reply is left.
 */
export function windDownReply(reply: string, latestVisitorMessage: string): string {
  const noQuestions = isBriefAnswer(latestVisitorMessage) || isShortAnswer(latestVisitorMessage);
  const sentences = reply.match(/[^.!?。！？؟\n]+[.!?。！？؟]*\s*/g) ?? [];
  return sentences
    .filter((x) => !NEXT_STATED.test(x) && !(noQuestions && QUESTION.test(x)) && !(noQuestions && WIND_DOWN_MISREAD.test(x)))
    .join("")
    .trim();
}

/**
 * In the wind-down, a short answer ("no") is an answer, not a
 * misunderstanding: "Sorry, we may have misunderstood you. We'll leave it
 * there for now." (production smoke run of 2026-12-15). Sentences that
 * apologise or shut the conversation are removed, never rewritten; with
 * nothing left, the warm line in their language.
 */
export const WIND_DOWN_MISREAD = /\bsorry\b|apologi[sz]e|misunderst|leave it (there|here)|عذر|آسف|نعتذر|سوء فهم|извин|прости|не так понял|抱歉|对不起|误会|özür|kusura|yanlış anla|perdón|lo siento|disculp|malentend|申し訳|すみません|誤解/i;

/** The language of a fixed sentence for this visitor. */
export function languageFor(reply: string, visitorMessages: string[], chatLanguage?: string | null): FallbackLanguage | null {
  // A passive visitor may have written nothing long enough to read a
  // script from ("ok", "طيب"), so the messages are also read together.
  const together = [visitorMessages.join(" ")];
  // Latin script cannot tell English from Spanish from Turkish, and the
  // tenant's setting broke the tie: a Spanish visitor on an English-
  // language tenant got the English sentence (2026-12-04). The reply
  // itself is in their language, so it decides when it can.
  const latin = detectScript(visitorMessages) === "latin" || detectScript(together) === "latin";
  return (
    (latin ? latinLanguageOf(`${reply} ${visitorMessages.join(" ")}`) : null) ??
    fallbackLanguage(visitorMessages, chatLanguage) ??
    fallbackLanguage(together, chatLanguage) ??
    // A Latin-script visitor whose language the setting cannot decide: English.
    ((detectScript(visitorMessages) ?? detectScript(together)) === "latin" ? "en" : null)
  );
}

/**
 * Whether the text asks for the lead item. The photo is an ask only when a
 * reply really asks for one (photoAskedIn); a caveat that merely names it
 * ("we'd need to see your photos before we can say") is not, and counted
 * as asked it closed the conversation without ever asking (hair persona,
 * 2026-12-23).
 */
export function asksItem(item: LeadItem, text: string): boolean {
  if (item === "photo") return photoAskedIn(text);
  if (item === "timing") return ASKS.timing.test(text) || questionSentences(text).some((q) => questionAsks("timing", q));
  return ASKS[item].test(text);
}

/** The question sentences of a text, in any script. */
function questionSentences(text: string): string[] {
  return withoutOwnLines(text).match(/[^.!?。！？؟\n]*[?？؟]/g) ?? [];
}

/** One question sentence asks for the item. Timing is judged by the broader test too. */
function questionAsks(item: LeadItem, question: string): boolean {
  // "How many months should you stay?" is a duration, not when they come.
  return ASKS[item].test(question) || (item === "timing" && (TIMING_QUESTION.test(question) || TIMING_QUESTION_EN.test(question)) && !/\bhow (many|long|much)\b/i.test(question));
}

/** Does this reply ask for the item (the contact with its international form)? */
export function replyAsksFor(reply: string, item: LeadStepItem): boolean {
  if (item === "next") return statesNextStep(reply);
  if (item === "contact_check") return NUMBER_CHECK.test(reply);
  if (item === "wind_down") return !NEXT_STATED.test(reply) && !QUESTION.test(reply);
  if (!asksItem(item, reply)) return false;
  return item !== "contact" || INTERNATIONAL.test(reply);
}

/**
 * The number double-check as a reply: the sentences from the check on (two
 * at most, thirty words at most), with one short thank-you before it if the
 * reply had one. Null when the reply has no check sentence to keep.
 */
function checkOnly(reply: string): string | null {
  const sentences = splitSentences(withoutOwnLines(reply));
  const at = sentences.findIndex((x) => NUMBER_CHECK.test(x));
  if (at < 0) return null;
  const check = sentences.slice(at);
  if (check.length > 2 || check.join(" ").split(/\s+/).length > 30) return null;
  const before = sentences.slice(0, at);
  const thanks = before.length === 1 && before[0].split(/\s+/).length <= 8 && !/\d|[?？؟]/.test(before[0]) ? before : [];
  return [...thanks, check.join(" ")].join("\n\n");
}

/**
 * After the reply: was the step asked? If not, the fixed sentence in the
 * visitor's language, replacing the reply's own closing question if it
 * had one, so the message still asks one thing.
 */
export function ensureLeadStep(
  reply: string,
  step: LeadStep,
  context: { visitorMessages: string[]; chatLanguage?: string | null; previousReply?: string; photoAsk?: string; photoAskT?: AskTranslations }
): { reply: string; outcome: LeadStepOutcome } {
  if (!step) return { reply, outcome: "not_needed" };
  const latest = context.visitorMessages[context.visitorMessages.length - 1] ?? "";
  if (step.item === "contact_check") {
    // The check alone, or one short thank-you then the check: no new offer
    // or information (prof-clinic 2026-12-18: "Our packages include a
    // 5-star hotel… Could you please double-check the number you shared…").
    const only = checkOnly(reply);
    if (only !== null) return { reply: only, outcome: only === reply.trim() ? "model_asked" : "trimmed" };
    const checkLanguage = languageFor(reply, context.visitorMessages, context.chatLanguage);
    if (!checkLanguage) return { reply, outcome: "skipped_no_language" };
    return { reply: LEAD_STEP_SENTENCES[checkLanguage].contact_check, outcome: "appended" };
  }
  if (step.item === "wind_down") {
    const kept = windDownReply(reply, latest);
    // Words, and not the reply just sent: "👍", "👍", "Take care." x4
    // read as mechanical on 2026-11-29.
    const usable = kept && hasWords(kept) && !sameWords(kept, context.previousReply ?? "");
    if (usable && kept === reply.trim()) return { reply, outcome: "model_asked" };
    if (usable) return { reply: kept, outcome: "trimmed" };
    // Nothing usable left: the warm line below, in their language.
  } else if (replyAsksFor(reply, step.item)) {
    return { reply, outcome: "model_asked" };
  }
  const language = languageFor(reply, context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, outcome: "skipped_no_language" };
  const sentence = step.item === "photo" ? photoSentence(language, context.photoAsk, context.photoAskT) : LEAD_STEP_SENTENCES[language][step.item];
  if (step.item === "wind_down") {
    // Never the same line twice in a row, the fixed one included.
    const line = sameWords(sentence, context.previousReply ?? "") ? WIND_DOWN_ALTERNATE[language] : sentence;
    return { reply: line, outcome: "trimmed" };
  }
  // Drop a closing question of the reply's own, so the message asks one
  // thing, or, for "next", ends on the next step rather than a question
  // left hanging before it ("…any medications…? Our team will contact
  // you…", production smoke run of 2026-12-14).
  const trimmed = reply.trimEnd().replace(/(^|[.!。！\n])[^.!?。！？؟\n]*[?？؟]\s*$/, "$1").trimEnd();
  // A reply that was only that question becomes the fixed sentence alone,
  // never both: "متى تقريباً تودّ القدوم…؟ متى تفكر تقريباً في القدوم؟".
  return { reply: trimmed ? `${trimmed}\n\n${sentence}` : sentence, outcome: "appended" };
}
