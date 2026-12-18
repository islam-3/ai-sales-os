// A statement already made is not made again.
//
// Live test on test-clinic, 2026-12-18 12:55 (visitor "Nana"): "We'd need
// to see your case before confirming what's suitable" was said in four
// replies, and the two-visit process (5 days, 4 months of healing, 7 days)
// was explained in full twice, after "Yes" and again after the number.
// withoutRepeatedQuestion only sees questions; this sees statements.
//
// A sentence of a reply is dropped when it closely matches a sentence of an
// earlier reply of the same conversation: the same content words (three
// fifths alike, at least five of them), or the same figures with a good
// part of the same words. Compared by words, not by exact text: the model
// rephrases. Any language: words of three letters or more, with the Arabic
// article stripped, and character pairs for Chinese and Japanese.
//
// Never dropped: a question; an ask for any lead item (name, what they hope
// for, timing, number, photo); a number or WhatsApp; the number
// double-check; a sentence stating the next step; one of our own fixed
// sentences. A statement may be said again when the visitor's latest message
// asks about suitability or price, or about the same thing (it shares
// words with it): that is a fresh answer, not a repeat. A reply that would
// be left empty is kept as it was.
//
// Pure. Tested in scripts/test-said-before.ts.

import { ASKS, INTERNATIONAL, LEAD_OFFERS, LEAD_STEP_SENTENCES, NEXT_STATED, NUMBER_CHECK, WHATSAPP_SENTENCES, hasWords, sameWords } from "./lead-steps";
import { PRICE_STEP_SENTENCES } from "./price-next-step";
import { splitSentences } from "./punctuation";
import { allSafeFallbacks } from "./safe-fallback";

type Turn = { role: string; content: string };

const QUESTION = new RegExp("[?？؟]");
const CJK = new RegExp("[一-鿿぀-ヿ]");
const WORD = new RegExp("\\p{L}{3,}", "gu");
const FIGURE = new RegExp("\\d+", "g");
const AR_ARTICLE = new RegExp("^(?:وال|فال|بال|لل|ال)(?=\\p{L}{3})", "u");
// Words that carry no topic, in the languages we serve.
const FILLER_WORDS = new Set([
  "the", "and", "that", "this", "with", "for", "you", "your", "our", "are", "will", "can", "have", "from", "about", "also", "would", "could", "need", "than", "then", "when", "what", "which", "their", "they", "them",
  "que", "los", "las", "para", "con", "una", "por", "del", "como", "pero", "más", "esta", "este",
  "için", "ile", "bir", "bu", "ve", "daha", "gibi", "kadar", "olarak",
  "что", "это", "как", "для", "вас", "вам", "ваш", "наш", "мы", "при", "или", "если", "чтобы",
  "في", "من", "على", "إلى", "عن", "مع", "هذا", "هذه", "التي", "الذي", "أن", "كما", "لكن",
]);

/** What a sentence is about: its content words (or character pairs), and its figures. */
export function signature(sentence: string): { words: Set<string>; figures: Set<string> } {
  const text = sentence.toLowerCase();
  const figures = new Set(text.match(FIGURE) ?? []);
  if (CJK.test(text)) {
    const chars = text.replace(new RegExp("[^一-鿿぀-ヿ]", "g"), "");
    return { words: new Set(Array.from({ length: Math.max(0, chars.length - 1) }, (_, i) => chars.slice(i, i + 2))), figures };
  }
  const words = (text.match(WORD) ?? []).map((w) => w.replace(AR_ARTICLE, "")).filter((w) => !FILLER_WORDS.has(w));
  return { words: new Set(words), figures };
}

const jaccard = (a: Set<string>, b: Set<string>) => {
  const shared = Array.from(a).filter((w) => b.has(w)).length;
  return shared / (a.size + b.size - shared || 1);
};

const subset = (a: Set<string>, b: Set<string>) => Array.from(a).every((x) => b.has(x));

/**
 * The same statement, closely: the same content words (three fifths alike),
 * or the new one said in the earlier one's words (four fifths of its words,
 * five at least: "we'd need to see your case before confirming" inside a longer
 * sentence). Figures must agree, one set inside the other.
 */
export function sameStatement(a: string, b: string /* the earlier one */): boolean {
  if (sameWords(a, b) && a.trim().split(/\s+/).length >= 3) return true;
  const x = signature(a);
  const y = signature(b);
  const minWords = CJK.test(a) ? 8 : 5;
  if (x.words.size < minWords || y.words.size < minWords) return false;
  // Different figures are different facts ("from 500" / "from 600").
  if (x.figures.size > 0 && y.figures.size > 0 && !subset(x.figures, y.figures) && !subset(y.figures, x.figures)) return false;
  if (jaccard(x.words, y.words) >= 0.6) return true;
  const shared = Array.from(x.words).filter((w) => y.words.has(w)).length;
  return shared / x.words.size >= 0.8;
}

/** The sentence's figures (two or more) are all in an earlier reply, with half its words: the same facts again, reworded ("5 days", "4 months", "7 days"). */
function sameFigures(sentence: string, reply: { words: Set<string>; figures: Set<string> }, atLeast: number): boolean {
  const x = signature(sentence);
  if (x.figures.size < atLeast || x.words.size < 4 || !subset(x.figures, reply.figures)) return false;
  return Array.from(x.words).filter((w) => reply.words.has(w)).length / x.words.size >= 0.5;
}

// The visitor asking about suitability or price: the answer may say it again.
const ASKS_AGAIN = new RegExp(
  [
    "suitab|candidate|eligible|\\bprice|\\bcost|how much|\\bfees?\\b|quote|afford",
    "adecuad|apto|\\bprecio|cuesta|cuánto|cuanto|presupuesto",
    "uygun|fiyat|ücret|kaça|ne kadar|maliyet",
    "مناسب|سعر|أسعار|تكلفة|تكاليف|كم |بكم",
    "подходит|подойд|цена|цены|стоим|сколько",
    "适合|適合|价格|價格|费用|費用|多少钱|多少錢",
    "適して|向いて|価格|費用|いくら|料金",
  ].join("|"),
  "iu"
);

/** The latest message asks about this statement's subject, or about suitability or price. */
function askedAgain(latest: string, statement: string): boolean {
  if (ASKS_AGAIN.test(latest)) return true;
  const x = signature(latest).words;
  const y = signature(statement).words;
  return Array.from(x).filter((w) => y.has(w)).length >= 2;
}

let fixedCache: string[] | null = null;
function fixedSentences(): string[] {
  if (fixedCache) return fixedCache;
  const all: string[] = [];
  for (const set of Object.values(LEAD_STEP_SENTENCES)) all.push(...Object.values(set));
  for (const set of Object.values(PRICE_STEP_SENTENCES)) all.push(...Object.values(set));
  for (const pair of Object.values(LEAD_OFFERS)) all.push(...pair);
  all.push(...Object.values(WHATSAPP_SENTENCES));
  all.push(...allSafeFallbacks());
  fixedCache = all.flatMap((text) => splitSentences(text));
  return fixedCache;
}

/** A sentence that must never be dropped as a repeat. */
function protectedSentence(sentence: string): boolean {
  if (QUESTION.test(sentence) || NUMBER_CHECK.test(sentence) || INTERNATIONAL.test(sentence) || NEXT_STATED.test(sentence)) return true;
  if (/\d{5,}|\+\d|whatsapp|واتساب/i.test(sentence)) return true;
  if (Object.values(ASKS).some((a) => a.test(sentence))) return true;
  return fixedSentences().some((f) => sameWords(f, sentence));
}

/** What each earlier assistant reply said, as words and figures. */
function earlierReplies(history: Turn[]): { words: Set<string>; figures: Set<string> }[] {
  return history
    .filter((t) => t.role === "assistant")
    .map((t) => {
      const words = new Set<string>();
      const figures = new Set<string>();
      for (const s of splitSentences(t.content)) {
        if (QUESTION.test(s) || protectedSentence(s)) continue;
        const sig = signature(s);
        sig.words.forEach((w) => words.add(w));
        sig.figures.forEach((f) => figures.add(f));
      }
      return { words, figures };
    });
}

/** Statements (not questions) of earlier assistant replies, in order. */
function earlierStatements(history: Turn[]): string[] {
  return history
    .filter((t) => t.role === "assistant")
    .flatMap((t) => splitSentences(t.content))
    .filter((s) => !QUESTION.test(s) && !protectedSentence(s) && signature(s).words.size >= 5);
}

/**
 * The reply without the sentences that repeat an earlier reply of the
 * conversation. `history` is the conversation before this reply, the
 * visitor's latest message last. Returns what was dropped, to be recorded.
 */
export function withoutRepeatedStatements(reply: string, history: Turn[]): { reply: string; dropped: string[] } {
  const earlier = earlierStatements(history);
  const earlierWhole = earlierReplies(history);
  if (earlier.length === 0) return { reply, dropped: [] };
  const latest = [...history].reverse().find((t) => t.role === "user")?.content ?? "";
  const dropped: string[] = [];
  const lines = reply.split(/(\n+)/).map((line) => {
    if (/^\n+$/.test(line)) return line;
    const sentences = splitSentences(line);
    const drop = sentences.map((sentence) => {
      if (protectedSentence(sentence)) return false;
      if (!earlier.some((e) => sameStatement(sentence, e)) && !earlierWhole.some((r) => sameFigures(sentence, r, 2))) return false;
      return !askedAgain(latest, sentence);
    });
    // The rest of a repeated explanation goes with it: a neighbour with a
    // figure that an earlier reply already gave, in its words, would be left
    // hanging ("The second visit is about 7 days for the crowns.").
    for (let pass = 0; pass < sentences.length; pass++) {
      sentences.forEach((sentence, i) => {
        if (drop[i] || protectedSentence(sentence) || !(drop[i - 1] || drop[i + 1])) return;
        if (earlierWhole.some((r) => sameFigures(sentence, r, 1)) && !askedAgain(latest, sentence)) drop[i] = true;
      });
    }
    return sentences
      .filter((sentence, i) => {
        if (!drop[i]) return true;
        dropped.push(sentence);
        return false;
      })
      .reduce((joined, sentence) => (!joined ? sentence : new RegExp("[。！？]$").test(joined) ? joined + sentence : `${joined} ${sentence}`), "");
  });
  const out = lines.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
  return out && hasWords(out) ? { reply: out, dropped } : { reply, dropped: [] };
}

/** The state block's lines: what was already said, not to be said again. */
export function saidLines(history: Turn[]): string[] {
  const seen: string[] = [];
  for (const s of earlierStatements(history).reverse()) {
    if (protectedSentence(s) || seen.some((x) => sameStatement(x, s))) continue;
    seen.push(s);
    if (seen.length >= 6) break;
  }
  if (seen.length === 0) return [];
  const short = (s: string) => (s.length > 110 ? `${s.slice(0, 107).replace(/\s+\S*$/, "")}...` : s);
  return [
    "",
    "Already said in this conversation (do not say it again, in any words, unless the visitor asks about it or about suitability or price; refer to it in a few words if you must):",
    ...seen.reverse().map((s) => `- ${short(s)}`),
  ];
}
