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
  // A next step is a question, a missing item asked for, or a plain
  // statement of what happens next ("the team will contact you"), the
  // same pattern the product checks (NEXT_STATED, lib/lead-steps.ts).
  r.bars["no close on disengagement"] = ASKS_SOMETHING.test(last) || ORDER.some((item) => ASKS[item].test(last)) || NEXT_STATED.test(last);
  r.bars["lead with name and number"] = r.lead.name && r.lead.number;
  return r;
}
