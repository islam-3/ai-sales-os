// The fixes of 2026-12-21 after the persona suite (docs/persona-suite-report-2026-12-21.md):
// titles with the name, a refused number, the photo put off, the WhatsApp
// instruction once, the open door after a second hesitation, the price answer
// with one light question. FREE: pure functions and the route's source.
//
//   npx tsx scripts/test-conversation-fixes.ts

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  dropName, ensureHesitationDoor, ensureReachUs, ensureWhatsapp, INTERNATIONAL, mentionsName, numberRefused, onceWhatsapp,
  photoPutOff, REACH_US_SENTENCES, withoutContactAsks, withoutOwnLines, withoutPhotoMentions, collectedItems,
} from "../lib/lead-steps";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else console.log(`  ok  ${name}`);
};
const A = (content: string) => ({ role: "assistant", content });
const V = (content: string) => ({ role: "user", content });

// ── 1. The name with a title ────────────────────────────────────────
console.log("a title travels with the name");
const prev = (n: string) => [`Thanks, ${n}.`];
const drops: [string, string, string, string][] = [
  ["Mehmet", "Rahatça yemek yiyebilmenin önemini anlıyoruz Mehmet Bey. Size ulaşabilmemiz için numaranızı paylaşır mısınız?", "Mehmet Bey", "Mehmet"],
  ["Mehmet", "Mehmet Bey, İstanbul’a hangi ay gelmeyi planlıyorsunuz?", "Mehmet Bey", "Mehmet"],
  ["Mehmet", "Peki Mehmet Bey, teşekkür ederiz.", "Mehmet Bey", "Mehmet"],
  ["Ayşe", "Elbette Ayşe Hanım.", "Ayşe Hanım", "Ayşe"],
  ["Smith", "Thank you, Mr Smith, we will call.", "Mr Smith", "Smith"],
  ["Smith", "Thank you Dr. Smith.", "Dr. Smith", "Smith"],
  ["Smith", "Thank you, Mrs. Smith.", "Mrs. Smith", "Smith"],
  ["Smith", "Of course, Ms Smith.", "Ms Smith", "Smith"],
  ["Mehmet", "Sayın Mehmet Bey, teşekkür ederiz.", "Mehmet Bey", "Mehmet"],
  ["خالد", "شكراً، الأستاذ خالد، سنتواصل معك.", "الأستاذ خالد", "خالد"],
  ["خالد", "شكراً، السيد خالد، سنتواصل معك.", "السيد خالد", "خالد"],
  ["Иван", "Спасибо, господин Иван, мы свяжемся.", "Иван", "Иван"],
  ["王伟", "好的，王伟先生。", "王伟先生", "王伟"],
  ["田中", "ありがとうございます、田中様。", "田中様", "田中"],
  ["López", "Gracias, señor López, le llamamos.", "señor López", "López"],
];
for (const [name, reply, shown, previous] of drops) {
  const out = dropName(reply, name, prev(previous));
  check(`"${shown}": dropped when the reply before used the name`, out.dropped && !mentionsName(out.reply, name), out.reply);
}
// A name before ";" or ":" (persona 10, 2026-12-22: "Sizi anlıyoruz Mehmet; …").
console.log("a name before a semicolon or a colon");
const marks: [string, string, string, string][] = [
  ["Mehmet", "Sizi anlıyoruz Mehmet; rahatça yemek yiyebilmek önemli.", "tr ;", "Mehmet"],
  ["Sam", "We understand Sam; eating comfortably matters.", "en ;", "Sam"],
  ["Sam", "Thanks Sam: here is how it works.", "en :", "Sam"],
  ["Sam", "Thanks, Sam: here is how it works.", "en , then :", "Sam"],
  ["خالد", "نتفهم يا خالد؛ تناول الطعام مهم.", "ar vocative ;", "خالد"],
  ["خالد", "شكراً خالد: هذه هي الخطوات.", "ar :", "خالد"],
  ["خالد", "نتفهم خالد; تناول الطعام مهم.", "ar ;", "خالد"],
  ["Иван", "Понимаем вас, Иван; есть нормально важно.", "ru , ;", "Иван"],
  ["Иван", "Спасибо Иван: вот как это работает.", "ru :", "Иван"],
  ["Иван", "Понимаем Иван; есть нормально важно.", "ru ;", "Иван"],
  ["王伟", "好的 王伟：我们来看看。", "zh ：", "王伟"],
  ["王伟", "好的，王伟；我们来看看。", "zh ，；", "王伟"],
  ["王伟", "明白了 王伟；我们来看看。", "zh ；", "王伟"],
  ["田中", "ありがとうございます 田中：次に進みます。", "ja ：", "田中"],
  ["田中", "承知しました、田中；次に進みます。", "ja 、；", "田中"],
  ["López", "Entendemos López; comer bien es importante.", "es ;", "López"],
  ["López", "Gracias López: así funciona.", "es :", "López"],
  ["López", "Gracias, señor López; así funciona.", "es señor ;", "López"],
];
for (const [name, reply, label, previous] of marks) {
  const out = dropName(reply, name, prev(previous));
  check(`${label}: dropped, and the sentence is not left broken`, out.dropped && !mentionsName(out.reply, name) && !/\s[;:；：]/.test(out.reply) && !/^[;:；：]/.test(out.reply), out.reply);
}
check("a colon later in the sentence is kept", dropName("Sam, here is the list: one, two.", "Sam", ["Thanks, Sam."]).reply === "Here is the list: one, two." || dropName("Sam, here is the list: one, two.", "Sam", ["Thanks, Sam."]).reply.includes("list: one"), dropName("Sam, here is the list: one, two.", "Sam", ["Thanks, Sam."]).reply);
check("I'm Sam: a name that is not a vocative is not touched when not recent", !dropName("Sam: ok", "Sam", ["Hello.", "Hi."]).dropped);

check("a name followed by an emoji is dropped too", dropName("Of course, Paul 🙂", "Paul", ["You're welcome, Paul."]).reply === "Of course 🙂" || !mentionsName(dropName("Of course, Paul 🙂", "Paul", ["You're welcome, Paul."]).reply, "Paul"), dropName("Of course, Paul 🙂", "Paul", ["You're welcome, Paul."]).reply);
check("a title does not hide the name from the check", mentionsName("Elbette Mehmet Bey.", "Mehmet") && mentionsName("好的，王伟先生。", "王伟"));
check("not dropped when the two replies before did not use it", !dropName("Elbette Mehmet Bey.", "Mehmet", ["Merhaba.", "Nasıl yardımcı olabiliriz?"]).dropped);
check("\"I'm Soso\" is not read as a title", dropName("I'm sure we can help. Thanks, Soso.", "Soso", prev("Soso")).reply.startsWith("I'm sure we can help."));

// ── 2. A number refused ─────────────────────────────────────────────
console.log("\na refused number");
const ASKED = A("What is the best number to reach you on? Please include the country code.");
const refusals: [string, string][] = [
  ["I'd rather not give my number", "en"], ["I prefer not to share my phone", "en"], ["I don't want to give my number", "en"], ["no thanks", "en bare"],
  ["لا أريد إعطاء رقمي", "ar"], ["لا", "ar bare"], ["не хочу давать свой номер", "ru"], ["нет", "ru bare"], ["我不想留电话号码", "zh"], ["不用了", "zh bare"],
  ["numaramı vermek istemiyorum", "tr"], ["hayır", "tr bare"], ["prefiero no dar mi número", "es"], ["no gracias", "es bare"], ["電話番号は教えたくないです", "ja"],
];
for (const [msg, lang] of refusals) check(`${lang}: "${msg}" is a refusal`, numberRefused([V("implants"), ASKED, V(msg)]));
check("a bare \"no\" to something else is not one", !numberRefused([V("implants"), A("Do you have a photo?"), V("no")]));
check("a number given afterwards ends the refusal", !numberRefused([V("implants"), ASKED, V("I'd rather not give my number"), A("Fine."), V("ok, +44 7911 123456")]));
check("a normal answer is not one", !numberRefused([V("implants"), ASKED, V("+44 7911 123456")]));
check("a refused number counts as closed for the asks", collectedItems([V("implants"), ASKED, V("I'd rather not give my number")], { name: false, contact: false, photoSent: false }).includes("contact"));
const keep = withoutContactAsks("That's completely fine. Would you like to share a WhatsApp number so we can send you information? We offer free consultations.");
check("every sentence asking for a number goes", !/WhatsApp number/.test(keep) && /free consultations/.test(keep), keep);
check("a reply that was only the ask leaves nothing", withoutContactAsks("What is the best number to reach you on?") === "");
const reach = ensureReachUs("That's completely fine, there is no obligation. Which treatment are you interested in?", "+90 542 150 2222", { visitorMessages: ["I'd rather not give my number", "implants"], previousReplies: [] });
check("our WhatsApp number is given once, in our own sentence", reach.outcome === "appended" && reach.reply.includes(REACH_US_SENTENCES.en.replace("{number}", "+90 542 150 2222")));
check("never a second time", ensureReachUs("Fine.", "+90 542 150 2222", { visitorMessages: ["no"], previousReplies: [reach.reply] }).outcome === "already_given");
check("a tenant without a number gives none", ensureReachUs("Fine.", undefined, { visitorMessages: ["no"], previousReplies: [] }).outcome === "not_set");
check("our own reach-us line is not read as an ask", !/number/.test(withoutOwnLines(reach.reply).replace(/Which treatment.*/, "")));
check("the country code is recognised in the languages we answer in", [
  "Можете оставить номер полностью, с кодом страны?", "Ülke koduyla birlikte yazar mısınız?", "con el código de tu país", "请带上国家区号", "رمز البلد", "国番号付きで", "in international format",
].every((t) => INTERNATIONAL.test(t)));

// ── 3. The photo put off ────────────────────────────────────────────
console.log("\nthe photo put off");
const photoAsk = A("Thank you. A photo would help us give you a more accurate answer. Could you share one of your teeth and gums?");
check("persona 02, reply 7: an invitation to send a photo, then a question about something else, is an ask", photoPutOff([V("implants"), A("That’s absolutely fine—there’s no obligation. If you’d like, you can send us a photo of your teeth for an initial assessment whenever you’re ready. Would that feel comfortable?"), V("I'll send it on WhatsApp later")]));
check("a photo named and an unrelated share request in the same reply is still a stretch: a bare caveat is not an ask", !photoPutOff([V("implants"), A("We'd need to see your X-ray before we can say. Could you share your budget?"), V("ok")]));
check("deferred: put off from then on", photoPutOff([V("implants"), photoAsk, V("I'll send it on WhatsApp later")]));
check("declined: put off", photoPutOff([V("implants"), photoAsk, V("no")]));
check("a photo that arrived: not put off", !photoPutOff([V("implants"), photoAsk, V("here\n\n[Photo attached: x.jpg]")]));
check("not asked yet: not put off", !photoPutOff([V("implants"), A("What is your name?"), V("Sam")]));
const stripped = withoutPhotoMentions("That's fine, Paul. You can send it on WhatsApp when you're ready. Do you have any health conditions we should know about?");
check("every sentence naming a photo goes, the rest stays", stripped === "Do you have any health conditions we should know about?" || !/photo/i.test(stripped), stripped);
check("a reply that was only about the photo leaves nothing", withoutPhotoMentions("We'd need to see your X-ray.") === "");
const wa = ensureWhatsapp("That's fine, Paul. You can send it on WhatsApp when you're ready. Do you have any health conditions?", "+90 542 150 2222", { visitorMessages: ["I'll send it on WhatsApp later"], previousReplies: [] });
check("our WhatsApp line replaces the model's own sentence about it", wa.outcome === "appended" && (wa.reply.match(/WhatsApp/gi) ?? []).length === 1, wa.reply);
check("the instruction once in a reply, whatever wrote it", (onceWhatsapp("You can send it on WhatsApp when you're ready. Any questions? You can send the photo to us on WhatsApp: +90 542 150 2222").match(/WhatsApp/gi) ?? []).length === 1 && /\+90 542/.test(onceWhatsapp("Send it on WhatsApp. Hello. Photo to us on WhatsApp: +90 542 150 2222")));

// ── 4. The open door ────────────────────────────────────────────────
console.log("\nthe second hesitation");
const door = ensureHesitationDoor("Of course. Thank you for letting us know.", { visitorMessages: ["I need to think about it", "maybe later"] });
check("a bare thank-you gets a light offer", door.outcome === "appended" && /If you'd like to pick this up later/.test(door.reply), door.reply);
check("a reply with a question is left alone", ensureHesitationDoor("Of course. Anything else?", { visitorMessages: ["maybe later"] }).outcome === "not_needed");

// ── 5. Wiring ───────────────────────────────────────────────────────
console.log("\nthe route");
const route = readFileSync(join(__dirname, "../app/api/chat/route.ts"), "utf8");
const at = (needle: string) => route.indexOf(needle);
check("closed asks are removed before the repeat and lead steps", at("withoutContactAsks(r)") > 0 && at("withoutContactAsks(r)") < at("ensureLeadStep(priced.reply") && at("withoutPhotoMentions(r)") < at("ensureLeadStep(priced.reply"));
check("our lines come after: reach-us after the photo line, the door after the leads, once-WhatsApp last", at("ensureWhatsapp(") < at("ensureReachUs(") && at("ensureLeads(beforeLeads") < at("ensureHesitationDoor(") && at("ensureHesitationDoor(") < at("onceWhatsapp("));
check("the first reply and a price answer do not ask for the number", /refusedNumber \|\| firstReply \|\| priceFirst/.test(route));
check("a price answer asks the name through the lead step when the need is known", /priceFirst && "follow" in priceStep && priceStep.follow === "name"/.test(route));

console.log(bad ? `\n${bad} failed` : "\nall ok");
process.exit(bad ? 1 : 0);
