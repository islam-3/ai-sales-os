// "Start a new chat": a small action on the chat page, and `?new=1` in the
// URL, that begin a fresh conversation instead of resuming the stored one.
//
// A visitor who comes back within the resume window (lib/resume.ts) lands in
// their old conversation; for someone who wants to start over, or an owner
// testing the page, there was no way out except clearing the browser's site
// data. Nothing here names a trade.

import type { FallbackLanguage } from "./safe-fallback";

export const NEW_CHAT_LABELS: Record<FallbackLanguage, string> = {
  en: "Start a new chat",
  ar: "بدء محادثة جديدة",
  ru: "Начать новый чат",
  tr: "Yeni sohbet başlat",
  es: "Iniciar un nuevo chat",
  zh: "开始新对话",
  ja: "新しいチャットを始める",
};

/** The URL asks for a new chat: `?new=1` (also `new=true`). */
export function wantsNewChat(search: string): boolean {
  const value = new URLSearchParams(search).get("new");
  return value === "1" || value === "true";
}

/** The same address without the `new` parameter, so a refresh resumes the new chat rather than restarting it. */
export function withoutNewParam(pathname: string, search: string, hash = ""): string {
  const params = new URLSearchParams(search);
  params.delete("new");
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ""}${hash}`;
}
