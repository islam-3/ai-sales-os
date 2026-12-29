// The contact comes before the photo, and the photo is asked for as a
// photo.
//
// Live tests (prof-clinic "Soma", 2026-12-20 10:17; test-clinic "Nana",
// 2026-12-18; the local run of 2026-12-18, passive reply 6): right after
// the timing the reply asked for "a recent dental X-ray", before the
// number. A visitor with no X-ray at hand leaves, and the lead is lost.
// The turn after an answered ask is a pause with no lead step, so the model
// asks what it likes; the order of LEAD_ITEM_ORDER only governs the steps
// we force. This is the post-reply half of it.
//
//   1. While the contact is still open, a reply must not ask for a photo or
//      a document; the ask goes and the contact step takes its place.
//      Open: the tenant collects a contact, none was given, and it has not
//      been asked twice already (then it is let go, as in nextLeadStep).
//      Not when the visitor sent or offered a photo themselves.
//   2. A photo ask that names only a document (X-ray, scan, report) is
//      replaced with the tenant's fixed photo sentence, which offers a photo
//      and "if you can"; where the business needs photos at all.
//
// Industry-neutral: the fixed sentence is the generic one; what the tenant
// needs comes from its settings (requiredLeadItems), not from this file.
//
// Pure. Tested in scripts/test-photo-order.ts.

import type { AskTranslations } from "./photo-request";
import { ASKS, hasNumber, languageFor, photoSentence, withoutOwnLines, type LeadItem } from "./lead-steps";
import { splitSentences } from "./punctuation";

type Turn = { role: string; content: string };

const QUESTION = new RegExp("[?？؟]");

/** The visitor's photo, picture or image: not a document. */
const PHOTO_WORD = new RegExp(
  "photo|picture|\\bimage|selfie|صورة|صور\\b|صورك|фото|изображени|fotoğraf|\\bfoto|imagen|照片|图片|相片|圖片|写真|画像",
  "iu"
);

/**
 * A request to send or share something: a statement can ask too ("please
 * send us…"). Not "we'd need to see your X-ray": that is the safety caveat,
 * which stays (and was dropped by this check when written with a straight
 * apostrophe).
 */
const REQUEST = new RegExp(
  [
    "(?:could|can|would|may|will) you (?:please )?(?:share|send|upload|provide|attach|show)|please (?:share|send|upload|attach)|(?<!\\b(?:when|if|once|after|before|to|you|we|they|i|until|as|and) )(?:share|send|upload|attach|provide) (?:us |me )?(?:a|an|your|the|one|some)\\b|(?:feel free to|you can|you may) (?:share|send|upload)",
    "يمكنك (?:مشاركة|إرسال|ارسال|رفع)|هل يمكن|يرجى (?:إرسال|مشاركة|ارسال)|أرسل|ارسل|شارك|أرفق",
    "(?:можете|могли бы) (?:ли )?(?:поделиться|отправить|прислать)|поделитесь|пришлите|отправьте|загрузите",
    "paylaşabilir misiniz|gönderebilir misiniz|paylaşır mısınız|gönderir misiniz|paylaşın|gönderin|yükleyin",
    "(?:podrías|puedes|podría|puede|podrían|pueden) (?:compartir|enviar|subir|mandar)|comparte|envía|envíe|manda|mándanos|envíanos",
    "分享|发送|发给|发一张|发张|上传|提供一张|传一张|发来",
    "共有して|送って|お送り|アップロード|見せて",
  ].join("|"),
  "iu"
);

/** "It would help us understand your situation": the reason given for an ask, left hanging when the ask goes. */
const HELPS = new RegExp(
  "\\b(?:help|helps|helpful|assist|assists)\\b|يساعد|سيساعد|ساعد|помо(?:жет|гает)|поможет|yardımcı|ayudar|ayudará|ayuda\\b|有助于|帮助|助け|役立",
  "iu"
);

/** The sentences of a reply that ask for a photo or a document. */
export function photoAskSentences(reply: string): string[] {
  return splitSentences(withoutOwnLines(reply)).filter((s) => ASKS.photo.test(s) && (QUESTION.test(s) || REQUEST.test(s)));
}

/** A photo ask that names only a document: "a recent dental X-ray". */
export function documentOnly(sentence: string): boolean {
  return ASKS.photo.test(sentence) && !PHOTO_WORD.test(sentence);
}

/** The visitor sent a photo, or brought one up themselves. */
export function visitorOfferedPhoto(history: Turn[]): boolean {
  return history.some((t) => t.role === "user" && (t.content.includes("[Photo attached:") || ASKS.photo.test(t.content)));
}

/**
 * The contact is still to be collected: the tenant takes one, none was
 * given, and it was not asked for twice already.
 */
export function contactOpen(history: Turn[], known: { contact: boolean }, required: readonly LeadItem[]): boolean {
  if (!required.includes("contact") || known.contact) return false;
  // A number in a message counts as given, past the photo marker's digits
  // (nextLeadStep reads it the same way).
  if (history.some((t) => t.role === "user" && hasNumber(t.content))) return false;
  return history.filter((t) => t.role === "assistant" && ASKS.contact.test(withoutOwnLines(t.content))).length < 2;
}

export type PhotoShape = {
  reply: string;
  /** Photo or document asks removed, to be recorded. */
  dropped: string[];
  /** Replaced with the fixed photo sentence (a document-only ask). */
  replaced: string[];
  /** An ask went because the contact is still open: the contact step takes its place. */
  needContact: boolean;
};

/** The reply with the photo ask where it may be; see the header. */
export function shapePhotoAsk(
  reply: string,
  ctx: { contactOpen: boolean; offered: boolean; photoRequired: boolean; visitorMessages: string[]; chatLanguage?: string | null; photoAsk?: string; photoAskT?: AskTranslations }
): PhotoShape {
  const none: PhotoShape = { reply, dropped: [], replaced: [], needContact: false };
  const asks = photoAskSentences(reply);
  if (asks.length === 0 || ctx.offered) return none;
  const early = ctx.contactOpen;
  const toReplace = early ? [] : ctx.photoRequired ? asks.filter(documentOnly) : [];
  const toDrop = early ? asks : [];
  if (toDrop.length === 0 && toReplace.length === 0) return none;
  const language = toReplace.length ? languageFor(reply, ctx.visitorMessages, ctx.chatLanguage) : null;
  const fixed = language ? photoSentence(language, ctx.photoAsk, ctx.photoAskT) : null;
  if (toReplace.length && !fixed) return none;

  let placed = false;
  const dropped: string[] = [];
  const replaced: string[] = [];
  const lines = reply.split(/(\n+)/).map((line) => {
    if (/^\n+$/.test(line)) return line;
    const sentences = splitSentences(line);
    return sentences
      .map((sentence, i) => {
        if (toDrop.includes(sentence)) {
          dropped.push(sentence);
          return "";
        }
        // The reason that followed a dropped ask goes with it.
        if (toDrop.includes(sentences[i - 1] ?? "") && !QUESTION.test(sentence) && HELPS.test(sentence) && !ASKS.contact.test(sentence)) {
          dropped.push(sentence);
          return "";
        }
        if (toReplace.includes(sentence)) {
          replaced.push(sentence);
          if (placed) return "";
          placed = true;
          return fixed as string;
        }
        return sentence;
      })
      .filter(Boolean)
      .reduce((joined, s) => (!joined ? s : new RegExp("[。！？]$").test(joined) ? joined + s : `${joined} ${s}`), "");
  });
  const out = lines.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!new RegExp("\\p{L}", "u").test(out)) return none;
  return { reply: out, dropped, replaced, needContact: dropped.length > 0 };
}

/** The state block's line while the contact is open: no photo yet. */
export function photoHoldLines(open: boolean, offered: boolean): string[] {
  if (!open || offered) return [];
  return ["", "Do not ask for a photo or any document yet: the number comes first. If the next question is about a photo, ask for their number instead."];
}
