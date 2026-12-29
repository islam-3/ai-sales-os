// Meta Pixel, per tenant.
//
// The owner enters a Pixel ID on the Business page (digits only, optional).
// With one set, the chat page loads the pixel, sends PageView, and sends a
// "Lead" event once per conversation, the moment a contact number is first
// captured, with an event_id that a later server-side Conversions API
// call can reuse so Meta counts the lead once.
//
// With none set, nothing loads: no script, no request, no cookie.
// Server-side Conversions API is out of scope for now (next step).

import type { FallbackLanguage } from "./safe-fallback";

/** A Pixel ID is 15 or 16 digits today; 5 to 20 keeps older and future ids and still rules out typos like "abc". */
const PIXEL_ID = /^\d{5,20}$/;

/** The id, digits only, or undefined. Spaces around it are ignored; anything else makes it invalid. */
export function parseMetaPixelId(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const text = String(value).trim();
  return PIXEL_ID.test(text) ? text : undefined;
}

/** Whether what the owner typed can be saved: empty (clears it) or a valid id. */
export function isAcceptablePixelInput(value: string): boolean {
  const text = value.trim();
  return text === "" || PIXEL_ID.test(text);
}

/** One event id per conversation, stable, so a server-side event for the same lead can carry the same id. */
export function leadEventId(sessionId: string): string {
  return `lead-${sessionId}`;
}

/**
 * Meta's own loader, with the id inlined. The id is digits only (parseMetaPixelId),
 * so it cannot break out of the string.
 */
export function pixelBootstrap(pixelId: string): string {
  const id = parseMetaPixelId(pixelId);
  if (!id) return "";
  return (
    "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?" +
    "n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;" +
    "n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;" +
    "t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window," +
    "document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
    `fbq('init','${id}');fbq('track','PageView');`
  );
}

/** A visitor message that carries a phone-like number: 7 to 15 digits, however it is written. */
export function carriesContactNumber(message: string): boolean {
  const ascii = message.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  for (const run of ascii.match(/\+?[\d][\d\s().-]{5,}\d/g) ?? []) {
    const digits = run.replace(/\D/g, "").length;
    if (digits >= 7 && digits <= 15) return true;
  }
  return false;
}

/** The sentence in the chat's privacy line when a pixel is active. */
export const PIXEL_NOTICE: Record<FallbackLanguage, string> = {
  en: "This page uses the Meta Pixel to measure advertising.",
  ar: "تستخدم هذه الصفحة بكسل ميتا لقياس الإعلانات.",
  ru: "Эта страница использует пиксель Meta для измерения рекламы.",
  tr: "Bu sayfa, reklamları ölçmek için Meta Pixel kullanır.",
  es: "Esta página usa el píxel de Meta para medir la publicidad.",
  zh: "本页面使用 Meta 像素来衡量广告效果。",
  ja: "このページは広告の効果測定のために Meta ピクセルを使用しています。",
};
