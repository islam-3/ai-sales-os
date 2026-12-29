// A price question after the number is in: the reply says the quote will be
// sent to the number they gave, then gives a next step.
//
// Decided in code, like the other fixed steps. The state block already told
// the model to say the team will follow up (lib/price-next-step.ts); on
// 2026-12-27 (Sam) the reply to "Price", with the number in, said only "our
// team will confirm it" and asked a health question. After the reply is
// written, this checks for the statement (any language) and adds our own
// sentence when it is not there. Nothing here names a trade.

import { photoAskedIn, photoSentence } from "./lead-steps";
import type { AskTranslations } from "./photo-request";
import type { PriceStep } from "./price-next-step";
import { fallbackLanguage, type FallbackLanguage } from "./safe-fallback";

/** "We will send the quote to the number you gave." */
export const QUOTE_SENT_SENTENCES: Record<FallbackLanguage, string> = {
  en: "We will send the quote to the number you gave.",
  ar: "سنرسل لك عرض السعر على الرقم الذي قدّمته.",
  ru: "Мы отправим вам предложение с ценой на указанный вами номер.",
  tr: "Teklifi verdiğiniz numaraya göndereceğiz.",
  es: "Te enviaremos el presupuesto al número que nos diste.",
  zh: "我们会把报价发送到您提供的号码。",
  ja: "お見積りは、いただいた番号にお送りします。",
};

/** The next step once the quote is promised and nothing else is needed. */
export const QUOTE_NEXT_QUESTIONS: Record<FallbackLanguage, string> = {
  en: "Is there anything else you would like to know in the meantime?",
  ar: "هل هناك أي شيء آخر تود معرفته في هذه الأثناء؟",
  ru: "Есть ли что-то ещё, что вы хотели бы узнать пока?",
  tr: "Bu arada öğrenmek istediğiniz başka bir şey var mı?",
  es: "¿Hay algo más que quieras saber mientras tanto?",
  zh: "在此期间，您还有什么想了解的吗？",
  ja: "それまでに、他にお知りになりたいことはありますか？",
};

const QUESTION = /[?？؟]/;

/** The reply says the quote (price, offer) will be sent or given to their number. Seven languages. */
export const QUOTE_TO_NUMBER = new RegExp(
  [
    // English
    "\\b(send|share|give|provide|text|message|get back to you with|follow up with|come back to you with)\\b[^.!?\\n]{0,60}\\b(quote|quotation|price|pricing|offer|estimate|proposal)\\b[^.!?\\n]{0,60}\\b(number|whatsapp|you (gave|shared|provided|left)|contact)\\b",
    "\\b(quote|quotation|price|pricing|offer|estimate|proposal)\\b[^.!?\\n]{0,50}\\b(sent|shared|follow|come|be (given|provided))\\b[^.!?\\n]{0,50}\\b(number|whatsapp|you (gave|shared|provided|left))\\b",
    // Arabic
    "(سنرسل|سيرسل|سيصلك|سيصل|سيتم إرسال|سيتم مشاركة|سنوافيك|سنزودك|سنشارك|سنتواصل)[^.!؟?\\n]{0,60}(عرض|سعر|الأسعار|تسعير)[^.!؟?\\n]{0,60}(الرقم|واتساب|رقمك)|(عرض السعر|السعر)[^.!؟?\\n]{0,50}(سيصلك|سنرسل|سيرسل|سيتم إرسال)[^.!؟?\\n]{0,50}(الرقم|واتساب|رقمك)",
    // Russian
    "(отправим|пришлём|пришлем|направим|вышлем|отправит)[^.!?\\n]{0,60}(предложение|цен|стоимост|расчёт|расчет|смет)[^.!?\\n]{0,60}(номер|whatsapp|ватсап)|(предложение|цен\\w+|стоимост\\w+|расчёт|расчет)[^.!?\\n]{0,50}(отправ|присл|направ)[^.!?\\n]{0,50}(номер|whatsapp|ватсап)",
    // Turkish
    "(teklif|fiyat)[^.!?\\n]{0,60}(numara|whatsapp)[^.!?\\n]{0,40}(gönder|ilet|paylaş)|(numara|whatsapp)[^.!?\\n]{0,40}(teklif|fiyat)[^.!?\\n]{0,40}(gönder|ilet|paylaş)",
    // Spanish
    "(enviar|enviaremos|mandaremos|compartiremos|te (enviará|mandará))[^.!?\\n]{0,60}(presupuesto|cotización|cotizacion|precio|oferta)[^.!?\\n]{0,60}(número|numero|whatsapp)|(presupuesto|cotización|cotizacion|precio)[^.!?\\n]{0,50}(enviar|enviará|mandar)[^.!?\\n]{0,50}(número|numero|whatsapp)",
    // Chinese
    "(报价|价格|方案)[^。！？!?\\n]{0,30}(发送|发到|发给|发至|寄|发)[^。！？!?\\n]{0,30}(号码|手机|whatsapp|WhatsApp)|(发送|发到|发给|发至)[^。！？!?\\n]{0,30}(号码|手机|whatsapp|WhatsApp)[^。！？!?\\n]{0,20}(报价|价格)|(号码|WhatsApp)[^。！？!?\\n]{0,30}(报价|价格)",
    // Japanese
    "(お見積り|見積り|見積もり|料金|価格)[^。！？!?\\n]{0,40}(番号|WhatsApp|ワッツアップ)[^。！？!?\\n]{0,30}(送|お送り|ご連絡|お知らせ)|(番号|WhatsApp)[^。！？!?\\n]{0,30}(お見積り|見積り|見積もり|料金)",
  ].join("|"),
  "iu"
);

export type QuoteSentOutcome = "not_needed" | "stated" | "appended" | "skipped_no_language";

/**
 * The reply, with the quote promise added when the step needs it and the
 * model left it out. Only for a price question with the number in
 * (`quote_follows`, `case_only`).
 *
 *   quote_follows -> "We will send the quote to the number you gave." and,
 *                    for a visitor who is not impatient and a reply that
 *                    asks nothing, one light question as the next step.
 *   case_only     -> the same sentence, and the photo ask when the reply
 *                    asks for no photo: that is the next step.
 *
 * Our sentence goes BEFORE the reply's last question when it ends on one,
 * so the question stays last and the visitor still has one thing to answer.
 */
export function ensureQuoteSent(
  reply: string,
  step: PriceStep,
  context: { impatient: boolean; visitorMessages: string[]; chatLanguage?: string | null; photoAsk?: string; photoAskT?: AskTranslations }
): { reply: string; outcome: QuoteSentOutcome } {
  if (step.kind !== "quote_follows" && step.kind !== "case_only") return { reply, outcome: "not_needed" };
  const language = fallbackLanguage(context.visitorMessages, context.chatLanguage);
  if (!language) return { reply, outcome: "skipped_no_language" };

  const stated = QUOTE_TO_NUMBER.test(reply);
  let out = reply.trimEnd();
  if (!stated) {
    const sentence = QUOTE_SENT_SENTENCES[language];
    const last = out.match(/[^.!?。！？؟\n]*[?？؟][^\n]*$/);
    out = last && last.index !== undefined && last[0].trim() ? `${out.slice(0, last.index).trimEnd()} ${sentence}\n\n${last[0].trim()}` : `${out}\n\n${sentence}`;
  }
  // The next step.
  if (step.kind === "case_only") {
    if (!photoAskedIn(out) && !context.impatient) out = `${out}\n\n${photoSentence(language, context.photoAsk, context.photoAskT)}`;
  } else if (!QUESTION.test(out) && !context.impatient) {
    out = `${out}\n\n${QUOTE_NEXT_QUESTIONS[language]}`;
  }
  return { reply: out.trim(), outcome: stated && out === reply.trimEnd() ? "stated" : "appended" };
}
