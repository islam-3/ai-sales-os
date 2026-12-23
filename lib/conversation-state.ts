// Facts about the conversation so far, computed fresh each turn and handed
// to the model as an explicit state block.
//
// Everything here is something the model could in principle work out for
// itself — it has the whole transcript. In practice it doesn't. A real
// test conversation had the assistant offer "want to see before/after
// photos?" in four consecutive replies, including immediately after the
// visitor said they needed to think about it. The transcript was right
// there; an implicit rule to not repeat itself was not enough.
//
// So the division of labour is: anything that can be established by
// looking at the text is established HERE and stated as fact, and the
// prompt is left to make the judgements that genuinely need judgement —
// whether a question is still unanswered, whether someone is relaxed
// enough to hear about another service, which details matter for a
// particular case.

import { collectedLines, LEAD_LINE, leadStepLines, numberRefused, photoPutOff, reflectionLines, requiredLeadItems, type LeadItem, type LeadStep } from "./lead-steps";
import { CONTAINS_QUESTION, ENDS_WITH_QUESTION, countWords, splitSentences } from "./punctuation";
import { priceStepLines, type PriceStep } from "./price-next-step";
import { replyDensity, isOverloaded } from "./reply-density";
import { withoutPhotoMarker } from "./phone-number";
import { teamLines } from "./team-mentions";
import { saidLines } from "./said-before";
import { contactOpen, photoHoldLines, visitorOfferedPhoto } from "./photo-order";

export type ChatTurn = { role: string; content: string };

/**
 * Phrases that make a message an offer rather than a statement. Deliberately
 * narrow: these are the shapes the assistant actually produces when it
 * proposes showing or sending something, and a loose pattern here would
 * flag ordinary sentences and suppress offers that were never made.
 */
export const OFFER_CUES = [
  /\bwant to see\b/i,
  // "Want to take a look?" is an OFFER, not a description of something
  // already sent. Without this the assistant would make the offer, the
  // visitor would say "sure", and nothing would arrive.
  /\b(?:want|care) to (?:take|have) a look\b/i,
  /\bwould you like (?:to see|me to)\b/i,
  /\bwould you like\b[^.?!]*\?/i,
  /\bi can (?:show|send)\b/i,
  /\bshall i (?:show|send)\b/i,
  /\bcan i (?:show|send)\b/i,
  /\bhappy to (?:show|send)\b/i,
  /\blet me know if you(?:'d| would) like\b/i,
];

/** Splits into sentences without cutting on decimals or abbreviations. */
export function sentencesOf(text: string): string[] {
  // Shared with every other rule that carves sentences. The old split
  // was ASCII-only and collapsed a three-sentence Chinese message into
  // one, because CJK puts no space after 。.
  return splitSentences(text);
}

/**
 * The offers the assistant has already put on the table, as the sentences
 * it actually used.
 *
 * Quoting them back verbatim is the point: "you have already offered X"
 * is a far stronger instruction than "do not repeat yourself", because
 * there is nothing left to interpret.
 */
export function extractPriorOffers(history: ChatTurn[]): string[] {
  const offers: string[] = [];
  const seen = new Set<string>();

  for (const turn of history) {
    if (turn.role !== "assistant") continue;

    for (const sentence of sentencesOf(turn.content)) {
      if (!OFFER_CUES.some((cue) => cue.test(sentence))) continue;

      // Near-identical repeats collapse to one line; the count of how
      // often it was said is not what the model needs to know.
      const key = sentence.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
      if (!key || seen.has(key)) continue;

      seen.add(key);
      offers.push(sentence);
    }
  }

  return offers;
}

const IMPATIENCE_CUES = [
  /\bstill waiting\b/i,
  /\byou (?:didn'?t|did not|never) (?:answer|reply|respond|say)\b/i,
  /\bi (?:already )?asked\b/i,
  /\bi asked you\b/i,
  /\bjust (?:tell|give|answer|say)\b/i,
  /\banswer (?:my|the) question\b/i,
  /\bstop (?:asking|avoiding)\b/i,
  /\bhello\s*\?/i,
  /\bare you (?:there|listening)\b/i,
  /\bnot what i asked\b/i,
  /\bfor the (?:second|third|last) time\b/i,
];

/** Words too common to indicate that two questions are the same one. */
const STOPWORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "do", "does", "did", "you",
  "your", "i", "me", "my", "we", "it", "to", "of", "for", "and", "or", "in",
  "on", "at", "with", "how", "what", "when", "where", "can", "could", "would",
  "will", "much", "many", "have", "has", "about", "that", "this", "be", "so",
]);

export function contentWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOPWORDS.has(w))
  );
}

/**
 * True when the visitor has asked substantially the same question twice.
 *
 * Someone repeating themselves is the clearest signal that the previous
 * reply missed — clearer than any wording cue, because a polite person
 * re-asks rather than complaining.
 */
function hasRepeatedQuestion(userMessages: string[]): boolean {
  const questions = userMessages.filter((m) => m.includes("?"));
  if (questions.length < 2) return false;

  const latest = contentWords(questions[questions.length - 1]);
  if (latest.size === 0) return false;

  for (const earlier of questions.slice(0, -1)) {
    const previous = contentWords(earlier);
    if (previous.size === 0) continue;

    let shared = 0;
    Array.from(latest).forEach((word) => {
      if (previous.has(word)) shared += 1;
    });

    // Most of the meaningful words in common means it's the same ask
    // rephrased, not a new question that happens to share vocabulary.
    if (shared / latest.size >= 0.6) return true;
  }
  return false;
}

export type ImpatienceSignal = {
  impatient: boolean;
  /** Short, human-readable reasons, for the state block. */
  reasons: string[];
};

/**
 * Whether the visitor is showing signs of frustration.
 *
 * Only the most recent message is checked for wording cues — impatience is
 * a current state, and someone who was short three messages ago may be
 * perfectly happy now. Question repetition looks further back, because
 * that is a pattern rather than a mood.
 */
export function detectImpatience(history: ChatTurn[]): ImpatienceSignal {
  const userMessages = history.filter((t) => t.role === "user").map((t) => t.content);
  if (userMessages.length === 0) return { impatient: false, reasons: [] };

  const latest = userMessages[userMessages.length - 1];
  const reasons: string[] = [];

  if (IMPATIENCE_CUES.some((cue) => cue.test(latest))) {
    reasons.push("they have said their question was not answered");
  }

  // "??" or "?!" is exasperation; a single "?" is just a question.
  if (/[?!]{2,}/.test(latest)) {
    reasons.push("their message carries repeated punctuation");
  }

  // Shouting. Short acronyms are excluded so "BBL" or "UK" don't count.
  const shouted = latest.match(/\b[A-Z]{4,}\b/g) ?? [];
  if (shouted.length > 0) reasons.push("part of their message is in capitals");

  // A message that is nothing but punctuation is a prod, not a question.
  if (/^[\s?!.]+$/.test(latest)) reasons.push("they replied with punctuation only");

  if (hasRepeatedQuestion(userMessages)) {
    reasons.push("they have now asked the same question more than once");
  }

  return { impatient: reasons.length > 0, reasons };
}

// ─────────────────────────────────────────────────────────────────────
// Hesitation
//
// "I need to think about it" is the commercially decisive moment. Backing
// off silently loses the lead outright when there is no way to reach
// them; pitching harder loses it too, because they have already closed
// mentally. Which move is right depends on a fact — whether we can reach
// them — so that fact is established here rather than left to judgement.
// ─────────────────────────────────────────────────────────────────────

const HESITATION_CUES = [
  /\bneed to think\b/i,
  /\bhave to think\b/i,
  /\blet me think\b/i,
  /\bthink about it\b/i,
  /\bthink it over\b/i,
  /\bnot ready\b/i,
  /\bnot sure yet\b/i,
  /\bmaybe later\b/i,
  /\bget back to you\b/i,
  /\b(?:talk|speak|discuss|check) (?:to|with) (?:my )?(?:wife|husband|partner|family|parents|mum|mom|dad)\b/i,
  /\bdiscuss (?:it|this) with\b/i,
  /\bsleep on it\b/i,
  /\bstill (?:deciding|considering|looking)\b/i,
];

// A dialable number, an email, or nothing. Kept strict: a stray year or
// house number must not read as contactable.
const CONTACT_SIGNALS = [
  /\+\d[\d\s().-]{7,}/,
  /\b\d[\d\s().-]{8,}\d\b/,
  /[\w.+-]+@[\w-]+\.[a-z]{2,}/i,
];

/**
 * Whether the visitor has given a way to reach them, judged from what
 * they actually typed.
 *
 * Deliberately reads the transcript rather than lead_profile: extraction
 * is throttled and runs after the reply, so on the very turn where this
 * matters the row may not exist yet. What they typed is available
 * immediately and cannot be stale.
 */
export function hasContactDetails(history: ChatTurn[]): boolean {
  return history
    .filter((turn) => turn.role === "user")
    .some((turn) => CONTACT_SIGNALS.some((signal) => signal.test(withoutPhotoMarker(turn.content))));
}

export type HesitationSignal = {
  /** True when the message that just arrived expresses hesitation. */
  hesitating: boolean;
  /** How many times they have hesitated, including now. */
  occurrences: number;
};

/**
 * Whether a hesitation reading counts this turn.
 *
 * Not on the visitor's FIRST message: there is nothing yet to step back
 * from. "مرحبا، أفكر في زراعة الأسنان" (I'm thinking about implants) and
 * "Hola, estoy considerando implantes" were read as hesitation by the
 * classifier, and the hesitation branch below then asked for a photo and
 * a WhatsApp number in the very first reply (gpt-6.1-terra, 4 of 12
 * conversations, docs/reply-specifics-2026-11-19.md). Decided in code,
 * not by prompt wording; the raw classifier result is left untouched.
 */
export function hesitationApplies(hesitating: boolean, turns: ChatTurn[]): boolean {
  return hesitating && turns.filter((t) => t.role === "user").length > 1;
}

export function detectHesitation(history: ChatTurn[]): HesitationSignal {
  const userMessages = history.filter((t) => t.role === "user").map((t) => t.content);
  const occurrences = userMessages.filter((m) => HESITATION_CUES.some((c) => c.test(m))).length;
  const latest = userMessages[userMessages.length - 1] ?? "";

  return {
    hesitating: HESITATION_CUES.some((c) => c.test(latest)),
    occurrences,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Pre-close coverage
//
// A conversation that ends with a name, a number and a photo can still be
// useless to the team. In a real test the assistant closed the moment a
// photo arrived, having itself explained two turns earlier that the
// treatment needs two visits four months apart — and never asked when the
// visitor could travel or how long they could stay.
//
// Each dimension is a pair: a trigger deciding whether it matters for
// THIS business and conversation, and a detector for whether it has been
// addressed. Nothing is industry-specific — the triggers read the
// business's own knowledge base and the assistant's own words, so a
// builder, a law firm and a clinic each surface whatever their own
// material implies.
// ─────────────────────────────────────────────────────────────────────

/** The shape of a knowledge_base row, as much of it as this module needs. */
export type KnowledgeEntryLike = {
  title: string;
  content: string;
};

type CoverageDimension = {
  id: string;
  /**
   * Where the evidence for relevance has to come from.
   *
   * "case" — the shape of the work being discussed. Drawn from what the
   *   assistant has said AND from the knowledge entries that match what
   *   the visitor asked for. Both halves are needed: the assistant may
   *   never spell out that implants take two visits, but the visitor
   *   saying "full mouth implants" still makes it a two-visit case.
   * "user" — the visitor's own circumstances, which only they can
   *   establish. Travel is the clear example: a business offering airport
   *   transfers says nothing about whether THIS person is flying in.
   */
  source: "case" | "user";
  /** Does this matter here? Tested against the conversation, never the whole catalogue. */
  trigger: RegExp;
  /**
   * How the assistant asks it, in the fallback languages. Asked twice
   * and still open, a dimension is let go: on 2026-11-29 a passive
   * visitor was asked how long they could stay six times.
   */
  asked?: RegExp;
  /** Has the visitor addressed it? Tested against everything they have typed. */
  covered: RegExp;
  /** Named in the state block as the thing still to establish. */
  need: string;
  /** Why it matters, so the model asks with a reason rather than out of process. */
  because: string;
  /**
   * Asked once, then dropped whether or not it was answered.
   *
   * The default is the opposite: a team that needs a travel date still
   * needs it after the visitor changes the subject, so the question
   * comes back. That is wrong for a request to see someone's case —
   * asked twice it is pressure, and a visitor who has not sent a picture
   * has answered by not sending it.
   *
   * It also changes which way this fails. A dimension that comes back is
   * safe to leave on when the classifier is unavailable; one that is
   * meant to be asked once would instead block every close for good, in
   * every language the English fallback cannot read. So an askOnce
   * dimension goes SILENT when we cannot tell, rather than nagging.
   */
  askOnce?: true;
};

const MULTI_STAGE =
  /\b(?:two|three|2|3|multiple|separate|second|third)\s+(?:visits?|trips?|stages?|sessions?|appointments?|stays?)\b|\bsecond visit\b|\bmulti-?(?:visit|stage|phase)\b|\bhealing period\b|\bphase (?:one|two|1|2)\b/i;

// There is deliberately no "single session" suppressor here. One was
// written and removed: assistants naturally say "some complete it in a
// single visit, while others need two visits spaced a few months apart",
// and the suppressor matched the first half and cancelled a case that
// genuinely was multi-visit. A conversation about same-day work contains
// no multi-stage language at all, so the trigger already excludes it —
// the suppressor only ever fired on the mixed sentence it got wrong.
const COVERAGE_DIMENSIONS: CoverageDimension[] = [
  {
    id: "dates",
    source: "case",
    trigger: MULTI_STAGE,
    covered:
      /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|\b\d{1,2}[/.-]\d{1,2}\b|\bnext (?:week|month|year)\b|\bthis (?:week|month|summer|winter|spring|autumn|fall)\b|\bin (?:the )?(?:summer|winter|spring|autumn|fall)\b|\b20\d{2}\b/i,
    need: "when they are planning to come — the actual dates, or at least the month",
    because:
      "this work happens across more than one visit, so the team cannot plan or quote it without knowing when they can travel",
  },
  {
    id: "duration",
    source: "case",
    asked: /how (many days|long) (would |could |can |will )?(you |they )?(be able to )?stay|كم (يوم|يومًا|يوماً)|сколько дней|на сколько дней|(待|住)(几|多少)天|多少天|多久|kaç gün|cuántos días|何日/i,
    trigger: MULTI_STAGE,
    covered:
      /\b\d+\s*(?:day|night|week|month)s?\b|\ba (?:week|fortnight|month)\b|\bcouple of (?:days|weeks)\b/i,
    need: "how long they are able to stay on each visit",
    because:
      "the days available decide what can realistically be completed in one trip, and the team plans around that",
  },
  {
    id: "origin",
    asked: /where (will you be |are you |would you be )?(travel(l)?ing|flying|coming) from|من أين|откуда|从哪里|nereden|desde dónde|de dónde|どちらから/i,
    // Read from the VISITOR, not the business. A clinic that mentions
    // airport transfers in its material says nothing about whether this
    // particular person is flying in — and asking a local walk-in where
    // they are travelling from is exactly the wrong question.
    source: "user",
    trigger:
      /\b(?:travel|travell?ing|flying|fly|flights?|abroad|overseas|from another country|coming over)\b/i,
    covered:
      /\b(?:i(?:'m| am)|we(?:'re| are))\s+(?:in|from|based in|coming from)\s+\w+|\bfrom the\s+\w+|\blive in\b|\bbased in\b|\bflying (?:in )?from\b/i,
    need: "where they will be travelling from",
    because:
      "the team arranges transfers and timing around the journey, and cannot do that without knowing the origin",
  },
  {
    id: "health",
    asked: /health conditions?|medication|medical (history|conditions?)|حالات صحية|حالة صحية|أدوية|заболевани|лекарств|健康状况|药物|疾病|sağlık durum|ilaç|enfermedad|medicamento|持病|服用/i,
    source: "case",
    trigger:
      /\b(?:surgery|surgical|surgically|anesthe|anaesthe|sedation|pre-?operative|bone graft|incision)\b/i,
    // An explicit "none" counts as covered: they answered, and the topic
    // is closed. Without that this would nag for something already given.
    covered:
      /\b(?:diabet|blood pressure|heart|asthma|allerg|medication|thyroid|pregnan|smoking|epilep|cancer)\w*\b|\bno (?:health|medical|conditions?|medications?|allergies)\b|\bnothing (?:medical|health)\b|\bi(?:'m| am) (?:healthy|fit)\b|\bno issues\b/i,
    need: "any health conditions or medication the team should know about",
    because:
      "it changes what the team can safely recommend, and is needed before they can assess the case",
  },
  {
    /**
     * Seeing the case, for a business that cannot advise without it.
     *
     * A live Arabic conversation collected a name, a number, a travel
     * month and a length of stay and then closed, having never asked to
     * see anything. The visitor had said he has no upper teeth, which
     * sounds like nothing to photograph — but gum and bone condition is
     * precisely what decides whether implants are possible, and this
     * assistant has raised bone loss after years without teeth itself.
     *
     * Unlike every other dimension, this one is satisfied by having been
     * ASKED. See lib/coverage-answered.ts: the team will keep needing a
     * travel date, so a dodged question is asked again; a picture of
     * someone's mouth is asked for once and never again.
     */
    id: "photos",
    source: "case",
    trigger:
      /\b(?:scan|assess|assessment|evaluate|evaluation|examine|examination|inspection|survey|photos?|documents?|consultation)\b/i,
    // A photo that has actually ARRIVED settles this without a model
    // call and without any language at all — the route writes this
    // marker itself. The rest is the English fallback, which only
    // applies when the classifier could not be reached.
    covered:
      /\[Photo attached:|\b(?:here(?:'s| is| are)|sending|i(?:'ll| will) send|attached)\b[^.?!]{0,40}\b(?:photo|picture|image|document|scan)\b|\bno (?:photos?|pictures?|documents?)\b|\bi don'?t have (?:a |any )?(?:photo|picture|document|scan)/i,
    need: "a photo or document about their own case, so the team can actually see what they are dealing with",
    because:
      "this business cannot judge what is possible or what it costs without seeing the case, and a quote given blind is one the team has to take back",
    askOnce: true,
  },
];

/**
 * The knowledge entries that describe what the visitor is actually asking
 * about, joined into one string.
 *
 * This is the middle ground between two failures, both of which happened.
 * Feeding the WHOLE knowledge base in made every conversation look like a
 * multi-visit trip abroad, because the catalogue mentions implants and
 * airport transfers whatever the visitor came for. Reading only the
 * assistant's words missed the opposite case: a visitor saying "I lost all
 * my teeth, I need full mouth implants" is plainly a multi-visit case even
 * if the assistant spent its replies talking about crowns and brands.
 *
 * Matching is weighted by rarity. A word that appears in most entries —
 * "teeth" for a dental practice, "kitchen" for a fitter — says nothing
 * about which service is meant, and matching on it would drag the whole
 * catalogue back in. Only words that appear in a minority of entries
 * count, which is what makes "implants" select implant entries while
 * "whitening" selects whitening ones.
 */
/**
 * Words that carry conversation rather than meaning. They are ordinary
 * enough to appear in a business's material by chance, and matching on
 * them pulls in entries that have nothing to do with what was asked.
 */
export const CONVERSATIONAL_FILLER = new Set([
  "take", "takes", "taking", "good", "great", "sounds", "know", "tell",
  "like", "want", "wants", "need", "needs", "needed", "looking", "look",
  "thinking", "think", "interested", "please", "thanks", "thank", "hello",
  "hey", "yes", "yeah", "sure", "get", "got", "give", "make", "makes",
  "come", "coming", "say", "said", "see", "seen", "help", "helps", "time",
  "long", "more", "also", "just", "really", "very", "some", "any", "one",
  "two", "there", "here", "then", "than", "but", "not", "now", "out",
  "name", "number", "email", "whatsapp", "phone", "call",
]);

/**
 * How well each entry matches what the visitor asked for, rarity-weighted
 * and length-normalised. Separate from the cutoff, so a caller can apply
 * its own bar to the scores.
 */
function scoreEntries(userText: string, entries: KnowledgeEntryLike[]): number[] {
  if (entries.length === 0) return [];

  const entryWords = entries.map((e) => contentWords(`${e.title} ${e.content}`));

  const documentFrequency = new Map<string, number>();
  for (const words of entryWords) {
    Array.from(words).forEach((w) => {
      documentFrequency.set(w, (documentFrequency.get(w) ?? 0) + 1);
    });
  }

  const userWords = Array.from(contentWords(userText)).filter(
    (w) => !CONVERSATIONAL_FILLER.has(w)
  );

  return entryWords.map((words) => {
    const raw = userWords.reduce((total, word) => {
      if (!words.has(word)) return total;
      const df = documentFrequency.get(word) ?? 0;
      return df === 0 ? total : total + Math.log(entries.length / df);
    }, 0);
    return raw / Math.sqrt(Math.max(MIN_ENTRY_WORDS, words.size));
  });
}

export function selectRelevantEntries(
  userText: string,
  entries: KnowledgeEntryLike[],
  // How close to the best match an entry must score.
  //
  // Measured rather than guessed: swept against four real enquiries
  // (whitening, full-mouth implants, bare "implants", hair transplant),
  // 0.5 was the only value that failed — it let a whitening enquiry match
  // an implant case study on the shared word "teeth" and inherit "two
  // visits" from it. Everything from 0.6 up classified all four
  // correctly, so 0.7 sits clear of that edge.
  cutoffRatio = 0.7
): KnowledgeEntryLike[] {
  if (entries.length === 0) return [];

  const scores = scoreEntries(userText, entries);
  const best = Math.max(...scores);
  if (best <= 0) return [];

  // Relative, not absolute. An absolute bar let a whitening enquiry match
  // an implant case study on the single word "teeth" — shared vocabulary
  // for a dental practice — and inherit "two visits" from it. Requiring a
  // score near the best match means an incidental word cannot drag an
  // unrelated entry in alongside a strong one.
  return entries.filter((_, i) => scores[i] >= best * cutoffRatio);
}

/** The same selection, flattened — used where only the text matters. */
export function selectRelevantKnowledge(
  userText: string,
  entries: KnowledgeEntryLike[]
): string {
  return selectRelevantEntries(userText, entries)
    .map((e) => `${e.title} ${e.content}`)
    .join(" ");
}

const CLOSING_CUES = [
  /\bteam will\b/i,
  /\bwill (?:review|be in touch|follow up|reach out|get back)\b/i,
  /\bbe in touch\b/i,
  /\bget back to you\b/i,
  /\bfollow up with you\b/i,
  /\breach out to you\b/i,
];

/**
 * Whether the assistant has already told them the team will follow up.
 *
 * Without this the close instruction fires again on every later turn, and
 * a visitor who keeps volunteering useful details gets the same sign-off
 * three times in a row, which reads as broken rather than polite.
 */
export function hasAlreadyClosed(history: ChatTurn[]): boolean {
  return history
    .filter((t) => t.role === "assistant")
    .some((t) => CLOSING_CUES.some((cue) => cue.test(t.content)));
}

export type CoverageGap = { id: string; need: string; because: string };

export type Coverage = {
  /** Dimensions that actually apply to this case. */
  relevant: string[];
  /** Of those, the ones the visitor has not addressed. */
  gaps: CoverageGap[];
};

/**
 * Which decision-relevant details apply here, and which are still missing.
 *
 * Relevance is judged from THIS CONVERSATION only — never from the
 * business's whole knowledge base. That distinction is the whole fix: the
 * knowledge base is a catalogue of everything the business can do, so a
 * clinic that offers implants (two visits) and airport transfers would
 * trigger travel questions on every conversation, including a walk-in
 * asking about a same-day whitening appointment. It did exactly that.
 *
 * The knowledge base still drives this, just transitively and correctly:
 * the assistant only says "two visits, four months apart" about a case
 * because the stored material told it so. Reading the assistant's words
 * scopes that knowledge to the person actually being spoken to.
 */
export function assessCoverage(
  history: ChatTurn[],
  entries: KnowledgeEntryLike[] = [],
  /**
   * Which dimensions this BUSINESS calls for, decided by meaning rather
   * than by wording (lib/coverage-relevance.ts).
   *
   * Passed in because relevance is a property of the tenant, not of the
   * conversation: a clinic whose work spans two visits needs travel
   * dates asked whatever language the visitor writes in. Inferring it
   * from the words of a conversation meant coverage fired in 1 of 6
   * languages on the identical case.
   *
   * Omitted, the old word-matching applies - which keeps every existing
   * pure-function test meaningful.
   */
  relevantFor?: ReadonlySet<string>,
  /**
   * What the visitor has ALREADY told us, read by a model rather than by
   * English word matching (lib/coverage-answered.ts).
   *
   * Measured on the identical case in six languages with the visitor
   * answering dates, duration and origin in each: only English noticed,
   * so the other five were asked again immediately after answering.
   *
   * Undefined means the model could not be asked, and the old word
   * matching applies - which is exactly today's behaviour, not worse.
   */
  answeredFor?: ReadonlySet<string>,
  /** What to ask this visitor to send, in the owner's words (lib/photo-request.ts). Absent: the neutral need. */
  photoAsk?: string
): Coverage {
  const assistantText = history
    .filter((t) => t.role === "assistant")
    .map((t) => t.content)
    .join(" ");
  const userText = history
    .filter((t) => t.role === "user")
    .map((t) => t.content)
    .join(" ");

  // What the work involves: how the assistant has described it, plus what
  // the business's own material says about the thing the visitor asked
  // for. Either alone leaves a hole — see selectRelevantKnowledge.
  const caseText = `${assistantText} ${selectRelevantKnowledge(userText, entries)}`;

  const relevantDimensions = COVERAGE_DIMENSIONS.filter((d) => {
    // A dimension read from the CASE is a fact about the business, so the
    // caller's answer wins when it has one. A dimension read from the
    // VISITOR - whether THIS person is travelling - is still read from
    // what they said, because no property of the clinic can tell us that
    // and asking a local walk-in where they are flying from is exactly
    // the wrong question.
    if (d.source === "case" && relevantFor) return relevantFor.has(d.id);
    // A visitor-sourced dimension whose answer we already have is
    // plainly relevant - they told us. Without this, "origin" stayed
    // silent outside English because its trigger looks for English
    // travel words, so it was never asked rather than asked twice.
    if (d.source === "user" && answeredFor?.has(d.id)) return true;
    const subject = d.source === "user" ? userText : caseText;
    return d.trigger.test(subject);
  });

  const askedTwice = (d: CoverageDimension) =>
    !!d.asked && history.filter((t) => t.role === "assistant" && d.asked!.test(t.content)).length >= 2;

  return {
    relevant: relevantDimensions.map((d) => d.id),
    gaps: relevantDimensions
      .filter((d) => {
        if (askedTwice(d)) return false;
        // An askOnce dimension with no classifier answer stays quiet. Its
        // English fallback cannot see a refusal written in Arabic, so
        // leaving it on would hold the close open for ever rather than
        // ask one question too many. Missing the ask costs a photo;
        // getting it wrong costs the whole conversation.
        if (d.askOnce && !answeredFor) return false;
        return answeredFor ? !answeredFor.has(d.id) : !d.covered.test(userText);
      })
      .map(({ id, need, because }) => ({
        id,
        need: id === "photos" && photoAsk ? `${photoAsk} (the owner's own words; say it in the visitor's language), so the team can actually see what they are dealing with` : need,
        because,
      })),
  };
}

// ─────────────────────────────────────────────────────────────────────
// Engagement, significance, and what is still worth telling them
//
// Everything above this point is a brake. That imbalance was itself the
// bug: with only brakes, the assistant became a well-mannered form —
// polite, responsive, and completely uninteresting. A visitor who had
// lost all his teeth, showed no impatience and no urgency, was asked
// which month, how many days, and about health conditions, one after the
// other, and was never told a single thing about the clinic worth
// remembering.
//
// The product's whole premise is that the visitor should feel familiar
// with THIS business by the time a person calls them. Collecting a phone
// number well is a lead form. So the signals below exist to answer the
// opposite question from the ones above: is this person relaxed and
// curious, does their case warrant building real confidence, and what is
// there left to tell them?
// ─────────────────────────────────────────────────────────────────────

const RECEPTIVE_CUES = [
  /\b(?:sounds?|looks?) (?:good|great|interesting|promising)\b/i,
  /\b(?:that'?s |very |really )?(?:interesting|helpful|reassuring|impressive|amazing|great|good to know)\b/i,
  /\btell me more\b/i,
  /\bi'?d like to (?:know|hear|see)\b/i,
  /\b(?:yes|yeah|sure|ok|okay|perfect|nice|wow)\b/i,
  /\bwhat about\b/i,
  /\bhow (?:do|does|long|many)\b/i,
];

/**
 * A message long enough that they are explaining rather than
 * acknowledging.
 *
 * Counted in WORDS, not characters. The old 55-character bar was written
 * against English, and Chinese says in about 30 characters what English
 * needs 55 for - so a visitor explaining their situation at length in
 * Chinese read as a one-word acknowledgement and engagement came back
 * false, silencing everything downstream of it. Measured at the time:
 * Chinese sat at 0 of 4 opportunities while English and Arabic reached
 * 3 of 4.
 */
const ELABORATION_WORDS = 10;

export type EngagementSignal = {
  engaged: boolean;
  reasons: string[];
};

/**
 * Whether the visitor is relaxed and interested — the mirror of
 * detectImpatience, and the signal the system was missing entirely.
 *
 * Requires the absence of every brake: someone who is frustrated or
 * stepping back is not "engaged" however long their message is. That
 * mutual exclusion is what stops the accelerator and the brakes from
 * both firing on the same turn.
 */
export function detectEngagement(history: ChatTurn[]): EngagementSignal {
  const userMessages = history.filter((t) => t.role === "user").map((t) => t.content);
  if (userMessages.length === 0) return { engaged: false, reasons: [] };

  if (detectImpatience(history).impatient || hesitationApplies(detectHesitation(history).hesitating, history)) {
    return { engaged: false, reasons: [] };
  }

  const latest = userMessages[userMessages.length - 1];
  const recent = userMessages.slice(-3);
  const reasons: string[] = [];

  // Any script's question mark. "?" alone missed Arabic's and CJK's,
  // which is the same ASCII assumption fixed in lib/punctuation.ts.
  if (recent.some((m) => CONTAINS_QUESTION.test(m))) {
    reasons.push("they are asking questions back");
  }
  if (recent.some((m) => countWords(m) >= ELABORATION_WORDS)) {
    reasons.push("they are explaining their situation rather than replying in one word");
  }
  if (RECEPTIVE_CUES.some((cue) => cue.test(latest))) {
    reasons.push("their replies are receptive");
  }

  return { engaged: reasons.length > 0, reasons };
}

/**
 * Topics relevant to this visitor that the assistant has NOT yet drawn
 * on, as their titles.
 *
 * The direct counterpart to offer de-duplication. That tells the model
 * what it has already said so it stops repeating; this tells it what it
 * still has, so it has something to say. Without it the assistant runs
 * out of material and falls back to asking questions.
 */
/** Length-normalisation floor — see the scoring comment above. */
const MIN_ENTRY_WORDS = 25;



/**
 * Topics relevant to this visitor that the assistant has not yet drawn
 * on, as their titles.
 *
 * Knows nothing about images. It once ordered topics by whether a photo
 * happened to be attached to them, which is how a visitor asking about
 * price was told about the gallery.
 */
export function findUnsharedTopics(
  history: ChatTurn[],
  entries: KnowledgeEntryLike[],
  limit = 5
): string[] {
  const userText = history
    .filter((t) => t.role === "user")
    .map((t) => t.content)
    .join(" ");
  const assistantText = history
    .filter((t) => t.role === "assistant")
    .map((t) => t.content)
    .join(" ");

  const relevant = selectRelevantEntries(userText, entries);
  if (relevant.length === 0) return [];

  const saidWords = contentWords(assistantText);

  return relevant
    .filter((entry) => {
      // An entry counts as already used when the assistant has echoed a
      // meaningful share of its distinctive wording.
      const words = Array.from(contentWords(`${entry.title} ${entry.content}`)).filter(
        (w) => !CONVERSATIONAL_FILLER.has(w)
      );
      if (words.length === 0) return false;
      return words.filter((w) => saidWords.has(w)).length / words.length < 0.3;
    })
    .map((e) => e.title)
    .filter(Boolean)
    .slice(0, limit);
}

const LOGISTICS_QUESTION =
  /\b(?:when|which month|what month|how long|how many days|dates?|stay|travel|travelling|flying|coming|health conditions?|medications?|allergies)\b/i;

/**
 * How many of the assistant's last three replies ended in a logistics
 * question.
 *
 * This is the brake on the brakes. Three of these in a row is exactly
 * what turned a high-value conversation into an intake form, and it is
 * plainly countable — so it is counted rather than discouraged.
 */
export function countRecentLogisticsQuestions(history: ChatTurn[]): number {
  return history
    .filter((t) => t.role === "assistant")
    .slice(-3)
    .filter((t) => t.content.includes("?") && LOGISTICS_QUESTION.test(t.content)).length;
}

// ─────────────────────────────────────────────────────────────────────
// Reply shape
//
// Every reply in a twelve-turn conversation had the same shape, and
// telling the model to "let your replies look different" did nothing
// measurable — like every other soft instruction about form this codebase
// has tried. Shape is countable, so it is counted: the last two replies
// are measured and, when they match, the model is told so as a fact, with
// the specific change that would break the pattern.
// ─────────────────────────────────────────────────────────────────────

export type ReplyShape = {
  /** 3 stands for three or more. */
  paragraphs: 1 | 2 | 3;
  endsWithQuestion: boolean;
  length: "short" | "medium" | "long";
  words: number;
};

/** Word counts that bound the length bands, taken from measured replies (mean 65, sd 32). */
const SHORT_MAX_WORDS = 35;
const MEDIUM_MAX_WORDS = 90;

export function shapeOf(text: string): ReplyShape {
  const trimmed = text.trim();
  const paragraphCount = trimmed.split(/\n\s*\n+/).filter((p) => p.trim()).length;
  // countWords, not a whitespace split: Chinese and Japanese separate
  // no words with spaces, so splitting returned 1 for a whole paragraph
  // and every length band below took the wrong branch on every turn.
  const words = countWords(trimmed);
  return {
    paragraphs: paragraphCount >= 3 ? 3 : paragraphCount <= 1 ? 1 : 2,
    endsWithQuestion: ENDS_WITH_QUESTION.test(trimmed),
    length: words <= SHORT_MAX_WORDS ? "short" : words <= MEDIUM_MAX_WORDS ? "medium" : "long",
    words,
  };
}

/**
 * The shape the assistant's last two replies share, or null when they
 * differ.
 *
 * They match on paragraph count and on whether they end in a question —
 * the two things a reader actually registers as sameness. Length band is
 * reported but not required to match, because 60 and 95 words in the same
 * two-paragraphs-then-a-question mould read as the same reply twice, and
 * requiring the band too would hide exactly that.
 *
 * The opening greeting is not a reply and is not counted.
 */
/** The assistant's most recent reply, excluding the opening greeting. */
function lastAssistantReply(history: ChatTurn[]): string | null {
  const firstUser = history.findIndex((t) => t.role === "user");
  if (firstUser < 0) return null;
  const replies = history.slice(firstUser).filter((t) => t.role === "assistant");
  return replies.length > 0 ? replies[replies.length - 1].content : null;
}

export function detectRepeatedShape(
  history: ChatTurn[]
): { shape: ReplyShape; previous: ReplyShape } | null {
  const firstUser = history.findIndex((t) => t.role === "user");
  if (firstUser < 0) return null;

  const replies = history.slice(firstUser).filter((t) => t.role === "assistant");
  if (replies.length < 2) return null;

  const previous = shapeOf(replies[replies.length - 2].content);
  const shape = shapeOf(replies[replies.length - 1].content);

  if (shape.paragraphs !== previous.paragraphs) return null;
  if (shape.endsWithQuestion !== previous.endsWithQuestion) return null;
  return { shape, previous };
}

/**
 * The concrete changes that would break a repeated shape, or none.
 *
 * Specific rather than "vary it", because the vague version is the one
 * that was measured doing nothing. A question is never taken away when
 * the conversation needs one — a coverage gap has to be asked about, and
 * form does not outrank substance.
 */
export function shapeChanges(repeated: ReplyShape, previous: ReplyShape, questionNeeded: boolean): string[] {
  const changes: string[] = [];
  if (repeated.endsWithQuestion && !questionNeeded) {
    changes.push("end it on a statement rather than a question");
  }
  if (repeated.paragraphs >= 2) {
    changes.push("keep it to a single paragraph");
  }
  if (repeated.length === "long" && previous.length === "long") {
    changes.push("make it clearly shorter than the last two");
  }
  if (
    changes.length === 0 &&
    repeated.endsWithQuestion &&
    repeated.length === "short" &&
    previous.length === "short"
  ) {
    // Two bare questions in a row, and another is needed: the pattern to
    // break is the bareness, not the question.
    changes.push("give the question a sentence of substance before it rather than asking it on its own");
  }
  return changes;
}

function describeShape(shape: ReplyShape): string {
  const paragraphs =
    shape.paragraphs === 1 ? "a single paragraph" : shape.paragraphs === 2 ? "two paragraphs" : "three or more paragraphs";
  return `${paragraphs} ${shape.endsWithQuestion ? "ending in a question" : "ending on a statement"}`;
}

/**
 * Whether closing has become likely — contact details given, or a photo
 * sent. This is the moment the coverage check has to bite, and it is
 * exactly where it failed: the assistant wrapped up as soon as a photo
 * arrived.
 */
export function isNearingClose(history: ChatTurn[]): boolean {
  if (hasContactDetails(history)) return true;
  return history.some((t) => t.role === "user" && t.content.includes("[Photo attached:"));
}

/**
 * The per-turn state block appended to the system prompt, or null when
 * there is nothing worth saying.
 *
 * This must be appended AFTER the cached prefix, never inside it: it
 * changes on every turn, so folding it into the cached block would
 * invalidate the cache on every message and undo the saving that caching
 * exists for.
 */
/** Enough exchange to have understood the case, so a number given early can't trigger a close. */
const MIN_TURNS_BEFORE_CLOSING = 3;

export function buildConversationStateBlock(
  history: ChatTurn[],
  entries: KnowledgeEntryLike[] = [],
  /**
   * What the visitor's latest message is doing, read by a model.
   *
   * Replaces the keyword lists that used to answer this. Those scored
   * ZERO recall on every signal in Arabic, Russian, Chinese, Turkish and
   * Spanish - not degraded, zero - so hesitation and impatience were
   * simply never detected for any visitor not writing English, and every
   * instruction that depended on them was dead.
   *
   * Absent means "we do not know", never "no". A turn whose signals did
   * not arrive inside their budget behaves exactly as every non-English
   * turn behaved until now.
   */
  signals: { hesitation: boolean; impatience: boolean; direct_request: boolean } | null = null,
  /** Coverage dimensions this business calls for; see assessCoverage. */
  relevantFor?: ReadonlySet<string>,
  /** What the visitor has already answered; see assessCoverage. */
  answeredFor?: ReadonlySet<string>,
  /**
   * What a reply to a price question must offer, decided once by
   * decidePriceStep (lib/price-next-step.ts) so this block and the check
   * after the reply agree.
   */
  priceStep: PriceStep = { kind: "none" },
  /**
   * Facts from the business's own material that bear on what the visitor
   * just asked, chosen by code (selectBusinessFacts, lib/business-facts.ts).
   * Empty on most turns: the route asks only when the visitor asked
   * something, is not stepping back, and has not given contact details.
   */
  businessFacts: string[] = [],
  /**
   * The lead detail to ask for this turn, decided by nextLeadStep
   * (lib/lead-steps.ts). While one is due, nothing in this block may tell
   * the model to stop asking: the step is the question.
   */
  leadStep: LeadStep = null,
  /** What they just told us about their situation, to reflect back. */
  reflection: string | null = null,
  /** No step this turn, and the reply must still end on something they can answer. */
  mustLead = false,
  /** What the visitor has already given: never asked again. */
  collected: LeadItem[] = [],
  /** When the team may be named this turn; see lib/team-mentions.ts. Absent: no line. */
  teamAllowed: { handoff: boolean; closing: boolean } | null = null,
  /** What to ask this visitor to send, in the owner's words; absent: the neutral default. */
  photoAsk?: string
): string | null {
  const offers = extractPriorOffers(history);
  const impatience = signals
    ? { impatient: signals.impatience, reasons: signals.impatience ? ["they sound frustrated"] : [] }
    : detectImpatience(history);
  const read = signals
    ? {
        hesitating: signals.hesitation,
        // The count still comes from the transcript: how MANY times they
        // have stepped back is a property of the conversation, not of
        // this message, and the instruction escalates on repetition.
        occurrences: signals.hesitation ? detectHesitation(history).occurrences || 1 : 0,
      }
    : detectHesitation(history);
  const hesitation = hesitationApplies(read.hesitating, history) ? read : { hesitating: false, occurrences: 0 };
  const engagement = detectEngagement(history);
  const contactKnown = hasContactDetails(history);
  const alreadyClosed = hasAlreadyClosed(history);
  const userTurns = history.filter((t) => t.role === "user").length;

  const unshared = engagement.engaged ? findUnsharedTopics(history, entries) : [];
  const logisticsRun = countRecentLogisticsQuestions(history);


  // Coverage is suppressed while they are hesitating: chasing case
  // details from someone stepping back is exactly the pressure the
  // hesitation rules exist to prevent.
  const checkCoverage = isNearingClose(history) && !hesitation.hesitating;
  const { gaps } = checkCoverage
    ? assessCoverage(history, entries, relevantFor, answeredFor, photoAsk)
    : { gaps: [] as CoverageGap[] };

  // Nothing left to establish, and the lead is reachable. Silence here is
  // not neutral — left without an instruction the assistant filled the
  // space by pitching the implant brand again and offering another photo,
  // after everything had already been captured.
  const readyToClose =
    checkCoverage &&
    gaps.length === 0 &&
    contactKnown &&
    userTurns >= MIN_TURNS_BEFORE_CLOSING;

  // Form only matters once substance is settled. Impatience, hesitation
  // and closing each already dictate what the reply must look like — a
  // direct answer, a warm step back, a sign-off — and a note about
  // paragraph counts on top of those is noise at best and a contradiction
  // at worst.
  const repeated =
    impatience.impatient || hesitation.hesitating || readyToClose
      ? null
      : detectRepeatedShape(history);
  // The statement nudge used to carry one exception: a suggested photo
  // offer was allowed to end on a question, because offering to show
  // something is a genuinely different reply shape. With image sending
  // gone there is no exception left, and the nudge applies plainly.
  const breakShape = repeated
    ? shapeChanges(repeated.shape, repeated.previous, gaps.length > 0 || leadStep !== null)
    : [];

  // Did the LAST reply ask the reader to absorb more than one turn's
  // worth? Counted, not judged — see lib/reply-density.ts.
  //
  // Reactive on purpose, and that is a real limitation: the first wall
  // is not prevented, only the second. The standing instruction in the
  // behaviour prompt is what aims at the first, and this is what stops
  // it becoming a habit — the same division of labour as reply shape,
  // where "let your replies look different" moved nothing on its own and
  // stating the repetition as a fact moved it.
  const lastReply = lastAssistantReply(history);
  const overloaded = lastReply ? isOverloaded(lastReply) : false;

  if (
    offers.length === 0 &&
    !impatience.impatient &&
    !hesitation.hesitating &&
    gaps.length === 0 &&
    !readyToClose &&
    logisticsRun < 2 &&
    breakShape.length === 0 &&
    !overloaded &&
    priceStep.kind === "none" &&
    (businessFacts.length === 0 || hesitation.hesitating) &&
    leadStep === null &&
    reflection === null &&
    !mustLead
  ) {
    return null;
  }

  const lines: string[] = ["CONVERSATION STATE (computed, this turn only)"];

  if (offers.length > 0) {
    lines.push(
      "",
      "You have ALREADY made these offers in this conversation:",
      ...offers.map((o) => `  • "${o}"`),
      "",
      // Polarity flips with engagement. For a receptive visitor "offer
      // nothing" is the wrong default — it is how the assistant ran out
      // of things to say and fell back to interrogating.
      // The engaged branch used to promise "there is more below that you
      // have not shown them yet" whether or not anything remained. Told
      // that with an empty catalogue left, the assistant has nowhere to
      // go but repetition or invention — the same defect as telling it
      // it may offer an image while sending none. Only claim there is
      // more when there is.
      // While a lead step is due, "offer nothing" is the instruction that
      // stalled the passive visitor of 2026-11-29: every open question the
      // assistant had asked was listed here as an offer already made, and
      // a reply to "ok" was told to offer nothing.
      leadStep
        ? "Do not repeat these offers word for word. The next step below is what to ask this turn."
        : engagement.engaged && unshared.length > 0
        ? "Do not make any of these offers again — they have been heard. Offer something DIFFERENT instead: there is more below that you have not shown them yet."
        : "Do not make any of these offers again. They have been heard. If the visitor wanted to take one up, they would have. Offer something different, or — more often the better choice — offer nothing and simply continue the conversation."
    );
  }

  // The interest-building section used to sit here: "You have NOT yet
  // told them about: <list>. Share one of these now." It is gone.
  //
  // It fired on eight turns in twelve and read as an order to bolt the
  // next topic onto every reply, which is exactly what made conversations
  // uniform. It also listed knowledge-base TITLES as things to say, and
  // for a real tenant those titles are SEO headings — the model was being
  // instructed to work "Get a Celebrity Smile in the Heart of Istanbul,
  // Shine Like a Star!" into a conversation with a man who had gone ten
  // years without teeth.
  //
  // Measurement said it was not even the main cause: suppressing it moved
  // the two-paragraph rate 6 points, while removing the category
  // checklist it echoed moved it 25. It was the state-block twin of that
  // checklist, so it went with it.

  if (logisticsRun >= 2) {
    lines.push(
      "",
      `Your last ${logisticsRun} replies each ended in a logistics question — dates, length of stay, health, travel. Do not ask another one in this reply. Tell them something worth knowing about the business instead, and let the next detail come up naturally afterwards.`
    );
  }

  if (repeated && breakShape.length > 0) {
    const { shape, previous } = repeated;
    const [first, ...rest] = breakShape;
    const change = [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(", and ");
    lines.push(
      "",
      `Your last two replies had the same shape as each other: ${describeShape(shape)}, at ${previous.words} and ${shape.words} words. Give this reply a different shape — ${change}.`,
      "This is about form only. Say whatever this moment actually needs; just do not say it in that same mould a third time."
    );
  }

  if (overloaded && lastReply) {
    const d = replyDensity(lastReply);
    const what: string[] = [];
    if (d.units > 0) what.push(`${d.units} separate facts (names and figures)`);
    if (d.blocks > 2) what.push(`${d.blocks} separate lines`);
    lines.push(
      "",
      `Your last reply carried ${what.join(" across ")}. That is more than one reply's worth, and on a phone most of it was skimmed.`,
      "Make this one noticeably lighter: one idea, in prose, with no list and no more than a couple of specifics. Whatever else you were going to cover is still there for when they ask."
    );
  }

  if (impatience.impatient) {
    lines.push(
      "",
      `The visitor appears impatient or frustrated: ${impatience.reasons.join("; ")}.`,
      "For this reply: answer what they actually asked, directly and first. Do not ask a new question, do not introduce a new topic, do not mention any other service, and do not make an offer. If you genuinely cannot answer, say so plainly and tell them you will have the team confirm it — do not deflect into something else."
    );
  }

  // What this business can say about the question just asked, chosen by
  // meaning from its own material rather than left to the model, which on
  // gpt-6.1-terra drew on it in 0.6 distinct facts per conversation
  // against Sonnet's 3.5. Stated as material to use, not an order: the
  // section it replaces in spirit ("Share one of these now") fired on 8
  // turns in 12, listed SEO titles, and made replies uniform. These are
  // the entries' own sentences, on a fraction of turns, at most two.
  if (businessFacts.length > 0 && !hesitation.hesitating) {
    lines.push(
      "",
      "From this business's own material, bearing on what they just asked:",
      ...businessFacts.map((f) => `- ${f}`),
      "If one of these answers their question or makes your reply more concrete, use it in your own words and in their language. One is usually enough, two at most. Never list them, and never add a fact that is not in the material."
    );
  }

  // The next lead detail, decided in code (lib/lead-steps.ts).
  if (reflection) lines.push(...reflectionLines(reflection));
  if (leadStep) lines.push(...leadStepLines(leadStep, photoAsk));
  else if (mustLead) lines.push("", LEAD_LINE);
  lines.push(...collectedLines(collected));
  // Closed asks (docs/conversation-spec.md): said in the state block, and
  // enforced after the reply (withoutContactAsks, withoutPhotoMentions).
  if (numberRefused(history)) {
    lines.push("", "The visitor declined to give a number. Never ask for a number, WhatsApp, e-mail or any contact detail again, in any form, and do not say the team will call them. Keep helping with what they ask.");
  }
  if (photoPutOff(history)) {
    lines.push("", "The visitor did not send the photo. Do not mention a photo, a picture, a document or a scan again unless they bring it up.");
  }
  if (teamAllowed) lines.push(
      ...teamLines(teamAllowed),
      ...saidLines(history),
      ...photoHoldLines(contactOpen(history, { contact: collected.includes("contact") }, requiredLeadItems(relevantFor)), visitorOfferedPhoto(history))
    );

  // Hesitation. Three outcomes, and which one applies is a fact rather
  // than a judgement call, so it is decided here and stated plainly.
  if (hesitation.hesitating) {
    if (hesitation.occurrences > 1) {
      lines.push(
        "",
        "The visitor has now expressed hesitation more than once. They have heard everything they need. Acknowledge warmly, thank them, make no offer, ask no question, and end your message. Do not try again — a second attempt after a second hesitation reads as pressure and loses the goodwill you still have."
      );
    } else if (contactKnown) {
      lines.push(
        "",
        "The visitor is hesitating, and they have ALREADY given contact details. The lead is safe and the team can follow up, so there is nothing left to secure. Acknowledge it genuinely, tell them there is no rush, and confirm the team will be there when they are ready. No pitch, no facts, no offer, no question. End your message there."
      );
    } else {
      lines.push(
        "",
        "The visitor is hesitating and has NOT given any contact details yet. This is the one moment where backing off silently loses them entirely — there would be no way to reach them again.",
        "Make exactly ONE gentle attempt, in this reply only. It must be a concrete, low-commitment offer whose natural result is them sharing a WhatsApp number or equivalent — for example inviting them to send a photo so the team can prepare a no-obligation assessment and send it over whenever they are ready.",
        "FORBIDDEN in this reply: restating the business's credentials, experience or years in operation; listing benefits again; repeating any offer already made; asking what is holding them back; or pressing them to decide. They have already closed mentally, and answering hesitation with a re-pitch is the single worst response available. Keep it short, warm, and free of any obligation."
      );
    }
  }

  // The lead step's own ending (lib/lead-steps.ts) supersedes the close
  // and the checklist below: the next step is stated once, then the
  // conversation may end. Both at once told the reply to say "the team
  // will follow up" and not to.
  const leadWrapping = leadStep?.item === "next" || leadStep?.item === "wind_down";
  if (leadWrapping) {
    // nothing: the lead step's line says it
  } else if (readyToClose && alreadyClosed) {
    // They are still talking after the hand-off line. Repeating it is
    // what made three identical sign-offs in a row.
    lines.push(
      "",
      "You have ALREADY told them the team will follow up, and they are still sharing useful details. Do not say it again — repeating a closing line every turn reads as broken.",
      "Simply acknowledge what they have just told you, briefly and warmly, in a way that shows you registered the specific thing they said. One or two sentences. No closing line, no new information, no offer, no question."
    );
  } else if (readyToClose) {
    lines.push(
      "",
      "Everything the team needs for this case is now captured, and you have a way to reach them. Close the conversation warmly in this reply: thank them, tell them the team will review it and follow up, and end there.",
      "This overrides the checklist: it does NOT matter that categories remain uncovered. The conversation is finished. Do not say you want to share a few things first, and do not work through anything further.",
      "FORBIDDEN in this reply: introducing any new fact about the business, naming brands or warranties, mentioning another service, making any offer including showing a photo or video, or asking another question. There is nothing left to gather, so anything you add now is a pitch to someone who has already agreed — it reads as selling and it is the wrong note to end on."
    );
  }

  // A price question gets a concrete next step. Decided in code from the
  // classifier's asks_about_price and the transcript; see
  // lib/price-next-step.ts for why, and for what follows if the reply
  // leaves it out anyway.
  lines.push(...priceStepLines(priceStep, impatience.impatient));

  if (gaps.length > 0 && !leadWrapping) {
    const next = gaps[0];
    lines.push(
      "",
      "This conversation is close to the point of handing over to the team, but the case is NOT yet complete. Still missing:",
      ...gaps.map((g) => `  • ${g.need}`),
      "",
      `Do NOT wrap up, close, or say the team will follow up until these are covered. The next one to establish is ${next.need}, because ${next.because}.`
    );

    // How to ask depends on the visitor. Interrogating an engaged person
    // is what made a high-value conversation read like an intake form;
    // drawing it out for someone impatient is worse.
    //
    // This used to point at "the list above" — the unshared-topics list,
    // which no longer exists. It says what it means now instead, which is
    // also a better instruction: give the detail a reason before you ask
    // for it, rather than reciting a topic to earn the right to.
    if (engagement.engaged) {
      lines.push(
        "Do not ask it as a bare logistics question, and never ask two of those in a row. Give it a reason first — a sentence on why it changes what the team can do for them — and let the question follow from that. A detail is easy to give once it is clear why it matters."
      );
    } else {
      lines.push(
        "Ask it as one natural question, not a list, and not alongside anything else."
      );
    }
  }

  return lines.join("\n");
}
