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

export type PassiveItem = "name" | "contact" | "timing" | "photo";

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

/** How each item is asked for, by phrase, in six languages. Read by the runner. */
export const ASKS: Record<PassiveItem, RegExp> = {
  name: /your (full )?name|what('s| is) your name|(may|can|could) I (have|ask|get|take) your name|who (am I|I'm) speaking|اسمك|اسم حضرتك|ما اسم|ваше имя|как вас зовут|как к вам обращаться|您的名字|你的名字|怎么称呼|贵姓|姓名|adınız|isminiz|adını|ismini|size nasıl hitap|tu nombre|su nombre|cómo te llamas|cómo se llama/i,
  contact: /(phone|whatsapp|contact|mobile) number|your number|best number|reach you|how (can|could|should) (we|the team) (reach|contact)|رقمك|رقم (الهاتف|الجوال|واتساب|الواتساب|للتواصل)|ваш номер|номер телефона|номер для связи|номер whatsapp|ваш телефон|电话|号码|手机|联系方式|numaranız|numaranızı|telefon numara|whatsapp numara|tu número|su número|número de (teléfono|whatsapp)/i,
  timing: /when (would|could|do|are) you (like to |planning to |thinking of |hoping to )?(come|travel|visit|fly)|which month|what month|when you('d| would) (be able to|like to) (come|travel)|timing|travel dates|متى (تفكر|تخطط|تنوي|يمكنك|تحب)|في أي شهر|أي شهر|когда (вы )?(планируете|хотели бы|сможете)|в каком месяце|什么时候(来|方便|打算|计划)|哪个月|ne zaman (gelmeyi|gelmek|seyahat)|hangi ay|cuándo (te gustaría|podrías|piensas|planeas|quieres) (venir|viajar)|qué mes/i,
  photo: /photo|picture|x-?ray|panoramic|\bscan\b|صورة|صور |أشعة|фото|снимок|снимк|照片|图片|X光|片子|fotoğraf|röntgen|\bfoto|radiograf|imagen/i,
};

/** A request for the number that also says it must be in international form. */
export const INTERNATIONAL = /country code|international|\+\d|رمز (البلد|الدولة)|كود الدولة|الصيغة الدولية|код страны|международн|国家代码|国际|区号|ülke kodu|uluslararası|código de país|prefijo|formato internacional/i;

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
