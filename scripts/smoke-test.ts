// Live smoke test. Runs against the REAL deployment, after every push.
//
//   BASE_URL=https://<prod> DOTENV_CONFIG_PATH=.env.local \
//     npx tsx -r dotenv/config scripts/smoke-test.ts
//
// Every failure we have shipped lately was in a non-English conversation,
// on production, or both — exactly where branch tests were not looking. A
// pure function cannot tell you that the deployed route drops a promise,
// that a guard discards every reply a real model writes, or that an
// English apology is going out to an Arabic visitor. Only a real
// conversation against the real URL can.
//
// One conversation per FAILURE CLASS, not per language: script,
// direction, punctuation, and whether words are separated by spaces.
// Adding a seventh language proves much less than covering a seventh
// property would.
//
// HARD checks fail the run. Every one is something that has actually
// gone wrong in production:
//   1. no reply is the safe fallback  (the guard discarding real replies)
//   2. the classifier read the step-back as hesitation, in every class
//      (the signal going silent outside English), and answered on most
//      turns at all
//   3. every reply is in the visitor's script  (English at an Arabic visitor)
//   4. the lead is saved with name AND number  (background work killed)
//   plus every dashboard check, and any request that failed after retries.
//
// STYLE checks only warn, in the job summary: today, whether the reply to
// the step-back was short. See Severity below for why the split exists.
//
// The media assertions are gone with the feature: image sending was
// removed from the chat, so there is no photo to wait for.
//
// Every conversation asks for the process STEP BY STEP on purpose. The
// guard bug only fired on replies the model formatted as a list, and a
// first draft of this file passed against the broken build precisely
// because no turn ever provoked one. A smoke test that cannot fail on a
// known-bad deployment is decoration.

import { appendFileSync } from "node:fs";
import { say, SLUG, type Reply } from "./_chat-client";
import { allSafeFallbacks } from "../lib/safe-fallback";
import { countWords } from "../lib/punctuation";
import { replyScript } from "../lib/visitor-language";

let businessForScript: { name?: string; material?: string } = {};
import { runDashboardChecks } from "./smoke-dashboard";
import { CASES, HESITATION_TURN, type Case } from "./_smoke-cases";
import { ENGAGED_CASES, PASSIVE_CASES } from "./_passive-cases";
import { playPassive, scorePassive } from "./_passive-player";

const FALLBACKS = allSafeFallbacks();
const WAIT_SECONDS = 40;

/**
 * How long a reply to hesitation may be, as a fraction of the longest
 * reply already given in the SAME conversation.
 *
 * Relative rather than absolute, because the classes are not equally
 * verbose and an absolute bar cannot serve them all. Measured over all
 * six on the real route (docs/smoke-hesitation-calibration.txt):
 *
 *   class      hesitation   longest earlier   ratio
 *   English        68            190           0.36
 *   Arabic         39            116           0.34
 *   Russian        45            156           0.29
 *   Chinese        60            193           0.31
 *   Turkish        37             80           0.46
 *   Spanish        57            158           0.36
 *
 * An earlier run of the same six put the worst at 0.50 (Arabic, 38/76),
 * so that is the widest gap actually seen, not 0.46.
 *
 * Why a ratio and not a number: in that earlier run the English reply to
 * hesitation ran 83 words, LONGER than the longest Arabic reply of the
 * whole conversation. A single bar would either pass an Arabic re-pitch
 * or fail an English acknowledgement. A re-pitch restates the material
 * that produced the longest reply, so as a ratio it lands near 1.0
 * whatever language it is in.
 *
 * 0.6 leaves headroom above the worst observed without reaching the
 * failure it exists to catch. A warning threshold since 82f4625, not a
 * failing one: see Severity. This codebase has already shipped one
 * threshold set by eye that rejected a correct answer, so the number and
 * the run behind it are recorded together.
 */
const HESITATION_MAX_RATIO = Number(process.env.SMOKE_HESITATION_MAX_RATIO ?? 0.6);

// Paced deliberately. Six conversations back to back is a burst no real
// visitor produces, and running flat out drew 500s from upstream that
// had nothing to do with the code under test. A smoke test that fails
// for its own reasons teaches nobody anything.
const PAUSE_BETWEEN_TURNS_MS = Number(process.env.SMOKE_TURN_PAUSE_MS ?? 1500);
const PAUSE_BETWEEN_CASES_MS = Number(process.env.SMOKE_CASE_PAUSE_MS ?? 5000);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Two kinds of finding, and only one of them fails the run.
 *
 * HARD: something is broken. A request that failed after retries, the
 * safe fallback, a reply in the wrong script, a lead missing what the
 * visitor gave, the classifier not reading a step-back as one, any
 * dashboard check. Each of these is a defect whenever it happens.
 *
 * STYLE: a judgement about a model's prose that varies run to run by
 * nature. Reported in the job summary as a warning and never fails the
 * run. The hesitation length ratio is one: it compares two random
 * lengths, and on 82f4625 it failed because the earlier replies happened
 * to be short, not because anything was wrong. A check that fails at
 * random teaches everyone to ignore a red run, which costs the hard
 * checks their meaning.
 */
type Severity = "hard" | "style";
type Finding = { severity: Severity; case: string; what: string; detail: string };

/**
 * When the classifier failing to answer stops being bad luck.
 *
 * It runs on a 2,000ms budget against a measured p95 of 1,216ms, so one
 * turn in a run timing out is expected now and then, and on the
 * hesitation turn it only means that turn could not be checked. On half
 * the turns or more, it is not luck: the classifier is down, and every
 * visitor is getting the blunted assistant.
 */
const CLASSIFIER_DOWN_SHARE = 0.5;

type CaseResult = { findings: Finding[]; turns: number; classifierUnavailable: number };

async function runCase(c: Case): Promise<CaseResult> {
  const findings: Finding[] = [];
  const hard = (what: string, detail: string) => findings.push({ severity: "hard", case: c.label, what, detail });
  const style = (what: string, detail: string) => findings.push({ severity: "style", case: c.label, what, detail });
  const sessionId = crypto.randomUUID();
  // Word counts of the assistant's replies before the hesitation turn,
  // which is what that turn's length is compared with.
  const replyWords: number[] = [];
  let turns = 0;
  let classifierUnavailable = 0;
  console.log(`\n── ${c.label}`);

  for (let i = 0; i < c.turns.length; i++) {
    // A failing request is a smoke-test failure, not a reason to abandon
    // the run: the remaining classes still need checking, and "it threw"
    // is exactly the kind of result worth reporting rather than hiding.
    let result: Reply;
    try {
      // No capture: these turns are ours and identical on every push.
      // Captured, they would fill test-clinic's "no answer yet" list with
      // the same scripted questions and spend a judge call each time.
      // scripts/live-capture-check.ts is what verifies capture.
      //
      // The classifier's verdict comes back with the reply, on the test
      // tenant only (testOnlyResponseFields), so a step-back can be
      // checked as a step-back instead of guessed from a length.
      result = await say(sessionId, c.turns[i], undefined, { skipCapture: true, includeSignals: true });
    } catch (error) {
      hard(`turn ${i + 1}: request failed`, String((error as Error).message).slice(0, 140));
      console.log(`   turn ${i + 1}: ✗ REQUEST FAILED`);
      continue;
    }
    await pause(PAUSE_BETWEEN_TURNS_MS);
    const flat = result.reply.replace(/\s+/g, " ").trim();

    // 1. The guard must not be eating real replies.
    if (FALLBACKS.some((f) => flat.startsWith(f.slice(0, 25)))) {
      hard(`turn ${i + 1}: safe fallback returned`, flat.slice(0, 90));
      console.log(`   turn ${i + 1}: ✗ SAFE FALLBACK`);
      continue;
    }

    // 2. The classifier must have read the turn, and on the step-back it
    //    must have read it as one. This is the regression the length
    //    check below used to stand in for: the hesitation signal going
    //    silent outside English, which is what the keyword lists did in
    //    five of six classes. The five-key run measured hesitation recall
    //    at 100% in all six (docs/classifier-five-key-2026-10-11.log), so
    //    a miss here is a real change, not noise.
    turns++;
    if (!result.signals) {
      // Not a classifier problem: the deployment did not return the
      // verdict at all, so the gate or the route is wrong.
      hard(
        `turn ${i + 1}: no classifier verdict in the response`,
        "includeSignals was sent to a test tenant and nothing came back"
      );
    } else if (!result.signals.available) {
      classifierUnavailable++;
      if (i === HESITATION_TURN) {
        style(
          `turn ${i + 1}: classifier did not answer on the hesitation turn`,
          "timed out or failed, so this run cannot say whether hesitation was read"
        );
      }
    } else if (i === HESITATION_TURN && !result.signals.hesitation) {
      hard(`turn ${i + 1}: hesitation not detected`, `"${c.turns[i]}"`);
      console.log(`   turn ${i + 1}: ✗ HESITATION NOT DETECTED`);
    }

    // 3. The reply must be in the visitor's script. Latin cannot
    //    separate English from Turkish from Spanish, so for those this
    //    asserts only that it did not switch script entirely — which is
    //    the failure that actually happened.
    //    The business's own name and the Latin names its material uses
    //    are not counted (replyScript): a Chinese reply naming "Implant
    //    Swiss" is still a Chinese reply.
    const script = replyScript(flat, businessForScript);
    if (script && script !== c.script) {
      hard(`turn ${i + 1}: replied in ${script}, visitor wrote ${c.script}`, flat.slice(0, 90));
      console.log(`   turn ${i + 1}: ✗ wrong script (${script})`);
      continue;
    }

    // 4. STYLE. A step-back should get a short reply, not a re-pitch.
    //
    //    Measured by LENGTH, which is a proxy and is described as one: a
    //    re-pitch is caught, a short reply that presses them to decide is
    //    not. Counted in words, not characters (lib/punctuation.ts).
    //
    //    A warning, not a failure, since 82f4625: the denominator is
    //    whatever this run's earlier replies happened to be. Whether the
    //    signal arrived is now checked directly, in 2.
    const words = countWords(flat);
    let flag = "";
    if (i === HESITATION_TURN) {
      const longest = Math.max(...replyWords, 1);
      const ratio = words / longest;
      if (ratio > HESITATION_MAX_RATIO) {
        style(
          `turn ${i + 1}: hesitation reply ${words} words, ` +
            `${(ratio * 100).toFixed(0)}% of its longest earlier reply (${longest}) — ` +
            `guide ${(HESITATION_MAX_RATIO * 100).toFixed(0)}%`,
          flat.slice(0, 140)
        );
        flag = ` ⚠ ${(ratio * 100).toFixed(0)}%`;
      }
    }
    replyWords.push(words);

    const marker = i === HESITATION_TURN ? " hesitation" : "          ";
    const read = result.signals?.available === false ? " (classifier n/a)" : "";
    console.log(`   turn ${i + 1}:${marker} ${String(words).padStart(3)}w  ${flat.slice(0, 52)}${flag}${read}`);
  }

  // 5. The lead must carry what the visitor gave, including the last turn.
  const { supabaseServer } = await import("../lib/supabase-server");
  let lead: { name: string | null; contact_info: string | null } | null = null;
  for (let waited = 0; waited < WAIT_SECONDS; waited += 5) {
    await new Promise((r) => setTimeout(r, 5000));
    const { data } = await supabaseServer
      .from("lead_profile")
      .select("name, contact_info")
      .eq("session_id", sessionId)
      .maybeSingle();
    lead = data ?? null;
    if ((lead?.name ?? "").trim() && (lead?.contact_info ?? "").trim()) break;
  }

  const nameOk = (lead?.name ?? "").includes(c.name);
  const digitsOk = (lead?.contact_info ?? "").replace(/\D/g, "").includes(c.digits);
  if (!nameOk) hard("lead name missing", `expected ${c.name}, got ${lead?.name ?? "—"}`);
  if (!digitsOk) hard("lead number missing", `expected ${c.digits}, got ${lead?.contact_info ?? "—"}`);
  console.log(`   lead: name=${nameOk ? "ok" : "MISSING"} number=${digitsOk ? "ok" : "MISSING"}`);

  return { findings, turns, classifierUnavailable };
}

/**
 * Refuses to start unless it can actually do its job.
 *
 * Without this, a missing environment variable looks like a product
 * failure: every turn reports REQUEST FAILED and the run dies on an
 * opaque "supabaseUrl is required" forty lines later. The first CI run
 * failed exactly that way and the logs could not be read, so the cause
 * had to be reproduced locally to be guessed at. A smoke test must say
 * what is wrong with ITSELF before it accuses the deployment.
 *
 * Names only, never values: these are secrets.
 */
function preflight(): void {
  const required = [
    ["BASE_URL", "the deployment to test (secrets.PRODUCTION_URL)"],
    ["NEXT_PUBLIC_SUPABASE_URL", "to read back the lead (secrets.SUPABASE_URL)"],
    ["SUPABASE_SERVICE_ROLE_KEY", "lead_profile is not readable anonymously"],
    ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "to sign in as the test owner (secrets.SUPABASE_ANON_KEY)"],
    ["TEST_OWNER_EMAIL", "the dedicated test-tenant owner (secrets.TEST_OWNER_EMAIL)"],
    ["TEST_OWNER_PASSWORD", "its password (secrets.TEST_OWNER_PASSWORD)"],
  ];

  const present = required.filter(([name]) => (process.env[name] ?? "").trim());
  const missing = required.filter(([name]) => !(process.env[name] ?? "").trim());

  if (missing.length > 0) {
    console.error("\nSMOKE TEST CANNOT START — missing configuration, not a product failure:\n");
    missing.forEach(([name, why]) => console.error(`    ${name}  — ${why}`));
    console.error("\n  In CI these come from repository secrets. Check the names match exactly.\n");

    // As a GitHub annotation too, not only on stdout. Workflow LOGS need
    // admin rights on the repo to download; annotations do not. Without
    // this the run says only "exit code 2" to anyone who cannot read the
    // log, which is how the first two runs failed uninformatively.
    //
    // Names and presence only. Never a value, and never a length: both
    // leak more about a secret than a failure message should.
    if (process.env.CI) {
      // stdout, not stderr: GitHub parses workflow commands from stdout
      // only, and the first attempt at this annotation went to stderr and
      // silently never appeared.
      console.log(
        `::error title=Smoke test not configured::Missing: ${missing
          .map(([n]) => n)
          .join(", ")} | Present: ${present.map(([n]) => n).join(", ") || "none"} | ` +
          `If these are set as ENVIRONMENT secrets rather than repository secrets, ` +
          `the job must declare a matching environment: to see them.`
      );
    }
    process.exit(2);
  }

  const base = process.env.BASE_URL!.trim();
  if (process.env.CI && /localhost|127\.0\.0\.1/.test(base)) {
    console.error(`\nSMOKE TEST CANNOT START — BASE_URL is ${base} in CI.`);
    console.error("  There is no server there. Set secrets.PRODUCTION_URL.\n");
    process.exit(2);
  }
}


/**
 * The tenant's own name and material, so the script check does not count
 * them (replyScript, lib/visitor-language.ts). Loaded once per run.
 */
async function loadBusinessForScript(slug: string): Promise<{ name?: string; material?: string }> {
  const { supabaseServer } = await import("../lib/supabase-server");
  const { data: t } = await supabaseServer.from("tenants").select("id, business_name, description").eq("slug", slug).single();
  if (!t) return {};
  const { data: kb } = await supabaseServer.from("knowledge_base").select("title, content").eq("tenant_id", t.id);
  return { name: t.business_name, material: [t.description ?? "", ...(kb ?? []).map((k) => `${k.title ?? ""} ${k.content ?? ""}`)].join(" ") };
}

async function main() {
  preflight();
  businessForScript = await loadBusinessForScript(SLUG);
  console.log(`smoke test against ${process.env.BASE_URL}`);
  // ONLY lets a single class be re-run while chasing one problem.
  const only = (process.env.ONLY ?? "").trim().toLowerCase();
  const cases = only ? CASES.filter((c) => c.label.toLowerCase().includes(only)) : CASES;
  if (cases.length === 0) throw new Error(`no case matches ONLY="${only}"`);

  const findings: Finding[] = [];
  let turns = 0;
  let classifierUnavailable = 0;
  for (const c of cases) {
    const result = await runCase(c);
    findings.push(...result.findings);
    turns += result.turns;
    classifierUnavailable += result.classifierUnavailable;
    await pause(PAUSE_BETWEEN_CASES_MS);
  }

  // ── A PASSIVE visitor, the case the six above cannot see ──────────
  // Those visitors volunteer their name and number unprompted. On
  // 2026-11-29 a real visitor answering "ok", "hard", "nothing" on
  // prof-clinic was never asked for either, and the run stayed green. One
  // passive conversation (English, the real one, line for line) with the
  // bars of scripts/measure-passive-visitor.ts, every one hard. About
  // $0.07 a run: 16 to 20 turns at the measured $0.004 a turn.
  //
  // And beside it an ENGAGED one (2026-12-14, "Soso", line for line),
  // which the passive visitor cannot see: dead-end replies, an answered
  // item asked again, the next step twice, the name in every reply.
  // About $0.08 more a run. "ONLY=passive" or "ONLY=engaged" runs one.
  const conversationCases = [
    { c: PASSIVE_CASES[0], kind: "passive" },
    { c: ENGAGED_CASES[0], kind: "engaged" },
  ].filter(({ kind }) => !only || kind.includes(only));
  const { supabaseServer: sb } = await import("../lib/supabase-server");
  const { parseTenantSettings } = await import("../lib/tenant-settings");
  const businessWhatsapp = parseTenantSettings((await sb.from("tenants").select("settings").eq("slug", SLUG).single()).data?.settings).contact?.whatsapp;
  for (const { c, kind } of conversationCases) {
    const { supabaseServer } = await import("../lib/supabase-server");
    const played = await playPassive(c);
    const r = await scorePassive(
      c,
      played,
      async (sid) => (await supabaseServer.from("lead_profile").select("name, contact_info, qualification_data").eq("session_id", sid).maybeSingle()).data,
      // test-clinic's own material calls for a photo of the case.
      { photoRequired: true, waitSeconds: WAIT_SECONDS, whatsapp: businessWhatsapp }
    );
    turns += r.turns.length;
    for (const [bar, ok] of Object.entries(r.bars)) {
      if (ok === false) {
        findings.push({
          severity: "hard",
          case: `${kind === "passive" ? "Passive" : "Engaged"} visitor (${c.label})`,
          what: `bar failed: ${bar}`,
          detail: `session ${r.sessionId}; ${r.turns.length} turns; last reply: ${(r.turns[r.turns.length - 1]?.reply ?? "").slice(0, 120)}`,
        });
      }
    }
    console.log(`\n── ${kind === "passive" ? "Passive" : "Engaged"} visitor: ${r.turns.length} turns, ${Object.values(r.bars).filter((v) => v === false).length} bar(s) failed (session ${r.sessionId})`);
  }

  // One timeout is luck; most turns is an outage. See CLASSIFIER_DOWN_SHARE.
  if (turns > 0 && classifierUnavailable / turns >= CLASSIFIER_DOWN_SHARE) {
    findings.push({
      severity: "hard",
      case: "Classifier",
      what: `no verdict on ${classifierUnavailable} of ${turns} turns`,
      detail: "the classifier is timing out or failing; every visitor is getting the blunted assistant",
    });
  }

  // The dashboard, signed in. The chat half of this suite could not see
  // the lockout that told an owner their account had no business: nothing
  // automated had ever signed in. Skipped when a single class is being
  // re-run, since ONLY means "just chase this one conversation". Every
  // dashboard check is deterministic, so every one is hard.
  if (!only) {
    const dashboard = await runDashboardChecks(process.env.BASE_URL!);
    findings.push(
      ...dashboard.map((d) => ({ severity: "hard" as const, case: "Dashboard", what: d.what, detail: d.detail }))
    );
  }

  const failures = findings.filter((f) => f.severity === "hard");
  const warnings = findings.filter((f) => f.severity === "style");

  console.log(`\n${"═".repeat(70)}`);
  console.log(
    failures.length === 0
      ? `  SMOKE TEST PASSED — ${cases.length} conversation(s), ${warnings.length} style warning(s)`
      : `  SMOKE TEST FAILED — ${failures.length} problem(s), ${warnings.length} style warning(s)`
  );
  console.log("═".repeat(70));
  for (const [label, list] of [
    ["FAILURES", failures],
    ["STYLE WARNINGS (do not fail the run)", warnings],
  ] as const) {
    if (list.length === 0) continue;
    console.log(`\n  ${label}`);
    list.forEach((f) => {
      console.log(`\n  ${f.case}`);
      console.log(`    ${f.what}`);
      console.log(`    ${f.detail}`);
    });
  }
  console.log(`\n  classifier answered on ${turns - classifierUnavailable} of ${turns} turns`);

  if (process.env.CI) {
    annotate("error", "Smoke test failure", failures);
    annotate("warning", "Smoke test style warning", warnings);
  }
  writeJobSummary(cases.length, turns, classifierUnavailable, failures, warnings);

  process.exit(failures.length === 0 ? 0 : 1);
}

/**
 * Each finding as an annotation. Without this the run reports only
 * "exit code 1" to anyone who cannot download the log, which is the
 * whole point of running this automatically — the person who needs to
 * act on it is not always the person with admin on the repository.
 *
 * GitHub shows at most 10 annotations per level, so the rest are
 * summarised rather than silently dropped.
 */
function annotate(level: "error" | "warning", title: string, list: Finding[]) {
  const shown = list.slice(0, 9);
  shown.forEach((f) => {
    const line = `${f.case} — ${f.what}: ${f.detail}`.replace(/\s+/g, " ").slice(0, 400);
    console.log(`::${level} title=${title}::${line}`);
  });
  if (list.length > shown.length) {
    console.log(`::${level} title=${title}s continued::${list.length - shown.length} more not listed here; see the job summary.`);
  }
}

/**
 * Both kinds, in the job summary, which anyone who can see the run can
 * read. Style warnings live here and nowhere louder: they are worth a
 * look, never a red run.
 */
function writeJobSummary(
  conversations: number,
  turns: number,
  classifierUnavailable: number,
  failures: Finding[],
  warnings: Finding[]
) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (!path) return;
  const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 300);
  const table = (list: Finding[]) =>
    ["| Case | What | Detail |", "|---|---|---|", ...list.map((f) => `| ${cell(f.case)} | ${cell(f.what)} | ${cell(f.detail)} |`)].join("\n");
  const lines = [
    `## Smoke test: ${failures.length === 0 ? "passed" : "FAILED"}`,
    "",
    `${conversations} conversation(s). Classifier answered on ${turns - classifierUnavailable} of ${turns} turns.`,
    "",
    `### Hard failures (${failures.length})`,
    "",
    failures.length ? table(failures) : "None.",
    "",
    `### Style warnings (${warnings.length}), do not fail the run`,
    "",
    warnings.length ? table(warnings) : "None.",
    "",
  ];
  try {
    appendFileSync(path, lines.join("\n"));
  } catch (error) {
    console.log(`(could not write the job summary: ${(error as Error).message})`);
  }
}

main().catch((e) => {
  console.error(e);
  // The stack goes to the log, which needs repository admin to read. The
  // message goes to an annotation, which does not — otherwise a crash
  // here is indistinguishable from any other "exit code 2" to whoever is
  // actually looking at the run.
  if (process.env.CI) {
    const message = String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 400);
    console.log(`::error title=Smoke test crashed::${message}`);
  }
  process.exit(2);
});
