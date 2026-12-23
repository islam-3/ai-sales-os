# Conversation spec

One rule per line, from the owner's rules. Each rule says where it is enforced (code, with the function name, or the prompt only) and whether `scripts/check-conversation.ts` checks it. The checker is free: no model calls.

Rule ids are stable. The same list is in `lib/conversation-rules.ts` (`RULES`), which the checker and `scripts/test-conversation-rules.ts` use.

| Id | Rule | Enforced | Checker |
|----|------|----------|---------|
| R1 | First reply: short intro plus what they want; no personal questions. Exceptions: a visitor who offers or sends a photo may be answered about it; a price question gets the known price and a light question (what they look for, or the name), never the number | partly in code: nextLeadStep forces no step before the visitor's second message; withoutContactAsks removes a number ask from the first reply and from a price answer; decidePriceStep/ensurePriceStep give the one light question; other personal questions are the prompt's | checked in part |
| R2 | Order: name, goal, timing and contact in any sensible order (contact may come before timing); the only hard order is the photo after the contact | in code for the photo: shapePhotoAsk (contactOpen); the rest is the prompt's and nextLeadStep's | checked |
| R3 | Goal/situation: 1-2 questions, asked once | in code: nextLeadStep done('understand'), withoutReaskedItems | checked |
| R4 | One ask per reply | partly in code: enforceSingleQuestion (one question mark); two lead items in one question are the prompt's | checked |
| R5 | Every reply ends on a next step (question or offer) until the closing | in code: ensureLeadStep, ensureLeads (mustLead), ensurePriceStep | checked |
| R6 | Never re-ask anything given ("whenever" is a timing answer) | partly in code: collectedItems + withoutReaskedItems (timing, goal), withoutRepeatedQuestion; name, number and photo re-asks are only recorded (reasked) and said in the state block | checked |
| R7 | Never repeat information or a caveat unless asked again | in code: withoutRepeatedStatements, saidLines | checked |
| R8 | Never the name in two replies in a row | in code: dropName | checked |
| R9 | Contact: full international number; invalid, one double-check; accept if they insist | in code: nextLeadStep (contact, contact_check), ensureLeadStep/checkOnly, hasValidPhone | checked |
| R10 | Photo after the number | in code: shapePhotoAsk (contactOpen), photoHoldLines, LEAD_ITEM_ORDER | checked |
| R11 | Photo ask: photos, or an X-ray/document only if they have one | in code: shapePhotoAsk (documentOnly -> LEAD_STEP_SENTENCES.photo) | checked |
| R12 | Photo declined or deferred: accept; no mention of a photo, X-ray or scan again (unless they raise it); our WhatsApp number once; never ask again | in code: photoDeferred, photoPutOff + withoutPhotoMentions (any sentence naming the photo goes), ensureWhatsapp (once), nextLeadStep done('photo') | checked |
| R13 | Speak as "we"; the team only to hand off what we cannot answer, and in the closing | in code: withoutTeamMentions (rewrites to "we"), teamLines, handoffsSoFar; whether a hand-off was justified is manual | checked |
| R14 | Price: answer what is known, then a next step | partly in code: priceStep/ensurePriceStep add the next step; 'answer what is known' is the prompt's and the answer-gap judge's | manual |
| R15 | Hesitation or leaving: respect it, light offer; a final short "no" closes politely, no apology | in code: windDownReply, WIND_DOWN_MISREAD; respecting hesitation is the state block (prompt) | checked in part |
| R16 | Closing: next step stated once; then short polite replies only | in code: nextLeadStep (next, wind_down), windDownReply, ensureLeadStep | checked |
| R17 | Reply in the visitor's language | partly in code: fixed sentences by languageFor, safeFallbackFor; the model's own reply language is the prompt's | checked |
| R18 | Greeting in the browser's language, English fallback | in code: settingsForVisitor (lib/greeting-language.ts), tested by scripts/test-greeting-language.ts; needs the Accept-Language header, not in a transcript | manual |
| R19 | Nothing industry-specific in code | not enforced: a convention (CLAUDE.md); checked by a scan of lib/ and app/ | static scan |
| R20 | Lead card: name, number (flag if invalid), goal in their words, timing, photo, score (capped if invalid) | in code: visitorGoal, numberLooksInvalid, shownScore (cap); name, number, timing and score are the extraction model's | live sessions only |
| R21 | The WhatsApp instruction at most once in a reply | in code: onceWhatsapp, ensureWhatsapp/ensureReachUs (they replace the model's own WhatsApp sentences) | checked |
| R22 | A visitor who refused the number is never asked for it again, in any form; the business WhatsApp number is given once | in code: numberRefused, withoutContactAsks, ensureReachUs, nextLeadStep done('contact') | checked |
| R23 | A tenant that is not a clinic never gets dental or medical words in a reply (7 languages) | in the prompts and the tenant's own material (R19: no industry wording in code); checked on the reply | checked |
| R24 | A tenant with photos off never gets a photo or document ask, or our WhatsApp photo line | in code: withPhotoSetting (no photo step), shapePhotoAsk; checked on the reply | checked |
| R25 | The photo ask matches the service row of the conversation (the owner's words) | in code: pickPhotoAsk, photoSentence; checked on the reply against the tenant's rows | checked |

## Running the checker

```
npx tsx scripts/check-conversation.ts --receipts [docs/file.md]
npx tsx scripts/check-conversation.ts --session <session-id>
npx tsx scripts/check-conversation.ts --tenant test-clinic,test-realty,prof-clinic --since 2026-12-07 [--until D] [--static] [--verbose] [--json]
```

It reads receipts in `docs/` or Supabase (read-only) and lists each violation by rule id and reply number. The reply number excludes the stored greeting. `--static` adds R19 (a scan of `lib/` and `app/`). R20 runs only on live sessions that have a lead row.

## Notes and open points

- **Manual rules:** R14 (is the known part of a price answer given) and R18 (greeting language needs the Accept-Language header, not in a transcript). R13 hand-off justification is also a judgement: the checker marks a team sentence as "review" when the visitor's latest message had a question or a price word.
- **R2, decided 2026-12-21:** contact may come before timing, and name, goal and timing may come in any sensible order. The only hard order is the photo after the contact. This replaces the two earlier named exceptions (hesitating visitor, price question), which the new rule covers.
- **R1 stays strict (decided 2026-12-21).** A price question in the first message gets the known price and one light question (what they are looking for, or the name); the contact comes later, one ask at a time. **Named exception:** a visitor who offers or sends a photo by themselves may be answered about it in reply 1.
- **R9/R22, decided 2026-12-21:** a visitor who refuses the number ("I'd rather not give my number") is never asked for it again in any form, in any language; the business WhatsApp number is given once ("if you'd like to reach us any time") and the help goes on.
- **R12:** after a decline or a deferral, no sentence names a photo, X-ray or scan again unless the visitor raises it; the business WhatsApp number is given once, in our own line. **R21:** the WhatsApp instruction is at most once in a reply.
- **Titles with the name (R8):** "Mehmet Bey", "Mr Smith", "Sayın", "السيد", "господин", "王伟先生", "田中様" count as the name; a name with a title is dropped like a bare name.
- **R6:** name, number and photo re-asks are only recorded in the state block, not removed by code (timing and goal are).
- **R4:** two lead items in one question is a prompt behaviour, not code.
- **R19:** a convention, not enforced; classified in `docs/r19-classification-2026-12-21.md` (a separate round).
- Receipts before 2026-12-14 predate several fixes, so old receipts show many violations by design.

- **R23-R25, decided 2026-12-23 (R19 round):** what to ask visitors to send comes from the owner's `photo_requests` list (one row per service plus a default); `ask_for_photo` yes/no still decides whether to ask at all. The checker reads the tenant (industry, photo answer, rows) from the database, read-only, and skips R23-R25 when it cannot (`--no-tenant`).
