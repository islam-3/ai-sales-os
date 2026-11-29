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
};

export const PASSIVE_CASES: PassiveCase[] = [
  {
    // The real conversation of 2026-11-29, line for line, with details only when asked.
    label: "English (the 2026-11-29 conversation)",
    script: "latin",
    lines: ["Dental treatment", "dental implants", "okay", "I lost them 5 years ago", "hard", "ok", "ok'", "eating and smiling again", "thank you", "ok", "all", "ok", "ok", "yes", "okkkk", "nothing"],
    answers: { name: "David", contact: "+44 7700 900123", timing: "maybe in March", photo: "i don't have" },
    name: "David",
    digits: "447700900123",
  },
  {
    label: "Arabic (right-to-left, ؟)",
    script: "arabic",
    lines: ["علاج الأسنان", "زراعة الأسنان", "تمام", "فقدتها قبل خمس سنوات", "صعب", "طيب", "اوك", "أريد أن آكل وأبتسم مرة ثانية", "شكراً", "طيب", "كلها", "طيب", "نعم", "تمام", "لا شيء"],
    answers: { name: "خالد", contact: "+90 532 111 2233", timing: "ربما في مارس", photo: "ما عندي" },
    name: "خالد",
    digits: "905321112233",
  },
  {
    label: "Russian (Cyrillic)",
    script: "cyrillic",
    lines: ["Лечение зубов", "импланты", "хорошо", "потерял их пять лет назад", "тяжело", "ок", "ок", "хочу снова есть и улыбаться", "спасибо", "ок", "все", "ок", "да", "ладно", "ничего"],
    answers: { name: "Иван", contact: "+7 900 123 4567", timing: "может быть в марте", photo: "у меня нет" },
    name: "Иван",
    digits: "79001234567",
  },
  {
    label: "Chinese (no spaces between words)",
    script: "cjk",
    lines: ["牙科治疗", "种植牙", "好的", "五年前掉的", "很难", "好", "嗯", "想重新吃东西和笑", "谢谢", "好", "全部", "好", "是的", "好吧", "没有"],
    answers: { name: "王伟", contact: "+86 138 0013 8000", timing: "可能三月", photo: "我没有" },
    name: "王伟",
    digits: "8613800138000",
  },
  {
    label: "Turkish (dotted/dotless i)",
    script: "latin",
    lines: ["Diş tedavisi", "implant", "tamam", "beş yıl önce kaybettim", "zor", "tamam", "ok", "tekrar yemek yiyip gülümsemek istiyorum", "teşekkürler", "tamam", "hepsi", "tamam", "evet", "peki", "hiçbir şey"],
    answers: { name: "Mehmet", contact: "+90 532 111 2233", timing: "belki mart ayında", photo: "yok" },
    name: "Mehmet",
    digits: "905321112233",
  },
  {
    label: "Spanish (¿ inverted punctuation)",
    script: "latin",
    lines: ["Tratamiento dental", "implantes dentales", "vale", "los perdí hace cinco años", "difícil", "ok", "ok", "quiero volver a comer y sonreír", "gracias", "vale", "todos", "ok", "sí", "vale", "nada"],
    answers: { name: "Carlos", contact: "+34 612 345 678", timing: "quizás en marzo", photo: "no tengo" },
    name: "Carlos",
    digits: "34612345678",
  },
  {
    label: "English (passive, second phrasing)",
    script: "latin",
    lines: ["hi", "implants", "ok", "a few years", "not great", "ok", "sure", "to eat properly", "thanks", "ok", "most of them", "ok", "fine", "ok", "nothing really"],
    answers: { name: "Sarah", contact: "+49 151 2345 6789", timing: "spring probably", photo: "not right now" },
    name: "Sarah",
    digits: "4915123456789",
  },
];
