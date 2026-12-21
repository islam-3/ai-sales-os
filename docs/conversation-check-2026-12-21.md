# Conversation check, 2026-12-21

Free, read-only. Tool: `scripts/check-conversation.ts` (spec: `docs/conversation-spec.md`). No model call was made.

## A. All receipts in docs/ (38 conversations, 731 replies)

| Rule | Violations | Conversations | Example |
|------|-----------:|--------------:|---------|
| R1 | 0 | 0 | |
| R2 | 15 | 10 | reply 4, 11-29 English: timing asked before the goal question |
| R3 | 2 | 1 | reply 35, 12-15 engaged: goal question asked 3 times |
| R4 | 3 | 3 | reply 4, 11-29 Arabic: two timing questions |
| R5 | 49 | 15 | reply 3, 11-29: ends on a statement, no next step |
| R6 | 17 | 7 | reply 6, 11-29 Chinese: asks timing again |
| R7 | 13 | 10 | reply 11, 11-29: repeats "two visits, four-month healing" |
| R8 | 172 | 17 | reply 4, 11-29: name in replies 3 and 4 |
| R9 | 1 | 1 | reply 8, 11-29: invalid number never double-checked |
| R10 | 7 | 7 | reply 5, 11-29 Arabic: photo before the number |
| R11 | 2 | 2 | reply 5, 12-18-c: "recent dental X-ray" only |
| R12 | 5 | 4 | reply 44, 12-15 engaged: photo asked again |
| R13 | 112 | 27 | reply 5, 11-29: "Our team can confirm the timing…" |
| R14 | manual | | |
| R15 | 0 | 0 | |
| R16 | 14 | 2 | reply 16, 12-04 Spanish: long reply after the closing |
| R17 | 15 | 2 | reply 8, 11-29 Spanish: reply in English |
| R18 | manual | | |
| R19 | not run here | | |
| R20 | n/a | | receipts have no lead rows |

Most violations are in receipts before 12-14. Receipts 12-18 to 12-20 are nearly clean (R2 from the hesitation exception, a few R5).

## B. Live conversations 2026-12-07 to 2026-12-21: test-clinic, test-realty, prof-clinic (126 conversations, 1154 replies)

test-realty had no conversations in the window. prof-clinic had 3 (33 replies). The live set includes my local and smoke runs and old behaviour before the fixes.

| Rule | Violations | Conversations | Example |
|------|-----------:|--------------:|---------|
| R1 | 0 | 0 | |
| R2 | 145 | 65 | test-clinic 12-14, reply 3: contact asked before timing (reply 7) |
| R3 | 0 | 0 | |
| R4 | 56 | 50 | test-clinic 12-14, reply 3: name, contact and photo in one reply |
| R5 | 16 | 11 | test-clinic 12-14, reply 4: "The exact plan depends on your assessment." |
| R6 | 16 | 14 | test-clinic 12-14, reply 7: timing asked again |
| R7 | 16 | 13 | test-clinic 12-14, reply 10: repeats the 5-day / 7-day visit sentence |
| R8 | 25 | 4 | test-clinic 12-14, reply 6: name in replies 5 and 6 |
| R9 | 5 | 5 | test-clinic 12-15, reply 3: asks for the number without the country code |
| R10 | 68 | 60 | test-clinic 12-14, reply 3: photo asked with the number |
| R11 | 9 | 9 | test-clinic 12-15, reply 7: X-ray only |
| R12 | 80 | 25 | test-clinic 12-14, reply 5: photo asked again |
| R13 | 156 (+82 review) | 69 | test-clinic 12-07, reply 1: "our team offers…" |
| R14 | manual | | |
| R15 | 1 | 1 | test-clinic 12-15, reply 12: "Sorry, we may have misunderstood you." |
| R16 | 0 | 0 | |
| R17 | 3 | 3 | test-clinic 12-15, reply 1: visitor writes CJK, reply in Latin |
| R18 | manual | | |
| R19 | 23 | 13 files | `lib/business-prompt.ts:52` "lived ten years without teeth" (full list below) |
| R20 | 1 | 1 | prof-clinic 12-18 (3a630113): goal stated, card has none |

R19 files: `lib/visitor-signals.ts` 5, `lib/tenant-settings.ts` 4, `lib/conversation-state.ts` 2, `lib/question-short.ts` 2, `lib/team-mentions.ts` 2, and one each in `lib/business-prompt.ts`, `lib/chat-intro.ts`, `lib/coverage-answered.ts`, `lib/coverage-relevance.ts`, `lib/reply-accuracy.ts`, `lib/team-rewrite.ts`, `app/signup/page.tsx`, `app/terms/page.tsx`.

## C. Since 2026-12-19 (18 conversations, 124 replies)

R2 9 (hesitation exception, my local and smoke runs), R4 1, R5 1, R10 1, R11 1, R12 1, R17 1, R13 6 review, the rest 0. R10, R11 and R12 are all the prof-clinic Soma conversation at reply 7: the checker reproduces the bug found by hand.

## D. Fix made while building the checker

`lib/photo-order.ts`: the `REQUEST` pattern treated "we'd need to see your X-ray" as a photo ask. It is the safety caveat, not an ask, and the route's photo shaping would have removed it (R10/R11 false hits in the checker, and the same drop in production when the number was open). The pattern was removed; `test-photo-order.ts` has a case for it. Not a flow-logic change that adds asks, but it touches a post-reply check: before merging to master, CLAUDE.md rule 3 asks for the passive and engaged local runs (about $0.20, needs your yes).

## E. Cost per conversation (`usage_events`, all tenants)

| | First week Dec (12-01..12-07) | Last 7 days (12-14..12-20) | Change |
|---|---:|---:|---:|
| Calls | 1133 | 5016 | |
| Sessions | 28 | 115 | |
| Chat replies | 255 | 1144 | |
| Total cost | $1.35 | $7.18 | |
| Per session | $0.0483 | $0.0624 | +29% |
| Per reply | $0.00531 | $0.00627 | +18% |
| Calls per reply | 4.44 | 4.38 | |
| `chat_reply` per call | $0.00423 | $0.00521 | +23% |
| `lead_extraction` per call | $0.00094 | $0.00093 | |
| Sessions with 7+ replies: per session | $0.0731 (avg 14.2 replies) | $0.0710 (avg 11.4) | -3% |

Cost per reply for long conversations: $0.00513 to $0.00624 (+22%).

`chat_reply` cache read fell 2587 to 1888 tokens per call, cache write rose 3135 to 3928 (writes cost $1.25/M, reads $0.05/M). Total input per reply is about the same (5722 to 5816). Most of the rise is cache behaviour, partly traffic pattern (cache expiry between visits).

**What the new state-block lines added** (estimate at about 4 characters per token, not measured): team lines about 112 tokens (178 with hand-off allowed), said-before lines 79 tokens after 4 turns up to about 170 by turn 12 to 20 (capped at 6 lines), photo-hold lines about 34 tokens while the number is open. About 250 to 320 tokens per reply after turn 4, at the cache-write rate about +$0.0003 to $0.0004 per reply. That is at most about a third of the measured +$0.00098 per `chat_reply` call. The rest comes from cache hit rate and history size, which this data cannot separate.

## F. Follow-up, 2026-12-21 (later)

- **R2 exception for hesitating visitors:** named in the spec and no longer flagged. The 9 R2 hits since 12-19 that remain are not hesitation: the visitor asked the price early (reply 2) and the price step's next step asked for the contact (reply 3), or the order was name, goal, contact, timing (reply 4/5). Decision for the owner: is "contact as the next step after a price question" a second named exception?
- **R17:** the live hit since 12-19 was a checker error, not a conversation error (see below). With the fix the live R17 count is 0 (it was 3).
- **Local pair (rule 3):** passive passed every bar ($0.0975); engaged failed one bar, "WhatsApp number given once after the photo is deferred" ($0.0975). Receipts: `docs/passive-visitor-2026-12-21-passive.md`, `docs/passive-visitor-2026-12-21-engaged.md`. The checker found nothing new in either (only the passive's R2).
