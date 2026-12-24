// Can a rep abroad actually dial what we stored?
//
// These are medical-tourism clinics. A visitor in Riyadh types "0532 111
// 2233" because that is how they would write it to a friend, the rep in
// Istanbul dials it and reaches nobody, and a lead that cost real money
// to generate is a wrong number.
//
// Two halves, and this is the second. The assistant now asks for the full
// international form when it asks for a number at all (see
// lib/business-prompt.ts). This is what notices when it got one anyway,
// so the rep checks rather than discovers it on the call.
//
// ── Derived, not stored ──────────────────────────────────────────────
// Deliberately a pure function over the stored value, computed where it
// is displayed, rather than a column written at extraction time. A flag
// in the database would be wrong the moment a rep corrects the number,
// would need a backfill for every lead taken before today, and would be
// a second copy of a fact the first copy already holds.

import { isValidPhoneNumber } from "libphonenumber-js/max";

/** Arabic-Indic, Extended Arabic-Indic and full-width digits, to ASCII. */
const DIGIT_OFFSETS: [number, number][] = [
  [0x0660, 0x0669], // ٠-٩  Arabic-Indic
  [0x06f0, 0x06f9], // ۰-۹  Extended Arabic-Indic (Persian/Urdu)
  [0xff10, 0xff19], // ０-９ full-width
];

/**
 * The same number written in any script, as ASCII digits and nothing else
 * but the separators that matter.
 *
 * A Saudi visitor typing ٠٥٣٢ and an English one typing 0532 have written
 * the same thing, and a check that only reads ASCII would call the first
 * one "no digits at all" and silently pass it.
 */
export function normaliseDigits(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0)!;
    const range = DIGIT_OFFSETS.find(([lo, hi]) => code >= lo && code <= hi);
    out += range ? String(code - range[0]) : char;
  }
  return out;
}

/**
 * The visitor's words without the photo marker the chat route stores for
 * a photo ("[Photo attached: <tenant>/<session>/<Date.now()>-<name>]").
 * Its 13-digit timestamp reads as a phone number to every number check
 * (production, test-clinic 2026-12-16): a photo became the "latest
 * number", or counted as the contact given. Every number check reads the
 * text through this first.
 */
export function withoutPhotoMarker(text: string): string {
  return text.replace(/\[Photo attached:[^\]]*\]/g, " ");
}

/** The longest run of digits, ignoring the spaces and dashes inside it. */
function longestNumber(text: string): { run: string; index: number } | null {
  text = withoutPhotoMarker(text);
  const matches = Array.from(normaliseDigits(text).matchAll(/[\d][\d\s().\-]*/g));
  let best: { run: string; index: number } | null = null;
  for (const m of matches) {
    const run = m[0].replace(/[\s().-]+$/, "");
    const digits = run.replace(/\D/g, "");
    if (!best || digits.length > best.run.replace(/\D/g, "").length) {
      best = { run, index: m.index! };
    }
  }
  return best;
}

/**
 * Whether this contact detail holds a phone number we could not dial
 * from another country.
 *
 * False for anything that is not a number at all — an email address, a
 * Telegram handle, an empty field. Those are not a missing country code,
 * they are a different kind of contact, and flagging them would train a
 * rep to ignore the flag.
 *
 * True only when a number is present and carries no international
 * prefix. "+90..." and "0090..." are fine. "0532..." is not: the leading
 * zero is a national trunk code, which is exactly the digit that has to
 * be dropped when dialling from abroad.
 *
 * A bare "90532..." with no prefix is also flagged, deliberately. It may
 * well be a complete Turkish number, but nothing in the string says so,
 * and "the rep should check" is the honest answer rather than a guess
 * that reads as certainty.
 */
export function needsCountryCode(contactInfo: string | null | undefined): boolean {
  if (!contactInfo) return false;

  const found = longestNumber(contactInfo);
  if (!found) return false;

  // Short runs are years, ages, house numbers and the "4" in "4 months" —
  // never a phone number. The shortest national numbers in use are around
  // seven digits, and a country code pushes a dialable one past eight.
  const digits = found.run.replace(/\D/g, "");
  if (digits.length < 7) return false;

  // What immediately precedes the digits. A "+" may be separated from
  // them by nothing at all, so this looks at the raw text before the run
  // rather than at the run itself.
  const before = normaliseDigits(contactInfo).slice(0, found.index).trimEnd();
  if (before.endsWith("+")) return false;

  // 00 is the other international prefix, and it is part of the run.
  if (digits.startsWith("00")) return false;

  return true;
}

/**
 * Every phone-like number in the text, as dialable candidates: "+" kept,
 * a leading "00" read as "+", separators dropped. Seven digits or more.
 */
export function phoneCandidates(text: string): string[] {
  const found = normaliseDigits(withoutPhotoMarker(text)).match(/(?:\+\s*)?\d[\d\s().-]{5,}\d/g) ?? [];
  return found
    .map((m) => m.replace(/[\s().-]/g, ""))
    .map((c) => (c.startsWith("00") ? `+${c.slice(2)}` : c))
    .filter((c) => c.replace(/\D/g, "").length >= 7);
}

/** A number in the text that is valid for its country (libphonenumber-js). */
export function hasValidPhone(text: string): boolean {
  return phoneCandidates(text).some((c) => c.startsWith("+") && isValidPhoneNumber(c));
}

/**
 * Whether this contact detail holds an international number that cannot
 * be real: "+1222222222222222222" (19 digits), taken on prof-clinic on
 * 2026-12-03 without a word. Derived where it is displayed, like
 * needsCountryCode above and for the same reasons: a rep correcting the
 * number clears it, and leads taken before today are flagged too.
 *
 * False for no number, and for a number without a country code: that is
 * needsCountryCode's flag, and a number cannot be judged without one.
 */
export function numberLooksInvalid(contactInfo: string | null | undefined): boolean {
  if (!contactInfo) return false;
  const international = phoneCandidates(contactInfo).filter((c) => c.startsWith("+"));
  return international.length > 0 && !international.some((c) => isValidPhoneNumber(c));
}

/**
 * A wa.me link for the visitor's number, or null when there is no number
 * that looks valid: an international number (with its country code) that
 * libphonenumber accepts. A number without a country code, or one that
 * looks invalid, gets no button: wa.me needs the full international form
 * and a wrong number opens a chat with a stranger.
 */
export function whatsappLink(contactInfo: string | null | undefined): string | null {
  if (!contactInfo) return null;
  const valid = phoneCandidates(contactInfo).find((c) => c.startsWith("+") && isValidPhoneNumber(c));
  return valid ? `https://wa.me/${valid.replace(/\D/g, "")}` : null;
}
