// "A photo is fine." is not added after a photo ask that already names photos. Free, offline.
import { REGRESSION } from "./_regression-conversations";
import { leadStepLines, withoutPhotoFine } from "../lib/lead-steps";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};

// The real replies.
const sam = REGRESSION.sam.find((t) => t.role === "assistant" && /X-ray if you have one\? A photo is fine\./.test(t.content))!;
check("Sam's reply loses 'A photo is fine.' and keeps the ask", !/photo is fine/i.test(withoutPhotoFine(sam.content)) && /Could you share photos of your teeth or gums, or a recent dental X-ray if you have one\?/.test(withoutPhotoFine(sam.content)), withoutPhotoFine(sam.content));
const hmido = REGRESSION.hmido.find((t) => t.role === "assistant" && /A photo is fine and helps/.test(t.content))!;
const h = withoutPhotoFine(hmido.content);
check("Hmido's reply loses 'A photo is fine and helps us see…' and keeps the rest", !/photo is fine/i.test(h) && /lifetime warranty/.test(h) && /X-ray if you have one\?/.test(h), h);

// The seven languages.
const CASES: [string, string, string][] = [
  ["en", "Could you share photos of your teeth? Phone photos are fine.", "Phone photos are fine."],
  ["ar", "هل يمكنك مشاركة صور لأسنانك؟ تكفي صورة واحدة.", "تكفي صورة واحدة."],
  ["ru", "Не могли бы вы прислать фото ваших зубов? Достаточно одного фото.", "Достаточно одного фото."],
  ["tr", "Dişlerinizin fotoğraflarını paylaşabilir misiniz? Bir fotoğraf yeterli.", "Bir fotoğraf yeterli."],
  ["es", "¿Podrías compartir fotos de tus dientes? Una foto basta.", "Una foto basta."],
  ["zh", "您可以分享牙齿的照片吗？一张照片即可。", "一张照片即可。"],
  ["ja", "歯の写真を共有していただけますか？写真で構いません。", "写真で構いません。"],
];
for (const [lang, reply, sentence] of CASES) {
  const out = withoutPhotoFine(reply);
  check(`${lang}: the sentence goes, the ask stays`, !out.includes(sentence) && out.length > 10 && /[?？؟]/.test(out), out);
}
// Kept: no photo ask in the reply, only that sentence, or the sentence inside the ask.
check("no photo ask in the reply: left as it is", withoutPhotoFine("Thanks. A photo is fine whenever you like.") === "Thanks. A photo is fine whenever you like.");
check("a reply that is only that sentence is kept", withoutPhotoFine("A photo is fine.") === "A photo is fine.");
const fixed = "To give you an accurate answer, could you share a photo of the area you are asking about (a photo is fine), if you can?";
check("our own fixed sentence, with its parenthesis, is untouched", withoutPhotoFine(fixed) === fixed);
check("a different statement after the ask stays", withoutPhotoFine("Could you share photos of your teeth? It helps us see your case.") === "Could you share photos of your teeth? It helps us see your case.");

// The state line: the instruction is not given when the owner's words name photos.
const step = { item: "photo", disengaging: false } as const;
const named = leadStepLines(step, "photos of your scalp from the top, front and back").join(" ");
const unnamed = leadStepLines(step, "your height, weight and recent blood tests").join(" ");
check("the owner's words name photos: the line does not say a photo is fine", !/photo is fine/i.test(named), named);
check("the owner's words name no photo: it still does", /photo is fine/i.test(unnamed), unnamed);
check("the neutral default is unchanged", !/photo is fine/i.test(leadStepLines(step).join(" ")));

console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
