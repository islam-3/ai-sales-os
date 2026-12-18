// The greeting's description is cut at the last whole sentence that fits,
// never with "…" (prof-clinic, 2026-12-18).
//
//   npx tsx scripts/test-greeting-cut.ts
//
// FREE. Pure functions; no model, no database.

import { deriveIntroLine } from "../lib/chat-intro";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};
const line = (d: string, name = "Acme") => deriveIntroLine(d, name);

const short = "We make smiles. Every plan is personal.";
check("short descriptions are kept whole", line(short) === short, String(line(short)));
const two = `${"A".repeat(60)}. ${"B".repeat(60)}. ${"C".repeat(60)}.`;
const cut = line(two) ?? "";
check("whole sentences accumulate up to the limit", cut === `${"A".repeat(60)}. ${"B".repeat(60)}.`, cut);
check("never longer than the limit", cut.length <= 130);
const long = `Our clinic gives people the smile and look they have always wanted, ${"with care ".repeat(20)}and more. Second.`;
check("a first sentence that does not fit gives no line", line(long) === null, String(line(long)));
for (const d of [two, long, short, "我们提供专业服务。" + "好".repeat(200) + "。", "خدمة ممتازة. " + "ا".repeat(200) + "."]) {
  check(`no ellipsis in: ${d.slice(0, 20)}`, !/…|\.\.\./.test(line(d) ?? ""));
}
check("Chinese: whole sentences, no space needed", line("我们提供专业服务。" + "好".repeat(200) + "。") === "我们提供专业服务。");
check("Arabic: splits on the Arabic question mark and full stop", line("خدمة ممتازة؟ " + "ا".repeat(200) + ".") === "خدمة ممتازة؟");
check("decimals do not split", line("Prices start at 1.5 times less. Call us.") === "Prices start at 1.5 times less. Call us.");
check("the 'X is' opening becomes 'We are'", line("Acme is a dental clinic. Open daily.") === "We are a dental clinic. Open daily.");
check("no description, no line", line("") === null && deriveIntroLine(null, "Acme") === null);

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
