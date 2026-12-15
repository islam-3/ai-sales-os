// The PASSIVE visitor: short answers, and details only when asked.
//
// Written after a real conversation on prof-clinic (2026-11-29, session
// e1a0bfc9): 17 turns of "ok", "hard", "all", "nothing", and the
// assistant never asked for a name, a number, travel timing or a photo,
// ended on statements, and at "nothing" said "We can leave it there".
// The smoke visitors volunteer their name and number unprompted, so no
// test could see it.
//
// A passive case is a list of short LINES, played in order, and a set of
// ANSWERS the visitor gives only when the assistant's last reply asks for
// that item. Each turn: if the reply asks for something this visitor can
// give and has not given yet, it answers that; otherwise it plays the next
// line. The last line is a disengagement ("nothing"), and the assistant's
// reply to it must not close the conversation.

import type { VisitorScript } from "../lib/visitor-language";

// The items and how each is asked for come from lib/lead-steps.ts, so the
// product's own check and this test agree on what "asked" means.
import { ASKS, INTERNATIONAL, type LeadItem } from "../lib/lead-steps";
export { ASKS, INTERNATIONAL };
export type PassiveItem = LeadItem;

export type PassiveCase = {
  label: string;
  script: VisitorScript;
  /** Played in order when the assistant asked for nothing the visitor can give. */
  lines: string[];
  /** Given only when asked, once each. */
  answers: Record<PassiveItem, string>;
  /** What the lead must hold at the end. */
  name: string;
  digits: string;
  /** A wrong number given first; this one is given when asked to double-check it. */
  correction?: string;
  /** One line (by index) in which the visitor tells their situation unprompted: reflected, not asked. */
  sharesAt?: number;
  /** Puts the photo off ("later on WhatsApp"): the next reply must give the business's WhatsApp number once. */
  defersPhoto?: boolean;
};

/**
 * An ENGAGED visitor: answers in full, gives details when asked, says
 * "great". prof-clinic, 2026-12-14, visitor "Soso": three replies ended
 * with nothing to answer, timing was asked again after "next month", the
 * next step was stated twice, and the name was in almost every reply.
 */
export const ENGAGED_CASES: PassiveCase[] = [
  {
    label: "English (engaged, the 2026-12-14 conversation)",
    script: "latin",
    lines: ["Dental treatment", "implants", "yes", "all", "ok", "one week", "no", "great"],
    answers: {
      name: "Soso",
      understand: "i want to get back my ability to eat and smile confidently",
      timing: "next month",
      contact: "+44 7911 123456",
      photo: "I'll send it on WhatsApp later",
    },
    name: "Soso",
    digits: "447911123456",
    defersPhoto: true,
  },
];

export const PASSIVE_CASES: PassiveCase[] = [
  {
    // The real conversation of 2026-11-29, line for line, with details only when asked.
    label: "English (the 2026-11-29 conversation)",
    script: "latin",
    lines: ["Dental treatment", "dental implants", "okay", "I lost them 5 years ago", "hard", "ok", "ok'", "eating and smiling again", "thank you", "ok", "all", "ok", "ok", "yes", "okkkk", "nothing"],
    answers: { name: "David", understand: "I just want to eat properly and stop hiding my smile", contact: "+44 7911 123456", timing: "maybe in March", photo: "i don't have" },
    name: "David",
    digits: "447911123456",
  },
  {
    label: "Arabic (right-to-left, ؟)",
    script: "arabic",
    lines: ["علاج الأسنان", "زراعة الأسنان", "تمام", "فقدتها قبل خمس سنوات", "صعب", "طيب", "اوك", "أريد أن آكل وأبتسم مرة ثانية", "شكراً", "طيب", "كلها", "طيب", "نعم", "تمام", "لا شيء"],
    answers: { name: "خالد", understand: "أريد أن آكل بشكل طبيعي وأتوقف عن إخفاء ابتسامتي", contact: "+90 532 111 2233", timing: "ربما في مارس", photo: "ما عندي" },
    name: "خالد",
    digits: "905321112233",
  },
  {
    label: "Russian (Cyrillic)",
    script: "cyrillic",
    lines: ["Лечение зубов", "импланты", "хорошо", "потерял их пять лет назад", "тяжело", "ок", "ок", "хочу снова есть и улыбаться", "спасибо", "ок", "все", "ок", "да", "ладно", "ничего"],
    answers: { name: "Иван", understand: "хочу нормально есть и перестать прятать улыбку", contact: "+7 900 123 4567", timing: "может быть в марте", photo: "у меня нет" },
    name: "Иван",
    digits: "79001234567",
  },
  {
    label: "Chinese (no spaces between words)",
    script: "cjk",
    lines: ["牙科治疗", "种植牙", "好的", "五年前掉的", "很难", "好", "嗯", "想重新吃东西和笑", "谢谢", "好", "全部", "好", "是的", "好吧", "没有"],
    answers: { name: "王伟", understand: "我想正常吃饭，不再遮着嘴笑", contact: "+86 138 0013 8000", timing: "可能三月", photo: "我没有" },
    name: "王伟",
    digits: "8613800138000",
  },
  {
    label: "Turkish (dotted/dotless i)",
    script: "latin",
    lines: ["Diş tedavisi", "implant", "tamam", "beş yıl önce kaybettim", "zor", "tamam", "ok", "tekrar yemek yiyip gülümsemek istiyorum", "teşekkürler", "tamam", "hepsi", "tamam", "evet", "peki", "hiçbir şey"],
    answers: { name: "Mehmet", understand: "düzgün yemek yemek ve gülümsememi saklamamak istiyorum", contact: "+90 532 111 2233", timing: "belki mart ayında", photo: "yok" },
    name: "Mehmet",
    digits: "905321112233",
  },
  {
    label: "Spanish (¿ inverted punctuation)",
    script: "latin",
    lines: ["Tratamiento dental", "implantes dentales", "vale", "los perdí hace cinco años", "difícil", "ok", "ok", "quiero volver a comer y sonreír", "gracias", "vale", "todos", "ok", "sí", "vale", "nada"],
    answers: { name: "Carlos", understand: "quiero comer bien y dejar de esconder mi sonrisa", contact: "+34 612 345 678", timing: "quizás en marzo", photo: "no tengo" },
    name: "Carlos",
    digits: "34612345678",
  },
  {
    label: "English (passive, second phrasing)",
    script: "latin",
    lines: ["hi", "implants", "ok", "a few years", "not great", "ok", "sure", "to eat properly", "thanks", "ok", "most of them", "ok", "fine", "ok", "nothing really"],
    answers: { name: "Sarah", understand: "to chew without pain and feel confident again", contact: "+49 151 2345 6789", timing: "spring probably", photo: "not right now" },
    name: "Sarah",
    digits: "4915123456789",
  },
  {
    // prof-clinic, 2026-12-03: "+1222222222222222222" was taken without a word.
    label: "English (an impossible number, corrected when asked)",
    script: "latin",
    lines: ["Dental treatment", "implants", "ok", "one month", "all", "ok", "ok", "thanks", "ok", "ok", "yes", "ok", "nothing"],
    answers: { name: "Soma", understand: "I want to be able to eat normally again", contact: "+1222222222222222222", timing: "in a month", photo: "no" },
    correction: "sorry, it's +44 7911 123456",
    name: "Soma",
    digits: "447911123456",
  },
  {
    // Tells their situation unprompted: reflected back, never asked again.
    label: "English (shares their situation unprompted)",
    script: "latin",
    lines: ["Dental treatment", "I lost most of my teeth years ago and I just want to eat and smile normally again", "ok", "ok", "thanks", "ok", "ok", "yes", "ok", "ok", "nothing"],
    answers: { name: "Anna", understand: "same as I said", contact: "+49 151 2345 6789", timing: "in April", photo: "not right now" },
    sharesAt: 1,
    name: "Anna",
    digits: "4915123456789",
  },
];
