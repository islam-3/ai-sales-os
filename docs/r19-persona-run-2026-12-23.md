# R19 round, live runs of 2026-12-23 (branch `claude/r19-industry-neutral`, NOT merged)

Cost: pair $0.0748 ($0.0488 passive, $0.0260 engaged), 16 personas $0.3573 (cap $0.60). Total $0.432. Receipts: `passive-visitor-2026-12-23-*.md`, `persona-suite-2026-12-23.md`.

| Bar | Result |
|---|---|
| Local pair, every bar | met, checker clean |
| test-realty (persona 11): dental words, photo asks | 0 and 0 (R23, R24 clean) |
| Dental row used on test-clinic | yes, 6 asks with the owner's words ("photos of your teeth, or a recent dental X-ray if you have one") |
| **Hair persona asks for the scalp** | **NO: the photo was never asked** (see below) |
| **Checker shows nothing new** | **NO: 1 new R1 (persona 01), 1 R25 false positive (persona 02)** |

## Checker, new run (16 personas, 184 replies) against the last run (15, 171)

| Rule | Last run (12-22-c) | New run |
|---|---:|---:|
| R1 | 0 | **1** (persona 01, reply 1) |
| R8 | 1 (Turkish "Mehmet", fixed since by `dropName`) | 0 |
| R25 (new rule) | 1 (persona 08, reply 7: "a photo of your teeth" under the default row; correct find) | 1 (persona 02, reply 7: false positive, below) |
| R23, R24 | 0 | 0 |
| R13 (review, justified hand-offs) | 4 | 5 |

## What is wrong

1. **Hair persona: no photo ask at all (real fault, not caused by the row logic).** Reply 4: "We'd need to see your photos before we can say whether a transplant is suitable. What's the best number...?" The caveat names photos, so `askedCount("photo")` in `nextLeadStep` (`ASKS.photo.test(reply)`, lib/lead-steps.ts:437) counts the photo as asked ("asked once is enough"), and the photo step never fires; the conversation closes. The same would have happened with "X-ray" before this round; it is exposed now because the model writes "photos" in a caveat. Fix, small: count a photo as asked only when `photoAskedIn(reply)` is true (a real ask), not on any mention. Not applied.
2. **Persona 01, reply 1 (R1):** the visitor offered a photo; the reply answered it and then asked "Could you share your name first?". R1 allows answering the photo, not a personal question. One sample; the model's choice; no code strips a name ask in reply 1 (the contact is stripped). Not applied.
3. **Persona 02, reply 7 (R25) is a checker false positive:** the dental row was right; the model said "If you're comfortable, could you share a photo of the areas where the teeth are missing", and "comfortable" is a word of the bariatric row. Fix: a generic-word list for R25. Not applied.

Nothing was merged or pushed to `master`. Per the instruction, no fix is pushed without your yes.
