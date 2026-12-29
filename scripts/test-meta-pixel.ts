// Meta Pixel, per tenant. Free, offline.
import { PIXEL_NOTICE, carriesContactNumber, isAcceptablePixelInput, leadEventId, parseMetaPixelId, pixelBootstrap } from "../lib/meta-pixel";
import { parseTenantSettings } from "../lib/tenant-settings";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

// The id: digits only, optional.
check("a 15-digit id is accepted, with spaces around it trimmed", parseMetaPixelId(" 123456789012345 ") === "123456789012345");
for (const bad of ["", "abc", "12 34 56", "1234", "123456789012345'); alert(1);//", "<script>", "12345678901234567890123", null, undefined, {}, "١٢٣٤٥٦٧٨"]) {
  check(`rejected: ${JSON.stringify(bad)}`, parseMetaPixelId(bad) === undefined);
}
check("the form accepts empty (clears it) and digits, refuses letters", isAcceptablePixelInput("") && isAcceptablePixelInput("  ") && isAcceptablePixelInput("123456789") && !isAcceptablePixelInput("12a45"));

// The setting survives a round trip and is dropped when invalid.
check("meta_pixel_id is kept by the settings parser", parseTenantSettings({ meta_pixel_id: "123456789012345" }).meta_pixel_id === "123456789012345");
check("an invalid or empty value is dropped", parseTenantSettings({ meta_pixel_id: "x<y" }).meta_pixel_id === undefined && parseTenantSettings({ meta_pixel_id: "" }).meta_pixel_id === undefined && parseTenantSettings({}).meta_pixel_id === undefined);
check("saving an unrelated setting keeps it", parseTenantSettings({ ...parseTenantSettings({ meta_pixel_id: "123456789012345" }), currency: "USD" }).meta_pixel_id === "123456789012345");

// The loader.
const boot = pixelBootstrap("123456789012345");
check("the loader inits the id, tracks PageView, loads Meta's script only", /fbq\('init','123456789012345'\)/.test(boot) && /fbq\('track','PageView'\)/.test(boot) && /connect\.facebook\.net\/en_US\/fbevents\.js/.test(boot) && !/https?:\/\/(?!connect\.facebook\.net)/.test(boot));
check("no id, no script: nothing is produced for an empty or invalid id", pixelBootstrap("") === "" && pixelBootstrap("abc") === "" && pixelBootstrap("1');evil();//") === "");

// The Lead event: once per conversation, with a stable event id.
check("the event id is stable per conversation and different between them", leadEventId("s1") === leadEventId("s1") && leadEventId("s1") !== leadEventId("s2") && leadEventId("abc") === "lead-abc");
for (const t of ["+44 7911 123456", "my number is 07911123456", "+905521595286", "(212) 946-6746", "٠٥٥٢١٥٩٥٢٨٦", "+7 916 123-45-67", "我的号码是 13800138000", "+1.212.946.6746"]) check(`a number: ${t}`, carriesContactNumber(t));
for (const t of ["I want 5 implants", "in May 2027", "I am 45", "Yes", "ok thank you", "1234", "I have 3 kids and 12 teeth missing", ""]) check(`not a number: ${JSON.stringify(t)}`, !carriesContactNumber(t));

// The notice in the seven languages; the client wiring.
const langs = ["en", "ar", "ru", "tr", "es", "zh", "ja"] as const;
check("a privacy sentence in each of the seven languages naming the pixel", langs.every((l) => PIXEL_NOTICE[l].length > 10) && new Set(Object.values(PIXEL_NOTICE)).size === 7 && /Meta/.test(Object.values(PIXEL_NOTICE).join(" ")));
const client = read("components/chat/ChatClient.tsx");
check("the chat client loads the script only when a pixel id is set", /\{pixelId && \(\s*<Script id="meta-pixel"[\s\S]{0,120}pixelBootstrap\(pixelId\)/.test(client));
check("the privacy line mentions the pixel only when it is active", /\{pixelId && <> · \{PIXEL_NOTICE\[uiLanguage\]\}<\/>\}/.test(client));
check("the Lead event is sent after a successful send, once", /if \(!res\.ok\) throw[^\n]*\n[^\n]*\n\s*trackLeadOnce\(pixelId, sessionId, trimmed\)/.test(client));
check("a resumed conversation that already has a number does not fire again", /noteExistingLead\(stored\.id,/.test(client));
const tracking = read("lib/chat-tracking.ts");
check("the Lead event carries the event_id, and does nothing without a pixel or without fbq", /fbq\("track", "Lead", \{\}, \{ eventID: leadEventId\(sessionId\) \}\)/.test(tracking) && /if \(!pixelId \|\|/.test(tracking) && /typeof fbq !== "function"/.test(tracking));
check("the page passes the tenant's id to the client", /pixelId=\{settings\.meta_pixel_id\}/.test(read("app/chat/[slug]/page.tsx")));
check("the Business page has the field, with help text, saved through the settings action", /Meta Pixel ID \(optional\)/.test(read("components/dashboard/business/AdvertisingForm.tsx")) && /Digits only/.test(read("components/dashboard/business/AdvertisingForm.tsx")) && /<AdvertisingForm initial=\{settings\}/.test(read("app/dashboard/business/page.tsx")));
check("no industry word in the fixed sentences", !/dental|dentist|clinic|patient|implant|medical|teeth|hair/i.test(Object.values(PIXEL_NOTICE).join(" ") + read("lib/meta-pixel.ts").replace(/\/\/.*/g, "")));
check("server-side Conversions API is not built (next step)", !/graph\.facebook\.com|access_token/i.test(read("lib/meta-pixel.ts") + read("lib/chat-tracking.ts")));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
