// The contact comes before the photo; the photo is asked for as a photo;
// the WhatsApp line comes only after the photo was put off. Fixture: Soma,
// prof-clinic, 2026-12-20 10:17 (read from the conversations table), and
// the replays of docs/passive-visitor-*.md.
//
//   npx tsx scripts/test-photo-order.ts
//
// FREE. Pure functions, stored receipts and source files; no model, no database.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ensureLeadStep, ensureWhatsapp, LEAD_STEP_SENTENCES, photoAskedIn, photoDeferred, WHATSAPP_SENTENCES, type LeadItem } from "../lib/lead-steps";
import { contactOpen, photoAskSentences, photoHoldLines, shapePhotoAsk, visitorOfferedPhoto } from "../lib/photo-order";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};
type T = { role: string; content: string };
const A = (content: string): T => ({ role: "assistant", content });
const V = (content: string): T => ({ role: "user", content });
const ALL: LeadItem[] = ["name", "understand", "timing", "contact", "photo"];
const shape = (reply: string, history: T[], over: Partial<{ photoRequired: boolean; known: boolean }> = {}) =>
  shapePhotoAsk(reply, {
    contactOpen: contactOpen(history, { contact: over.known ?? false }, ALL),
    offered: visitorOfferedPhoto(history),
    photoRequired: over.photoRequired ?? true,
    visitorMessages: history.filter((t) => t.role === "user").map((t) => t.content),
    chatLanguage: "en",
  });

const SOMA: T[] = [
 {
  "role": "assistant",
  "content": "Welcome to Prof Clinic in Istanbul. We specialize in dental care, hair transplant, aesthetics, and bariatric treatment, bringing 15 years of specialized expertise to patients from around the world. How can we help you today?"
 },
 {
  "role": "user",
  "content": "Dental treatment"
 },
 {
  "role": "assistant",
  "content": "We offer dental treatments ranging from teeth whitening to crowns and implants. What would you like to improve about your smile?"
 },
 {
  "role": "user",
  "content": "Restore my teeth"
 },
 {
  "role": "assistant",
  "content": "We can explore options to restore your teeth, depending on their condition. Are any of your teeth missing?"
 },
 {
  "role": "user",
  "content": "Yes"
 },
 {
  "role": "assistant",
  "content": "We understand you’re looking to restore missing teeth.\n\nMay we have your name?"
 },
 {
  "role": "user",
  "content": "Soma"
 },
 {
  "role": "assistant",
  "content": "Thank you, Soma. We know missing teeth can affect everyday life in different ways.\n\nWhat's the main thing you're hoping to achieve, and how is the current situation affecting you?"
 },
 {
  "role": "user",
  "content": "I want ro get my teeth back"
 },
 {
  "role": "assistant",
  "content": "We hear you—you want your teeth back. We can explain how dental implants work if you’d like.\n\nWould you like me to explain how the process works?"
 },
 {
  "role": "user",
  "content": "Yes"
 },
 {
  "role": "assistant",
  "content": "We usually plan implants over two visits: the first is about five days, followed by four months of healing, and the second is about seven days for the crowns. We’d need to see your X-ray before we can say whether implants are suitable for you. Roughly when would you like to come to Istanbul?"
 },
 {
  "role": "user",
  "content": "Within 3 months"
 },
 {
  "role": "assistant",
  "content": "Thank you, Soma. Since you’re hoping to come within three months, could you share a recent dental X-ray so we can better understand your situation?\n\nYou can send the photo to us on WhatsApp: (+90) 542 150 2222"
 }
];

// ── Soma ────────────────────────────────────────────────────────────
console.log("Soma");
const before14 = SOMA.slice(0, 14);
const reply14 = SOMA[14].content;
check("fixture: reply 14 asked for a recent dental X-ray and carried the WhatsApp line", /dental X-ray/.test(reply14) && /WhatsApp: \(\+90\) 542 150 2222/.test(reply14));
check("the contact is open at that point", contactOpen(before14, { contact: false }, ALL));
const s14 = shape(reply14.replace(/\n+You can send the photo[^\n]*/, ""), before14);
check("the X-ray ask is dropped and the contact step takes its place", s14.needContact && !/X-ray/.test(s14.reply) && s14.dropped.length === 1, s14.reply);
const step = ensureLeadStep(s14.reply, { item: "contact", disengaging: false }, { visitorMessages: before14.filter((t) => t.role === "user").map((t) => t.content), chatLanguage: "en" });
check("the reply then asks for the number, with the country code", step.reply.endsWith(LEAD_STEP_SENTENCES.en.contact) && /Thank you, Soma/.test(step.reply), step.reply);
check("reply 12 named the X-ray in a caveat, not as an ask: untouched", photoAskSentences(SOMA[12].content).length === 0 && shape(SOMA[12].content, SOMA.slice(0, 12)).reply === SOMA[12].content);
check("a caveat with a straight apostrophe is not an ask either, and survives while the number is open", photoAskSentences("We'd need to see your X-ray before we can say what's suitable. Roughly when would you like to come?").length === 0 && shape("We'd need to see your X-ray before we can say what's suitable. Roughly when would you like to come?", before14).dropped.length === 0);
check("the WhatsApp line is not due after that turn (the photo was not what was put off)", !photoDeferred(before14));

// ── The WhatsApp line comes after the photo is put off ──────────────
console.log("WhatsApp line");
const askedPhoto = (q: string) => [V("hi"), A("Hello!"), V("implants"), A(q)];
for (const [lang, q, no] of [
  ["en", "Thanks. Could you share a photo of your teeth?", "I don't have it now"],
  ["en", "Thanks. Could you share a photo of your teeth?", "no"],
  ["en", "Thanks. Could you share a photo of your teeth?", "later"],
  ["ar", "شكراً. هل يمكنك مشاركة صورة لأسنانك؟", "ليس لدي الآن"],
  ["tr", "Teşekkürler. Dişlerinizin bir fotoğrafını paylaşabilir misiniz?", "şu an yok"],
  ["ru", "Спасибо. Можете поделиться фотографией зубов?", "позже"],
  ["es", "Gracias. ¿Podrías compartir una foto de tus dientes?", "ahora no"],
  ["zh", "谢谢。您能分享一张牙齿的照片吗？", "现在没有"],
  ["ja", "ありがとうございます。歯の写真を共有していただけますか？", "後で"],
] as const) check(`${lang}: photo asked, "${no}": deferred`, photoDeferred([...askedPhoto(q), V(no)]));
check("the photo named in a caveat, timing asked last, answered: not deferred", !photoDeferred([...askedPhoto("We'd need to see your X-ray before we can say what's suitable. Roughly when would you like to come?"), V("Within 3 months")]));
const ENGAGED9 = "Thank you. A photo would help us give you a more accurate answer about your case. Could you share one of your teeth and gums?";
check("engaged reply 9: a photo named in one sentence, a share request ending the reply, is an ask", photoAskedIn(ENGAGED9));
check("engaged reply 9 then \"I'll send it on WhatsApp later\": deferred", photoDeferred([...askedPhoto(ENGAGED9), V("I'll send it on WhatsApp later")]));
check("a caveat, then a share request about something else: no ask", !photoAskedIn("We'd need to see your case first. Could you share your budget?"));
check("a photo statement with a closing question that is not a request: no ask", !photoAskedIn("A photo helps us a lot. Roughly when would you like to come?"));
check("a photo named, the reply ends on a statement: no ask", !photoAskedIn("A photo would help us. You can share one here."));
check("the first photo ask itself: not deferred (no answer yet)", !photoDeferred(askedPhoto("Could you share a photo?")));
check("a photo that arrived: not deferred", !photoDeferred([...askedPhoto("Could you share a photo?"), V("[Photo attached: a/1-b.jpg]")]));
for (const [lang, s] of Object.entries(WHATSAPP_SENTENCES)) void lang, void s;

// ── Contact before photo ────────────────────────────────────────────
console.log("Contact before photo");
const open: T[] = [V("hi"), A("Hello!"), V("implants"), A("When would you like to come?"), V("March")];
const ASKS_EARLY: [string, string, RegExp][] = [
  ["en photo", "Thanks, Sam. Could you share a photo of your teeth so we can understand your case?", /photo/],
  ["en X-ray", "Thanks, Sam. Could you share a recent dental X-ray?", /X-ray/],
  ["en request", "Thanks, Sam. Please send us a photo of your teeth.", /photo/],
  ["ar photo", "شكراً يا سام. هل يمكنك مشاركة صورة لأسنانك؟", /صورة/],
  ["ar X-ray", "شكراً يا سام. هل يمكنك مشاركة أشعة حديثة؟", /أشعة/],
  ["tr photo", "Teşekkürler Sam. Dişlerinizin bir fotoğrafını paylaşabilir misiniz?", /fotoğraf/],
  ["tr X-ray", "Teşekkürler Sam. Yakın zamanda çekilmiş bir röntgen paylaşabilir misiniz?", /röntgen/],
  ["ru", "Спасибо, Сэм. Можете поделиться фотографией зубов?", /фото/],
  ["es", "Gracias, Sam. ¿Podrías compartir una foto de tus dientes?", /foto/],
  ["zh", "谢谢，山姆。您能分享一张牙齿的照片吗？", /照片/],
  ["ja", "ありがとうございます、サムさん。歯の写真を共有していただけますか？", /写真/],
];
for (const [name, reply, gone] of ASKS_EARLY) {
  const r = shape(reply, open);
  check(`${name}: dropped while the number is open, contact takes over`, r.needContact && !gone.test(r.reply) && r.reply.length > 0, r.reply);
}
const withReason = shape("Thanks. Could you share a photo of your teeth? It would help us understand your case.", open);
check("the reason that followed the ask goes with it", withReason.reply === "Thanks.", withReason.reply);
check("a question that is not a photo ask stays", shape("Thanks. Could you share a photo? How many teeth are missing?", open).reply === "Thanks. How many teeth are missing?");
const given: T[] = [...open, A("What is the best number to reach you on?"), V("+14749572693")];
check("the number given: the photo ask stays", shape("Could you share a photo of your teeth?", given).reply === "Could you share a photo of your teeth?");
check("the number given with a photo marker's digits only: still open", contactOpen([V("hi"), V("[Photo attached: a/1766233000123-x.jpg]")], { contact: false }, ALL));
const twice: T[] = [V("hi"), A("What is the best number to reach you on?"), V("no"), A("Could we have a number to reach you on?"), V("no")];
check("contact asked twice and let go: the photo may be asked", !contactOpen(twice, { contact: false }, ALL) && shape("Could you share a photo?", twice).reply === "Could you share a photo?");
check("the visitor offered a photo themselves: stays", shape("Great, could you share the photo?", [...open, V("I can send a photo")]).reply === "Great, could you share the photo?");
check("the visitor sent a photo: stays", shape("Could you share another photo?", [...open, V("[Photo attached: a/1-b.jpg]")]).reply === "Could you share another photo?");
check("a tenant that takes no contact: stays", shapePhotoAsk("Could you share a photo?", { contactOpen: contactOpen(open, { contact: false }, ["name", "photo"]), offered: false, photoRequired: true, visitorMessages: ["x"] }).reply === "Could you share a photo?");
check("a reply with no photo ask is untouched", shape("We offer implants and whitening.", open).reply === "We offer implants and whitening.");
check("the state block holds the photo back while the number is open", /Do not ask for a photo/.test(photoHoldLines(true, false).join(" ")) && photoHoldLines(false, false).length === 0 && photoHoldLines(true, true).length === 0);

// ── A photo, not a document ─────────────────────────────────────────
console.log("A photo, not a document");
const DOCS: [string, string, string][] = [
  ["en", "Thanks. Could you share a recent dental X-ray so we can understand your situation?", "en"],
  ["en (if you have one)", "Could you share a recent dental X-ray, if you have one? It would help us give you a more accurate answer.", "en"],
  ["ar", "شكراً. هل يمكنك مشاركة أشعة حديثة للأسنان؟", "ar"],
  ["tr", "Teşekkürler. Yakın zamanda çekilmiş bir röntgen paylaşabilir misiniz?", "tr"],
  ["ru", "Спасибо. Можете прислать недавний рентген?", "ru"],
  ["es", "Gracias. ¿Podrías enviar una radiografía reciente?", "es"],
  ["zh", "谢谢。您能分享一张最近的X光片吗？", "zh"],
  ["ja", "ありがとうございます。最近のレントゲンを共有していただけますか？", "ja"],
];
const closed: T[] = [...open, A("What is the best number to reach you on?"), V("+14749572693")];
for (const [name, reply, lang] of DOCS) {
  const r = shapePhotoAsk(reply, { contactOpen: false, offered: false, photoRequired: true, visitorMessages: lang === "en" ? ["implants", "March"] : [reply], chatLanguage: lang });
  const fixed = LEAD_STEP_SENTENCES[lang as keyof typeof LEAD_STEP_SENTENCES].photo;
  check(`${name}: a document-only ask becomes the fixed photo sentence`, r.replaced.length >= 1 && r.reply.includes(fixed), r.reply);
}
check("a photo that also names a document stays", shape("Could you share a photo or a recent X-ray, if you have one?", closed).reply === "Could you share a photo or a recent X-ray, if you have one?");
check("a business that needs no photo: the model's own ask is left alone", shape("Could you send your floor plan scan?", closed, { photoRequired: false }).reply === "Could you send your floor plan scan?");
check("the fixed sentence is the tenant's generic one (a photo, 'if you can'), no dental word", /photo/.test(LEAD_STEP_SENTENCES.en.photo) && /if you can/i.test(LEAD_STEP_SENTENCES.en.photo) && !/dental|tooth|teeth|X-ray/i.test(Object.values(LEAD_STEP_SENTENCES).map((s) => s.photo).join(" ")));
const docAndOther = shape("Thanks. Could you share a recent dental X-ray?\n\nRoughly when would you like to come?", closed);
check("the replacement keeps the rest of the reply", /Roughly when would you like to come\?/.test(docAndOther.reply) && docAndOther.reply.includes(LEAD_STEP_SENTENCES.en.photo), docAndOther.reply);

// ── Over every receipt ──────────────────────────────────────────────
console.log("Receipts");
const dir = join(__dirname, "../docs");
let convs = 0, early = 0, earlyAfter = 0, droppedAsks = 0;
for (const f of readdirSync(dir).filter((x) => /^passive-visitor.*\.md$/.test(x))) {
  let turns: T[] = [];
  let cur: { user: string; reply: string[] } | null = null;
  let started = false;
  const finish = () => {
    if (cur) turns.push(V(cur.user), A(cur.reply.join("\n").replace(/ _\(asks: [^)]*\)_\s*$/, "").trim()));
    cur = null;
    if (!started) return;
    convs++;
    let b = false, a = false;
    for (let i = 1; i < turns.length; i += 2) {
      const hist = turns.slice(0, i);
      if (!photoAskSentences(turns[i].content).length || !contactOpen(hist, { contact: false }, ALL) || visitorOfferedPhoto(hist)) continue;
      b = true;
      const r = shape(turns[i].content, hist);
      droppedAsks += r.dropped.length;
      if (photoAskSentences(r.reply).length) a = true;
    }
    if (b) early++;
    if (a) earlyAfter++;
  };
  for (const l of readFileSync(join(dir, f), "utf8").split("\n")) {
    if (/^### /.test(l)) { finish(); turns = []; started = true; continue; }
    const m = l.match(/^\d+\. \*\*(.*?)\*\*(?: _\(answering[^)]*\)_)?\s*$/);
    if (m) { if (cur) turns.push(V(cur.user), A(cur.reply.join("\n").replace(/ _\(asks: [^)]*\)_\s*$/, "").trim())); cur = { user: m[1], reply: [] }; continue; }
    if (cur && /^ {3}\S|^\s*$/.test(l)) cur.reply.push(l.replace(/^ {3}/, ""));
  }
  finish();
}
console.log(`      ${convs} conversations: asked for a photo before the number: ${early} before the fix, ${earlyAfter} after (${droppedAsks} asks dropped)`);
check("some conversations did ask early (the problem is real in the receipts)", early >= 5, String(early));
check("none does after the fix", earlyAfter === 0, String(earlyAfter));

// ── Route ───────────────────────────────────────────────────────────
console.log("Route");
const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
const state = readFileSync(join(__dirname, "../lib/conversation-state.ts"), "utf8");
check("the check runs after the team check, before the price and lead steps", route.indexOf("shapePhotoAsk(teamChecked.reply") > route.indexOf("withoutTeamMentions(statements.reply") && route.indexOf("shapePhotoAsk(teamChecked.reply") < route.indexOf("ensurePriceStep(shaped"));
check("an early ask removed makes the contact the step (when the turn had none, or the photo)", /photoShaped\?\.needContact && \(leadStep === null \|\| leadStep\.item === "photo"\)/.test(route) && /ensureLeadStep\(priced\.reply, effectiveStep/.test(route));
check("recorded on the turn", /photoAskShaped: \{ dropped: photoShaped\.dropped, replaced: photoShaped\.replaced \}/.test(route));
check("the state block carries the hold", /photoHoldLines\(contactOpen\(/.test(state));

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
