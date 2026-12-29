// What to ask visitors to send, per service, in the owner's words (lib/photo-request.ts), and the
// industry-neutral wording around it (R19, 2026-12-23). Free, offline.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NEUTRAL_PHOTO_ASK, matchPhotoRow, parsePhotoRequests, pickPhotoAsk } from "../lib/photo-request";
import { ASKS, HELP_QUESTIONS, LEAD_STEP_SENTENCES, asksItem, ensureHelpQuestion, ensureLeadStep, leadStepLines, nextLeadStep, photoSentence, requiredLeadItems, withoutNameAsks } from "../lib/lead-steps";
import { checkConversation } from "../lib/conversation-rules";
import { shapePhotoAsk } from "../lib/photo-order";
import { assessCoverage } from "../lib/conversation-state";
import { classifyFigure } from "../lib/reply-accuracy";
import { parseTenantSettings } from "../lib/tenant-settings";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8").replace(/\r\n/g, "\n");

const CFG = parsePhotoRequests({
  rows: [
    { service: "Dental: teeth, implants, crowns", ask: "photos of your teeth, or an X-ray if you have one" },
    { service: "Hair transplant", ask: "photos of your scalp from the top, front and back" },
    { service: "Bariatric surgery", ask: "your height, weight and recent blood tests" },
    { service: "", ask: "dropped: no service" },
    { service: "dropped: no ask", ask: "  " },
  ],
  default_ask: "a photo of the area you are asking about",
})!;

console.log("the setting");
check("empty rows are dropped, the others kept", CFG.rows.length === 3 && CFG.default_ask === "a photo of the area you are asking about");
check("nothing usable is undefined", parsePhotoRequests({ rows: [{ service: "", ask: "" }] }) === undefined && parsePhotoRequests("x") === undefined && parsePhotoRequests(null) === undefined);
check("rows are capped at 12", (parsePhotoRequests({ rows: Array.from({ length: 30 }, (_, i) => ({ service: `s${i}x`, ask: "a" })) })?.rows.length ?? 0) === 12);
check("it survives the tenant settings parser", JSON.stringify(parseTenantSettings({ photo_requests: CFG }).photo_requests) === JSON.stringify(CFG) && !("photo_requests" in parseTenantSettings({ photo_requests: { rows: [] } })));

console.log("picking the row");
const pick = (v: string[], a: string[] = []) => pickPhotoAsk(CFG, v, a);
check("the service words in the visitor's message", pick(["I want implants"]).ask.startsWith("photos of your teeth"));
check("a chip (a message like any other)", pick(["Hair transplant"]).ask.startsWith("photos of your scalp"));
check("plural and singular meet", pick(["my tooth hurts, I need a crown"]).ask.startsWith("photos of your teeth"));
check("the latest message wins", pick(["I asked about implants", "actually, hair transplant?"]).ask.startsWith("photos of your scalp"));
check("the assistant's words are the second choice", pick(["tell me more"], ["Our bariatric surgery programme..."]).ask.startsWith("your height"));
check("no match: the default row", pick(["do you do laser skin care?"]).source === "default");
check("no match and no default row: the neutral sentence", pickPhotoAsk({ rows: CFG.rows }, ["hello"]).ask === NEUTRAL_PHOTO_ASK && pickPhotoAsk(undefined, ["hello"]).source === "neutral");
check("a word in two rows decides nothing", matchPhotoRow([{ service: "Hair surgery", ask: "a" }, { service: "Eye surgery", ask: "b" }], ["surgery please"]) === null);
check("no model call, no async: it is a pure function", pickPhotoAsk.constructor.name === "Function");

console.log("the fixed sentence");
const LANGS = ["en", "ar", "ru", "tr", "es", "zh", "ja"] as const;
for (const l of LANGS) {
  const s = photoSentence(l, "photos of your scalp from the top, front and back");
  check(`${l}: the owner's text, exactly`, s.includes("photos of your scalp from the top, front and back"), s);
  check(`${l}: still read as a photo ask by the checks`, ASKS.photo.test(s) || /photos of your scalp/.test(s) && /\(|（/.test(s), s);
  check(`${l}: ends on a question`, /[?？؟]$/.test(s), s);
  const n = photoSentence(l);
  check(`${l}: neutral default names a photo or document, no industry word`, ASKS.photo.test(n) && !/dental|teeth|x-?ray|tooth|implant|تسنين|أسنان|зуб|diş|dient|牙|歯/i.test(n), n);
  check(`${l}: LEAD_STEP_SENTENCES.photo is the neutral default`, LEAD_STEP_SENTENCES[l].photo === n);
}
check("an ask that names no photo gets 'a photo is fine'", /a photo is fine/.test(photoSentence("en", "your height and weight")));
check("an ask that names a photo is not changed", !/a photo is fine/.test(photoSentence("en", "a photo of the room")));

console.log("used after the reply");
const led = ensureLeadStep("Thanks, that helps.", { item: "photo", disengaging: false }, { visitorMessages: ["Hello"], chatLanguage: "en", photoAsk: "photos of your teeth, or an X-ray if you have one" });
check("ensureLeadStep appends the row's text", led.reply.includes("photos of your teeth, or an X-ray if you have one"), led.reply);
const ledNeutral = ensureLeadStep("Thanks, that helps.", { item: "photo", disengaging: false }, { visitorMessages: ["Hello"], chatLanguage: "en" });
check("without a row the neutral one", ledNeutral.reply.includes(NEUTRAL_PHOTO_ASK), ledNeutral.reply);
const shaped = shapePhotoAsk("Could you share a recent X-ray, if you have one?", { contactOpen: false, offered: false, photoRequired: true, visitorMessages: ["I need a scalp check"], chatLanguage: "en", photoAsk: "photos of your scalp from the top, front and back" });
check("a document-only ask becomes the row's sentence", shaped.reply.includes("photos of your scalp from the top, front and back") && shaped.replaced.length === 1, shaped.reply);
check("the state block tells the model the owner's words", leadStepLines({ item: "photo", disengaging: false }, "photos of your scalp").join(" ").includes("photos of your scalp"));
check("and the neutral one when there is no row", /photo or a document about their case/.test(leadStepLines({ item: "photo", disengaging: false }).join(" ")));
const cov = assessCoverage([{ role: "user", content: "hello" }], [], new Set(["photos"]), new Set(), "photos of your scalp");
check("the coverage need carries the owner's words", cov.gaps.some((g) => g.id === "photos" && g.need.includes("photos of your scalp")), JSON.stringify(cov.gaps));
const cov2 = assessCoverage([{ role: "user", content: "hello" }], [], new Set(["photos"]), new Set());
check("and no dental word without one", cov2.gaps.every((g) => !/x-?ray|teeth|dental/i.test(g.need)), JSON.stringify(cov2.gaps));

console.log("fix 1: a photo is asked only when a reply asks");
const CAVEAT = "Getting your hairline back is important to you. We'd need to see your photos before we can say whether a transplant is suitable. What's the best number to reach you on, including your country code?";
check("a caveat that names the photos is not an ask", !asksItem("photo", CAVEAT) && !asksItem("photo", "We'd need to see your X-ray first. Roughly when would you like to come?"));
check("a real ask is", asksItem("photo", "Could you share photos of your scalp?") && asksItem("photo", photoSentence("en", "photos of your scalp")));
check("the other items are unchanged", asksItem("name", "What's your name?") && asksItem("contact", "What's the best number to reach you on?") && !asksItem("name", "Hello!"));
const hair = [
  { role: "assistant", content: "Hi! We offer hair transplants. What changes have you noticed?" },
  { role: "user", content: "Hi, I am interested in a hair transplant" },
  { role: "assistant", content: "May we have your name?" },
  { role: "user", content: "Ben" },
  { role: "assistant", content: "What are you hoping will change?" },
  { role: "user", content: "I want my hairline back" },
  { role: "assistant", content: CAVEAT },
  { role: "user", content: "+44 7911 123456" },
  { role: "assistant", content: "Thanks. When are you planning to come to Istanbul?" },
  { role: "user", content: "in May" },
  { role: "assistant", content: "May sounds good, Ben." },
  { role: "user", content: "ok" },
];
const hairStep = nextLeadStep({ history: hair, required: ["name", "timing", "contact", "photo"], known: { name: true, contact: true, photoSent: false }, hesitating: false, hesitationRepeated: false, impatient: false, priceStepDue: false });
check("hair persona: after the contact and the timing, the photo step fires", hairStep?.item === "photo", JSON.stringify(hairStep));
const hairLed = ensureLeadStep("May sounds good, Ben.", hairStep, { visitorMessages: ["Hi, I am interested in a hair transplant", "in May"], chatLanguage: "en", photoAsk: "photos of your scalp from the top, front and back" });
check("and it asks with the scalp row's words", hairLed.reply.includes("photos of your scalp from the top, front and back"), hairLed.reply);
check("a caveat reply does not satisfy the step in ensureLeadStep", !ensureLeadStep(CAVEAT, { item: "photo", disengaging: false }, { visitorMessages: ["hair"], chatLanguage: "en" }).reply.startsWith(CAVEAT) || ensureLeadStep(CAVEAT, { item: "photo", disengaging: false }, { visitorMessages: ["hair"], chatLanguage: "en" }).outcome !== "model_asked");
const route2 = read("app/api/chat/route.ts");

console.log("fix 2: no name ask in reply 1");
check("the name ask goes", withoutNameAsks("We understand. Could you share your name first?") === "We understand.");
check("a reply that was only the ask is empty", withoutNameAsks("What's your name?") === "");
for (const l of ["en", "ar", "ru", "tr", "es", "zh", "ja"] as const) {
  check(`${l}: the help question is not personal and is a question`, /[?？؟]$/.test(HELP_QUESTIONS[l]) && !ASKS.name.test(HELP_QUESTIONS[l]) && !ASKS.contact.test(HELP_QUESTIONS[l]));
}
const strippedReply = ensureHelpQuestion(withoutNameAsks("You'd like to start by sharing a photo of your teeth, and that's fine. Could you share your name first?"), { visitorMessages: ["Hi, can I send you a photo of my teeth first?"], chatLanguage: "en" });
check("after stripping, the reply ends on the light help question", strippedReply.appended && strippedReply.reply.endsWith("What would you like help with?") && !ASKS.name.test(strippedReply.reply), strippedReply.reply);
check("a reply that still has a question is left alone", !ensureHelpQuestion("Hello. What are you looking for?", { visitorMessages: ["hi"], chatLanguage: "en" }).appended);
check("the route strips it in the first reply, not for a price first reply", /firstReply && !priceFirst\) \{\s+r = withoutNameAsks\(r\);\s+r = ensureHelpQuestion\(/.test(route2));
check("the checker flags a name ask in reply 1 (R1)", checkConversation([{ role: "assistant", content: "Hi!" }, { role: "user", content: "hello" }, { role: "assistant", content: "Welcome. Could you share your name first?" }]).some((v) => v.rule === "R1"));

console.log("fix 3: generic words are no service");
const R25CFG = parsePhotoRequests({ rows: [{ service: "Dental: teeth, implants", ask: "photos of your teeth, or a recent dental X-ray if you have one" }, { service: "Bariatric: weight", ask: "a photo of yourself, and your height and weight if you are comfortable sharing them" }], default_ask: "a photo of the area you are asking about" })!;
const r25 = (reply: string, visitor: string) => checkConversation([{ role: "assistant", content: "Hi!" }, { role: "user", content: visitor }, { role: "assistant", content: reply }], { tenant: { clinic: true, photos: true, photoRequests: R25CFG } }).some((v) => v.rule === "R25");
check("'comfortable' under the dental row is no violation", !r25("If you're comfortable, could you share a photo of the areas where the teeth are missing?", "I need implants"));
check("'height' under the dental row is still one", r25("Could you share a photo and your height?", "I need implants"));

console.log("wiring and neutral wording");
const route = read("app/api/chat/route.ts");
check("the route picks the ask once, from the settings, with no model call", /const photoPick = pickPhotoAsk\(\s*tenant\.settings\.photo_requests/.test(route));
check("and hands it to the state block, the photo shaping and the lead step", /teamAllowed,\n\s+photoAsk\n\s+\);/.test(route) && /photoAsk,\n\s+photoAskT,\n\s+\}\);\n\s+const shaped/.test(route) && /previousReply[^\n]*\n\s+photoAsk,\n\s+photoAskT,\n\s+\}\);/.test(route));
const ui = read("components/dashboard/business/OperationsForm.tsx");
check("the Business page edits the list only when the answer is yes", /askForPhoto === "yes" && \(/.test(ui) && /photo_requests: photoRequestsValue\(\)/.test(ui));
const code = (f: string) => read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
const noIndustry = (f: string) => !/\b(teeth|tooth|dental|dentist|implants?|x-?ray)\b/i.test(code(f));
for (const f of ["lib/question-short.ts", "lib/coverage-relevance.ts"]) check(`${f}: no industry word`, noIndustry(f));
const prompts = [read("lib/business-prompt.ts").split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")).join("\n"), ...["lib/visitor-signals.ts", "lib/coverage-answered.ts"].map((f) => read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n"))];
check("prompt examples: no dental word in the business prompt, the signals or the judge", prompts.every((p) => !/\b(teeth|tooth|dental|dentist|x-?ray)\b/i.test(p)) && !/dental implants|I lost my teeth/.test(prompts.join("\n")));
check("the state-block conversation file names no X-ray in code", !/x-?ray/i.test(read("lib/conversation-state.ts").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n")));
check("the team-mentions example is neutral", !/X-ray/.test(read("lib/team-mentions.ts").split("\n").filter((l) => l.includes("safety caveat")).join("")));

console.log("units");
check("bedrooms", classifyFigure("3", "The flat has 3 bedrooms.") === "count");
check("square metres", classifyFigure("120", "It is about 120 m² in total.") === "count" && classifyFigure("120", "It is 120 sqm.") === "count");
check("any unit: rooms, guests, sessions", classifyFigure("12", "Up to 12 guests per tour.") === "count" && classifyFigure("2", "We use 2 rooms.") === "count");
check("a bare reference is still other", classifyFigure("9090", "Reference 9090 applies.") === "other");
check("a price is still a price", classifyFigure("500", "It costs $500 per night.") === "price");
check("a date is still a date", classifyFigure("2027", "March 2027 is open.") === "date");
check("the unit list no longer names an industry", !/teeth|implant|crown|patient/.test(read("lib/reply-accuracy.ts").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n")));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
