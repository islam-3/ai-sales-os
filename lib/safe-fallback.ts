// What a visitor is shown when a generation has to be discarded.
//
// There was one sentence, in English, and an Arabic visitor who had
// written only Arabic received it — twice in a row. A conversation that
// has been in Arabic for five turns switching to English to apologise
// reads as broken software, which is exactly what it was.
//
// The language is chosen from the visitor's own writing, never from what
// the assistant replied and never from the tenant's settings alone: the
// point is to answer the person in the language they are using.
//
// Script does the work, because script is structural — it does not
// depend on parsing words, and it is the same test in every language
// that uses that script. Where script cannot decide (Latin covers
// English, Turkish, Spanish and many more) the tenant's configured chat
// language breaks the tie, and English is the last resort.

import { detectScript } from "./visitor-language";
import { resolveLanguageCode } from "./languages";

/**
 * Deliberately bland and true in every language here: it says nothing
 * about the business, makes no offer and asks for nothing, so it is safe
 * at any point in any conversation — including after a close, or to
 * someone who has just said they need to think about it.
 */
const FALLBACKS: Record<FallbackLanguage, string> = {
  en: "Sorry — could you say that once more? I want to make sure I answer you properly.",
  ar: "عذراً، هل يمكنك أن تعيد ما قلته مرة أخرى؟ أريد أن أتأكد من أنني أجيبك بشكل صحيح.",
  ru: "Извините, не могли бы вы повторить? Хочу убедиться, что отвечу вам правильно.",
  tr: "Affedersiniz, bunu bir kez daha söyleyebilir misiniz? Size doğru cevap verdiğimden emin olmak istiyorum.",
  es: "Perdona, ¿podrías repetirlo? Quiero asegurarme de responderte bien.",
  zh: "抱歉，能再说一遍吗？我想确保准确地回答您。",
  ja: "すみません、もう一度おっしゃっていただけますか？正しくお答えしたいので。",
};

/** The English default, for callers with nothing to go on. */
export const SAFE_FALLBACK = FALLBACKS.en;

/**
 * Scripts that name a language well enough on their own.
 *
 * Only well enough, not exactly: Cyrillic is not only Russian and the
 * CJK range is not only Chinese. This picks the most likely member and
 * accepts being occasionally wrong, because the alternative — English at
 * a visitor who is plainly not writing it — is wrong every time.
 */
const SCRIPT_LANGUAGE: Record<string, string> = {
  arabic: "ar",
  cyrillic: "ru",
  cjk: "zh",
};

/** Kana are Japanese and nothing else, which separates ja from the CJK bucket. */
const KANA = /[぀-ゟ゠-ヿ]/;

/** Free-text language names the owner may have typed, to a code. */
const NAMED: Record<string, string> = {
  english: "en",
  arabic: "ar",
  "العربية": "ar",
  russian: "ru",
  "русский": "ru",
  turkish: "tr",
  "türkçe": "tr",
  spanish: "es",
  "español": "es",
  chinese: "zh",
  "中文": "zh",
  japanese: "ja",
  "日本語": "ja",
};

/**
 * The apology, in the language the visitor is writing in.
 *
 * Falls back rather than guesses: an unknown script or an unrecognised
 * setting yields English, which is wrong for some visitors but never
 * gibberish for any of them.
 */
export function safeFallbackFor(
  visitorMessages: string[],
  chatLanguage?: string | null
): string {
  return FALLBACKS[fallbackLanguage(visitorMessages, chatLanguage) ?? "en"];
}

/**
 * The language code safeFallbackFor answers in, or null when nothing
 * decides it.
 *
 * Shared so every fixed sentence the route can add (this apology, the
 * price next step in lib/price-next-step.ts) picks its language the same
 * way. The apology then falls back to English; a caller that must not
 * guess can stop at null instead.
 */
export function fallbackLanguage(
  visitorMessages: string[],
  chatLanguage?: string | null
): FallbackLanguage | null {
  const script = detectScript(visitorMessages);
  if (script === "cjk" && visitorMessages.some((m) => KANA.test(m))) return "ja";

  const fromScript = script ? SCRIPT_LANGUAGE[script] : undefined;
  if (fromScript && isFallbackLanguage(fromScript)) return fromScript;

  // Latin script cannot tell English from Turkish from Spanish, so the
  // tenant's own setting decides — it is the language this chat greets
  // people in, which is the best available guess for a Latin-script
  // visitor who has not said otherwise.
  // resolveLanguageCode first, because settings now store codes. The
  // NAMED table stays as the fallback for values stored before that, and
  // for anything typed by hand.
  const code =
    resolveLanguageCode(chatLanguage) ?? NAMED[(chatLanguage ?? "").trim().toLowerCase()];
  // The setting only breaks a tie BETWEEN Latin languages. It never
  // overrides the visitor's own script: on test-clinic, whose chat
  // language is Arabic, an English visitor got the Arabic apology in the
  // live fallback drill of 2026-11-20. A Latin-script visitor and a
  // non-Latin setting leave it undecided, and the caller's default
  // (English) applies.
  if (code && isFallbackLanguage(code) && (script !== "latin" || LATIN_SCRIPT_LANGUAGES.has(code))) return code;

  return null;
}

/** The fallback languages written in Latin script: the only ones the setting may choose between. */
const LATIN_SCRIPT_LANGUAGES: ReadonlySet<string> = new Set(["en", "tr", "es"]);

/** The languages a fixed sentence exists in. */
export type FallbackLanguage = "en" | "ar" | "ru" | "tr" | "es" | "zh" | "ja";
export const FALLBACK_LANGUAGES: readonly FallbackLanguage[] = ["en", "ar", "ru", "tr", "es", "zh", "ja"];
function isFallbackLanguage(code: string): code is FallbackLanguage {
  return (FALLBACK_LANGUAGES as readonly string[]).includes(code);
}

/** Every fallback string, so callers can recognise one after the fact. */
export function allSafeFallbacks(): string[] {
  return Object.values(FALLBACKS);
}
