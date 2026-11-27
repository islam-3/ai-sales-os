// The apology a visitor sees when a generation is discarded.
//
//   npx tsx scripts/test-safe-fallback.ts

import { readFileSync } from "fs";
import { join } from "path";
import { allSafeFallbacks, SAFE_FALLBACK, safeFallbackFor } from "../lib/safe-fallback";
import { containsInternalState } from "../lib/reply-guard";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};

// One per failure class, not one per language.
const SAMPLES: [string, string[], string | null, string][] = [
  ["English (Latin baseline)", ["I'm looking into dental implants for my upper jaw"], "English", "en"],
  ["Arabic (right-to-left)", ["مرحبا، أفكر في زراعة الأسنان وأريد أن أعرف التكلفة"], "English", "ar"],
  ["Russian (Cyrillic)", ["Здравствуйте, меня интересует имплантация зубов"], "English", "ru"],
  ["Chinese (no spaces between words)", ["您好，我想了解一下种植牙的价格和流程"], "English", "zh"],
  ["Japanese (kana, no spaces)", ["こんにちは、インプラントについて知りたいのですが"], "English", "ja"],
  ["Turkish (dotted/dotless i)", ["Merhaba, implant tedavisi hakkında bilgi almak istiyorum"], "Turkish", "tr"],
  ["Spanish (inverted punctuation)", ["Hola, ¿cuánto cuesta un implante dental completo?"], "Spanish", "es"],
];

const EXPECTED: Record<string, RegExp> = {
  en: /could you say that once more/i,
  ar: /[؀-ۿ]/,
  ru: /[Ѐ-ӿ]/,
  zh: /[一-鿿]/,
  ja: /[぀-ヿ]/,
  tr: /söyleyebilir misiniz/i,
  es: /podrías repetirlo/i,
};

console.log("--- the visitor is answered in their own language ---");
SAMPLES.forEach(([label, messages, chatLanguage, code]) => {
  const got = safeFallbackFor(messages, chatLanguage);
  check(`${label} → ${code}`, EXPECTED[code].test(got), got);
});

console.log("\n--- the visitor's own writing outranks the tenant's setting ---");
// The whole point: a clinic configured for Arabic still answers an
// English visitor in English, and vice versa.
check(
  "an Arabic visitor at an English-configured clinic gets Arabic",
  /[؀-ۿ]/.test(safeFallbackFor(["مرحبا، أفكر في زراعة الأسنان وأريد أن أعرف التكلفة"], "English"))
);
check(
  "a Russian visitor at an Arabic-configured clinic gets Russian",
  /[Ѐ-ӿ]/.test(safeFallbackFor(["Здравствуйте, меня интересует имплантация"], "Arabic"))
);

console.log("\n--- it never guesses when it cannot tell ---");
check("no messages at all falls back to English", safeFallbackFor([], null) === SAFE_FALLBACK);
check(
  "a bare phone number decides nothing",
  safeFallbackFor(["+90 532 111 2233"], null) === SAFE_FALLBACK,
  "digits are not evidence of a language"
);
check(
  "too short to judge decides nothing",
  safeFallbackFor(["ok"], null) === SAFE_FALLBACK
);
check(
  "an unrecognised setting falls back rather than throwing",
  safeFallbackFor(["hello there, I want implants"], "Klingon") === SAFE_FALLBACK
);
check(
  "a Latin-script visitor at a Turkish clinic gets Turkish",
  /söyleyebilir/i.test(safeFallbackFor(["merhaba nasilsiniz implant istiyorum"], "Türkçe")),
  "the native spelling of the setting must work too"
);

console.log("\n--- every fallback is safe to send at any moment ---");
allSafeFallbacks().forEach((text) => {
  check(`clean: ${text.slice(0, 28)}…`, !containsInternalState(text) && text.length > 15);
});

console.log("\n--- no English-only fallback is left wired into the route ---");
const routeSrc = readFileSync(join(process.cwd(), "app/api/chat/route.ts"), "utf8");
check(
  "the route chooses per visitor",
  /safeFallbackFor\(/.test(routeSrc) && !/SAFE_FALLBACK/.test(routeSrc),
  "a single English constant is what an Arabic visitor received twice in a row"
);

console.log("\n--- the chat language breaks ties between Latin languages, never overrides the script ---");
{
  // The live drill of 2026-11-20: test-clinic's chat language is Arabic,
  // and an English visitor got the Arabic apology.
  const english = safeFallbackFor(["hi, I'm looking into full dental implants"], "Arabic");
  check("an English visitor on an Arabic-language tenant gets English", english === safeFallbackFor(["hi"], "en") && english !== safeFallbackFor(["مرحبا، أفكر في زراعة الأسنان"], "en"), english);
  check("the same with the setting stored as a code", safeFallbackFor(["hello, can you tell me about the process?"], "ar") === safeFallbackFor(["hello"], "en"));
  check("nor does a Russian or Chinese setting override a Latin visitor", safeFallbackFor(["hello, can you tell me more please?"], "ru") === english && safeFallbackFor(["hello, can you tell me more please?"], "zh") === english);
  check("the setting still breaks a tie between Latin languages (Turkish)", safeFallbackFor(["merhaba, implant fiyatları nedir acaba?"], "tr") === safeFallbackFor(["merhaba"], "Turkish") && safeFallbackFor(["merhaba, implant fiyatları nedir acaba?"], "tr") !== english);
  check("and Spanish", safeFallbackFor(["hola, quisiera información por favor"], "es") !== english);
  check("an Arabic visitor still gets Arabic whatever the setting", safeFallbackFor(["مرحبا، أفكر في زراعة الأسنان"], "en") === safeFallbackFor(["مرحبا، أفكر في زراعة الأسنان"], "ar") && safeFallbackFor(["مرحبا، أفكر في زراعة الأسنان"], "en") !== english);
}

console.log(bad ? `\n${bad} FAILING` : "\nall safe-fallback tests passed");
process.exit(bad ? 1 : 0);
