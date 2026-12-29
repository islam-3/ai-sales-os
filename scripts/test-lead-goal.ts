// The lead card and the new-lead email show a Goal and a Situation, never a number, a name or an
// acknowledgement as either, and "not stated" when missing. Free, offline.
import { goalAndSituation, NOT_STATED, usableLeadText } from "../lib/lead-goal";
import { buildLeadEmail } from "../lib/new-lead-email";
import { visitorGoal } from "../lib/lead-steps";
import { REGRESSION } from "./_regression-conversations";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

// Saleh, as stored: goal text was the situation.
const saleh = goalAndSituation({ main_concern: "Restore many missing teeth; unable to eat or smile.", visitor_goal: "I can’t eat or even smile" }, { name: "Saleh", contact: "+442071838750" });
check("Saleh: Goal is the aim only", saleh.goal === "Restore many missing teeth", String(saleh.goal));
check("Saleh: Situation is his own words", saleh.situation === "I can’t eat or even smile", String(saleh.situation));
// Sam.
const sam = goalAndSituation({ main_concern: "Wants dental implants and says they have no teeth; asked about the price.", visitor_goal: "I don’t have anyyy tethh" }, { name: "Sam" });
check("Sam: Goal stops before 'and says…'", sam.goal === "Wants dental implants", String(sam.goal));
// The lead whose goal was a phone number.
const ano = goalAndSituation({ main_concern: "Hair transplant", visitor_goal: "+905521595286" }, { name: "ano", contact: "+905521595286" });
check("a phone number is never the situation", ano.situation === null && ano.goal === "Hair transplant", JSON.stringify(ano));
check("a phone number is never the goal", goalAndSituation({ main_concern: "+905521595286" }, {}).goal === null);
check("a number with a country code and spaces is rejected", usableLeadText("+90 552 159 52 86") === null && usableLeadText("0552 159 5286") === null);
check("an e-mail address is rejected", usableLeadText("sam@example.com") === null);
check("the visitor's name is rejected", usableLeadText("Saleh", { name: "Saleh" }) === null && usableLeadText("My name is Sam", { name: "Sam" }) === null && usableLeadText("اسمي خالد", { name: "خالد" }) === null);
for (const a of ["ok", "No", "thanks", "yes", "نعم", "да", "tamam", "sí", "はい", "好的"]) check(`an acknowledgement is rejected: ${a}`, usableLeadText(a) === null);
check("a real goal with a digit is kept", usableLeadText("Fix 4 teeth before my wedding") === "Fix 4 teeth before my wedding");
check("missing is null, then 'not stated'", goalAndSituation(null).goal === null && goalAndSituation({}).situation === null && NOT_STATED === "not stated");
check("the same words twice: the situation is not repeated", goalAndSituation({ main_concern: "Hair loss", visitor_goal: "hair loss" }).situation === null);
check("works in other languages (Arabic)", goalAndSituation({ main_concern: "زراعة الأسنان", visitor_goal: "لا أستطيع الأكل" }, { name: "خالد" }).goal === "زراعة الأسنان");

// The source: what is saved as the visitor's words about it.
const asked = [
  { role: "assistant", content: "How are your missing teeth affecting you day to day?" },
  { role: "user", content: "+12129466746" },
];
check("a number typed as the answer is not saved as the situation", visitorGoal(asked as never) === null, String(visitorGoal(asked as never)));
const nameAsked = [{ role: "assistant", content: "What's the main thing you're hoping to achieve, and how is the current situation affecting you?" }, { role: "user", content: "Ok thank you" }];
check("an acknowledgement is not saved", visitorGoal(nameAsked as never) === null);
const sh = REGRESSION.saleh.slice(0, 10);
check("Saleh's real answer is still saved", visitorGoal(sh as never) === "I can’t eat or even smile", String(visitorGoal(sh as never)));

// The email: two rows, in order, and the card file shows both.
const email = buildLeadEmail({ id: "l1", name: "Saleh", contact_info: "+442071838750", qualification_score: 70, qualification_data: { main_concern: "Restore many missing teeth; unable to eat or smile.", visitor_goal: "I can’t eat or even smile" } } as never, { baseUrl: "https://x.test" });
check("email: Goal row", email.text.includes("Goal") && /Goal\W+Restore many missing teeth\b/.test(email.text), email.text);
check("email: Situation row", /Situation\W+I can’t eat or even smile/.test(email.text), email.text);
const empty = buildLeadEmail({ id: "l2", name: "Zed", contact_info: "+442071838750", qualification_score: 10, qualification_data: { visitor_goal: "+442071838750" } } as never, { baseUrl: "https://x.test" });
check("email: missing values read 'not stated', a number is not shown as one", /Goal\W+not stated/.test(empty.text) && /Situation\W+not stated/.test(empty.text), empty.text);
const card = read("components/dashboard/LeadCard.tsx");
check("card: Goal and Situation lines from the shared helper", /goalAndSituation\(lead\.qualification_data/.test(card) && /\["Goal", goal\]/.test(card) && /\["Situation", situation\]/.test(card));
check("details list no longer shows the mixed 'Main concern'", !/Main concern/.test(read("components/dashboard/QualificationDetails.tsx")));
check("the extraction prompt defines the goal as the aim, with the impact going to notes", /"main_concern" is the GOAL/.test(read("lib/lead-language.ts")));
check("no new model call: the helper imports nothing from OpenAI", !/openai/i.test(read("lib/lead-goal.ts")));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
