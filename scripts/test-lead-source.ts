// Lead source: captured on the first load, stored once, shown as one readable line. Free, offline.
import { channelOf, describeSource, hostOf, parseLeadSource, sourceFromSearch, sourceOfLead } from "../lib/lead-source";
import { buildLeadEmail } from "../lib/new-lead-email";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
const DEC = "2026-12-12T10:00:00Z";

// Capture from the address and the referrer.
const s = sourceFromSearch("?utm_source=facebook&utm_medium=paid_social&utm_campaign=free-consultation&utm_content=video1&utm_term=smile&fbclid=IwAR123&gclid=G1&x=1&new=1", "https://l.facebook.com/", "chat.example.com");
check("all seven parameters and the referrer host are captured, nothing else", JSON.stringify(Object.keys(s).sort()) === JSON.stringify(["fbclid", "gclid", "referrer_host", "utm_campaign", "utm_content", "utm_medium", "utm_source", "utm_term"]) && s.referrer_host === "l.facebook.com");
check("the app's own host is not a referrer", sourceFromSearch("", "https://chat.example.com/x", "chat.example.com").referrer_host === undefined);
check("the widget's ref parameter stands in for the referrer", sourceFromSearch("?ref=www.mysite.com", "", "chat.example.com").referrer_host === "mysite.com");
check("nothing at all gives an empty source", Object.keys(sourceFromSearch("", "", "chat.example.com")).length === 0);
check("hostOf: bare hosts, urls, www, junk", hostOf("https://www.Google.com/search?q=x") === "google.com" && hostOf("mysite.com") === "mysite.com" && hostOf("") === "" && hostOf("http://") === "");

// The server only believes allowed keys, strings, capped.
const p = parseLeadSource({ utm_source: "fb<script>", utm_campaign: "x".repeat(500), fbclid: 5, evil: "y", referrer_host: "https://www.Example.com/a", utm_term: "  a\n b  " });
check("unknown keys, non-strings and markup are dropped; length is capped; the host is normalised", !!p && !("evil" in p) && !("fbclid" in p) && !/[<>]/.test(p.utm_source ?? "") && (p.utm_campaign ?? "").length === 120 && p.referrer_host === "example.com" && p.utm_term === "a b", JSON.stringify(p));
check("garbage gives undefined", parseLeadSource(null) === undefined && parseLeadSource("x") === undefined && parseLeadSource([]) === undefined && parseLeadSource({}) === undefined && parseLeadSource({ utm_source: "" }) === undefined);

// The readable line.
const LINES: [string, Parameters<typeof describeSource>[0], string][] = [
  ["a Facebook ad", { utm_source: "facebook", utm_medium: "paid_social", utm_campaign: "free-consultation" }, "Facebook ad · free-consultation · Dec"],
  ["fbclid alone", { fbclid: "abc" }, "Facebook ad · Dec"],
  ["Instagram, paid", { utm_source: "ig", utm_medium: "cpc", utm_campaign: "spring" }, "Instagram ad · spring · Dec"],
  ["Google ads by click id", { gclid: "g1", utm_campaign: "brand" }, "Google ad · brand · Dec"],
  ["Google organic by referrer", { referrer_host: "google.com" }, "Google · Dec"],
  ["a plain referral", { referrer_host: "blog.example.org" }, "Referral: blog.example.org · Dec"],
  ["content after the campaign", { utm_source: "newsletter", utm_campaign: "launch", utm_content: "banner" }, "newsletter · launch · banner · Dec"],
  ["nothing", {}, "Direct"],
  ["undefined", undefined, "Direct"],
];
for (const [name, src, want] of LINES) check(`${name}: ${want}`, describeSource(src, DEC) === want, describeSource(src, DEC));
check("without a date there is no month", describeSource({ utm_source: "facebook", utm_medium: "cpc" }) === "Facebook ad");
check("channelOf: nothing gives null", channelOf({}) === null && channelOf(undefined) === null);
check("a stored value is validated again when read", JSON.stringify(sourceOfLead({ source: { utm_source: "a<b", junk: 1 } })) === JSON.stringify({ utm_source: "a b" }) && sourceOfLead({ source: 5 }) === undefined && sourceOfLead(null) === undefined);

// The email and the card.
const lead = { id: "l1", session_id: "s", name: "Sam", contact_info: "+442071838750", qualification_score: 60, created_at: DEC, qualification_data: { source: { utm_source: "facebook", utm_medium: "paid_social", utm_campaign: "free-consultation" } } };
const email = buildLeadEmail(lead as never, { baseUrl: "https://x.test" });
check("the new-lead email has a Source row", /Source: Facebook \(paid\), campaign: free-consultation/.test(email.text), email.text);
check("no source: the email says Direct", /Source\W+Direct/.test(buildLeadEmail({ ...lead, qualification_data: {} } as never, { baseUrl: "https://x.test" }).text));
check("the email escapes a hostile campaign name", !buildLeadEmail({ ...lead, qualification_data: { source: { utm_campaign: "<img src=x>" } } } as never, { baseUrl: "https://x.test" }).html.includes("<img src=x>"));
check("the lead card shows the Source line", /\["Source", describeSource\(sourceOfLead\(lead\.qualification_data\), lead\.created_at\)\]/.test(read("components/dashboard/LeadCard.tsx")));

// Wiring: sent from the client, stored once on the lead and on the first turn.
const client = read("components/chat/ChatClient.tsx");
check("the client captures on the first load of a session and sends it with each message", /sourceRef\.current = captureSource\(slug, sessionId\)/.test(client) && /source: sourceRef\.current/.test(client));
check("a resumed conversation keeps its own source", /sourceRef\.current = readSourceFor\(slug, stored\.id\)/.test(client));
const route = read("app/api/chat/route.ts");
check("the route validates it, stores it on the lead and keeps the first one", /source: parseLeadSource\(source\)/.test(route) && /qualificationUpdates\.source = notify\.source/.test(route) && /existing\?\.qualification_data\?\.source\) mergedQualificationData\.source = existing/.test(route));
check("and records it on the first turn's meta", /!\(history \?\? \[\]\)\.some\(\(row\) => row\.role === "user"\) \? \{ source: parseLeadSource\(source\) \}/.test(route));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
