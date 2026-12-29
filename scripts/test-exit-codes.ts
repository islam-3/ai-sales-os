// Every test script must exit non-zero when a check fails. The tenant-guard test printed "FAILING"
// and exited 0 for a month (2026-11-27 to 2026-12-29), so a red test looked like a green one.
//
// Free, offline. For each scripts/test-*.ts this runs a copy whose failure counter starts at 1, as if
// one check had already failed, and requires a non-zero exit. A script whose end-of-run logic prints
// the failure but does not exit non-zero is reported. The copies live in .exit-mutants/ (a sibling of
// scripts/ so that "../lib" and __dirname paths still resolve) and are removed afterwards.
//
// What this proves: the exit code follows the counter. It does not prove each check() increments the
// counter; that is the one-line helper every script defines, and test-test-tenant-guard.ts-style
// "a failing check is caught" probes belong with the checks that need them.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const dir = join(root, "scripts");
const out = join(root, ".exit-mutants");
const COUNTER = /^(\s*)(let|var) (bad|failed|failures|fails|failCount) = 0\b/m;

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) bad++;
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
try {
  const files = readdirSync(dir).filter((f) => /^test-.*\.ts$/.test(f) && f !== "test-exit-codes.ts").sort();
  for (const f of files) {
    const src = readFileSync(join(dir, f), "utf8");
    if (!COUNTER.test(src)) {
      check(`${f}: has one failure counter to start from`, false, "no `let bad = 0` (or failed/failures) found");
      continue;
    }
    // A paid test skips itself without LIVE=1 and exits 0 having checked nothing; its exit line is read instead.
    const paid = /process\.env\.LIVE/.test(src);
    const run = (name: string, text: string) => {
      writeFileSync(join(out, name), text);
      return spawnSync("npx", ["tsx", join(out, name)], { cwd: root, encoding: "utf8", timeout: 180_000, env: { ...process.env, LIVE: "" } });
    };
    const tail = (r: ReturnType<typeof run>) => `exit ${r.status}; tail: ${(`${r.stdout}${r.stderr}`).trim().split("\n").slice(-3).join(" | ").slice(0, 240)}`;

    // 1. The exit follows the counter: it starts at 1, as if one check had failed.
    const r1 = run(f, src.replace(COUNTER, "$1$2 $3 = 1"));
    if (paid && r1.status === 0) {
      check(`${f}: (paid, skipped without LIVE=1) its exit follows the counter`, /process\.exit(Code)?\s*(=|\()\s*\(?\s*(bad|failed)\b/.test(src));
    } else {
      check(`${f}: exits non-zero when the counter says a check failed`, r1.status !== 0 && r1.status !== null, tail(r1));
    }

    // 2. A failing check() reaches the counter: every check is made to fail.
    const helper = /(const check = \(|function check\()\s*[^,)]+,\s*([A-Za-z_]\w*)[^)]*\)[^{=]*(=>\s*)?\{/;
    const m = src.match(helper);
    if (!m) {
      // No standard check() helper (it counts failures its own way): the exit line is read, and must follow the counter.
      check(`${f}: (own failure counting) its exit follows the counter`, /process\.exit(Code)?\s*(=|\()\s*\(?\s*(bad|failed)\b/.test(src));
      continue;
    }
    if (paid) continue;
    const r2 = run(f, src.replace(helper, (all, _a, param) => `${all}\n  ${param} = false;`));
    check(`${f}: exits non-zero when every check() fails`, r2.status !== 0 && r2.status !== null, tail(r2));
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
console.log(bad ? `\n${bad} FAILING` : "\nall test scripts exit non-zero on failure");
process.exitCode = bad ? 1 : 0;
