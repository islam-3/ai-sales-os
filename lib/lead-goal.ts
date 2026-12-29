// What the lead card and the new-lead email show as the lead's "Goal" and
// "Situation".
//
//   Goal       what they want: the service or aim they stated
//                ("Restore missing teeth"), from main_concern.
//   Situation  their own words about the impact ("I can't eat or even
//                smile"), from visitor_goal.
//
// Both fields already come from the lead extraction; no model call here.
// Why this exists: the email showed visitor_goal as "Goal", and
// visitor_goal is the visitor's reply to the "how is it affecting you?"
// question, taken as typed. On 2026-12-28 (Saleh) that put "I can't eat or
// even smile" under Goal; on 2026-12-29 a lead's goal was "+905521595286",
// because the visitor answered that question with their number and
// visitorGoal() kept it. Neither a phone number, nor the visitor's name,
// nor a bare acknowledgement is ever shown as either; a missing value is
// "not stated".

import { hasNumber, isAcknowledgement } from "./lead-steps";

export const NOT_STATED = "not stated";

const NON_WORD = new RegExp("[^\\p{L}\\p{N}\\s]", "gu");
const NON_LETTER = new RegExp("[^\\p{L}]", "gu");
const normalise = (s: string) => s.toLowerCase().replace(NON_WORD, " ").replace(/\s+/g, " ").trim();

/**
 * The text as a goal or a situation, or null when it is a phone number, an
 * e-mail address, the visitor's name or a bare acknowledgement ("ok", "no").
 */
export function usableLeadText(value: unknown, who: { name?: string | null; contact?: string | null } = {}): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (hasNumber(text) && text.replace(NON_LETTER, "").length < 4) return null; // a number, with at most a word or two
  if (hasNumber(text) && /^[+\d\s().-]+$/.test(text)) return null;
  if (/^\S+@\S+\.\S+$/.test(text)) return null; // an e-mail address
  if (isAcknowledgement(text)) return null;
  const n = normalise(text);
  if (!n) return null;
  const name = who.name ? normalise(who.name) : "";
  if (name) {
    if (n === name) return null;
    const nameWords = new Set(name.split(" "));
    const words = n.split(" ");
    // "Hi, I'm Sam" / "Sam" / "my name is Sam Smith": every word is the name or a lead-in to it.
    const LEAD_IN = new Set(["hi", "hello", "hey", "im", "i", "am", "my", "name", "is", "its", "this", "it", "call", "me", "مرحبا", "اسمي", "меня", "зовут", "adım", "adim", "benim", "me", "llamo", "soy"]);
    if (words.length <= 5 && words.every((w) => nameWords.has(w) || LEAD_IN.has(w)) && words.some((w) => nameWords.has(w))) return null;
  }
  if (who.contact) {
    const digits = who.contact.replace(/\D/g, "");
    if (digits.length >= 7 && text.replace(/\D/g, "").includes(digits.slice(-7)) && text.replace(NON_LETTER, "").length < 4) return null;
  }
  return text;
}

/** The goal, cut to the aim: before ";" or the first full stop, and before "and says/asked/…". */
export function aimOf(text: string): string {
  let aim = text.split(/;|(?<=[a-z0-9])\.\s/i)[0].trim().replace(/[.;,\s]+$/, "");
  aim = aim.replace(/\s*(,|\band\b|\bbut\b)\s+(he|she|they|who)?\s*(says?|said|stated?|asked|asks|is|are|has|have|had|cannot|can't|unable|wants? to know|mentioned)\b.*$/i, "").trim();
  if (aim.length > 140) aim = `${aim.slice(0, 137).trimEnd()}…`;
  return aim || text.trim();
}

export type GoalAndSituation = { goal: string | null; situation: string | null };

/** The two lines, from what the extraction stored. Null where there is nothing usable. */
export function goalAndSituation(
  data: { main_concern?: unknown; visitor_goal?: unknown } | null | undefined,
  who: { name?: string | null; contact?: string | null } = {}
): GoalAndSituation {
  const goalText = usableLeadText(data?.main_concern, who);
  const situationText = usableLeadText(data?.visitor_goal, who);
  const goal = goalText ? aimOf(goalText) : null;
  // The same words twice say nothing new: the situation is shown only when it adds something.
  const situation = situationText && (!goal || normalise(situationText) !== normalise(goal)) ? situationText : null;
  return { goal: goal && usableLeadText(goal, who) ? goal : null, situation };
}
