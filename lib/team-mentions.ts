// "The team" is for two moments only.
//
// Live tests of 2026-12-18 (test-clinic, prof-clinic): "our team will
// assess…", "the team would need to confirm…", "our dental team can
// consider your photo…" in almost every reply. The visitor hears that
// nobody they are talking to will deal with them, and stops sharing. The
// assistant walks with them step by step as "we" (the name, the photo,
// understanding the situation) and hands off only
//   (a) when it cannot answer or decide from the business facts and a
//       person must confirm ("I can only stay 3 days" -> "the team will
//       confirm what is possible"), and
//   (b) in the closing next-step sentence ("our team will contact you on
//       the number you gave").
// Industry-neutral: team, staff, doctor, specialist, agent, consultant,
// adviser and their equivalents, in the seven languages.
//
// Enforced in code: a state-block line says it, and after the reply the
// sentences outside (a) and (b) are removed (or, in English, said as "we").
// (a) is the existing answer-gap gate, shouldJudge: the classifier already
// reads whether the visitor asked for something the business may not
// answer. The judge itself (judgeAnswerGap) runs after the reply, over the
// whole knowledge base, at a model call a turn, so it cannot decide this.
//
// Pure. Tested in scripts/test-team-mentions.ts.

import { NEXT_STATED } from "./lead-steps";
import { splitSentences } from "./punctuation";
import { asWe, isFiller } from "./team-rewrite";

// Latin scripts need word boundaries ("staff", not "staffing"); the others
// have no spaces to bound on, so their words are matched as they come.
const LATIN = [
  // English
  "teams?", "staff", "doctors?", "dentists?", "surgeons?", "specialists?", "experts?", "agents?", "consultants?", "advis[eo]rs?",
  "coordinators?", "clinicians?", "physicians?", "representatives?", "colleagues?", "nurses?", "therapists?",
  // Spanish
  "equipos?", "m[eé]dic[oa]s?", "doctor[ae]s?", "especialistas?", "personal", "asesor(?:es|as?)?", "expert[oa]s?", "agentes?",
  "coordinador(?:es|a)?", "cirujan[oa]s?", "consultor(?:es|a)?", "representantes?",
  // Turkish
  "ek[ib]\\w*", "doktor\\w*", "uzman\\w*", "personel\\w*", "dan[ıi]şman\\w*", "temsilci\\w*", "hekim\\w*", "cerrah\\w*", "koordinatör\\w*", "yetkili\\w*",
].join("|");
const OTHER = [
  // Arabic
  "فريق", "طبيب", "أطباء", "اطباء", "أخصائي", "اخصائي", "متخصص", "مختص", "خبير", "خبراء", "موظف", "مستشار", "ممثل", "دكتور", "الدكتور", "جراح", "طاقم",
  // Russian
  "команд", "врач", "доктор", "специалист", "эксперт", "сотрудник", "персонал", "менеджер", "консультант", "координатор", "агент", "стоматолог", "хирург",
  // Chinese
  "团队", "團隊", "医生", "醫生", "医师", "醫師", "专家", "專家", "专科", "工作人员", "工作人員", "顾问", "顧問", "客服", "同事", "牙医", "牙醫", "经纪人", "經紀人",
  // Japanese
  "チーム", "スタッフ", "医師", "ドクター", "専門家", "担当者", "担当医", "歯科医", "コンサルタント", "アドバイザー", "外科医",
].join("|");

export const TEAM_MENTION = new RegExp(`(?<![\\p{L}])(?:${LATIN})(?![\\p{L}])|${OTHER}`, "iu");
const TEAM_MENTION_ALL = new RegExp(TEAM_MENTION.source, "giu");

/** How many times a text mentions a team, a doctor, specialists, staff… */
export function teamMentionCount(text: string): number {
  return (text.match(TEAM_MENTION_ALL) ?? []).length;
}

export const MAX_HANDOFF_REPLIES = 2;

/** Replies that already handed off (a team mentioned outside the closing sentence). */
export function handoffsSoFar(assistantReplies: string[]): number {
  return assistantReplies.filter((r) =>
    splitSentences(r).some((s) => TEAM_MENTION.test(s) && !NEXT_STATED.test(s))
  ).length;
}

/**
 * The state block's lines: say it as "we", and when a hand-off is allowed.
 * Fixed text; what to say, not how to sound.
 */
export function teamLines(allowed: { handoff: boolean; closing: boolean }): string[] {
  const lines = [
    "",
    "Speak as \"we\" and walk the visitor through the steps yourself: take their name, ask for the photo, understand their situation. Do NOT mention the team, the doctor, specialists, agents or staff to say that someone else will assess, review, consider or decide.",
    "A safety caveat stays, said as \"we\": we cannot promise a treatment is suitable until we have seen their case (\"we'd need to see your photos first\"), never \"our team would need to assess\".",
  ];
  if (allowed.handoff) {
    lines.push("The visitor asked for something you cannot answer or decide from the business facts: in that one case say a person from the team will confirm it, once, in one short clause.");
  }
  if (allowed.closing) {
    lines.push("The closing next-step sentence may say the team will contact them on the number they gave.");
  }
  return lines;
}

export type TeamCheck = { reply: string; dropped: string[]; rewritten: string[]; kept: string[] };

/**
 * The reply with team mentions kept only where they are allowed.
 *   closing: this turn is the closing next-step, so the sentence that
 *            states it (NEXT_STATED) stays;
 *   handoff: the visitor asked something the business may not answer, so
 *            one hand-off stays.
 * Everything else is said as "we" in the language it is in, or, when no
 * common shape fits, kept as it is; only pure filler is dropped. A reply that would be left empty is returned as it was.
 */
export function withoutTeamMentions(reply: string, allowed: { handoff: boolean; closing: boolean }): TeamCheck {
  if (!TEAM_MENTION.test(reply)) return { reply, dropped: [], rewritten: [], kept: [] };
  const dropped: string[] = [];
  const rewritten: string[] = [];
  const kept: string[] = [];
  let handoffKept = false;
  const lines = reply.split(/(\n+)/).map((line) => {
    if (/^\n+$/.test(line) || !TEAM_MENTION.test(line)) return line;
    return splitSentences(line)
      .map((sentence) => {
        if (!TEAM_MENTION.test(sentence)) return sentence;
        if (allowed.closing && NEXT_STATED.test(sentence)) return sentence;
        if (allowed.handoff && !handoffKept) {
          handoffKept = true;
          return sentence;
        }
        // The closing next step stated anywhere else is a second or early
        // announcement: gone, not said as "we".
        if (NEXT_STATED.test(sentence)) {
          dropped.push(sentence);
          return "";
        }
        const we = asWe(sentence);
        if (we !== sentence && !TEAM_MENTION.test(we)) {
          rewritten.push(sentence);
          return we;
        }
        // No rewrite fits. Only pure filler goes; a question, a caveat or an
        // ask stays as it was: losing it costs more than one more mention.
        if (isFiller(sentence)) {
          dropped.push(sentence);
          return "";
        }
        kept.push(sentence);
        return sentence;
      })
      .filter(Boolean)
      // Chinese and Japanese sentences are not separated by a space.
      .reduce((joined, sentence) => (!joined ? sentence : /[。！？]$/.test(joined) ? joined + sentence : `${joined} ${sentence}`), "");
  });
  const out = lines.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
  if (!new RegExp("\\p{L}", "u").test(out)) return { reply, dropped: [], rewritten: [], kept: [] };
  return { reply: out, dropped, rewritten, kept };
}
