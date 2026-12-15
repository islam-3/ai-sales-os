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
import { SLUG } from "./_chat-client";
import { ENGAGED_CASES, PASSIVE_CASES } from "./_passive-cases";
import { playPassive, scorePassive, type PassiveResult } from "./_passive-player";
import { budgetFromEnv } from "./_budget";
import { parseTenantSettings } from "../lib/tenant-settings";

const RUNS = Number(process.env.RUNS ?? 2);
const PHOTO_REQUIRED = process.env.PHOTO_REQUIRED !== "0";
type Result = PassiveResult & { run: number; cost: number };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cases = [...PASSIVE_CASES, ...ENGAGED_CASES].filter((c) => !process.env.ONLY || c.label.toLowerCase().includes(process.env.ONLY.toLowerCase()));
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
    const r = await playPassive(cases[0], { maxTurns: 1 });
    await pause(10000);
    console.log(`one turn of "${cases[0].label}": $${(await costOf(r.sessionId)).toFixed(5)}\n  reply: ${r.turns[0].reply.replace(/\s+/g, " ").slice(0, 160)}`);
    return;
  }

  // The cap is checked before every conversation, against what they have
  // actually cost (scripts/_budget.ts). CAP_USD is required.
  const budget = budgetFromEnv(process.env, 0.12);
  const whatsapp = parseTenantSettings((await s.from("tenants").select("settings").eq("slug", SLUG).single()).data?.settings).contact?.whatsapp;
  const results: Result[] = [];
  let stopped = false;
  for (let run = 1; run <= RUNS && !stopped; run++) {
    for (const c of cases) {
      if (!budget.canStart()) {
        console.log(`STOPPED at the cap: $${budget.spent.toFixed(4)} spent of $${budget.capUsd}, next conversation estimated at $${budget.nextEstimate.toFixed(4)}`);
        stopped = true;
        break;
      }
      const played = await playPassive(c);
      await scorePassive(c, played, async (sid) => (await s.from("lead_profile").select("name, contact_info, qualification_data").eq("session_id", sid).maybeSingle()).data, { photoRequired: PHOTO_REQUIRED, whatsapp });
      const r: Result = { ...played, run, cost: await costOf(played.sessionId) };
      budget.add(r.cost);
      results.push(r);
      const failed = Object.entries(r.bars).filter(([, v]) => v === false).map(([k]) => k);
      console.log(`run ${run} · ${c.label}: ${r.turns.length} turns, $${r.cost.toFixed(4)}, ${failed.length ? `FAILS: ${failed.join("; ")}` : "every bar met"} · spent $${budget.spent.toFixed(4)} of $${budget.capUsd}`);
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
