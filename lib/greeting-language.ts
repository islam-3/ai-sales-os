// Which language the visitor's greeting is built in.
//
// Until now: always the tenant's chat_language, so an English visitor on a
// tenant set to Arabic was greeted in Arabic (test-clinic, 2026-12-16).
// Now: the visitor's browser language (Accept-Language) when a greeting
// exists for it; else English when the tenant has one (saved or built in);
// else chat_language. With no Accept-Language at all: chat_language, as
// before. For every tenant.
//
// A greeting "exists" for a language when
//   - the owner saved and approved one in it (settings.chat_intro.greetings),
//   - the owner approved a generated translation of the old strings, or
//   - it is built in: English (the source strings), Turkish or Arabic.
// An unapproved machine translation is never shown (same rule as
// buildChatIntro), so it does not count. No model call: everything here is
// read from settings already loaded.
//
// Pure. Tested in scripts/test-greeting-language.ts.

import { builtInTranslation, SOURCE_LANGUAGE_CODE, storedGreetingFor, translationIsCurrent } from "./chat-intro-i18n";
import { languageName, resolveLanguageCode } from "./languages";
import type { TenantSettings } from "./tenant-settings";

/** The language codes of an Accept-Language header, best first: "en-US,en;q=0.9,ar;q=0.8" -> en, ar. */
export function acceptedLanguages(header: string | null | undefined): string[] {
  const ranked: { code: string; q: number; at: number }[] = [];
  (header ?? "").split(",").forEach((part, at) => {
    const [tag, ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!/^[a-z]{2,3}$/.test(primary)) return; // "*" and anything unreadable
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const q = qParam ? Number(qParam.slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) return;
    ranked.push({ code: resolveLanguageCode(primary) ?? primary, q, at });
  });
  const seen = new Set<string>();
  return ranked
    .sort((a, b) => b.q - a.q || a.at - b.at)
    .map((r) => r.code)
    .filter((code) => !seen.has(code) && !!seen.add(code));
}

/** Whether a greeting can be shown in this language for this tenant. */
export function greetingExistsIn(code: string, settings: TenantSettings): boolean {
  if (code === SOURCE_LANGUAGE_CODE) return true;
  const name = languageName(code);
  if (storedGreetingFor(settings.chat_intro?.greetings, code)?.approved) return true;
  const cached = settings.chat_intro;
  if (translationIsCurrent(cached, name) && cached.approved) return true;
  return builtInTranslation(name) !== null;
}

/**
 * The settings to build this visitor's greeting and chips from: the same
 * settings with chat_language replaced by the visitor's language when a
 * greeting exists for it, otherwise untouched. Greeting, chips, the
 * owner's own labels and the description line all key off chat_language,
 * so they follow together.
 */
export function settingsForVisitor(settings: TenantSettings, acceptLanguage: string | null | undefined): TenantSettings {
  const accepted = acceptedLanguages(acceptLanguage);
  const use = (code: string) =>
    resolveLanguageCode(settings.chat_language ?? "") === code ? settings : { ...settings, chat_language: languageName(code) };
  for (const code of accepted) {
    if (greetingExistsIn(code, settings)) return use(code);
  }
  // The browser named languages and none has a greeting (a French browser
  // on an Arabic tenant): English, when the tenant has one, rather than
  // the tenant's language, which the visitor did not ask for. Nothing in
  // the header at all: chat_language, as before.
  if (accepted.length > 0 && greetingExistsIn(SOURCE_LANGUAGE_CODE, settings)) return use(SOURCE_LANGUAGE_CODE);
  return settings;
}
