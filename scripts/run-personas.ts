// The scripted persona suite, against the local chat route. PAID.
//
//   LIVE=1 BASE_URL=http://localhost:3100 CAP_USD=1.50 npx tsx scripts/run-personas.ts
//
// State the cost and get a yes first: 15 conversations of up to 14 turns,
// about $0.06-0.10 each. Test tenants only (test-clinic, test-realty).
// Writes a receipt in the same format as measure-passive-visitor.ts, so
// `npx tsx scripts/check-conversation.ts --receipts docs/<file>` reads it.
// ONLY=<id substring> runs some. No bars here: the checker is the judge.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { budgetFromEnv } from "./_budget";
import { playPassive } from "./_passive-player";
import { PERSONAS } from "./_personas";

async function main() {
  const personas = PERSONAS.filter((p) => !process.env.ONLY || p.id.includes(process.env.ONLY));
  if (process.env.LIVE !== "1") {
    console.log(`(skipped: ${personas.length} persona conversations against the live chat route; set LIVE=1 after stating the cost)`);
    return;
  }
  const { supabaseServer: s } = await import("../lib/supabase-server");
  const costOf = async (sid: string) => ((await s.from("usage_events").select("cost_usd").eq("session_id", sid)).data ?? []).reduce((a, x) => a + Number(x.cost_usd), 0);
  const budget = budgetFromEnv(process.env, 0.09);
  const out: string[] = [`# Persona suite, ${new Date().toISOString().slice(0, 10)}`, "", `Scripted personas (scripts/_personas.ts); judged by scripts/check-conversation.ts.`, "", "## Transcripts", ""];
  let total = 0;
  for (const p of personas) {
    if (!budget.canStart()) {
      console.log(`STOPPED at the cap: $${budget.spent.toFixed(4)} spent of $${budget.capUsd}, next estimated at $${budget.nextEstimate.toFixed(4)}`);
      break;
    }
    const r = await playPassive(p, { maxTurns: p.maxTurns, slug: p.slug });
    await new Promise((x) => setTimeout(x, 12000));
    const cost = await costOf(r.sessionId);
    budget.add(cost);
    total += cost;
    console.log(`${p.id} (${p.slug}): ${r.turns.length} turns, $${cost.toFixed(4)} · spent $${budget.spent.toFixed(4)} of $${budget.capUsd}`);
    out.push(`### ${p.id} ${p.label} [${p.slug}], run 1 (${r.sessionId})`, "");
    r.turns.forEach((t, i) => out.push(`${i + 1}. **${t.visitor}**${t.answered ? ` _(answering: ${t.answered})_` : ""}`, `   ${t.reply.replace(/\s+/g, " ")}${t.asked.length ? ` _(asks: ${t.asked.join(", ")})_` : ""}`));
    out.push("");
  }
  out.splice(3, 0, `Total $${total.toFixed(4)}.`);
  const path = join(__dirname, "..", "docs", process.env.REPORT ?? `persona-suite-${new Date().toISOString().slice(0, 10)}.md`);
  writeFileSync(path, out.join("\n"));
  console.log(`\ntotal $${total.toFixed(4)} · wrote ${path}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});
