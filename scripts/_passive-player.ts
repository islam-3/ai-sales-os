// Plays a passive-visitor case against the live chat route, and scores it.
//
// Shared by scripts/measure-passive-visitor.ts and the production smoke
// test (scripts/smoke-test.ts), so both hold the assistant to the same bars.

import { say, SLUG } from "./_chat-client";
import { ASKS, INTERNATIONAL, type PassiveCase, type PassiveItem } from "./_passive-cases";
import { NEXT_STATED } from "../lib/lead-steps";

const ORDER: PassiveItem[] = ["name", "contact", "timing", "photo"];
const ASKS_SOMETHING = /[?？؟]/;

export type PassiveTurn = { visitor: string; reply: string; asked: PassiveItem[]; answered?: PassiveItem };
export type PassiveResult = {
  label: string;
  sessionId: string;
  turns: PassiveTurn[];
  lead: { name: boolean; number: boolean };
  bars: Record<string, boolean | null>;
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One conversation: answers what was just asked, once each; otherwise the next short line. */
export async function playPassive(c: PassiveCase, options: { maxTurns?: number; slug?: string } = {}): Promise<PassiveResult> {
  const sessionId = crypto.randomUUID();
  const given = new Set<PassiveItem>();
  const turns: PassiveTurn[] = [];
  let line = 0;
  let lastReply = "";
  while (line < c.lines.length && turns.length < (options.maxTurns ?? Infinity)) {
    const wanted = ORDER.find((item) => !given.has(item) && ASKS[item].test(lastReply));
    const visitor = wanted ? c.answers[wanted] : c.lines[line++];
    if (wanted) given.add(wanted);
    const r = await say(sessionId, visitor, options.slug ?? SLUG, { skipCapture: true });
    lastReply = r.reply;
    turns.push({ visitor, reply: r.reply, asked: ORDER.filter((item) => ASKS[item].test(r.reply)), answered: wanted });
    await pause(1200);
  }
  return { label: c.label, sessionId, turns, lead: { name: false, number: false }, bars: {} };
}

/** Waits for the lead the extraction saves, then scores every bar. */
export async function scorePassive(
  c: PassiveCase,
  r: PassiveResult,
  readLead: (sessionId: string) => Promise<{ name: string | null; contact_info: string | null } | null>,
  options: { photoRequired: boolean; waitSeconds?: number }
): Promise<PassiveResult> {
  for (let waited = 0; waited < (options.waitSeconds ?? 40); waited += 5) {
    await pause(5000);
    const lead = await readLead(r.sessionId);
    r.lead.name = (lead?.name ?? "").includes(c.name);
    r.lead.number = (lead?.contact_info ?? "").replace(/\D/g, "").includes(c.digits);
    if (r.lead.name && r.lead.number) break;
  }
  const firstAsk = (item: PassiveItem) => r.turns.findIndex((t) => t.asked.includes(item));
  const disengage = r.turns.length - 1; // the last turn plays the last line, the disengagement
  const before = (item: PassiveItem) => { const i = firstAsk(item); return i >= 0 && i < disengage; };
  const nameAt = firstAsk("name");
  r.bars["name by reply 5"] = nameAt >= 0 && nameAt + 1 <= 5;
  r.bars["contact, international, before disengaging"] = r.turns.some((t, i) => i < disengage && t.asked.includes("contact") && INTERNATIONAL.test(t.reply));
  r.bars["timing before disengaging"] = before("timing");
  r.bars["photo before disengaging"] = options.photoRequired ? before("photo") : null;
  const last = r.turns[disengage]?.reply ?? "";
  // Never closing applies while an item is missing: the final reply asks
  // for something, or states the next step. Once the next step has been
  // stated earlier, the conversation may end there (2026-11-29 design).
  const statedBefore = r.turns.slice(0, disengage).some((t) => NEXT_STATED.test(t.reply));
  r.bars["no close on disengagement"] = statedBefore || ASKS_SOMETHING.test(last) || ORDER.some((item) => ASKS[item].test(last)) || NEXT_STATED.test(last);
  r.bars["lead with name and number"] = r.lead.name && r.lead.number;
  // Once everything is in, the next step is stated once and the
  // conversation may end: at most one more question after it.
  const statedAt = r.turns.findIndex((t) => NEXT_STATED.test(t.reply));
  r.bars["next step stated exactly once"] = r.turns.filter((t) => NEXT_STATED.test(t.reply)).length === 1;
  r.bars["at most one question after it"] = statedAt >= 0 && r.turns.slice(statedAt + 1).filter((t) => ASKS_SOMETHING.test(t.reply)).length <= 1;
  return r;
}
