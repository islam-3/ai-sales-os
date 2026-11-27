// OpenAI is the only provider: every call, every tenant, nothing of Anthropic left.
//
//   npx tsx scripts/test-openai-stack.ts
//
// FREE. Pure functions and source files; no model, no database. Sources
// are read rather than imported where importing would construct a client
// (scripts/test-live-gate.ts).
//
// History: every tenant moved to OpenAI on 2026-11-20 behind a rollback
// switch; the Anthropic SDK, key, switch and every Sonnet/Haiku branch
// were removed on 2026-11-27. Rolling back is now a git revert.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { OPENAI_STACK, testFallbackDrill, testOnlyResponseFields } from "../lib/test-tenant";
// A literal, not NO_SIGNALS: importing lib/visitor-signals constructs the
// OpenAI client, and test- scripts must not (scripts/test-live-gate.ts).
const NO_SIGNALS = { direct_request: false, accepts_offer: false, hesitation: false, impatience: false, asking_for_information: false, asks_about_price: false };

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

// ── The models ──────────────────────────────────────────────────────
check("no Claude model anywhere in the stack", !Object.values(OPENAI_STACK).some((m) => /claude|sonnet|haiku|opus/i.test(m)));
check(
  "the classifier and coverage are on Luna; the rest on Terra",
  OPENAI_STACK.classifier === "gpt-6-luna" && OPENAI_STACK.coverage === "gpt-6-luna" &&
    [OPENAI_STACK.reply, OPENAI_STACK.extraction, OPENAI_STACK.judge, OPENAI_STACK.shorten, OPENAI_STACK.greeting].every((m) => m === "gpt-6.1-terra")
);
const modelConstants: [string, RegExp][] = [
  ["lib/visitor-signals.ts", /export const SIGNAL_MODEL = "gpt-6-luna";/],
  ["lib/coverage-answered.ts", /export const COVERAGE_MODEL = "gpt-6-luna";/],
  ["lib/lead-extraction.ts", /export const LEAD_EXTRACTION_MODEL = "gpt-6\.1-terra";/],
  ["lib/answer-gap.ts", /export const ANSWER_GAP_MODEL = process\.env\.ANSWER_GAP_MODEL \?\? "gpt-6\.1-terra";/],
  ["lib/question-short.ts", /export const SHORTEN_MODEL = process\.env\.SHORTEN_MODEL \?\? "gpt-6\.1-terra";/],
];
for (const [p, re] of modelConstants) check(`${p}: its model is OpenAI`, re.test(read(p)));
check("the classifier's time reaches a test tenant only", testOnlyResponseFields(true, { is_test: false }, NO_SIGNALS, true, { classifierMs: 900 }).classifierMs === undefined && testOnlyResponseFields(true, { is_test: true }, NO_SIGNALS, true, { classifierMs: 900 }).classifierMs === 900);

// ── The route ───────────────────────────────────────────────────────
const route = read("app/api/chat/route.ts");
check("reply: Terra, through the OpenAI fallback (a test tenant may pick another OpenAI model)", /const experimentModel = testReplyModel\(replyModel, tenant\.settings\) \?\? OPENAI_STACK\.reply;/.test(route) && /withOpenAIFallback\(chain,/.test(route));
check("extraction: Terra (a test tenant may pick another OpenAI model)", /testExtractionModel\(extractionModel, tenant\.settings\) \?\? OPENAI_STACK\.extraction/.test(route));
check("capture: the judge and shortener get the OpenAI client", /captureIfUnanswered\(\{[\s\S]{0,200}openai,/.test(route));
check("the capture gate reads the classifier directly (accepted offers skipped)", /shouldJudge\(signals\) &&/.test(route));
check("the business facts are offered when the visitor asked, is not stepping back, and has not given contact", /shouldJudge\(signals\) && !hesitating && !hasContactDetails\(turnsWithLatest\)/.test(route));
check("no provider switch is left in the route", !/openaiStack|openAIStackFor|MODEL_PROVIDER|\bstack\b/.test(route));

// ── Nothing of Anthropic left ───────────────────────────────────────
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(rel);
  }
  return out;
}
const sources = [...walk("app"), ...walk("lib"), ...walk("scripts"), ...(existsSync(join(root, "components")) ? walk("components") : [])];
const importing = sources.filter((p) => /from ["']@anthropic-ai\/sdk["']|lib\/anthropic["']|from ["']\.\/anthropic["']/.test(read(p)));
check(`no file in app, lib, components or scripts imports the Anthropic SDK (${sources.length} files read)`, importing.length === 0, importing.join(", "));
check("lib/anthropic.ts is gone", !existsSync(join(root, "lib", "anthropic.ts")));
check("lib/model-provider.ts (the rollback switch) is gone", !existsSync(join(root, "lib", "model-provider.ts")));
const pkg = JSON.parse(read("package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
check("package.json does not depend on @anthropic-ai/sdk", !pkg.dependencies?.["@anthropic-ai/sdk"] && !pkg.devDependencies?.["@anthropic-ai/sdk"]);
const anthropicKey = sources.filter((p) => /process\.env\.ANTHROPIC_API_KEY/.test(read(p)));
check("no code reads ANTHROPIC_API_KEY", anthropicKey.length === 0, anthropicKey.join(", "));

// ── The fallback drill: test tenants only ───────────────────────────
const realTenants: unknown[] = [{}, null, undefined, { is_test: false }, { is_test: "true" }, { is_test: 1 }];
let drillLeaks = 0;
for (const settings of realTenants) for (const d of ["retry", "second", "fallback"]) if (testFallbackDrill(d, settings as { is_test?: boolean }) !== null) drillLeaks++;
check(`a real tenant never gets the fallback drill (${realTenants.length * 3} combinations)`, drillLeaks === 0);
check("a test tenant gets only the listed drills", testFallbackDrill("retry", { is_test: true }) === "retry" && testFallbackDrill("all", { is_test: true }) === null);
check("the drill only bends the chain; the chain itself is unchanged", /testFallbackDrill\(fallbackDrill, tenant\.settings\)/.test(route) && /withOpenAIFallback\(chain,/.test(route));

// ── The greeting ────────────────────────────────────────────────────
const actions = read("app/dashboard/business/actions.ts");
check(
  "the greeting suggestion and translation run on OPENAI_STACK.greeting",
  /suggestGreetingOpenAI\(openai, OPENAI_STACK\.greeting/.test(actions) && /translateGreetingOpenAI\(openai, OPENAI_STACK\.greeting/.test(actions) && !/openAIActive/.test(actions)
);

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nOpenAI only: every call, every tenant, nothing of Anthropic left");
}
