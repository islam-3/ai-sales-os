// When the step is the number double-check, the reply is the check alone,
// or one short thank-you then the check (prof-clinic, 2026-12-18).
//
//   npx tsx scripts/test-contact-check.ts
//
// FREE. Pure functions and source files; no model, no database.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureLeadStep, LEAD_STEP_SENTENCES, leadStepLines, type LeadStep } from "../lib/lead-steps";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};
const step: LeadStep = { item: "contact_check", disengaging: false };
const run = (reply: string, msgs = ["my number is 12345"]) => ensureLeadStep(reply, step, { visitorMessages: msgs, chatLanguage: "en" });

const naro = "Our packages include a 5-star hotel and airport transfers for every patient. Could you please double-check the number you shared, as it doesn't look quite right?";
const a = run(naro);
check("unrelated content before the check is removed", /^Could you please double-check/.test(a.reply) && !/hotel/.test(a.reply), a.reply);
check("outcome says it was trimmed", a.outcome === "trimmed");

const thanks = "Thanks, Sam. Could you please double-check the number you shared, as it doesn't look quite right?";
const b = run(thanks);
check("one short thank-you then the check is kept", b.reply.replace(/\s+/g, " ") === thanks, b.reply);

const c = run("Our packages include a hotel. We offer a free consultation. Thanks. Could you double-check the number?");
check("several sentences before the check: the check alone", !/hotel|consultation/.test(c.reply) && /double-check/.test(c.reply), c.reply);

const d = run("We would love to host you in March.");
check("no check at all: the fixed sentence", d.reply === LEAD_STEP_SENTENCES.en.contact_check && d.outcome === "appended", d.reply);

const e = run("???", ["١٢٣٤٥"]);
check("the check alone passes through", /double-check|check/.test(run(LEAD_STEP_SENTENCES.en.contact_check).reply));
void e;

const noLang = ensureLeadStep("hello", step, { visitorMessages: ["12345"], chatLanguage: null });
check("no language is never a crash", ["skipped_no_language", "appended"].includes(noLang.outcome));

const lines = leadStepLines(step).join(" ");
check("the state line says the check stands alone", /whole reply|alone|no offer/i.test(lines), lines);

const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
check("the route applies ensureLeadStep", /ensureLeadStep\(/.test(route));

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
