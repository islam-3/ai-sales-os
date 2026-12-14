// A lead nobody can contact does not rank as strong.
//
//   npx tsx scripts/test-lead-score.ts
//
// FREE. Pure functions and source files; no model, no database.
// The fixture is the "soma" lead of 2026-12-03 on prof-clinic: scored 85
// by the model, with "+1222222222222222222" as its only contact.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { computeKpis, getScoreTier, shownScore, UNREACHABLE_SCORE_CAP, type LeadProfile } from "../lib/dashboard";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};

const lead = (qualification_score: number | null, contact_info: string | null): LeadProfile =>
  ({
    id: crypto.randomUUID(),
    name: "soma",
    contact_info,
    status: "new",
    created_at: new Date().toISOString(),
    ai_summary: null,
    qualification_score,
    qualification_data: null,
    session_id: null,
  }) as LeadProfile;

// ── The cap ─────────────────────────────────────────────────────────
const soma = shownScore(lead(85, "+1222222222222222222"));
check("soma's 85 with an impossible number shows 40, flagged as capped", soma.score === UNREACHABLE_SCORE_CAP && soma.capped && soma.modelScore === 85, JSON.stringify(soma));
check("so it no longer ranks as hot", getScoreTier(soma.score) !== "hot");
const corrected = shownScore(lead(85, "+44 7911 123456"));
check("a valid number restores the model's score, uncapped", corrected.score === 85 && !corrected.capped);
check("a score already under the cap is left as it is", shownScore(lead(25, "+1222222222222222222")).score === 25 && !shownScore(lead(25, "+1222222222222222222")).capped);
check("no score stays no score", shownScore(lead(null, "+1222222222222222222")).score === null);
check("no number at all is not 'invalid': no cap", shownScore(lead(85, null)).score === 85);
check("an email is not a number: no cap", shownScore(lead(85, "soma@example.com")).score === 85);
check("a number without a country code has its own flag, not this cap", shownScore(lead(85, "0532 111 2233")).score === 85);

// ── The average agrees with the cards ───────────────────────────────
const kpis = computeKpis([lead(85, "+1222222222222222222"), lead(80, "+44 7911 123456")]);
check("the dashboard's average uses the capped score", kpis.avgScore === Math.round((UNREACHABLE_SCORE_CAP + 80) / 2), String(kpis.avgScore));

// ── The card ────────────────────────────────────────────────────────
const card = readFileSync(join(__dirname, "..", "components", "dashboard", "LeadCard.tsx"), "utf8");
check("the card shows the capped score", card.includes("<ScoreBadge shown={shownScore(lead)} />"));
check("with a short reason next to it, and the model's score on hover", card.includes("Capped: invalid number") && /Scored \$\{modelScore\}, capped while the number looks invalid/.test(card));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\na lead nobody can contact does not rank as strong");
}
