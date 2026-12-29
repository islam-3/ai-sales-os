// The owner's photo requests, translated once when they save.
//
// The fixed photo sentence (lib/lead-steps.ts) wraps the owner's own words in a sentence in the
// visitor's language. The owner's words were one language, so a Chinese visitor got an English
// request inside a Chinese sentence (production smoke test, 2026-12-29). Now each row (and the
// default) is translated into every language the fixed sentences exist in, when the owner saves,
// and stored beside the text. At reply time the visitor's language picks the stored version; none
// stored means the owner's own words, as before, and the turn records it.
//
// Cost: one model call per save that changed a text (gpt-6-luna), none per conversation.
// Industry-neutral: nothing here names a service.

import type OpenAI from "openai";
import { calculateCostUsd, type TokenCounts } from "./ai-pricing";
import { languageName } from "./languages";
import { openAIUsageToTokens } from "./reply-openai";
import { FALLBACK_LANGUAGES } from "./safe-fallback";
import { languageFor, photoSentence } from "./lead-steps";
import { askIn, parseAskTranslations, parsePhotoRequests, type AskTranslations, type PhotoRequests } from "./photo-request";

export const TRANSLATION_MODEL = "gpt-6-luna";
/** The languages the fixed sentences exist in. */
export const TARGET_LANGUAGES: readonly string[] = FALLBACK_LANGUAGES;

/** The texts that have no current translation: new rows, edited rows, and any row missing a language. */
export function textsToTranslate(config: PhotoRequests): string[] {
  const todo: string[] = [];
  const need = (ask: string, t: AskTranslations | undefined) => {
    const have = parseAskTranslations(t, ask)?.text ?? {};
    if (TARGET_LANGUAGES.some((l) => !have[l])) todo.push(ask);
  };
  config.rows.forEach((r) => need(r.ask, r.ask_t));
  if (config.default_ask) need(config.default_ask, config.default_ask_t);
  return Array.from(new Set(todo));
}

export function translationPrompt(): string {
  const langs = TARGET_LANGUAGES.map((l) => `${l} (${languageName(l)})`).join(", ");
  return [
    "You translate short requests that a business asks its website visitors to send (for example what to photograph or which document to share).",
    "The user message is a JSON array of texts. Each text may be in any language.",
    `Translate each text into every one of these languages: ${langs}.`,
    "Keep the meaning, the register (polite, plain) and every detail. Do not add, drop or soften anything. Keep numbers, names and abbreviations such as X-ray or PDF as they are conventionally written in the target language.",
    "Each translation must read as a noun phrase that follows the verb 'share' or 'send' (it is inserted into the sentence 'Could you share ___ here?'); no leading verb, no quotes, no final full stop.",
    "If a text is already in a target language, return it unchanged for that language.",
    'Answer with JSON only: an array, same order, each item an object with the language codes as keys, e.g. [{"en":"...","ar":"...",...}].',
  ].join("\n");
}

/** The model's answer for N texts, as one translations object per text; null when unusable. */
export function parseTranslations(raw: string, count: number): Record<string, string>[] | null {
  const body = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  if (!Array.isArray(parsed) || parsed.length !== count) return null;
  const out: Record<string, string>[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") return null;
    const one: Record<string, string> = {};
    for (const l of TARGET_LANGUAGES) {
      const v = (item as Record<string, unknown>)[l];
      if (typeof v === "string" && v.trim()) one[l] = v.replace(/\s+/g, " ").trim().replace(/[.。]$/, "");
    }
    out.push(one);
  }
  return out;
}

export type Translate = (texts: string[]) => Promise<{ translations: Record<string, string>[] | null; tokens: TokenCounts | null }>;

/** The real call: one request for all the texts of one save. */
export function openAITranslate(client: OpenAI): Translate {
  return async (texts) => {
    const res = await client.responses.create({
      model: TRANSLATION_MODEL,
      instructions: translationPrompt(),
      input: [{ role: "user", content: JSON.stringify(texts) }],
      max_output_tokens: 4000,
      reasoning: { effort: "none" },
      store: false,
    });
    return { translations: parseTranslations(res.output_text ?? "", texts.length), tokens: res.usage ? openAIUsageToTokens(res.usage) : null };
  };
}

/**
 * The config with translations filled in for every text that has none. Never throws: a failed
 * call leaves the config as it was (the reply then falls back to the owner's words and records it).
 * `tokens` is what the one call used, for metering.
 */
export async function withTranslations(
  config: PhotoRequests | undefined,
  translate: Translate
): Promise<{ config: PhotoRequests | undefined; called: boolean; ok: boolean; tokens: TokenCounts | null }> {
  if (!config) return { config, called: false, ok: true, tokens: null };
  const todo = textsToTranslate(config);
  if (todo.length === 0) return { config, called: false, ok: true, tokens: null };
  let result: Awaited<ReturnType<Translate>>;
  try { result = await translate(todo); } catch { return { config, called: true, ok: false, tokens: null }; }
  if (!result.translations) return { config, called: true, ok: false, tokens: result.tokens };
  const byText = new Map(todo.map((t, i) => [t, result.translations![i]]));
  const attach = (ask: string, old: AskTranslations | undefined): AskTranslations | undefined => {
    const fresh = byText.get(ask);
    const kept = parseAskTranslations(old, ask)?.text ?? {};
    const text = { ...(fresh ?? {}), ...kept };
    return Object.keys(text).length ? { from: ask, text } : undefined;
  };
  const next: PhotoRequests = {
    rows: config.rows.map((r) => {
      const ask_t = attach(r.ask, r.ask_t);
      return ask_t ? { service: r.service, ask: r.ask, ask_t } : { service: r.service, ask: r.ask };
    }),
  };
  if (config.default_ask) {
    next.default_ask = config.default_ask;
    const t = attach(config.default_ask, config.default_ask_t);
    if (t) next.default_ask_t = t;
  }
  return { config: parsePhotoRequests(next), called: true, ok: true, tokens: result.tokens };
}

/** What one call would cost, in dollars, for these tokens. */
export function translationCostUsd(tokens: TokenCounts | null): number {
  return tokens ? calculateCostUsd(TRANSLATION_MODEL, tokens) : 0;
}

/**
 * True when the sent reply carries the fixed photo sentence in a language other than the one the
 * owner's text may be in, with the owner's words untranslated: the case to record and fix by
 * re-saving. English is never "missing" (the base text is the English one by default).
 */
export function photoTranslationMissing(
  reply: string,
  ctx: { source: "row" | "default" | "neutral"; ask: string; translations?: AskTranslations; visitorMessages: string[]; chatLanguage?: string | null }
): boolean {
  if (ctx.source === "neutral") return false;
  const language = languageFor(reply, ctx.visitorMessages, ctx.chatLanguage);
  if (!language || language === "en") return false;
  if (askIn(ctx.ask, ctx.translations, language)) return false;
  return reply.includes(photoSentence(language, ctx.ask));
}
