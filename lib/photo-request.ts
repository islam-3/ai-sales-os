// What to ask a visitor to send, per service, in the owner's own words.
//
// Whether the assistant asks for a photo at all is the owner's yes/no
// (settings.ask_for_photo). When it is yes, the owner can say WHAT to ask
// for, one row per service ("Dental treatment -> photos of your teeth, or
// an X-ray if you have one") and one default row for any other service.
// Nothing in code names an industry: the words come from the settings.
//
// Stored in tenants.settings.photo_requests (no migration):
//   { rows: [{ service, ask }], default_ask? }
//
// The row is picked from the conversation with no model call: the words of
// each row's service (the owner may list the words visitors use, e.g.
// "Dental: teeth, implants, crowns") are looked for in what the visitor
// wrote, the latest message first. The chip a visitor taps is a message
// like any other, so it is covered. If no row matches, the default row; if
// there is none, a neutral sentence.
//
// Pure. Tested in scripts/test-photo-request.ts.

/**
 * The owner's text in the languages the fixed sentences exist in, made once when the owner
 * saves (lib/photo-request-i18n.ts). `from` is the exact text that was translated: when the owner
 * edits the text, `from` no longer matches and the translations are not used (nor shown stale).
 */
export type AskTranslations = { from: string; text: Record<string, string> };

export type PhotoRequestRow = { service: string; ask: string; ask_t?: AskTranslations };
export type PhotoRequests = { rows: PhotoRequestRow[]; default_ask?: string; default_ask_t?: AskTranslations };

/** The neutral default, when the owner wrote nothing. */
export const NEUTRAL_PHOTO_ASK = "a photo or document about your case";

export const MAX_PHOTO_ROWS = 12;
const MAX_SERVICE = 120;
const MAX_ASK = 300;

const clean = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Stored translations, or undefined when absent, malformed, or made from other text than `ask`. */
export function parseAskTranslations(value: unknown, ask: string): AskTranslations | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  if (v.from !== ask || !v.text || typeof v.text !== "object") return undefined;
  const text: Record<string, string> = {};
  for (const [lang, t] of Object.entries(v.text as Record<string, unknown>)) {
    const c = clean(t, MAX_ASK * 2);
    if (/^[a-z]{2}$/.test(lang) && c) text[lang] = c;
  }
  return Object.keys(text).length ? { from: ask, text } : undefined;
}

/** The ask in one language: the owner's own text for the language they wrote it in, else the stored translation, else undefined. */
export function askIn(ask: string, translations: AskTranslations | undefined, language: string): string | undefined {
  return translations && translations.from === ask ? translations.text[language] : undefined;
}

/** Whatever was stored, as a safe value; undefined when nothing usable is left. */
export function parsePhotoRequests(value: unknown): PhotoRequests | undefined {
  if (!value || typeof value !== "object") return undefined;
  const root = value as Record<string, unknown>;
  const rows: PhotoRequestRow[] = [];
  if (Array.isArray(root.rows)) {
    for (const r of root.rows) {
      if (!r || typeof r !== "object") continue;
      const service = clean((r as Record<string, unknown>).service, MAX_SERVICE);
      const ask = clean((r as Record<string, unknown>).ask, MAX_ASK);
      if (service && ask) {
        const ask_t = parseAskTranslations((r as Record<string, unknown>).ask_t, ask);
        rows.push(ask_t ? { service, ask, ask_t } : { service, ask });
      }
      if (rows.length >= MAX_PHOTO_ROWS) break;
    }
  }
  const default_ask = clean(root.default_ask, MAX_ASK);
  if (rows.length === 0 && !default_ask) return undefined;
  const out: PhotoRequests = { rows };
  if (default_ask) {
    out.default_ask = default_ask;
    const t = parseAskTranslations(root.default_ask_t, default_ask);
    if (t) out.default_ask_t = t;
  }
  return out;
}

/** Lower-case words of at least 3 letters; the plural "s" is dropped so "implants" meets "implant". */
function stems(text: string): string[] {
  const words = text.toLowerCase().match(new RegExp("[\\p{L}\\p{N}]{3,}", "gu")) ?? [];
  return words.map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));
}

const STOP = new Set(["and", "the", "for", "with", "services", "service", "other", "any", "treatment", "treatments"]);

/**
 * The row for this conversation, or null. `visitorMessages` oldest first;
 * `assistantMessages` are the second choice, when nothing the visitor wrote
 * names a service.
 */
export function matchPhotoRow(
  rows: PhotoRequestRow[],
  visitorMessages: string[],
  assistantMessages: string[] = []
): PhotoRequestRow | null {
  if (rows.length === 0) return null;
  const rowStems = rows.map((r) => Array.from(new Set(stems(r.service).filter((s) => !STOP.has(s)))));
  // A word in more than one row's service says nothing about which one is meant.
  const count = new Map<string, number>();
  rowStems.forEach((list) => list.forEach((s) => count.set(s, (count.get(s) ?? 0) + 1)));
  const own = rowStems.map((list) => list.filter((s) => count.get(s) === 1));
  const hits = (text: string): number[] => {
    const words = stems(text);
    return own.map((list) => list.filter((s) => words.some((w) => w === s || (s.length >= 4 && w.startsWith(s)) || (w.length >= 4 && s.startsWith(w)))).length);
  };
  for (const pool of [visitorMessages, assistantMessages]) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const h = hits(pool[i]);
      const best = Math.max(...h);
      if (best > 0) return rows[h.indexOf(best)];
    }
  }
  return null;
}

/** What to ask this visitor to send, in the owner's words (or the neutral default). */
export function pickPhotoAsk(
  config: PhotoRequests | undefined,
  visitorMessages: string[],
  assistantMessages: string[] = []
): { ask: string; source: "row" | "default" | "neutral"; translations?: AskTranslations } {
  const row = config ? matchPhotoRow(config.rows, visitorMessages, assistantMessages) : null;
  if (row) return { ask: row.ask, source: "row", translations: row.ask_t };
  if (config?.default_ask) return { ask: config.default_ask, source: "default", translations: config.default_ask_t };
  return { ask: NEUTRAL_PHOTO_ASK, source: "neutral" };
}
