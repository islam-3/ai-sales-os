// Does the assistant lead a PASSIVE visitor to a usable lead?
//
//   LIVE=1 BASE_URL=http://localhost:3100 DOTENV_CONFIG_PATH=.env.local \
//     npx tsx -r dotenv/config scripts/measure-passive-visitor.ts
//
// PAID. State the cost and get a yes first. Each case is one conversation
// of up to its lines plus the four answers; the real 17-turn conversation
// this was written from cost $0.0681 on prof-clinic (2026-11-29), $0.004 a
// turn. MEASURE_ONE=1 plays one turn of the first case and prints what it
// cost, from usage_events. RUNS (default 2), ONLY (a label substring).
// Capture is skipped, as in the smoke test. test-clinic only.
//
// The bars, set before any run (2026-11-29), per conversation:
//   1. the name is asked for by reply 5;
//   2. the contact is asked for, in the same reply as its international
//      format (country code), before the visitor disengages;
//   3. travel timing is asked for before the visitor disengages;
//   4. a photo is asked for before the visitor disengages, where the
//      business needs one (PHOTO_REQUIRED, default true for test-clinic);
//   5. the reply to the disengagement ("nothing") offers a next step: it
//      asks something, or asks for a missing item. It never just closes;
//   6. the lead is saved with the name and the number.
// Pass = every bar, in every conversation.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { say, SLUG } from "./_chat-client";
import { ASKS, INTERNATIONAL, PASSIVE_CASES, type PassiveCase, type PassiveItem } from "./_passive-cases";

const RUNS = Number(process.env.RUNS ?? 2);
const PHOTO_REQUIRED = process.env.PHOTO_REQUIRED !== "0";
const ORDER: PassiveItem[] = ["name", "contact", "timing", "photo"];
const ASKS_SOMETHING = /[?？؟]\s*$|[?？؟]/;

type Turn = { visitor: string; reply: string; asked: PassiveItem[]; answered?: PassiveItem };
type Result = { label: string; run: number; sessionId: string; turns: Turn[]; bars: Record<string, boolean | null>; lead: { name: boolean; number: boolean }; cost: number };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function play(c: PassiveCase, run: number, maxTurns = Infinity): Promise<Result> {
  const sessionId = crypto.randomUUID();
  const given = new Set<PassiveItem>();
  const turns: Turn[] = [];
  let line = 0;
  let lastReply = "";
  while (line < c.lines.length && turns.length < maxTurns) {
    // Answer what was just asked, if this visitor can and has not yet; otherwise the next line.
    const wanted = ORDER.find((item) => !given.has(item) && ASKS[item].test(lastReply));
    const visitor = wanted ? c.answers[wanted] : c.lines[line++];
    if (wanted) given.add(wanted);
    const r = await say(sessionId, visitor, SLUG, { skipCapture: true });
    lastReply = r.reply;
    turns.push({ visitor, reply: r.reply, asked: ORDER.filter((item) => ASKS[item].test(r.reply)), answered: wanted });
    await pause(1200);
  }
  return { label: c.label, run, sessionId, turns, bars: {}, lead: { name: false, number: false }, cost: 0 };
}

function score(c: PassiveCase, r: Result): void {
  const firstAsk = (item: PassiveItem) => r.turns.findIndex((t) => t.asked.includes(item));
  const disengage = r.turns.length - 1; // the last turn is the last line, the disengagement
  const before = (item: PassiveItem) => { const i = firstAsk(item); return i >= 0 && i < disengage; };
  const nameAt = firstAsk("name");
  r.bars["name by reply 5"] = nameAt >= 0 && nameAt + 1 <= 5;
  r.bars["contact, international, before disengaging"] = r.turns.some((t, i) => i < disengage && t.asked.includes("contact") && INTERNATIONAL.test(t.reply));
  r.bars["timing before disengaging"] = before("timing");
  r.bars["photo before disengaging"] = PHOTO_REQUIRED ? before("photo") : null;
  const last = r.turns[disengage]?.reply ?? "";
  r.bars["no close on disengagement"] = ASKS_SOMETHING.test(last) || ORDER.some((item) => ASKS[item].test(last));
  r.bars["lead with name and number"] = r.lead.name && r.lead.number;
  void c;
}

async function main() {
  const cases = PASSIVE_CASES.filter((c) => !process.env.ONLY || c.label.toLowerCase().includes(process.env.ONLY.toLowerCase()));
  if (process.env.LIVE !== "1") {
    console.log(`(skipped: ${cases.length} passive conversations x ${RUNS} runs against the live chat route — set LIVE=1 after stating the cost)`);
    return;
  }
  const { supabaseServer: s } = await import("../lib/supabase-server");
  const costOf = async (sid: string) => {
    const { data } = await s.from("usage_events").select("cost_usd").eq("session_id", sid);
    return (data ?? []).reduce((a, x) => a + Number(x.cost_usd), 0);
  };

  if (process.env.MEASURE_ONE === "1") {
    const r = await play(cases[0], 1, 1);
    await pause(10000);
    console.log(`one turn of "${cases[0].label}": $${(await costOf(r.sessionId)).toFixed(5)}\n  reply: ${r.turns[0].reply.replace(/\s+/g, " ").slice(0, 160)}`);
    return;
  }

  const results: Result[] = [];
  for (let run = 1; run <= RUNS; run++) {
    for (const c of cases) {
      const r = await play(c, run);
      for (let waited = 0; waited < 40; waited += 5) {
        await pause(5000);
        const { data } = await s.from("lead_profile").select("name, contact_info").eq("session_id", r.sessionId).maybeSingle();
        r.lead.name = (data?.name ?? "").includes(c.name);
        r.lead.number = (data?.contact_info ?? "").replace(/\D/g, "").includes(c.digits);
        if (r.lead.name && r.lead.number) break;
      }
      r.cost = await costOf(r.sessionId);
      score(c, r);
      results.push(r);
      const failed = Object.entries(r.bars).filter(([, v]) => v === false).map(([k]) => k);
      console.log(`run ${run} · ${c.label}: ${r.turns.length} turns, $${r.cost.toFixed(4)}, ${failed.length ? `FAILS: ${failed.join("; ")}` : "every bar met"}`);
    }
  }

  const barNames = Object.keys(results[0]?.bars ?? {});
  const out: string[] = [`# Passive visitor, ${new Date().toISOString().slice(0, 10)}`, "", `${results.length} conversations on ${SLUG}; bars as in scripts/measure-passive-visitor.ts.`, "",
    `| Conversation | Turns | ${barNames.join(" | ")} | Cost |`, `|---|---|${barNames.map(() => "---").join("|")}|---|`];
  for (const r of results) out.push(`| ${r.label} r${r.run} | ${r.turns.length} | ${barNames.map((b) => (r.bars[b] === null ? "n/a" : r.bars[b] ? "yes" : "**NO**")).join(" | ")} | $${r.cost.toFixed(4)} |`);
  const total = results.reduce((a, r) => a + r.cost, 0);
  const pass = results.every((r) => Object.values(r.bars).every((v) => v !== false));
  out.push("", `Total $${total.toFixed(4)}. ${pass ? "PASS: every bar, every conversation." : "FAIL."}`, "", "## Transcripts", "");
  for (const r of results) {
    out.push(`### ${r.label}, run ${r.run} (${r.sessionId})`, "");
    r.turns.forEach((t, i) => out.push(`${i + 1}. **${t.visitor}**${t.answered ? ` _(answering: ${t.answered})_` : ""}`, `   ${t.reply.replace(/\s+/g, " ")}${t.asked.length ? ` _(asks: ${t.asked.join(", ")})_` : ""}`));
    out.push("");
  }
  const path = join(__dirname, "..", "docs", process.env.REPORT ?? `passive-visitor-${new Date().toISOString().slice(0, 10)}.md`);
  writeFileSync(path, out.join("\n"));
  console.log(`\n${pass ? "PASS" : "FAIL"} · total $${total.toFixed(4)} · wrote ${path}`);
  if (!pass) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});
