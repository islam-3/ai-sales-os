// The spending cap stops a run before it passes the cap.
//
//   npx tsx scripts/test-budget.ts
//
// FREE. No model, no database: conversations are simulated with fixed costs.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Budget, budgetFromEnv } from "./_budget";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};

/** A run as the measurement script does it: check, play, record. */
function simulate(budget: Budget, costs: number[]): { played: number; stoppedEarly: boolean } {
  let played = 0;
  for (const cost of costs) {
    if (!budget.canStart()) return { played, stoppedEarly: true };
    budget.add(cost);
    played++;
  }
  return { played, stoppedEarly: false };
}

// The re-check of 2026-12-14: $0.62 for the local part, conversations near $0.10.
const run = simulate(new Budget(0.62, 0.1, 0.0086), [0.1123, 0.0935, 0.0716, 0.0738, 0.0935, 0.11, 0.12]);
// Six fit ($0.5633); the seventh, estimated at the dearest so far ($0.1123), would pass $0.62.
check("the run stops at the cap, before the conversation that would pass it", run.stoppedEarly && run.played === 6, JSON.stringify(run));
const b = new Budget(0.62, 0.1, 0.0086);
simulate(b, [0.1123, 0.0935, 0.0716, 0.0738, 0.0935, 0.11, 0.12]);
check("and what it spent stays under the cap", b.spent <= 0.62, b.spent.toFixed(4));
check("spending is tracked: the total is the sum of what ran", Math.abs(b.spent - (0.0086 + 0.1123 + 0.0935 + 0.0716 + 0.0738 + 0.0935 + 0.11)) < 1e-9, b.spent.toFixed(4));
check("all of a run that fits goes ahead", !simulate(new Budget(1, 0.1), [0.1, 0.1, 0.1]).stoppedEarly);
check("the first estimate guards the first conversation", simulate(new Budget(0.05, 0.1), [0.1]).played === 0);
check("what was already spent counts", simulate(new Budget(0.3, 0.1, 0.25), [0.1]).played === 0);
const dear = new Budget(0.4, 0.05);
simulate(dear, [0.2, 0.05]);
check("the dearest conversation so far is the estimate for the next", dear.nextEstimate === 0.2 && !dear.canStart());
check("a cap is required for a paid run", (() => { try { budgetFromEnv({}, 0.1); return false; } catch { return true; } })());
check("and read from CAP_USD and ALREADY_SPENT_USD", (() => { const e = budgetFromEnv({ CAP_USD: "0.62", ALREADY_SPENT_USD: "0.01" }, 0.1); return e.capUsd === 0.62 && e.spent === 0.01; })());
check("a nonsense cost is refused", (() => { try { new Budget(1, 0.1).add(Number.NaN); return false; } catch { return true; } })());

// The measurement script checks it before every paid conversation.
const script = readFileSync(join(__dirname, "measure-passive-visitor.ts"), "utf8").replace(/\r\n/g, "\n");
check("the measurement script needs a cap for a paid run", /budgetFromEnv\(process\.env/.test(script));
check("and checks it before each conversation, recording what each cost", /if \(!budget\.canStart\(\)\)/.test(script) && /budget\.add\(r\.cost\)/.test(script) && script.indexOf("budget.canStart()") < script.indexOf("await playPassive(c)"));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\na paid run stops before it passes its cap");
}
