import { parseMetaPixelId } from "./meta-pixel";
import type {
  ChatIntroKey,
  ChatIntroStrings,
  ChatIntroTranslation,
  StoredGreetings,
} from "./chat-intro-i18n";
import { resolveLanguageCode } from "./languages";
import { normaliseDigits } from "./phone-number";

// Shape of tenants.settings — the flexible, secondary business fields
// that don't warrant their own typed columns.
//
// Every field is optional. The chat route reads this on every message, so
// parseTenantSettings() below is deliberately forgiving: a hand-edited or
// half-written row should degrade to "that field is missing", never throw
// and take the conversation down with it.

import { parsePhotoRequests, type PhotoRequests } from "./photo-request";
import { parseNotificationSettings, type NotificationSettings } from "./notification-settings";

export type TenantSettings = {
  location?: {
    address?: string;
    city?: string;
    country?: string;
  };
  /** Free text — real hours are too irregular for a rigid per-day grid. */
  opening_hours?: string;
  languages?: string[];
  /**
   * The language the TEAM reads leads in — summaries, qualification
   * details and notes. Distinct from `languages` above, which is who the
   * assistant can serve: a clinic may answer visitors in three languages
   * while its reps work in one. The visitor's own transcript is never
   * translated regardless.
   */
  lead_language?: string;
  /**
   * The language the CHAT greets visitors in, before they have written
   * anything. Distinct again from both fields above: what the assistant
   * speaks once a visitor writes is decided by the visitor.
   */
  chat_language?: string;
  /**
   * The greeting and starter chips in `chat_language`, generated once and
   * reviewed by the owner. Only the fixed strings live here — never the
   * business's own name, city or description.
   */
  chat_intro?: ChatIntroTranslation;
  contact?: {
    /**
     * The OWNER's own number, for the platform to reach them.
     *
     * PRIVATE. Never shown to a visitor, never given to the assistant,
     * never in any prompt. It was previously a single "phone" field that
     * went straight into the system prompt, so the assistant volunteered
     * it without the business ever agreeing that it could.
     */
    owner_phone?: string;
    /**
     * The customer-facing WhatsApp number: the ONLY number the assistant
     * may ever share.
     *
     * Empty means the assistant offers no number at all and must not
     * invent or infer one - the same rule as prices.
     */
    whatsapp?: string;
    email?: string;
    website?: string;
  };
  service_area?: string;
  /** Currency prices are quoted in, e.g. "USD", "EUR", "TRY". */
  currency?: string;
  /**
   * Light or dark for the PUBLIC chat page. Stored here rather than as a
   * column because it is presentation, not business data, and needs no
   * migration to add. Absent means light — a customer-facing page should
   * default to the safer, more familiar surface, and the owner opts into
   * dark deliberately.
   */
  chat_theme?: "light" | "dark";
  /**
   * Ask visitors for a photo before the team follows up. Set by the owner
   * on the Business page. Absent means "not set": whether to ask is then
   * judged from the business's own material (lib/coverage-relevance.ts).
   * Added 2026-12-04: prof-clinic's material fell just short of that
   * judgement, so a clinic whose success depends on seeing the case never
   * asked to see it.
   */
  ask_for_photo?: boolean;
  /**
   * What to ask visitors to send when ask_for_photo is yes: one row per
   * service, in the owner's own words, plus a default (lib/photo-request.ts).
   * Empty means a neutral sentence. Added 2026-12-23 (R19: no industry
   * wording in code).
   */
  photo_requests?: PhotoRequests;
  /**
   * What the owner is told about. `new_lead_email`: one email when a lead
   * first leaves a contact number; on unless the owner turned it off.
   * `email_to`: where it goes; absent means the owner's account email.
   * Per tenant, no migration (2026-12-24).
   */
  notifications?: NotificationSettings;
  /**
   * The Meta Pixel ID, digits only. Optional: absent means the chat page
   * loads no pixel at all (lib/meta-pixel.ts). Added 2026-12-29.
   */
  meta_pixel_id?: string;
  /**
   * Marks a tenant as existing only for automated runs. Set by
   * scripts/create-test-tenant.ts and by nothing else — a real business
   * must never carry it. See lib/test-tenant.ts for what it gates.
   */
  is_test?: boolean;
  /**
   * Starter suggestions the owner dismissed, by key (see
   * lib/starter-questions.ts). Sticky: a suggestion an owner has said
   * does not apply to their business does not come back.
   */
  dismissed_starters?: string[];
  /**
   * Getting-started checklist state. Only the parts that can't be
   * derived from real data live here — whether the owner has completed
   * their business info or added a knowledge entry is read from those
   * tables directly, so it can never drift out of sync.
   */
  onboarding?: {
    /** Set when the owner copies or opens their chat link. */
    chat_link_copied?: boolean;
    /** Set when the owner hides the checklist early; sticky thereafter. */
    dismissed?: boolean;
  };
};

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** A phone field, with its digits as ASCII. See normaliseDigits. */
function phoneField(value: string | undefined): string | undefined {
  return value === undefined ? undefined : normaliseDigits(value);
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .map((v) => asString(v))
    .filter((v): v is string => v !== undefined);
  return items.length > 0 ? items : undefined;
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// Normalises whatever is actually in the jsonb column into TenantSettings,
// dropping anything malformed or blank. Empty strings are treated as
// absent so a cleared form field behaves the same as one never filled in.
/**
 * A stored greeting translation, or undefined if it is not intact.
 *
 * Forgiving in the same way as everything else here: a half-written row
 * degrades to "no translation", which falls back to a hand-written one or
 * to English, rather than throwing on a visitor's first paint.
 */
function parseChatIntro(raw: unknown): ChatIntroTranslation | undefined {
  const root = asObject(raw);
  const language = asString(root.language);
  const sourceHash = asString(root.sourceHash);
  const strings = asObject(root.strings);
  if (!language || !sourceHash) return undefined;

  const keys = Object.keys(strings);
  if (keys.length === 0) return undefined;

  const out: Record<string, string> = {};
  for (const key of keys) {
    const value = asString(strings[key]);
    if (value) out[key] = value;
  }
  if (Object.keys(out).length === 0) return undefined;

  const sourceRaw = asObject(root.source);
  const source: Record<string, string> = {};
  for (const key of Object.keys(sourceRaw)) {
    const value = asString(sourceRaw[key]);
    if (value) source[key] = value;
  }

  // The owner's own words for their own categories and city, keyed by
  // LANGUAGE and then by what the thing is called. Free-form inner keys,
  // because they are keyed by what those things are called.
  //
  // ── Migrated on read, from the flat shape ────────────────────────
  // These used to be one flat map with no language attached, which is
  // how an owner who wrote their city in Arabic and then switched the
  // chat language to English got "Hi! We're Prof Clinic in اسطنبول."
  //
  // A flat map is filed under the language the translation it belongs to
  // was written in — which is the language those words were written in,
  // by definition, since that is the only language the card has ever
  // been able to collect them for. Nothing is discarded and nothing has
  // to be re-typed; switching back to that language restores them.
  //
  // Migrating here rather than in SQL means it applies to every row the
  // moment it is read, including rows nobody has saved since.
  const languageCode = resolveLanguageCode(language) ?? language;
  const labelsRaw = asObject(root.ownLabels);
  const ownLabels: Record<string, Record<string, string>> = {};
  for (const key of Object.keys(labelsRaw)) {
    const nested = labelsRaw[key];
    if (typeof nested === "string") {
      // Old flat shape: one entry, belonging to this translation's
      // language.
      const value = asString(nested);
      if (value) {
        ownLabels[languageCode] = { ...(ownLabels[languageCode] ?? {}), [key]: value };
      }
      continue;
    }
    // Already per-language. The outer key is a language, normalised the
    // same way as every other language field so "Arabic" and "ar" cannot
    // become two buckets.
    const inner = asObject(nested);
    const code = resolveLanguageCode(key) ?? key.trim().toLowerCase();
    const out: Record<string, string> = { ...(ownLabels[code] ?? {}) };
    for (const innerKey of Object.keys(inner)) {
      const value = asString(inner[innerKey]);
      if (value) out[innerKey] = value;
    }
    if (Object.keys(out).length > 0) ownLabels[code] = out;
  }

  // ── The greeting as literal prose, by language ───────────────────
  // The new shape. Absent on every row written before it, which is why
  // the reader falls back to assembling the old fifteen strings rather
  // than showing a blank — see buildChatIntro.
  const greetingsRaw = asObject(root.greetings);
  const greetings: StoredGreetings = {};
  for (const key of Object.keys(greetingsRaw)) {
    const entry = asObject(greetingsRaw[key]);
    const text = asString(entry.text);
    if (!text) continue;
    const code = resolveLanguageCode(key) ?? key.trim().toLowerCase();
    const chipsRaw = entry.chips;
    const wroteWith = asObject(entry.wroteWith);
    greetings[code] = {
      text,
      // Distinguished from absent on purpose: an empty array means the
      // owner wants no chips, absent means derive them.
      ...(Array.isArray(chipsRaw)
        ? {
            chips: chipsRaw
              .map((c) => asString(c))
              .filter((c): c is string => !!c),
          }
        : {}),
      approved: entry.approved === true,
      // Absent on rows written before these existed. translationSourceFor
      // treats a missing origin as "written" and a missing savedAt as
      // oldest, both of which are the conservative reading.
      ...(entry.origin === "written" || entry.origin === "suggested" || entry.origin === "translated"
        ? { origin: entry.origin }
        : {}),
      ...(typeof entry.savedAt === "number" && Number.isFinite(entry.savedAt)
        ? { savedAt: entry.savedAt }
        : {}),
      ...(asString(wroteWith.businessName) || asString(wroteWith.place)
        ? {
            wroteWith: {
              ...(asString(wroteWith.businessName)
                ? { businessName: asString(wroteWith.businessName) }
                : {}),
              ...(asString(wroteWith.place) ? { place: asString(wroteWith.place) } : {}),
            },
          }
        : {}),
    };
  }

  return {
    ...(Object.keys(greetings).length > 0 ? { greetings } : {}),
    // Normalised alongside chat_language. These two are COMPARED to decide
    // whether a cached translation still matches the chosen language, so
    // moving one to codes without the other would mark every approved
    // translation stale and silently fall the greeting back to English.
    language: resolveLanguageCode(language) ?? language,
    sourceHash,
    strings: out as ChatIntroStrings,
    source: source as Partial<Record<ChatIntroKey, string>>,
    approved: root.approved === true,
    ownLabels,
  };
}

export function parseTenantSettings(raw: unknown): TenantSettings {
  const root = asObject(raw);
  const location = asObject(root.location);
  const contact = asObject(root.contact);

  const parsed: TenantSettings = {};

  const address = asString(location.address);
  const city = asString(location.city);
  const country = asString(location.country);
  if (address || city || country) {
    parsed.location = { ...(address && { address }), ...(city && { city }), ...(country && { country }) };
  }

  // The old single "phone" field becomes the OWNER's private number, not
  // a customer-facing one. It used to go straight into the system prompt.
  //
  // Migrating it to the private side is deliberately the conservative
  // direction: a tenant who filled in only "phone" and never set a
  // WhatsApp number now shares nothing, because nobody ever agreed that
  // number could be given out. Silence is recoverable; a number sent to
  // strangers is not.
  // Phone fields hold ASCII digits, whatever script they were typed in:
  // wa.me links and many dialers accept nothing else, and every check
  // written with \d reads past Arabic-Indic digits as if they were text.
  // Normalised here because every save and every read goes through this
  // parser.
  const ownerPhone = phoneField(asString(contact.owner_phone) ?? asString(contact.phone));
  const whatsapp = phoneField(asString(contact.whatsapp));
  const email = asString(contact.email);
  const website = asString(contact.website);
  if (ownerPhone || whatsapp || email || website) {
    parsed.contact = {
      ...(ownerPhone && { owner_phone: ownerPhone }),
      ...(whatsapp && { whatsapp }),
      ...(email && { email }),
      ...(website && { website }),
    };
  }

  const openingHours = asString(root.opening_hours);
  if (openingHours) parsed.opening_hours = openingHours;

  // Language fields are normalised to canonical codes HERE, on the single
  // read path, rather than by a migration that would have to be repeated
  // for every row written before it ran. A value that does not resolve is
  // kept exactly as stored: an owner's unusual entry degrades to its old
  // free-text behaviour rather than disappearing.
  const languages = asStringArray(root.languages);
  if (languages) parsed.languages = languages.map((l) => resolveLanguageCode(l) ?? l);

  const leadLanguage = asString(root.lead_language);
  if (leadLanguage) parsed.lead_language = resolveLanguageCode(leadLanguage) ?? leadLanguage;

  const chatLanguage = asString(root.chat_language);
  if (chatLanguage) parsed.chat_language = resolveLanguageCode(chatLanguage) ?? chatLanguage;

  const chatIntro = parseChatIntro(root.chat_intro);
  if (chatIntro) parsed.chat_intro = chatIntro;

  const serviceArea = asString(root.service_area);
  if (serviceArea) parsed.service_area = serviceArea;

  const currency = asString(root.currency);
  if (currency) parsed.currency = currency;

  // Anything other than the two known values is dropped, so a hand-edited
  // row can't put the public page into an undefined theme.
  if (root.chat_theme === "dark" || root.chat_theme === "light") {
    parsed.chat_theme = root.chat_theme;
  }

  // Strictly a boolean; anything else is "not set".
  if (root.ask_for_photo === true || root.ask_for_photo === false) {
    parsed.ask_for_photo = root.ask_for_photo;
  }

  const notifications = parseNotificationSettings(root.notifications);
  if (notifications) parsed.notifications = notifications;

  const metaPixelId = parseMetaPixelId(root.meta_pixel_id);
  if (metaPixelId) parsed.meta_pixel_id = metaPixelId;

  const photoRequests = parsePhotoRequests(root.photo_requests);
  if (photoRequests) parsed.photo_requests = photoRequests;

  // Strictly true, and carried through every save. Automated runs refuse
  // to hold a conversation with a tenant that lacks it (see
  // lib/test-tenant.ts), so a settings round-trip that silently dropped
  // it would lock the test tenant out of its own scripts. There is no UI
  // for this and there should not be: a real tenant acquiring it is the
  // failure the flag exists to prevent.
  if (root.is_test === true) parsed.is_test = true;

  // Carried through every save like the rest: the business form writes
  // the whole parsed object back, so a key this parser dropped would be
  // a dismissal that quietly undid itself on the next unrelated save.
  const dismissedStarters = asStringArray(root.dismissed_starters);
  if (dismissedStarters) parsed.dismissed_starters = dismissedStarters;

  const onboarding = asObject(root.onboarding);
  const chatLinkCopied = onboarding.chat_link_copied === true;
  const dismissed = onboarding.dismissed === true;
  if (chatLinkCopied || dismissed) {
    parsed.onboarding = {
      ...(chatLinkCopied && { chat_link_copied: true }),
      ...(dismissed && { dismissed: true }),
    };
  }

  return parsed;
}

// Suggestions only — industry is free text, so a business that isn't on
// this list can still type its own.
export const INDUSTRY_SUGGESTIONS = [
  "Dental clinic",
  "Medical clinic",
  "Cosmetic surgery clinic",
  "Veterinary clinic",
  "Law firm",
  "Accounting firm",
  "Real estate agency",
  "Gym / fitness studio",
  "Hair & beauty salon",
  "Spa & wellness",
  "Restaurant",
  "Hotel",
  "Driving school",
  "Home renovation",
  "Auto repair",
];
