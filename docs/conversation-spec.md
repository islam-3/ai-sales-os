# Conversation spec

One rule per line, from the owner's rules. Each rule says where it is enforced (code, with the function name, or the prompt only) and whether `scripts/check-conversation.ts` checks it. The checker is free: no model calls.

Rule ids are stable. The same list is in `lib/conversation-rules.ts` (`RULES`), which the checker and `scripts/test-conversation-rules.ts` use.

| Id | Rule | Enforced | Checker |
|----|------|----------|---------|
| R1 | First reply: short intro plus what they want; no personal questions | partly in code: nextLeadStep forces no step before the visitor's second message; nothing removes a personal question the model writes itself | checked in part |
| R2 | Order: name, goal, timing, contact, photo, closing | partly in code: nextLeadStep (LEAD_ITEM_ORDER) for forced steps; shapePhotoAsk for photo vs contact; otherwise the prompt | checked |
| R3 | Goal/situation: 1-2 questions, asked once | in code: nextLeadStep done('understand'), withoutReaskedItems | checked |
| R4 | One ask per reply | partly in code: enforceSingleQuestion (one question mark); two lead items in one question are the prompt's | checked |
| R5 | Every reply ends on a next step (question or offer) until the closing | in code: ensureLeadStep, ensureLeads (mustLead), ensurePriceStep | checked |
| R6 | Never re-ask anything given ("whenever" is a timing answer) | partly in code: collectedItems + withoutReaskedItems (timing, goal), withoutRepeatedQuestion; name, number and photo re-asks are only recorded (reasked) and said in the state block | checked |
| R7 | Never repeat information or a caveat unless asked again | in code: withoutRepeatedStatements, saidLines | checked |
| R8 | Never the name in two replies in a row | in code: dropName | checked |
| R9 | Contact: full international number; invalid, one double-check; accept if they insist | in code: nextLeadStep (contact, contact_check), ensureLeadStep/checkOnly, hasValidPhone | checked |
| R10 | Photo after the number | in code: shapePhotoAsk (contactOpen), photoHoldLines, LEAD_ITEM_ORDER | checked |
| R11 | Photo ask: photos, or an X-ray/document only if they have one | in code: shapePhotoAsk (documentOnly -> LEAD_STEP_SENTENCES.photo) | checked |
| R12 | Photo declined or deferred: accept, WhatsApp number once, never ask again | in code: photoDeferred, ensureWhatsapp (once), nextLeadStep done('photo'); 'without pushing' is the prompt's | checked |
| R13 | Speak as "we"; the team only to hand off what we cannot answer, and in the closing | in code: withoutTeamMentions (rewrites to "we"), teamLines, handoffsSoFar; whether a hand-off was justified is manual | checked |
| R14 | Price: answer what is known, then a next step | partly in code: priceStep/ensurePriceStep add the next step; 'answer what is known' is the prompt's and the answer-gap judge's | manual |
| R15 | Hesitation or leaving: respect it, light offer; a final short "no" closes politely, no apology | in code: windDownReply, WIND_DOWN_MISREAD; respecting hesitation is the state block (prompt) | checked in part |
| R16 | Closing: next step stated once; then short polite replies only | in code: nextLeadStep (next, wind_down), windDownReply, ensureLeadStep | checked |
| R17 | Reply in the visitor's language | partly in code: fixed sentences by languageFor, safeFallbackFor; the model's own reply language is the prompt's | checked |
| R18 | Greeting in the browser's language, English fallback | in code: settingsForVisitor (lib/greeting-language.ts), tested by scripts/test-greeting-language.ts; needs the Accept-Language header, not in a transcript | manual |
| R19 | Nothing industry-specific in code | not enforced: a convention (CLAUDE.md); checked by a scan of lib/ and app/ | static scan |
| R20 | Lead card: name, number (flag if invalid), goal in their words, timing, photo, score (capped if invalid) | in code: visitorGoal, numberLooksInvalid, shownScore (cap); name, number, timing and score are the extraction model's | live sessions only |

## Running the checker

```
npx tsx scripts/check-conversation.ts --receipts [docs/file.md]
npx tsx scripts/check-conversation.ts --session <session-id>
npx tsx scripts/check-conversation.ts --tenant test-clinic,test-realty,prof-clinic --since 2026-12-07 [--until D] [--static] [--verbose] [--json]
```

It reads receipts in `docs/` or Supabase (read-only) and lists each violation by rule id and reply number. The reply number excludes the stored greeting. `--static` adds R19 (a scan of `lib/` and `app/`). R20 runs only on live sessions that have a lead row.

## Notes and open points

- **Manual rules:** R14 (is the known part of a price answered) and R18 (greeting language needs the Accept-Language header, not in a transcript). R13 hand-off justification is also a judgement: the checker marks a team sentence as "review" when the visitor's latest message had a question or a price word.
- **R2 exception (named, decided 2026-12-21): hesitating or leaving visitor.** When the visitor hesitates or is leaving, we ask for contact before the goal and timing questions, so the lead is not lost. In code: `nextLeadStep` ("Someone stepping back without a number"), driven by `hesitationApplies`. The checker does not flag R2 when contact is first asked after a hesitation cue (`detectHesitation`, the same cues as the route). Photo still comes after the number.
- **R2 exception 2 (named, decided 2026-12-21): contact as the next step after a price question.** When the visitor asks about the price, the next step is the contact ("a member of the team will confirm the price; what is the best number to reach you on?"), even before the goal or timing questions are done. In code: `ensurePriceStep` / `priceStep`. The checker does not flag R2 when contact is first asked after the visitor has asked about a price. Photo still comes after the number.
- **R6:** name, number and photo re-asks are only recorded in the state block, not removed by code.
- **R4:** two lead items in one question (name and contact and photo) is a prompt behaviour, not code.
- **R19:** a convention, not enforced. The scan lists industry words in non-comment code lines, so some hits are examples in prompts. Review them by hand.
- Receipts of 2026-11-29 to 12-15 predate several fixes (name repeats R8, team mentions R13), so old receipts show many violations by design.
