// The smoke-run finder counts the whole run window.
//
//   npx tsx scripts/test-smoke-runs.ts
//
// FREE. Pure; no model, no database. The fixture is the CI run for
// 19203dc on 2026-12-17 (usage_events, per session, rounded to $0.001):
// six seven-turn conversations, then the passive visitor (21 turns) and
// the engaged visitor (13). Measured whole: $0.4716. The report counted
// only the six, $0.2704.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findRuns, FOLLOW_GAP_MS, type Session } from "./_smoke-runs";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};

const at = (hms: string, day = "2026-12-17") => Date.parse(`${day}T${hms}Z`);
let n = 0;
const sess = (from: string, to: string, replies: number, cost: number, calls: number, day?: string): Session =>
  ({ id: `s${++n}`, start: at(from, day), end: at(to, day), replies, cost, calls });

const core = [
  sess("09:07:18", "09:08:09", 7, 0.059, 28),
  sess("09:08:22", "09:09:17", 7, 0.053, 29),
  sess("09:09:26", "09:10:17", 7, 0.053, 29),
  sess("09:10:25", "09:11:16", 7, 0.046, 29),
  sess("09:11:24", "09:12:22", 7, 0.032, 29),
  sess("09:12:31", "09:13:28", 7, 0.028, 28),
];
const passive = sess("09:13:36", "09:15:40", 21, 0.106, 97);
const engaged = sess("09:15:41", "09:17:02", 13, 0.095, 58);
const total = (ss: Session[]) => ss.reduce((a, s) => a + s.cost, 0);

const whole = findRuns([...core, passive, engaged]);
const run = whole.smoke[0];
check("one smoke run", whole.smoke.length === 1 && whole.other.length === 0);
check("the six core sessions plus the passive and the engaged visitor: 8 conversations", run.sessions.length === 6 && run.extra.length === 2);
check("76 replies and 327 calls, as measured", run.replies === 76 && run.calls === 327, `${run.replies} / ${run.calls}`);
check("the whole run window is counted: $0.4716 (within $0.002 of rounding)", Math.abs(run.cost - 0.4716) < 0.002, `$${run.cost.toFixed(4)}`);
check("not the six alone ($0.2704)", run.cost > 0.4);
check("the run ends with the engaged visitor's last call", run.end === engaged.end);

// ── What is not part of the run ─────────────────────────────────────
const lone = findRuns(core).smoke[0];
check("a run with no followers is still the six (older runs)", lone.sessions.length === 6 && lone.extra.length === 0 && Math.abs(lone.cost - total(core)) < 1e-9);
const later = sess("09:15:41", "09:17:02", 13, 0.095, 58); // a separate check, well after the run went quiet
later.start = core[5].end + 108_000; later.end = later.start + 5_000;
const separate = findRuns([...core, later]).smoke[0];
check(`a session starting 108 s after the run's last call is not part of it (follow window ${FOLLOW_GAP_MS / 1000} s)`, separate.extra.length === 0);
const before = sess("09:00:00", "09:05:00", 12, 0.05, 50);
check("a session that started before the run is not part of it", findRuns([before, ...core, passive, engaged]).smoke[0].extra.length === 2);
const another = [
  sess("10:07:18", "10:08:09", 7, 0.05, 28), sess("10:08:22", "10:09:17", 7, 0.05, 29), sess("10:09:26", "10:10:17", 7, 0.05, 29),
  sess("10:10:25", "10:11:16", 7, 0.05, 29), sess("10:11:24", "10:12:22", 7, 0.05, 29), sess("10:12:31", "10:13:28", 7, 0.05, 28),
];
const two = findRuns([...core, passive, engaged, ...another]);
check("two runs stay two, each with its own followers", two.smoke.length === 2 && two.smoke[0].extra.length === 2 && two.smoke[1].extra.length === 0);
check("their costs add up with nothing counted twice", Math.abs(two.smoke[0].cost + two.smoke[1].cost - total([...core, passive, engaged, ...another])) < 1e-9);
check("five seven-turn sessions are not a smoke run", findRuns(core.slice(0, 5)).smoke.length === 0);

// ── The report uses it ──────────────────────────────────────────────
const report = readFileSync(join(__dirname, "report-smoke-cost.ts"), "utf8");
check("report-smoke-cost.ts finds runs with findRuns and prints core + followers", /findRuns\(sessions\)/.test(report) && /r\.sessions\.length\}\+\$\{r\.extra\.length/.test(report));
check("it records each session's last call, for the window", /s\.end = Math\.max\(s\.end, at\)/.test(report));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe smoke run is counted whole: the six, and the visitors that followed");
}
