// Plays a passive-visitor case against the live chat route, and scores it.
//
// Shared by scripts/measure-passive-visitor.ts and the production smoke
// test (scripts/smoke-test.ts), so both hold the assistant to the same bars.

import { say, SLUG } from "./_chat-client";
import { ASKS, INTERNATIONAL, type PassiveCase, type PassiveItem } from "./_passive-cases";
import { countNumber, mentionsName, NEXT_STATED, NUMBER_CHECK, reflects, statesNextStep, withoutOwnLines } from "../lib/lead-steps";

const ORDER: PassiveItem[] = ["name", "understand", "contact", "timing", "photo"];
const ASKS_SOMETHING = /[?？؟]/;

export type PassiveTurn = { visitor: string; reply: string; asked: PassiveItem[]; answered?: PassiveItem };
export type PassiveResult = {
  label: string;
  sessionId: string;
  turns: PassiveTurn[];
  lead: { name: boolean; number: boolean; goal: boolean };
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
  let corrected = false;
  while (line < c.lines.length && turns.length < (options.maxTurns ?? Infinity)) {
    // The first reply answers their need; the understand question counts after it.
    const wanted = ORDER.find(
      (item) => !given.has(item) && ASKS[item].test(withoutOwnLines(lastReply)) && (item !== "understand" || turns.length >= 2)
    );
    const correcting = !!c.correction && !corrected && given.has("contact") && NUMBER_CHECK.test(lastReply);
    const visitor = correcting ? c.correction! : wanted ? c.answers[wanted] : c.lines[line++];
    if (correcting) corrected = true;
    else if (wanted) given.add(wanted);
    const r = await say(sessionId, visitor, options.slug ?? SLUG, { skipCapture: true });
    lastReply = r.reply;
    turns.push({ visitor, reply: r.reply, asked: ORDER.filter((item) => ASKS[item].test(withoutOwnLines(r.reply))), answered: wanted });
    await pause(1200);
  }
  return { label: c.label, sessionId, turns, lead: { name: false, number: false, goal: false }, bars: {} };
}

/** Waits for the lead the extraction saves, then scores every bar. */
export async function scorePassive(
  c: PassiveCase,
  r: PassiveResult,
  readLead: (
    sessionId: string
  ) => Promise<{ name: string | null; contact_info: string | null; qualification_data?: unknown } | null>,
  options: { photoRequired: boolean; waitSeconds?: number; /** The business's WhatsApp number, as set on the Business page. */ whatsapp?: string }
): Promise<PassiveResult> {
  for (let waited = 0; waited < (options.waitSeconds ?? 40); waited += 5) {
    await pause(5000);
    const lead = await readLead(r.sessionId);
    r.lead.name = (lead?.name ?? "").includes(c.name);
    r.lead.number = (lead?.contact_info ?? "").replace(/\D/g, "").includes(c.digits);
    const goal = String((lead?.qualification_data as { visitor_goal?: unknown } | null)?.visitor_goal ?? "");
    const said = c.sharesAt !== undefined ? c.lines[c.sharesAt] : c.answers.understand;
    r.lead.goal = goal.length > 0 && goal.includes(said.slice(0, 15));
    if (r.lead.name && r.lead.number && r.lead.goal) break;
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
  const statedBefore = r.turns.slice(0, disengage).some((t) => statesNextStep(t.reply));
  r.bars["no close on disengagement"] = statedBefore || ASKS_SOMETHING.test(last) || ORDER.some((item) => ASKS[item].test(last)) || statesNextStep(last);
  r.bars["lead with name and number"] = r.lead.name && r.lead.number;
  // Understood before the number is asked: the understand question (after
  // the first reply), or, when they shared it unprompted, a reply that
  // takes it up.
  const contactAt = firstAsk("contact");
  const understoodAt =
    c.sharesAt !== undefined
      ? r.turns.findIndex((t, i) => i >= c.sharesAt! && reflects(t.reply, c.lines[c.sharesAt!]))
      : r.turns.findIndex((t, i) => i >= 1 && ASKS.understand.test(t.reply));
  r.bars["understood before contact"] = understoodAt >= 0 && (contactAt < 0 || understoodAt <= contactAt);
  r.bars["visitor goal on the lead"] = r.lead.goal;
  // Until the close (the first reply stating the next step), every reply
  // ends on something to answer.
  const close = r.turns.findIndex((t) => statesNextStep(t.reply));
  const open = close < 0 ? r.turns : r.turns.slice(0, close);
  r.bars["no dead-end replies before the close"] = open.every((t) => ASKS_SOMETHING.test(t.reply));
  // An item the visitor answered is not asked again: a question sentence
  // naming it, after the answer (a request to double-check the number is
  // not a new ask).
  const askedIn = (reply: string, item: PassiveItem) =>
    (withoutOwnLines(reply).match(/[^.!?。！？؟]*[?？؟]/g) ?? []).some((q) => ASKS[item].test(q) && !(item === "contact" && NUMBER_CHECK.test(q)));
  r.bars["no repeated ask of an answered item"] = r.turns.every((t, i) =>
    ORDER.every((item) => {
      const answeredAt = r.turns.findIndex((u) => u.answered === item);
      return answeredAt < 0 || i <= answeredAt || item === "understand" || !askedIn(t.reply, item);
    })
  );
  r.bars["name not in consecutive replies"] = r.turns.every((t, i) => i === 0 || !(mentionsName(t.reply, c.name) && mentionsName(r.turns[i - 1].reply, c.name)));
  // The photo put off: the very next reply says where to send it, once.
  // The photo asked for and not sent: from the first photo request on,
  // the business's WhatsApp number appears exactly once (the product gives
  // it once in the conversation, whichever reply follows the deferral).
  if (c.defersPhoto) {
    const firstPhotoAsk = r.turns.findIndex((t) => t.asked.includes("photo"));
    const from = firstPhotoAsk < 0 ? [] : r.turns.slice(firstPhotoAsk);
    const deferred = from.slice(1).some((t) => !t.visitor.includes("[Photo attached:"));
    const times = from.reduce((n, t) => n + (options.whatsapp ? countNumber(t.reply, options.whatsapp) : 0), 0);
    r.bars["WhatsApp number given once after the photo is deferred"] = !!options.whatsapp && deferred && times === 1;
  }
  if (c.correction) r.bars["number checked exactly once"] = r.turns.filter((t) => NUMBER_CHECK.test(t.reply)).length === 1;
  // Once everything is in, the next step is stated once and the
  // conversation may end: at most one more question after it.
  const statedAt = r.turns.findIndex((t) => statesNextStep(t.reply));
  // Counted by sentence: on 2026-12-14 both statements were in one reply.
  // Only in replies that state it (a request for the number that says
  // "our team may contact you" is not one), then sentence by sentence.
  const nextSentences = r.turns
    .filter((t) => statesNextStep(t.reply))
    .flatMap((t) => t.reply.match(/[^.!?。！？؟\n]+[.!?。！？؟]?/g) ?? [])
    .filter((x) => NEXT_STATED.test(x));
  r.bars["next step stated exactly once"] = nextSentences.length === 1;
  r.bars["at most one question after it"] = statedAt >= 0 && r.turns.slice(statedAt + 1).filter((t) => ASKS_SOMETHING.test(t.reply)).length <= 1;
  return r;
}
