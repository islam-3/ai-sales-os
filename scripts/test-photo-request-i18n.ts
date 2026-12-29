// The owner's photo requests in the visitor's language. Free: the model is a stub.
// Regression: production smoke 2026-12-29, an English photo request inside a Chinese reply.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureLeadStep } from "../lib/lead-steps";
import { askIn, parsePhotoRequests, pickPhotoAsk, type PhotoRequests } from "../lib/photo-request";
import { TARGET_LANGUAGES, parseTranslations, photoTranslationMissing, textsToTranslate, translationPrompt, withTranslations, type Translate } from "../lib/photo-request-i18n";
import { parseTenantSettings } from "../lib/tenant-settings";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

const EN = "photos of your teeth, or a recent dental X-ray if you have one";
const T: Record<string, string> = { en: EN, ar: "صور لأسنانك، أو أشعة سينية حديثة للأسنان إن وجدت", ru: "фотографии ваших зубов или недавний рентген, если он у вас есть", tr: "dişlerinizin fotoğrafları veya varsa yakın tarihli bir diş röntgeni", es: "fotos de tus dientes o una radiografía dental reciente, si tienes una", zh: "牙齿照片，或近期的牙科X光片（如有）", ja: "歯の写真、または最近の歯科X線写真（お持ちの場合）" };
const stub: (calls: string[][]) => Translate = (calls) => async (texts) => { calls.push(texts); return { translations: texts.map(() => ({ ...T })), tokens: { inputTokens: 300, outputTokens: 400 } }; };

(async () => {
  console.log("storage");
  const cfg: PhotoRequests = { rows: [{ service: "Dental", ask: EN, ask_t: { from: EN, text: T } }, { service: "Other", ask: "a scan" }], default_ask: "a document", default_ask_t: { from: "a document", text: { zh: "文件" } } };
  const parsed = parsePhotoRequests(cfg)!;
  check("translations survive the parser, row and default", parsed.rows[0].ask_t?.text.zh === T.zh && parsed.default_ask_t?.text.zh === "文件");
  check("they survive the tenant settings parser", parseTenantSettings({ photo_requests: cfg }).photo_requests?.rows[0].ask_t?.text.ar === T.ar);
  const edited = parsePhotoRequests({ rows: [{ service: "Dental", ask: EN + " and more", ask_t: { from: EN, text: T } }] })!;
  check("translations of text the owner has since edited are dropped, never shown stale", edited.rows[0].ask_t === undefined);
  check("junk translations are dropped", parsePhotoRequests({ rows: [{ service: "S", ask: "a", ask_t: { from: "a", text: { zh: 5, "x-y": "z", fr: "  " } } }] })!.rows[0].ask_t === undefined);
  check("askIn gives the stored text only for matching source text", askIn(EN, parsed.rows[0].ask_t, "zh") === T.zh && askIn("other", parsed.rows[0].ask_t, "zh") === undefined && askIn(EN, undefined, "zh") === undefined);
  check("pickPhotoAsk returns the translations of the picked row", pickPhotoAsk(parsed, ["I need dental work"], []).translations?.text.tr === T.tr && pickPhotoAsk(parsed, ["hello"], []).translations?.text.zh === "文件");

  console.log("translating on save");
  {
    const calls: string[][] = [];
    const fresh = await withTranslations({ rows: [{ service: "Dental", ask: EN }, { service: "Other", ask: "a scan" }], default_ask: "a document" }, stub(calls));
    check("one call for all rows and the default", calls.length === 1 && calls[0].length === 3 && fresh.ok && fresh.called, JSON.stringify(calls));
    check("every language the fixed sentences exist in is stored", TARGET_LANGUAGES.length === 7 && fresh.config!.rows.every((r) => TARGET_LANGUAGES.every((l) => r.ask_t?.text[l])) && TARGET_LANGUAGES.every((l) => fresh.config!.default_ask_t?.text[l]));
    const again: string[][] = [];
    const second = await withTranslations(fresh.config, stub(again));
    check("saving again with nothing changed makes no call", again.length === 0 && !second.called);
    const oneEdit: string[][] = [];
    const third = await withTranslations({ ...fresh.config!, rows: [{ ...fresh.config!.rows[0], ask: EN + ", front view" }, fresh.config!.rows[1]] }, stub(oneEdit));
    check("editing one row translates only that row", oneEdit.length === 1 && oneEdit[0].length === 1 && third.config!.rows[1].ask_t?.from === "a scan");
    const partial: string[][] = [];
    await withTranslations({ rows: [{ service: "S", ask: "a", ask_t: { from: "a", text: { zh: "甲" } } }] }, stub(partial));
    check("a row missing languages is completed", partial.length === 1);
    check("no config, nothing to do", (await withTranslations(undefined, stub([]))).called === false && textsToTranslate({ rows: [] }).length === 0);
    const failing = await withTranslations({ rows: [{ service: "S", ask: "a" }] }, async () => { throw new Error("down"); });
    check("a failing call keeps the settings as they were and says so", !failing.ok && failing.called && failing.config!.rows[0].ask_t === undefined);
    const garbled = await withTranslations({ rows: [{ service: "S", ask: "a" }] }, async () => ({ translations: null, tokens: null }));
    check("an unreadable answer is the same", !garbled.ok);
    check("the answer must have one item per text", parseTranslations("[{}]", 2) === null && parseTranslations("nope", 1) === null && parseTranslations('```json\n[{"zh":"文件。"}]\n```', 1)?.[0].zh === "文件");
    check("the prompt is industry-neutral and names every language", TARGET_LANGUAGES.every((l) => translationPrompt().includes(`${l} (`)) && !/dental|clinic|patient|tooth|teeth/i.test(translationPrompt()));
  }

  console.log("the reply: no English request text in Chinese, Arabic or Turkish");
  {
    const row = parsePhotoRequests({ rows: [{ service: "Dental", ask: EN, ask_t: { from: EN, text: T } }] })!.rows[0];
    const englishWords = EN.match(/[A-Za-z]{4,}/g)!;
    const step = { item: "photo", disengaging: false } as never;
    const cases: [string, string, string][] = [["zh", "您好，我想了解种植牙。", "好的，我们明白了。"], ["ar", "مرحبا، أريد معلومات عن زراعة الأسنان", "حسناً، فهمت."], ["tr", "Merhaba, diş implantı hakkında bilgi almak istiyorum", "Tamam, anladım."]];
    for (const [lang, visitor, reply] of cases) {
      const out = ensureLeadStep(reply, step, { visitorMessages: [visitor], photoAsk: row.ask, photoAskT: row.ask_t });
      const sentence = out.reply;
      check(`${lang}: the request is the stored translation`, sentence.includes(T[lang]) && out.outcome === "appended", sentence);
      check(`${lang}: no English request text in the reply`, englishWords.every((w) => !sentence.includes(w)) && !/X-ray/i.test(sentence), sentence);
      const without = ensureLeadStep(reply, step, { visitorMessages: [visitor], photoAsk: row.ask });
      check(`${lang}: with no stored translation it falls back to the owner's words, and that is recorded`, without.reply.includes(EN) && photoTranslationMissing(without.reply, { source: "row", ask: EN, translations: undefined, visitorMessages: [visitor] }), without.reply);
      check(`${lang}: nothing recorded when the translation was used`, !photoTranslationMissing(out.reply, { source: "row", ask: EN, translations: row.ask_t, visitorMessages: [visitor] }));
    }
    const en = ensureLeadStep("Sure, noted.", step, { visitorMessages: ["Hello, I would like some information"], photoAsk: EN, photoAskT: row.ask_t });
    check("English visitors get the owner's own text, nothing recorded", en.reply.includes(EN) && !photoTranslationMissing(en.reply, { source: "row", ask: EN, translations: row.ask_t, visitorMessages: ["Hello, I would like some information"] }));
    check("the neutral default is never recorded as missing", !photoTranslationMissing("好的。为了给您更准确的答复，方便的话可以在这里发送与您情况相关的照片或文件吗？", { source: "neutral", ask: "a photo", visitorMessages: ["你好"] }));
  }

  console.log("wiring");
  {
    const actions = read("app/dashboard/business/actions.ts");
    check("the Business save translates once, on luna, and meters it", /withTranslations\(merged\.photo_requests, openAITranslate\(openai\)\)/.test(actions) && /callType: "photo_request_translation"/.test(actions) && /TRANSLATION_MODEL = "gpt-6-luna"/.test(read("lib/photo-request-i18n.ts")));
    const route = read("app/api/chat/route.ts");
    check("the route passes the translations to every place the photo sentence is built", (route.match(/photoAskT,/g) ?? []).length >= 3 && /photoAskTranslation: "missing"/.test(route));
    check("no model call at reply time for this", !/openAITranslate|withTranslations/.test(route));
    check("the cost per save is stated in the README", /photo request[\s\S]{0,400}per save/i.test(read("README.md")));
  }

  console.log(failed ? `\n${failed} FAILING` : "\nall ok");
  process.exitCode = failed ? 1 : 0;
})();
