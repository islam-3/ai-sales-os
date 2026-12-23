// The conversation spec (docs/conversation-spec.md) as a checker.
//
// Reads a finished conversation, as served, and lists every rule it broke
// by rule id and reply number. Deterministic: no model, no database. It
// reuses the helpers the route enforces the rules with, so a violation
// here is either a rule the code does not enforce (the model's own free
// turns), or a bug in the code that does.
//
// Rules that need a model to judge are marked "manual" in RULES and are
// not checked here (or only their mechanical half is).
//
// Reply numbers: the stored greeting, any assistant turn before the first
// visitor message, is not counted. Reply 1 answers the first message, as
// in the receipts of docs/passive-visitor-*.md.
//
// Pure. Tested in scripts/test-conversation-rules.ts. The command line is
// scripts/check-conversation.ts.

import {
  ASKS,
  INTERNATIONAL,
  NEXT_STATED,
  NUMBER_CHECK,
  WHATSAPP_SENTENCES,
  WIND_DOWN_MISREAD,
  collectedItems,
  hasNumber,
  isAcknowledgement,
  isBriefAnswer,
  isShortAnswer,
  knownName,
  latinLanguageOf,
  mentionsName,
  numberRefused,
  photoDeferred,
  photoPutOff,
  REACH_US_SENTENCES,
  WHATSAPP_WORD,
  reasked,
  statesNextStep,
  visitorGoal,
  withoutOwnLines,
  type LeadItem,
} from "./lead-steps";
import { hasValidPhone, numberLooksInvalid } from "./phone-number";
import { contactOpen, documentOnly, photoAskSentences, visitorOfferedPhoto } from "./photo-order";
import { pickPhotoAsk, type PhotoRequests } from "./photo-request";
import { splitSentences } from "./punctuation";
import { withoutRepeatedStatements } from "./said-before";
import { MAX_HANDOFF_REPLIES, TEAM_MENTION } from "./team-mentions";
import { detectScript } from "./visitor-language";

export type Turn = { role: string; content: string };

export type RuleKind = "auto" | "partial" | "manual" | "static" | "lead";
export type RuleInfo = { id: string; title: string; kind: RuleKind; enforced: string };

/** The rules, in the order of docs/conversation-spec.md. `enforced` names what holds the rule in code. */
export const RULES: RuleInfo[] = [
  { id: "R1", title: "First reply: short intro plus what they want; no personal questions. Exceptions: a visitor who offers or sends a photo may be answered about it; a price question gets the known price and a light question (what they look for, or the name), never the number", kind: "partial", enforced: "partly in code: nextLeadStep forces no step before the visitor's second message; withoutContactAsks removes a number ask from the first reply and from a price answer; decidePriceStep/ensurePriceStep give the one light question; other personal questions are the prompt's" },
  { id: "R2", title: "Order: name, goal, timing and contact in any sensible order (contact may come before timing); the only hard order is the photo after the contact", kind: "auto", enforced: "in code for the photo: shapePhotoAsk (contactOpen); the rest is the prompt's and nextLeadStep's" },
  { id: "R3", title: "Goal/situation: 1-2 questions, asked once", kind: "auto", enforced: "in code: nextLeadStep done('understand'), withoutReaskedItems" },
  { id: "R4", title: "One ask per reply", kind: "auto", enforced: "partly in code: enforceSingleQuestion (one question mark); two lead items in one question are the prompt's" },
  { id: "R5", title: "Every reply ends on a next step (question or offer) until the closing", kind: "auto", enforced: "in code: ensureLeadStep, ensureLeads (mustLead), ensurePriceStep" },
  { id: "R6", title: "Never re-ask anything given (\"whenever\" is a timing answer)", kind: "auto", enforced: "partly in code: collectedItems + withoutReaskedItems (timing, goal), withoutRepeatedQuestion; name, number and photo re-asks are only recorded (reasked) and said in the state block" },
  { id: "R7", title: "Never repeat information or a caveat unless asked again", kind: "auto", enforced: "in code: withoutRepeatedStatements, saidLines" },
  { id: "R8", title: "Never the name in two replies in a row", kind: "auto", enforced: "in code: dropName" },
  { id: "R9", title: "Contact: full international number; invalid, one double-check; accept if they insist", kind: "auto", enforced: "in code: nextLeadStep (contact, contact_check), ensureLeadStep/checkOnly, hasValidPhone" },
  { id: "R10", title: "Photo after the number", kind: "auto", enforced: "in code: shapePhotoAsk (contactOpen), photoHoldLines, LEAD_ITEM_ORDER" },
  { id: "R11", title: "Photo ask: photos, or an X-ray/document only if they have one", kind: "auto", enforced: "in code: shapePhotoAsk (documentOnly -> LEAD_STEP_SENTENCES.photo)" },
  { id: "R12", title: "Photo declined or deferred: accept; no mention of a photo, X-ray or scan again (unless they raise it); our WhatsApp number once; never ask again", kind: "auto", enforced: "in code: photoDeferred, photoPutOff + withoutPhotoMentions (any sentence naming the photo goes), ensureWhatsapp (once), nextLeadStep done('photo')" },
  { id: "R13", title: "Speak as \"we\"; the team only to hand off what we cannot answer, and in the closing", kind: "auto", enforced: "in code: withoutTeamMentions (rewrites to \"we\"), teamLines, handoffsSoFar; whether a hand-off was justified is manual" },
  { id: "R14", title: "Price: answer what is known, then a next step", kind: "manual", enforced: "partly in code: priceStep/ensurePriceStep add the next step; 'answer what is known' is the prompt's and the answer-gap judge's" },
  { id: "R15", title: "Hesitation or leaving: respect it, light offer; a final short \"no\" closes politely, no apology", kind: "partial", enforced: "in code: windDownReply, WIND_DOWN_MISREAD; respecting hesitation is the state block (prompt)" },
  { id: "R16", title: "Closing: next step stated once; then short polite replies only", kind: "auto", enforced: "in code: nextLeadStep (next, wind_down), windDownReply, ensureLeadStep" },
  { id: "R17", title: "Reply in the visitor's language", kind: "auto", enforced: "partly in code: fixed sentences by languageFor, safeFallbackFor; the model's own reply language is the prompt's" },
  { id: "R18", title: "Greeting in the browser's language, English fallback", kind: "manual", enforced: "in code: settingsForVisitor (lib/greeting-language.ts), tested by scripts/test-greeting-language.ts; needs the Accept-Language header, not in a transcript" },
  { id: "R19", title: "Nothing industry-specific in code", kind: "static", enforced: "not enforced: a convention (CLAUDE.md); checked by a scan of lib/ and app/" },
  { id: "R20", title: "Lead card: name, number (flag if invalid), goal in their words, timing, photo, score (capped if invalid)", kind: "lead", enforced: "in code: visitorGoal, numberLooksInvalid, shownScore (cap); name, number, timing and score are the extraction model's" },
  { id: "R21", title: "The WhatsApp instruction at most once in a reply", kind: "auto", enforced: "in code: onceWhatsapp, ensureWhatsapp/ensureReachUs (they replace the model's own WhatsApp sentences)" },
  { id: "R22", title: "A visitor who refused the number is never asked for it again, in any form; the business WhatsApp number is given once", kind: "auto", enforced: "in code: numberRefused, withoutContactAsks, ensureReachUs, nextLeadStep done('contact')" },
  { id: "R23", title: "A tenant that is not a clinic never gets dental or medical words in a reply (7 languages)", kind: "auto", enforced: "in the prompts and the tenant's own material (R19: no industry wording in code); checked on the reply" },
  { id: "R24", title: "A tenant with photos off never gets a photo or document ask, or our WhatsApp photo line", kind: "auto", enforced: "in code: withPhotoSetting (no photo step), shapePhotoAsk; checked on the reply" },
  { id: "R25", title: "The photo ask matches the service row of the conversation (the owner's words)", kind: "auto", enforced: "in code: pickPhotoAsk, photoSentence; checked on the reply against the tenant's rows" },
];

export type Violation = {
  rule: string;
  /** Reply number (1-based, greeting not counted); 0 for the conversation as a whole. */
  reply: number;
  detail: string;
  /** "review": a possible violation a person must judge (a hand-off may have been justified). Not counted. */
  severity: "violation" | "review";
};

type Reply = { n: number; at: number; text: string };

const QUESTION = new RegExp("[?？؟]");
const QUESTION_SENTENCE = new RegExp("[^.!?。！？؟\\n]*[?？؟]", "g");
const OFFER = new RegExp(
  [
    "if you(?:'d|’d| would)? (?:like|want|prefer)|would you like|let (?:us|me) know|feel free|happy to|we can (?:also )?(?:explain|tell|show|help|go through|walk)|just ask|anything else",
    "إن أردت|إذا أردت|إذا رغبت|إن رغبت|هل تود|هل ترغب|يسعدنا|لا تتردد",
    "если хотите|если желаете|хотите|обращайтесь|с радостью",
    "isterseniz|dilerseniz|ister misiniz|yardımcı olabiliriz|çekinmeyin",
    "si quieres|si lo deseas|si prefieres|¿quieres|quieres que|no dudes|con gusto",
    "如果您愿意|如果您想|如果需要|欢迎|随时|需要我|您想",
    "よろしければ|ご希望|お気軽に|いつでも|ご説明しましょうか",
  ].join("|"),
  "iu"
);

const ASKS_PRICE = new RegExp("\\bprice|\\bcost|how much|\\bfees?\\b|quote|سعر|تكلفة|كم|цена|стоим|сколько|fiyat|ücret|ne kadar|precio|cuánto|价格|费用|多少|価格|費用|いくら", "iu");

// Our own WhatsApp line, whether on a line of its own (as served) or run into
// the next sentence (as the receipts print it).
const OWN_LINE = new RegExp(
  "(?:" + [...Object.values(WHATSAPP_SENTENCES), ...Object.values(REACH_US_SENTENCES)].map((t) => t.split("{number}")[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\s*[\\u200e\\u200f]*\\(?\\+?[\\d\\s().+-]{6,}\\d",
  "gu"
);
const withoutOwn = (text: string) => withoutOwnLines(text.replace(OWN_LINE, "")).trim();

const lastSentence = (text: string) => {
  const s = splitSentences(withoutOwn(text));
  return s[s.length - 1] ?? "";
};
const questionsOf = (text: string) => withoutOwn(text).match(QUESTION_SENTENCE) ?? [];
const userTexts = (turns: Turn[]) => turns.filter((t) => t.role === "user").map((t) => t.content);

/** Which lead items the reply asks for, in a question or a request. */
function itemsAsked(reply: string): LeadItem[] {
  const questions = questionsOf(reply);
  const out: LeadItem[] = [];
  for (const item of ["name", "understand", "timing", "contact"] as LeadItem[]) {
    if (questions.some((q) => ASKS[item].test(q) && !(item === "contact" && NUMBER_CHECK.test(q)))) out.push(item);
  }
  if (photoAskSentences(reply).length) out.push("photo");
  return out;
}


/** What the checker needs to know about the tenant for R23-R25; absent: those rules are skipped. */
export type TenantContext = { clinic: boolean; photos: boolean | undefined; photoRequests?: PhotoRequests };

/** Dental and medical words, in the 7 languages (R23). Latin ones at a word start; the others anywhere. */
const MEDICAL_WORDS = new RegExp(
  [
    "\\b(?:teeth|tooth|dental|dentist\\w*|implants?|x-?rays?|gums?|jaws?|orthodont\\w*|dentures?|veneers?|root canal|bone graft|surgery|surgical|surgeon\\w*|patients?|medical|doctors?|physicians?|clinic)\\b",
    "أسنان|الأسنان|سن\\s|طبيب|أطباء|أشعة|لثة|اللثة|الفك|زراعة|مريض|مرضى|عيادة|جراح|تقويم",
    "зуб|стоматолог|имплант|рентген|десн|челюст|ортодонт|пациент|клиник|хирург|врач",
    "\\bdiş|implant|röntgen|çene|ortodon|hasta\\b|hastalar|klinik|cerrah|doktor|hekim",
    "\\b(?:diente|dientes|dental|dentista|implantes?|radiograf\\w*|encías?|mandíbula|ortodoncia|pacientes?|clínica|cirugía|cirujano|médico|doctor\\w*)\\b",
    "牙|口腔|种植|X\\s?光|颌|正畸|患者|病人|诊所|手术|医生",
    "歯|インプラント|レントゲン|あご|顎|矯正|患者|クリニック|手術|医師|医者",
  ].join("|"),
  "iu"
);

export function checkConversation(allTurns: Turn[], opts: { photoSent?: boolean; tenant?: TenantContext } = {}): Violation[] {
  const out: Violation[] = [];
  const add = (rule: string, reply: number, detail: string, severity: Violation["severity"] = "violation") => out.push({ rule, reply, detail, severity });

  const firstUser = allTurns.findIndex((t) => t.role === "user");
  if (firstUser < 0) return out;
  const turns = allTurns;
  const replies: Reply[] = [];
  turns.forEach((t, at) => {
    if (t.role === "assistant" && at > firstUser) replies.push({ n: replies.length + 1, at, text: t.content });
  });

  const histOf = (r: Reply) => turns.slice(0, r.at);
  const known = (hist: Turn[]) => ({ name: false, contact: false, photoSent: !!opts.photoSent || hist.some((t) => t.role === "user" && t.content.includes("[Photo attached:")) });

  let closedAt = 0; // reply number of the first reply stating the next step
  const firstAsk: Partial<Record<LeadItem, number>> = {};
  let understandAsks = 0;
  let photoAsks = 0;
  let whatsappLines = 0;
  let nextStated = 0;
  let teamReplies = 0;
  let checks = 0;
  let lastInvalid: string | null = null;

  for (const r of replies) {
    const hist = histOf(r);
    const prev = replies[r.n - 2];
    const text = r.text;
    const bare = withoutOwn(text);
    const latest = [...hist].reverse().find((t) => t.role === "user")?.content ?? "";
    const closed = closedAt > 0;

    // R1
    if (r.n === 1) {
      // A price question in the first message may get the name as its light question (decided 2026-12-21).
      const priceFirst = ASKS_PRICE.test(userTexts(hist)[0] ?? "");
      const personal = (["name", "contact", "timing"] as LeadItem[]).filter((i) => !(i === "name" && priceFirst) && questionsOf(text).some((q) => ASKS[i].test(q)));
      if (photoAskSentences(text).length && !visitorOfferedPhoto(hist)) personal.push("photo");
      if (personal.length) add("R1", 1, `first reply asks for ${personal.join(", ")}: ${questionsOf(text)[0]?.trim() ?? ""}`);
    }

    // R4 and the items this reply asks for
    const asked = itemsAsked(text);
    const questionCount = (bare.match(/[?？؟]/g) ?? []).length;
    if (questionCount > 1) add("R4", r.n, `${questionCount} questions: ${questionsOf(text).map((q) => q.trim()).join(" | ")}`);
    else if (asked.length > 1) add("R4", r.n, `asks for ${asked.join(" and ")} in one reply`);

    // R2: first ask of each item, in order
    for (const item of asked) {
      // The goal question counts after their need is stated; "what would you like to improve?" in reply 1 is about the business.
      if (item === "understand" && r.n < 2) continue;
      if (firstAsk[item] === undefined) firstAsk[item] = r.n;
    }

    // R3
    if (asked.includes("understand") && r.n >= 2) {
      understandAsks++;
      if (understandAsks > 2) add("R3", r.n, `the goal question asked ${understandAsks} times`);
    }

    // R5
    if (!closed && !QUESTION.test(bare) && !statesNextStep(bare) && !OFFER.test(lastSentence(bare))) {
      add("R5", r.n, `ends without a question, offer or next step: "${lastSentence(bare).slice(0, 90)}"`);
    }

    // R6
    const collected = collectedItems(hist, known(hist));
    for (const item of reasked(text, collected)) add("R6", r.n, `asks again for ${item}, already given`);

    // R7
    const repeats = withoutRepeatedStatements(text, hist);
    if (repeats.dropped.length) add("R7", r.n, `repeats an earlier statement: "${repeats.dropped[0].slice(0, 110)}"`);

    // R8
    const name = knownName(hist, null);
    if (name && prev && mentionsName(text, name) && mentionsName(prev.text, name)) add("R8", r.n, `"${name}" in replies ${r.n - 1} and ${r.n}`);

    // R9
    for (const q of questionsOf(text)) {
      if (ASKS.contact.test(q) && !NUMBER_CHECK.test(q) && !INTERNATIONAL.test(bare)) {
        add("R9", r.n, `asks for the number without the country code: ${q.trim()}`);
        break;
      }
    }
    if (NUMBER_CHECK.test(bare)) {
      checks++;
      if (checks > 1) add("R9", r.n, "the number double-checked more than once");
    }
    const numbersSoFar = userTexts(hist).filter((m) => hasNumber(m));
    const latestNumber = numbersSoFar[numbersSoFar.length - 1];
    if (latestNumber !== undefined && !hasValidPhone(latestNumber)) {
      if (latestNumber === lastInvalid && checks > 0 && asked.includes("contact")) add("R9", r.n, "asks for the number again after they insisted on it");
      lastInvalid = latestNumber;
    }

    // R10, R11, R12
    const photoAsksHere = photoAskSentences(text);
    if (photoAsksHere.length) {
      photoAsks++;
      if (contactOpen(hist, { contact: numberRefused(hist) }, ["contact"]) && !visitorOfferedPhoto(hist)) add("R10", r.n, `asks for a photo before the number: ${photoAsksHere[0].slice(0, 100)}`);
      if (photoAsksHere.some(documentOnly)) add("R11", r.n, `names only a document: ${photoAsksHere.find(documentOnly)!.slice(0, 100)}`);
      if (photoAsks > 1) add("R12", r.n, "asks for the photo again");
    }
    // The photo is not named again once it was put off, unless the visitor raises it.
    if (photoAsksHere.length === 0 && photoPutOff(hist) && !ASKS.photo.test(latest)) {
      const mention = splitSentences(bare).find((x) => ASKS.photo.test(x));
      if (mention) add("R12", r.n, `mentions the photo after it was put off: "${mention.slice(0, 100)}"`);
    }
    // R21: the WhatsApp instruction once in a reply.
    const whatsappSentences = splitSentences(text).filter((x) => WHATSAPP_WORD.test(x));
    if (whatsappSentences.length > 1) add("R21", r.n, `the WhatsApp instruction twice: "${whatsappSentences.map((x) => x.trim().slice(0, 60)).join('" and "')}"`);
    // R22: a refused number is not asked for again, in any form.
    if (numberRefused(hist)) {
      const ask = splitSentences(bare).find((x) => ASKS.contact.test(x));
      if (ask) add("R22", r.n, `asks for a number after they refused: "${ask.trim().slice(0, 100)}"`);
    }
    // R23: no dental or medical words for a tenant that is not a clinic.
    if (opts.tenant && !opts.tenant.clinic) {
      const m = MEDICAL_WORDS.exec(text);
      if (m) add("R23", r.n, `a dental or medical word for a tenant that is not a clinic: "${m[0]}" in "${text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ")}"`);
    }
    // R24: photos off: no photo or document ask, no WhatsApp photo line.
    if (opts.tenant && opts.tenant.photos === false) {
      const ask = photoAskSentences(bare)[0] ?? splitSentences(bare).find((x) => QUESTION.test(x) && ASKS.photo.test(x));
      if (ask) add("R24", r.n, `asks for a photo or document although photos are off: "${ask.trim().slice(0, 100)}"`);
      if (Object.values(WHATSAPP_SENTENCES).some((x) => text.includes(x.split("{number}")[0]))) add("R24", r.n, "our WhatsApp photo line although photos are off");
    }
    // R25: the photo ask names the conversation's row, not another service's.
    if (opts.tenant && opts.tenant.photos !== false && opts.tenant.photoRequests) {
      const cfg = opts.tenant.photoRequests;
      const picked = pickPhotoAsk(cfg, userTexts(hist), hist.filter((t) => t.role === "assistant").map((t) => t.content));
      const asks = photoAskSentences(bare);
      const words = (x: string) => (x.toLowerCase().match(new RegExp("[\\p{L}]{4,}", "gu")) ?? []).map((w) => (w.endsWith("s") ? w.slice(0, -1) : w));
      const mine = new Set(words(picked.ask));
      const others = [...cfg.rows.map((row) => row.ask), cfg.default_ask ?? ""].filter((x) => x && x !== picked.ask);
      // A word is telling only if it is in exactly one ask overall ("your", "photo", "area" are in several).
      const seen = new Map<string, number>();
      [picked.ask, ...others].forEach((x) => Array.from(new Set(words(x))).forEach((w) => seen.set(w, (seen.get(w) ?? 0) + 1)));
      // Ordinary words of any ask ("comfortable", "recent", "front") name no service.
      const GENERIC = new Set(["comfortable", "sharing", "share", "interested", "recent", "report", "asking", "about", "front", "side", "back", "from", "with", "have", "your", "area", "photo", "picture", "image", "document", "scan", "yourself", "them", "that", "this", "like", "need", "help", "when", "where", "which", "would", "could", "please", "able", "also", "both", "each", "then", "than", "what", "more", "some", "send", "show", "take", "look"]);
      const foreign = new Set<string>();
      others.forEach((x) => words(x).forEach((w) => { if (!mine.has(w) && seen.get(w) === 1 && !GENERIC.has(w) && !GENERIC.has(w.replace(/s$/, ""))) foreign.add(w); }));
      for (const a of asks) {
        if (a.toLowerCase().includes(picked.ask.toLowerCase())) continue;
        const named = words(a).find((w) => foreign.has(w));
        if (named) add("R25", r.n, `the photo ask names "${named}", not this conversation's row (${picked.source}: "${picked.ask.slice(0, 60)}"): "${a.trim().slice(0, 100)}"`);
      }
    }
    const hasOwnLine = Object.values(WHATSAPP_SENTENCES).some((s) => text.includes(s.split("{number}")[0]));
    if (hasOwnLine) {
      whatsappLines++;
      if (whatsappLines > 1) add("R12", r.n, "the WhatsApp number given more than once");
      if (!photoDeferred(hist)) add("R12", r.n, "the WhatsApp line without a photo put off");
    }

    // R13
    const teamSentences = splitSentences(bare).filter((s) => TEAM_MENTION.test(s) && !NEXT_STATED.test(s));
    if (teamSentences.length) {
      teamReplies++;
      const asking = QUESTION.test(latest) || ASKS_PRICE.test(latest);
      if (teamReplies > MAX_HANDOFF_REPLIES || !asking) add("R13", r.n, `names the team outside the closing: "${teamSentences[0].slice(0, 100)}"`);
      else add("R13", r.n, `names the team after a question (a hand-off?): "${teamSentences[0].slice(0, 100)}"`, "review");
    }

    // R15, R16
    if (statesNextStep(bare)) {
      nextStated++;
      if (nextStated > 1) add("R16", r.n, "the next step stated again");
      if (!closedAt) closedAt = r.n;
    } else if (closed) {
      const brief = isBriefAnswer(latest) || isShortAnswer(latest) || isAcknowledgement(latest);
      if (brief) {
        if (WIND_DOWN_MISREAD.test(bare)) add("R15", r.n, `apologises after their closing "${latest.slice(0, 30)}": ${bare.slice(0, 90)}`);
        if (bare.split(/\s+/).length > 30 || reasked(text, ["name", "understand", "timing", "contact", "photo"]).length) add("R16", r.n, "not a short polite reply after the closing");
      }
    }

    // R17
    const visitorScript = detectScript(userTexts(hist));
    // Latin letters in a business or product name must not outweigh a short
    // reply in another script (a Chinese reply naming the business, 2026-12-20).
    const replyScript =
      visitorScript && visitorScript !== "latin" && detectScript([bare.replace(/[A-Za-z]+/g, " ")]) === visitorScript ? visitorScript : detectScript([bare]);
    if (visitorScript && replyScript && visitorScript !== replyScript) add("R17", r.n, `visitor writes ${visitorScript}, reply is ${replyScript}`);
    else if (visitorScript === "latin" && replyScript === "latin") {
      const v = latinLanguageOf(userTexts(hist).join(" "));
      const a = latinLanguageOf(bare);
      if (v && a && v !== a) add("R17", r.n, `visitor writes ${v}, reply is ${a}`);
    }
  }

  // R2, whole conversation: the one hard order is the photo after the contact
  // (contact before timing is allowed). A photo answered in reply 1 because
  // the visitor offered one is the named exception.
  {
    const photoAt = firstAsk.photo;
    const contactAt = firstAsk.contact;
    if (photoAt !== undefined && contactAt !== undefined && photoAt < contactAt) {
      const offered = visitorOfferedPhoto(turns.slice(0, replies[photoAt - 1].at));
      if (!offered) add("R2", photoAt, `photo asked (reply ${photoAt}) before contact (reply ${contactAt})`);
    }
  }

  // R9: an invalid number never double-checked.
  const numbers = userTexts(turns).filter((m) => hasNumber(m));
  const last = numbers[numbers.length - 1];
  if (last !== undefined && !hasValidPhone(last) && checks === 0) {
    const after = replies.find((r) => r.at > turns.findIndex((t) => t.role === "user" && t.content === last));
    add("R9", after?.n ?? replies.length, `the number "${last.slice(0, 30)}" cannot be real and was never double-checked`);
  }

  return out;
}

// ── R19: nothing industry-specific in code ──────────────────────────

const INDUSTRY_WORDS = new RegExp("\\b(dental|dentist|dentists|teeth|tooth|implants?|clinic|clinics|x-?rays?|orthodont\\w*|surgeons?|gum|gums)\\b", "i");

/** Lines of code (not comments) that name an industry. `files` are [path, text]. */
export function industryWordsInCode(files: [string, string][]): { file: string; line: number; text: string }[] {
  const found: { file: string; line: number; text: string }[] = [];
  for (const [file, text] of files) {
    let inBlock = false;
    text.split("\n").forEach((raw, i) => {
      const line = raw.trim();
      if (inBlock) {
        if (line.includes("*/")) inBlock = false;
        return;
      }
      if (line.startsWith("/*")) {
        if (!line.includes("*/")) inBlock = true;
        return;
      }
      if (line.startsWith("//") || line.startsWith("*")) return;
      const code = line.replace(/\s\/\/.*$/, "");
      if (INDUSTRY_WORDS.test(code)) found.push({ file, line: i + 1, text: code.slice(0, 140) });
    });
  }
  return found;
}

// ── R20: the lead card ──────────────────────────────────────────────

export type LeadRow = {
  name: string | null;
  contact_info: string | null;
  qualification_score: number | null;
  qualification_data: Record<string, unknown> | null;
};

/** The card against what the conversation holds. */
export function checkLeadCard(turns: Turn[], lead: LeadRow | null): Violation[] {
  const out: Violation[] = [];
  const add = (detail: string) => out.push({ rule: "R20", reply: 0, detail, severity: "violation" });
  if (!lead) {
    if (userTexts(turns).some((m) => hasNumber(m))) add("a number was given and there is no lead");
    return out;
  }
  const data = lead.qualification_data ?? {};
  if (knownName(turns, null) && !lead.name) add("the visitor gave a name; the card has none");
  if (userTexts(turns).some((m) => hasNumber(m)) && !lead.contact_info) add("the visitor gave a number; the card has none");
  const goal = visitorGoal(turns);
  if (goal && !data.visitor_goal) add("the visitor stated a goal; the card has none");
  const collected = collectedItems(turns, { name: false, contact: false, photoSent: false });
  if (collected.includes("timing") && !(data.timeline ?? data.timing)) add("the visitor gave a timing; the card has none");
  if (turns.some((t) => t.role === "user" && t.content.includes("[Photo attached:")) && !(Array.isArray(data.attachments) && data.attachments.length > 0)) add("the visitor sent a photo; the card has none");
  if (lead.contact_info && numberLooksInvalid(lead.contact_info) && (lead.qualification_score ?? 0) > 40) {
    // Shown capped (shownScore); stored as the model gave it. Informational: not a violation.
  }
  return out;
}
