// The plans and their prices (lib/plans.ts). Free, offline.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANNUAL_MONTHS_FREE, PLANS, PURCHASABLE_PLANS } from "../lib/plans";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

check("Starter $199 a month, $1,990 a year", PLANS.starter.priceUsd === 199 && PLANS.starter.annualPriceUsd === 1990);
check("Growth $349 a month, $3,490 a year", PLANS.growth.priceUsd === 349 && PLANS.growth.annualPriceUsd === 3490);
check("Pro $599 a month, $5,990 a year", PLANS.pro.priceUsd === 599 && PLANS.pro.annualPriceUsd === 5990);
check("the same conversation limits as before", PLANS.starter.conversationLimit === 1500 && PLANS.growth.conversationLimit === 3000 && PLANS.pro.conversationLimit === 6000);
check("the trial is unchanged and never sold", PLANS.trial.priceUsd === null && PLANS.trial.annualPriceUsd === null && PLANS.trial.conversationLimit === 100 && !PLANS.trial.purchasable);
check('annual is exactly "2 months free" for every paid plan', ANNUAL_MONTHS_FREE === 2 && PURCHASABLE_PLANS.every((p) => p.priceUsd !== null && p.annualPriceUsd === p.priceUsd * (12 - ANNUAL_MONTHS_FREE)));
check("the feature lines still carry the limits", PLANS.starter.features[0].startsWith("1,500") && PLANS.growth.features[0].startsWith("3,000") && PLANS.pro.features[0].startsWith("6,000"));
const card = read("components/dashboard/billing/PlanCard.tsx");
check("the card shows the annual price and the months free", /plan\.annualPriceUsd/.test(card) && /months free/.test(card));
check('buttons stay "Coming soon" without a Paddle price id (no Paddle work)', /"Coming soon"/.test(card) && PURCHASABLE_PLANS.every((p) => p.paddlePriceId === null || typeof p.paddlePriceId === "string"));
check("no checkout code was added", !/paddle\.|Paddle\.Checkout|checkout\(/i.test(card));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
