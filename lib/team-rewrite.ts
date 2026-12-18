// Says a sentence that names the team as "we", in every language the
// assistant speaks (en, ar, ru, tr, es, zh, ja), for the shapes that are
// common and where the swap is exact: the team as the subject of a verb,
// "so that the team can…", "help the team assess…", "for the team to…",
// "ask the team…". The verb follows the subject: "the team will assess"
// becomes "we will assess"; Russian оценит -> оценим, Turkish
// değerlendirecek -> değerlendireceğiz, Spanish podrá -> podremos,
// Arabic سيقيّم الفريق -> سنقيّم.
//
// A sentence none of these fits is returned unchanged. The caller decides
// what to do with it: it is never dropped unless it is plainly filler
// (see isFiller), because a lost question, caveat or ask costs more than
// one extra mention of the team.
//
// Pure. Tested in scripts/test-team-mentions.ts.

const re = (source: string, flags = "giu") => new RegExp(source, flags);
const P = "[\\p{L}\\p{M}]"; // letters and their marks (Arabic harakat, shadda)

function capitalise(text: string, locale?: string): string {
  const first = text.charAt(0);
  return first ? first.toLocaleUpperCase(locale) + text.slice(1) : text;
}

// ── English ─────────────────────────────────────────────────────────
const EN_WHO = "(?:our|the)\\s+(?:[a-z-]+\\s+){0,2}?(?:team|doctors?|dentists?|surgeons?|specialists?|experts?|staff|advis[eo]rs?|consultants?|coordinators?|clinicians?|physicians?)\\b";
const EN_PLACE = "(?:\\s+(?:at|in)\\s+[^,.;?!]{1,60}?)?";
const EN_IRREGULAR: Record<string, string> = { has: "have", is: "are", was: "were", does: "do", goes: "go" };
function enAsWe(s: string): string {
  let out = s;
  const rules: [RegExp, string][] = [
    [re(`\\b(need|needs|needed)\\s+${EN_WHO}\\s+to\\b`, "gi"), "$1 to"],
    [re(`\\b(help|helps|helped|let|lets|allow|allows|enable|enables|ask|asks|want|wants|like|prefer|contact|message|call|email|reach|tell|show|consult|see|speak\\s+to|talk\\s+to|speak\\s+with|talk\\s+with)\\s+${EN_WHO}`, "gi"), "$1 us"],
    [re(`\\b(so|so\\s+that)\\s+${EN_WHO}(?=\\s+(?:can|could|may|will|would|might)\\b)`, "gi"), "$1 we"],
    [re(`\\b(for|by|with|to|from)\\s+${EN_WHO}`, "gi"), "$1 us"],
    [re(`\\b${EN_WHO}${EN_PLACE}(?=\\s+(?:would|will|can|could|may|might|should|must|shall|also|then|first|always|usually|just|only|still)\\b)`, "gi"), "\u0000WE"],
  ];
  for (const [rule, to] of rules) out = out.replace(rule, to);
  // "Our team assesses…" -> "we assess…", "has" -> "have", "is" -> "are".
  out = out.replace(re(`\\b${EN_WHO}${EN_PLACE}\\s+([a-z]+)\\b`, "gi"), (m, verb: string) => {
    const lower = verb.toLowerCase();
    if (EN_IRREGULAR[lower]) return `\u0000WE ${EN_IRREGULAR[lower]}`;
    if (/^(?:and|or|but|that|who|which|at|in|on|of|for|with)$/i.test(lower)) return m;
    if (!/s$/i.test(lower) || /(?:ss|us|is)$/i.test(lower)) return m;
    const base = /(?:sses|shes|ches|xes|zes)$/i.test(lower) ? lower.slice(0, -2) : /ies$/i.test(lower) ? `${lower.slice(0, -3)}y` : lower.slice(0, -1);
    return `\u0000WE ${base}`;
  });
  if (!out.includes("\u0000WE") && out === s) return s;
  out = out.replace(/\u0000WE/g, "we").replace(/(^|[.!?]\s+)we\b/g, (_m, lead: string) => `${lead}We`);
  // "once they've assessed" -> "once we've assessed": the team was the
  // only "they" in a sentence that had one.
  return out.replace(/\bthey(['’](?:ve|ll|re|d))?\b/gi, (m, tail: string | undefined) => (m[0] === "T" ? "We" : "we") + (tail ?? ""));
}

// ── Arabic ──────────────────────────────────────────────────────────
const AR_WHO = `(?:ال)?فريق(?:نا)?(?:\\s+ال(?:طبي|طبّي|مختص|متخصص|استشاري))?|أطباؤنا|أطباءنا|الأطباء|أخصائيونا|اخصائيونا|مختصونا`;
function arAsWe(s: string): string {
  let out = s;
  // "سيقيّم فريقنا" -> "سنقيّم", "حتى يتمكن الفريق" -> "حتى نتمكن", "ليتمكن" -> "لنتمكن".
  out = out.replace(re(`(?<!\\p{L})((?:[وفلس]|حتى\\s+|لكي\\s+|كي\\s+){0,2})ي(${P}{2,})\\s+(?:${AR_WHO})(?!\\p{L})`), "$1ن$2");
  out = out.replace(re(`(ستساعد|تساعد)\\s+((?:ال)?صورة)\\s+(?:${AR_WHO})(?!\\p{L})`), "$1نا $2");
  out = out.replace(re(`(?<!\\p{L})(و?)(?:ال)?فريق(?:نا)?\\s+(س?)ي(${P}{2,})(?!\\p{L})`), "$1$2ن$3");
  out = out.replace(re(`يمكن\\s+ل(?:ل)?(?:${AR_WHO.replace(/\(\?:ال\)\?/g, "")})`), "يمكننا");
  out = out.replace(re(`بإمكان\\s+(?:${AR_WHO})`), "بإمكاننا");
  out = out.replace(re(`(?<!\\p{L})على\\s+(?:${AR_WHO})`), "علينا");
  out = out.replace(re(`(?<!\\p{L})لدى\\s+(?:${AR_WHO})`), "لدينا");
  out = out.replace(re(`(?<!\\p{L})مع\\s+(?:${AR_WHO})`), "معنا");
  out = out.replace(re(`(?<!\\p{L})إلى\\s+(?:${AR_WHO})`), "إلينا");
  out = out.replace(re(`(?<!\\p{L})(?:ل|لل)(?:فريق(?:نا)?|أطباءنا)(?!\\p{L})`), "لنا");
  return out;
}

// ── Russian ─────────────────────────────────────────────────────────
const RU_NOM = "(?:наша\\s+(?:(?:стоматологическая|медицинская)\\s+)?команда|команда|наши\\s+(?:врачи|специалисты|стоматологи|консультанты|эксперты)|наш\\s+(?:врач|специалист|консультант|стоматолог|менеджер|координатор))";
const RU_ENDINGS: [RegExp, string][] = [
  [new RegExp("ит$", "u"), "им"], [new RegExp("ёт$", "u"), "ём"], [new RegExp("ет$", "u"), "ем"], [new RegExp("ят$", "u"), "им"], [new RegExp("(?:ут|ют)$", "u"), "ем"],
  [new RegExp("(?:ла|ло|ли)$", "u"), "ли"], [new RegExp("(?:на|но|ны)$", "u"), "ны"], [new RegExp("(?:ова|ово|овы)$", "u"), "овы"],
];
function ruVerb(word: string): string | null {
  if (word.length < 4) return null;
  for (const [ending, to] of RU_ENDINGS) if (ending.test(word)) return word.replace(ending, to);
  return null;
}
function ruAsWe(s: string): string {
  let out = s.replace(re(`(?<!\\p{L})${RU_NOM}\\s+(?:(также|обязательно|внимательно|всегда|сначала|затем|тоже|уже)\\s+)?(\\p{L}+)`), (m, adverb: string | undefined, verb: string) => {
    const to = ruVerb(verb);
    return to ? `мы ${adverb ? `${adverb} ` : ""}${to}` : m;
  });
  out = out.replace(re("(?<!\\p{L})(?:нашей\\s+команде|команде|нашим\\s+(?:врачам|специалистам|стоматологам)|нашему\\s+(?:врачу|специалисту))(?!\\p{L})"), "нам");
  out = out.replace(re("(?<!\\p{L})(для|от|у)\\s+(?:нашей\\s+команды|команды|наших\\s+(?:врачей|специалистов))(?!\\p{L})"), "$1 нас");
  out = out.replace(re("(?<!\\p{L})(?:нашей\\s+командой|командой)(?!\\p{L})"), "нами");
  if (out !== s) out = out.replace(new RegExp("(^|[.!?]\\s+)мы(?!\\p{L})", "gu"), (_m, lead: string) => `${lead}Мы`);
  return out;
}

// ── Turkish ─────────────────────────────────────────────────────────
const TR_WHO = "(?:uzman\\s+|doktor\\s+|diş\\s+hekimi\\s+)?(?:ekibimiz|doktorlarımız|uzmanlarımız|hekimlerimiz|danışmanlarımız|ekip)";
const TR_VERBS: [RegExp, string][] = [
  [new RegExp("(ecek|acak)(tir|tır)?$", "u"), "$1"], // handled below
];
function trFirstPlural(word: string): string | null {
  const g = new RegExp("^(.*?(?:ecek|acak))(ği|ğı|ğu|ğü)$", "u").exec(word);
  if (g) return `${g[1]}${g[2]}${g[2] === "ği" ? "miz" : g[2] === "ğı" ? "mız" : g[2] === "ğu" ? "muz" : "müz"}`;
  const m = new RegExp("^(.*?)(ecek|acak)(?:tir|tır)?$", "u").exec(word);
  if (m) return `${m[1]}${m[2] === "ecek" ? "eceğiz" : "acağız"}`;
  const t = new RegExp("^(.*?)(ebilir|abilir|ir|ır|ur|ür|er|ar)(?:$)", "u").exec(word);
  if (t) {
    const to: Record<string, string> = { ebilir: "ebiliriz", abilir: "abiliriz", ir: "iriz", ır: "ırız", ur: "uruz", ür: "ürüz", er: "eriz", ar: "arız" };
    return `${t[1]}${to[t[2]]}`;
  }
  const n = new RegExp("^(.*?)(mez|maz)$", "u").exec(word);
  if (n) return `${n[1]}${n[2] === "mez" ? "meyiz" : "mayız"}`;
  const p = new RegExp("^(.*?)(di|dı|du|dü|ti|tı|tu|tü)$", "u").exec(word);
  if (p && word.length > 4) return `${p[1]}${p[2].replace(new RegExp("i$", "u"), "ik").replace(new RegExp("ı$", "u"), "ık").replace(new RegExp("u$", "u"), "uk").replace(new RegExp("ü$", "u"), "ük")}`;
  const y = new RegExp("^(.*?)(iyor|ıyor|uyor|üyor)$", "u").exec(word);
  if (y) return `${y[1]}${y[2]}uz`.replace(new RegExp("(iyor|ıyor)uz$", "u"), "$1uz");
  return null;
}
void TR_VERBS;
function trAsWe(s: string): string {
  // "Ekibimizin … değerlendirebilmesi için" -> "… değerlendirebilmemiz için".
  let out = s.replace(re(`(?<!\\p{L})${TR_WHO.replace("ekibimiz|", "ekibimizin|").replace("doktorlarımız", "doktorlarımızın").replace("uzmanlarımız", "uzmanlarımızın").replace("hekimlerimiz", "hekimlerimizin").replace("danışmanlarımız", "danışmanlarımızın").replace("|ekip)", "|ekibin)")}\\s+((?:\\p{L}+\\s+){0,5}?)(\\p{L}*?)m([ea])si(?!\\p{L})`), (_m, mid: string, stem: string, vowel: string) => `${mid}${stem}m${vowel}m${vowel === "e" ? "iz" : "ız"}`);
  out = out.replace(re(`(?<!\\p{L})${TR_WHO.replace("ekibimiz|", "ekibimize|").replace("ekip)", "ekibe)")}(?!\\p{L})`), "bize");
  out = out.replace(re(`(?<!\\p{L})(?:uzman\\s+)?ekibimizle(?!\\p{L})`), "bizimle");
  // Subject: drop it and put the last verb of the clause in the first person plural.
  out = out.replace(re(`(?<!\\p{L})${TR_WHO}\\s+([^.,;?!]*?)(\\p{L}+)((?:\\s+için)?)(?=\\s*(?:[.,;?!]|$))`), (m, mid: string, verb: string, tail: string) => {
    const to = trFirstPlural(verb.toLowerCase());
    return to ? `${mid}${to}${tail}` : m;
  });
  if (out !== s) out = capitalise(out.trimStart(), "tr");
  return out;
}

// ── Spanish ─────────────────────────────────────────────────────────
const ES_WHO = "(?:nuestro\\s+(?:(?:[a-záéíóúñ]+\\s+)?)equipo(?:\\s+m[eé]dico)?|el\\s+equipo(?:\\s+m[eé]dico)?|nuestros\\s+(?:m[eé]dicos|especialistas|doctores|asesores|expertos)|los\\s+(?:m[eé]dicos|especialistas|doctores)|nuestro\\s+(?:m[eé]dico|especialista|doctor|asesor))";
const ES_IRREGULAR: Record<string, string> = {
  puede: "podemos", pueda: "podamos", podrá: "podremos", podría: "podríamos", debe: "debemos", deba: "debamos", deberá: "deberemos", debería: "deberíamos",
  es: "somos", será: "seremos", sea: "seamos", tiene: "tenemos", tenga: "tengamos", tendrá: "tendremos", va: "vamos", vaya: "vayamos",
  necesita: "necesitamos", ayuda: "ayudamos", valora: "valoramos", evalúa: "evaluamos", revisa: "revisamos", confirma: "confirmamos", analiza: "analizamos",
  orienta: "orientamos", valore: "valoremos", evalúe: "evaluemos", revise: "revisemos", confirme: "confirmemos", oriente: "orientemos", conozca: "conozcamos",
  quiere: "queremos", quiera: "queramos", hace: "hacemos", haga: "hagamos", sabe: "sabemos", sepa: "sepamos",
};
function esVerb(word: string): string | null {
  const w = word.toLowerCase();
  if (ES_IRREGULAR[w]) return ES_IRREGULAR[w];
  if (new RegExp("(?:ará|erá|irá)$", "u").test(w)) return w.replace(new RegExp("á$", "u"), "emos");
  if (new RegExp("ía$", "u").test(w) && w.length > 4) return `${w}mos`.replace("íamos", "íamos");
  return null;
}
function esAsWe(s: string): string {
  let out = s.replace(re(`(?<!\\p{L})${ES_WHO}\\s+(?:(también|siempre|primero|luego|solo|sólo)\\s+)?(\\p{L}+)`), (m, adverb: string | undefined, verb: string) => {
    const to = esVerb(verb);
    return to ? `${adverb ? `${adverb} ` : ""}${to}` : m;
  });
  out = out.replace(re(`(\\p{L}*?(?:ayuda|ayudará|ayudaría|permite|permitirá|permitiría))\\s+(?:al\\s+equipo|a\\s+nuestro\\s+equipo|a\\s+nuestros\\s+\\p{L}+)(?!\\p{L})`), "nos $1");
  out = out.replace(re(`(?<!\\p{L})(para|de|con|por)\\s+${ES_WHO}`), (_m, prep: string) => (prep === "con" ? "con nosotros" : `${prep} nosotros`));
  if (out !== s) out = capitalise(out.trimStart());
  return out;
}

// ── Chinese ─────────────────────────────────────────────────────────
function zhAsWe(s: string): string {
  let out = s.replace(re("(?:我们的|我們的)?(?:牙科|医疗|醫療|医学|专业|專業|医生|醫生)*(?:团队|團隊)"), "我们");
  out = out.replace(re("(?:我们的|我們的)(?:牙科医生|牙醫|医生|醫生|专家|專家|顾问|顧問|医师|醫師)"), "我们");
  return out.replace(/我们我们/g, "我们").replace(/我们的我们/g, "我们");
}

// ── Japanese ────────────────────────────────────────────────────────
function jaAsWe(s: string): string {
  return s.replace(re("(?:当院の|弊社の|私たちの|担当|専門|歯科|専属)*(?:チーム|スタッフ|医師|担当者|専門家|ドクター|担当医|歯科医)(?=[がはをにでと]|から|より|の)"), "私たち");
}

// ── Public ──────────────────────────────────────────────────────────

/** The sentence said as "we" where a common shape fits; otherwise unchanged. */
export function asWe(sentence: string): string {
  let out = sentence;
  for (const rule of [enAsWe, arAsWe, ruAsWe, trAsWe, esAsWe, zhAsWe, jaAsWe]) out = rule(out);
  return out;
}

// A sentence that only says the team is nice: no question, no ask, no
// number, no caveat. The only team sentence that may be dropped.
const FILLER = [
  "here to (?:help|support|assist)|happy to|glad to|delighted|look(?:ing)? forward|at your service|always (?:available|ready)|dedicated|committed|passionate|friendly|experienced|combines?",
  "aquí para|encantad|con gusto|a (?:tu|su) disposición|dedicad|comprometid|experiment|amable",
  "هنا لمساعدت|يسعد|سعداء|في خدمتك|تحت تصرفك|ملتزم|ذو خبرة|ذوي الخبرة|ذوي خبرة",
  "здесь,? чтобы помочь|рад[ыа]? помочь|с радостью|к вашим услугам|всегда готов|опытн|заботлив",
  "yardımcı olmak için buradayız|yardımcı olmaktan|memnuniyetle|hizmetinizde|deneyimli",
  "随时|乐意|很乐意|为您服务|經驗豐富|经验丰富|竭诚",
  "お手伝い|喜んで|経験豊富|サポートいたします",
].join("|");
const FILLER_RE = new RegExp(FILLER, "iu");
const NOT_FILLER = new RegExp("[?？؟]|\\d{4,}|\\+\\d|whatsapp", "iu");

export function isFiller(sentence: string): boolean {
  return FILLER_RE.test(sentence) && !NOT_FILLER.test(sentence);
}
