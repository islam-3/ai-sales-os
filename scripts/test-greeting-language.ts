// The greeting follows the visitor's browser language when a greeting
// exists for it, else the tenant's chat_language.
//
//   npx tsx scripts/test-greeting-language.ts
//
// FREE. Pure functions and source files; no model, no database, no network.
// The fixture is test-clinic as it was on 2026-12-16: chat_language
// "Arabic", an English visitor, an Arabic greeting.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildChatIntro } from "../lib/chat-intro";
import { acceptedLanguages, greetingExistsIn, settingsForVisitor } from "../lib/greeting-language";
import { parseTenantSettings } from "../lib/tenant-settings";
import { detectScript } from "../lib/visitor-language";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};

const tenant = (settings: unknown) => parseTenantSettings(settings);
const arabicTenant = tenant({ chat_language: "Arabic", location: { city: "Istanbul" } });
const englishTenant = tenant({ chat_language: "English", location: { city: "Istanbul" } });
const noLanguageTenant = tenant({});
const categories = ["doctors", "pricing"];
const intro = (settings: ReturnType<typeof tenant>, header: string | null) =>
  buildChatIntro({ businessName: "Test Clinic", industry: null, description: null, settings: settingsForVisitor(settings, header), categories });
const arabic = (t: string) => detectScript([t]) === "arabic";

// ── Reading the header ──────────────────────────────────────────────
check("best first, regions dropped", acceptedLanguages("en-US,en;q=0.9,ar;q=0.8").join() === "en,ar");
check("q decides the order, not the position", acceptedLanguages("ar;q=0.3, tr;q=0.9, en;q=0.5").join() === "tr,en,ar");
check("q=0, '*' and junk are ignored", acceptedLanguages("*, xx_YY;q=0.5, de;q=0, fr").join() === "fr");
check("empty or missing header: nothing", acceptedLanguages(null).length === 0 && acceptedLanguages("").length === 0);

// ── The bug: an English visitor on an Arabic tenant ─────────────────
const english = intro(arabicTenant, "en-US,en;q=0.9");
check("test-clinic: an English visitor gets the English greeting", english.greeting.startsWith("Hi! We're Test Clinic in Istanbul.") && !arabic(english.greeting), english.greeting);
check("test-clinic: the starter chips are English too", english.chips.length > 0 && english.chips.every((c) => !arabic(c)), english.chips.join(" | "));
const noHeader = intro(arabicTenant, null);
check("no Accept-Language: chat_language as before (Arabic)", arabic(noHeader.greeting) && noHeader.chips.every(arabic), noHeader.greeting);
check("an Arabic visitor gets the Arabic greeting and chips", (() => { const i = intro(arabicTenant, "ar-SA,ar;q=0.9,en;q=0.5"); return arabic(i.greeting) && i.chips.every(arabic); })());

// ── Fallback to chat_language when there is no greeting for them ────
const french = intro(arabicTenant, "fr-FR,fr;q=0.9");
check("test-clinic: a French browser gets English, not Arabic", french.greeting.startsWith("Hi! We're Test Clinic in Istanbul.") && !arabic(french.greeting), french.greeting);
check("test-clinic: and English chips", french.chips.length > 0 && french.chips.every((c) => !arabic(c)), french.chips.join(" | "));
check("no browser language has a greeting: English because the tenant has one", settingsForVisitor(arabicTenant, "fr,de;q=0.8,ja;q=0.5").chat_language === "English" && greetingExistsIn("en", arabicTenant));
check("only '*' in the header: nothing named, chat_language as before", settingsForVisitor(arabicTenant, "*") === arabicTenant);
check("an English tenant, a French browser: English", intro(englishTenant, "fr").greeting.startsWith("Hi! We're Test Clinic in Istanbul."));
check("first language WITH a greeting wins: fr,en -> English", settingsForVisitor(arabicTenant, "fr,en;q=0.8").chat_language === "English");

// ── Every tenant, not clinics only ──────────────────────────────────
check("an English tenant, a Turkish visitor: built-in Turkish greeting and chips", (() => { const i = intro(englishTenant, "tr-TR,tr"); return i.greeting.startsWith("Merhaba!") && i.chips.join() === "Ekibimizle tanışın,Fiyatları sorun"; })());
check("a tenant with no chat_language, an Arabic visitor: built-in Arabic", arabic(intro(noLanguageTenant, "ar").greeting));
check("a tenant with no chat_language, an English visitor: English", intro(noLanguageTenant, "en").greeting.startsWith("Hi! We're Test Clinic."));
check("a tenant with no chat_language, a French visitor: English, as before", intro(noLanguageTenant, "fr").greeting.startsWith("Hi! We're Test Clinic."));
check("the visitor's language equals chat_language: settings untouched", settingsForVisitor(arabicTenant, "ar") === arabicTenant);

// ── The owner's own greeting ────────────────────────────────────────
const owned = tenant({
  chat_language: "Arabic",
  chat_intro: {
    language: "Arabic", sourceHash: "x", strings: { help: "x" }, source: {}, approved: false,
    greetings: {
      fr: { text: "Bonjour ! Bienvenue chez Test Clinic. Comment pouvons-nous vous aider ?", approved: true, chips: ["Nos tarifs"], origin: "written" },
      de: { text: "Hallo! Willkommen.", approved: false, origin: "translated" },
    },
  },
});
check("an approved saved greeting in the visitor's language counts", greetingExistsIn("fr", owned));
check("an unapproved one does not", !greetingExistsIn("de", owned));
const fr = intro(owned, "fr-FR,fr;q=0.9,en;q=0.5");
check("a French visitor gets the owner's French greeting and chips", fr.greeting.startsWith("Bonjour !") && fr.chips.join() === "Nos tarifs", `${fr.greeting} | ${fr.chips.join()}`);
check("an unapproved German greeting is never shown: next language (English)", intro(owned, "de,en;q=0.5").greeting.startsWith("Hi!"));

// ── Wiring ──────────────────────────────────────────────────────────
const page = readFileSync(join(__dirname, "../app/chat/[slug]/page.tsx"), "utf8");
check("the page reads Accept-Language and builds the intro from the visitor's settings", /settingsForVisitor\(tenant\.settings, headers\(\)\.get\("accept-language"\)\)/.test(page) && /buildChatIntro\(\{[\s\S]{0,260}settings,\s*categories/.test(page));
check("the data attributes report the language actually used", /data-greeting-language=\{greetingLanguage\}/.test(page) && /greetingLanguage = settings\.chat_language/.test(page));
check("no model call in the module", !/openai|responses\.create|fetch\(/i.test(readFileSync(join(__dirname, "../lib/greeting-language.ts"), "utf8").replace(/\/\/.*$/gm, "")));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\nthe greeting and chips follow the visitor's language, else English, else the tenant's");
}
