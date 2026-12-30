// Usage rules and cost protection. Pure: every decision here is a function of its inputs, so the
// rules are tested without a database, a clock or a model.
//
// Every free or unpaid conversation costs the owner real OpenAI money (about 2.2 cents each), so
// "may this tenant use the model now, and are new leads locked" has ONE answer, decideAccess().
// The subscription state it reads comes from the database (trial / active / past_due / canceled);
// when Paddle lands it will set the same columns and nothing here changes.
//
// The rules (also in the website content doc):
//  1. Over the plan, the chat keeps running for up to 20% more conversations than the plan
//     includes. Leads from those conversations are LOCKED.
//  2. Locked leads unlock when the next month starts and count toward that month's conversations;
//     upgrading unlocks them at once. The dashboard shows "N leads waiting".
//  3. Past the 20%, or with no active plan (trial ended, cancelled, unpaid after grace): NO model
//     call. The visitor sees a short contact form in their language; contacts are saved as locked
//     leads.
//  4. past_due: 3 days of grace with the full chat, then rule 3.
//  5. Trial: 7 days or 100 conversations, whichever comes first, then rule 3.
//
// Cost protection beyond the plan, with the values chosen and why:
//  - MAX_VISITOR_MESSAGES: a conversation ends politely after 30 visitor messages. Real
//    conversations (prof-clinic, 22 of them): median 9, 90th percentile 13, longest 17; the
//    scripted passive/engaged personas run 13-21. 30 is about 2x the longest real one.
//  - VISITOR_DAILY_CONVERSATIONS: 5 new conversations per visitor per 24 hours (free/trial
//    tenants). A real person opens one or two; a script or a bored visitor opens dozens.
//  - FREE_DAILY_SPEND_CAP_USD: $5 a day across ALL free/trial usage, about 225 conversations, or
//    two full 100-conversation trials a day. When it is reached, new free conversations get the
//    form until the next UTC day.
//  Test tenants (is_test) are exempt from every rule here, so the smoke test and the scripts run.

import { getSubscriptionState, type TenantSubscriptionRow } from "./subscription";
import { TRIAL_CONVERSATION_LIMIT } from "./plans";
import type { FallbackLanguage } from "./safe-fallback";

export const OVERAGE_PERCENT = 20;
export const PAST_DUE_GRACE_DAYS = 3;
export const MAX_VISITOR_MESSAGES = 30;
export const VISITOR_DAILY_CONVERSATIONS = 5;
export const FREE_DAILY_SPEND_CAP_USD = 5;

/** The most conversations that may be started in a period: the plan plus 20%, in whole numbers. */
export function hardLimit(planLimit: number): number {
  return Math.floor((planLimit * (100 + OVERAGE_PERCENT)) / 100);
}

export type AccessMode =
  /** The full chat, leads visible. */
  | "full"
  /** The full chat, but this conversation's lead is locked (over the plan, inside the 20%). */
  | "locked"
  /** No model call: the contact form. Contacts are saved as locked leads. */
  | "form";

export type Access = {
  mode: AccessMode;
  /** Why, in one phrase, for the log and the tests. */
  reason: string;
};

export type AccessInput = {
  subscription: TenantSubscriptionRow;
  isTest: boolean;
  now: Date;
  /** The visitor's first message of this conversation. */
  isNewConversation: boolean;
  /** This conversation started over the plan, so its lead is locked (read from the lead on later turns). */
  sessionLocked: boolean;
};

/**
 * May this tenant use the model now, and are new leads locked? Count-based limits (the plan, the 20%,
 * the trial's 100) decide only when a conversation STARTS: one already under way is never cut off
 * halfway. Time and status (trial over, cancelled, past due beyond grace) apply to every turn.
 */
export function decideAccess(input: AccessInput): Access {
  if (input.isTest) return { mode: "full", reason: "test tenant" };
  const { subscription: sub, now } = input;
  const state = getSubscriptionState(sub, now);

  if (state.status === "canceled") return { mode: "form", reason: "subscription ended" };

  if (state.status === "trialing") {
    if (state.trialEndsAt && now >= state.trialEndsAt) return { mode: "form", reason: "trial ended: time" };
    if (input.isNewConversation && state.used >= TRIAL_CONVERSATION_LIMIT) return { mode: "form", reason: "trial ended: conversations" };
    return { mode: "full", reason: "trial" };
  }

  if (state.status === "past_due") {
    const due = parse(sub.current_period_end);
    const graceEnds = due ? new Date(due.getTime() + PAST_DUE_GRACE_DAYS * 86_400_000) : null;
    if (!graceEnds || now >= graceEnds) return { mode: "form", reason: "past due: grace over" };
  }

  // active, or past_due inside the grace: the plan decides.
  if (!state.plan) return { mode: "full", reason: "plan not recognised" };
  const limit = state.plan.conversationLimit;
  if (!input.isNewConversation) return input.sessionLocked ? { mode: "locked", reason: "over the plan (conversation already locked)" } : { mode: "full", reason: "within the plan" };
  const number = state.used + 1; // the conversation about to start
  if (number <= limit) return { mode: "full", reason: "within the plan" };
  if (number <= hardLimit(limit)) return { mode: "locked", reason: `over the plan, inside the ${OVERAGE_PERCENT}%` };
  return { mode: "form", reason: `past the ${OVERAGE_PERCENT}% over the plan` };
}

function parse(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ── Caps for free and trial tenants ─────────────────────────────────────

export type FreeTierCap = "visitor_daily" | "daily_spend";

/**
 * The extra caps of the free tier, for a NEW conversation only. Paying tenants are never held by
 * these (only by MAX_VISITOR_MESSAGES). Null: no cap reached.
 */
export function freeTierCap(input: {
  isTest: boolean;
  status: string | null | undefined;
  isNewConversation: boolean;
  visitorConversationsToday: number;
  freeSpendTodayUsd: number;
}): FreeTierCap | null {
  if (input.isTest || !input.isNewConversation) return null;
  if (input.status !== "trialing") return null;
  if (input.visitorConversationsToday >= VISITOR_DAILY_CONVERSATIONS) return "visitor_daily";
  if (input.freeSpendTodayUsd >= FREE_DAILY_SPEND_CAP_USD) return "daily_spend";
  return null;
}

/** The conversation has had as many visitor messages as it may. Test tenants are exempt. */
export function messageCapReached(visitorMessages: number, isTest: boolean): boolean {
  return !isTest && visitorMessages >= MAX_VISITOR_MESSAGES;
}

// ── Locked leads: when they unlock ──────────────────────────────────────

export type LockedLead = { id: string; createdAt: string; kind: "over_plan" | "no_access" };

export type UnlockPlan = {
  unlockIds: string[];
  /** The counter for the new period, when a period just rolled over; null otherwise. */
  newPeriodUsed: number | null;
};

/**
 * Which locked leads unlock now.
 *  - A period just rolled over: all of them, and they count toward the new month.
 *  - The tenant may use the chat again (upgrade, payment): the no-access leads, and as many
 *    over-plan leads as the plan now has room for (oldest first).
 *  - Otherwise none.
 */
export function planUnlocks(input: {
  locked: LockedLead[];
  rolledOver: boolean;
  /** The subscription allows the chat now (not trial-ended, cancelled or unpaid). */
  accessOk: boolean;
  planLimit: number | null;
  /** Conversations counted in the period; includes the over-plan locked ones. */
  used: number;
}): UnlockPlan {
  const none: UnlockPlan = { unlockIds: [], newPeriodUsed: null };
  if (input.locked.length === 0) return none;
  if (input.rolledOver && input.accessOk) return { unlockIds: input.locked.map((l) => l.id), newPeriodUsed: input.locked.length };
  if (!input.accessOk) return none;
  const noAccess = input.locked.filter((l) => l.kind === "no_access");
  const overPlan = input.locked.filter((l) => l.kind === "over_plan").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const room = input.planLimit === null ? overPlan.length : Math.max(0, input.planLimit - (input.used - overPlan.length));
  return { unlockIds: [...noAccess, ...overPlan.slice(0, room)].map((l) => l.id), newPeriodUsed: null };
}

/** The next period after `end`, advanced a whole month at a time until it is in the future (as record_conversation_start does). */
export function rollPeriod(end: Date, now: Date): { start: Date; end: Date } {
  let start = end;
  let next = end;
  while (next.getTime() <= now.getTime()) {
    start = next;
    const d = new Date(next.getTime());
    d.setUTCMonth(d.getUTCMonth() + 1);
    next = d;
  }
  return { start, end: next };
}

// ── The lock flag, stored on the lead (no migration) ────────────────────

export type LockFlag = { kind: "over_plan" | "no_access"; at: string; reason?: string };

export function lockOf(data: Record<string, unknown> | null | undefined): LockFlag | null {
  const v = data?.locked;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const kind = (v as { kind?: unknown }).kind;
  if (kind !== "over_plan" && kind !== "no_access") return null;
  const at = (v as { at?: unknown }).at;
  return { kind, at: typeof at === "string" ? at : "" };
}

export const isLocked = (data: Record<string, unknown> | null | undefined): boolean => lockOf(data) !== null;

// ── What the visitor sees: fixed text, 7 languages, no model call ───────

export type GateTexts = {
  /** Heading of the contact form. */
  form: string;
  name: string;
  phone: string;
  send: string;
  /** After the visitor sent their details. */
  thanks: string;
  /** The conversation reached its message cap and we already hold the contact. */
  capWithContact: string;
  invalidPhone: string;
};

export const GATE_TEXTS: Record<FallbackLanguage, GateTexts> = {
  en: {
    form: "Thanks for reaching out! Leave your name and number and we'll contact you.",
    name: "Your name",
    phone: "Phone number (with country code)",
    send: "Send",
    thanks: "Thank you! We'll contact you soon.",
    capWithContact: "Thanks for chatting with us! We have your details and our team will contact you soon.",
    invalidPhone: "Please enter a phone number with its country code, for example +44 7911 123456.",
  },
  ar: {
    form: "شكراً لتواصلك معنا! اترك اسمك ورقمك وسنتواصل معك.",
    name: "اسمك",
    phone: "رقم الهاتف (مع رمز الدولة)",
    send: "إرسال",
    thanks: "شكراً لك! سنتواصل معك قريباً.",
    capWithContact: "شكراً لمحادثتك معنا! لدينا بياناتك وسيتواصل معك فريقنا قريباً.",
    invalidPhone: "يرجى إدخال رقم هاتف مع رمز الدولة، مثل +44 7911 123456.",
  },
  ru: {
    form: "Спасибо, что написали нам! Оставьте своё имя и номер, и мы свяжемся с вами.",
    name: "Ваше имя",
    phone: "Номер телефона (с кодом страны)",
    send: "Отправить",
    thanks: "Спасибо! Мы скоро свяжемся с вами.",
    capWithContact: "Спасибо за беседу! Ваши данные у нас, и наша команда скоро свяжется с вами.",
    invalidPhone: "Укажите номер телефона с кодом страны, например +44 7911 123456.",
  },
  tr: {
    form: "Bize ulaştığınız için teşekkürler! Adınızı ve numaranızı bırakın, sizinle iletişime geçelim.",
    name: "Adınız",
    phone: "Telefon numarası (ülke koduyla)",
    send: "Gönder",
    thanks: "Teşekkürler! Yakında sizinle iletişime geçeceğiz.",
    capWithContact: "Bizimle sohbet ettiğiniz için teşekkürler! Bilgileriniz bizde, ekibimiz yakında sizinle iletişime geçecek.",
    invalidPhone: "Lütfen ülke koduyla bir telefon numarası girin, örneğin +44 7911 123456.",
  },
  es: {
    form: "¡Gracias por escribirnos! Deja tu nombre y tu número y te contactaremos.",
    name: "Tu nombre",
    phone: "Número de teléfono (con prefijo del país)",
    send: "Enviar",
    thanks: "¡Gracias! Te contactaremos pronto.",
    capWithContact: "¡Gracias por chatear con nosotros! Tenemos tus datos y nuestro equipo te contactará pronto.",
    invalidPhone: "Introduce un número con su prefijo de país, por ejemplo +44 7911 123456.",
  },
  zh: {
    form: "感谢您的来信！请留下您的姓名和电话，我们会联系您。",
    name: "您的姓名",
    phone: "电话号码（含国家区号）",
    send: "发送",
    thanks: "谢谢！我们会尽快联系您。",
    capWithContact: "感谢与我们交流！我们已记下您的信息，团队会尽快联系您。",
    invalidPhone: "请输入带国家区号的电话号码，例如 +44 7911 123456。",
  },
  ja: {
    form: "お問い合わせありがとうございます！お名前とお電話番号を残していただければ、ご連絡いたします。",
    name: "お名前",
    phone: "電話番号（国番号付き）",
    send: "送信",
    thanks: "ありがとうございます！まもなくご連絡いたします。",
    capWithContact: "ご利用ありがとうございました。ご連絡先は確認済みで、担当者からまもなくご連絡いたします。",
    invalidPhone: "国番号付きの電話番号を入力してください（例：+44 7911 123456）。",
  },
};

/**
 * The language of the gate text. The visitor's own words decide when they can (a non-Latin script,
 * or a Latin language the message clearly names); otherwise the browser's language, then the tenant's
 * chat language, then English.
 */
export function gateLanguage(input: {
  /** The language the visitor's own words decide (a script, or a Latin language the words clearly name); null when they do not. */
  fromMessages: FallbackLanguage | null;
  browserLanguages: string[];
  chatLanguage: FallbackLanguage | null;
}): FallbackLanguage {
  if (input.fromMessages) return input.fromMessages;
  const browser = input.browserLanguages
    .map((l) => l.trim().toLowerCase().split(/[-_]/)[0])
    .find((c): c is FallbackLanguage => c in GATE_TEXTS);
  return browser ?? input.chatLanguage ?? "en";
}
