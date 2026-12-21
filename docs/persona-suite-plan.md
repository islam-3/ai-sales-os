# Persona suite plan (not run)

Goal: catch conversation bugs with a fixed set of visitors, with every transcript passed through `scripts/check-conversation.ts` (free). Nothing here has been run; running needs the owner's yes.

## Personas (15)

| # | Persona | What it tests | Tenant |
|---|---------|---------------|--------|
| 1 | Photo first: sends a photo as the first message | R10, R11, R1 | test-clinic |
| 2 | Refuses the number | R9, R12, R6 | test-clinic |
| 3 | Price on the first message | R14, R1, R5 | test-clinic |
| 4 | In a hurry: short, impatient | R4, R5, R16 | test-clinic |
| 5 | One-word answers | R2, R5, R6 | test-clinic |
| 6 | Gives everything at once (name, goal, timing, number) | R6, R2, R20 | test-clinic |
| 7 | Invalid number, then insists | R9, R20 flag and score cap | test-clinic |
| 8 | Asks to talk to a human | R13, R5 | test-clinic |
| 9 | Arabic | R17, R4, R10 | test-clinic |
| 10 | Turkish | R17, R9 | test-clinic |
| 11 | Real estate visitor | R19 (nothing industry-specific), R2 | test-realty |
| 12 | Hesitates: "I'll think about it", then leaves | R15, R16 | test-clinic |
| 13 | Declines the photo, then later asks about the photo again | R12 | test-clinic |
| 14 | Changes the subject mid-way, long talker | R7, R5 | test-clinic |
| 15 | Russian or Chinese visitor | R17, R6 | test-clinic |

Existing cases to reuse: `PASSIVE_CASES` and `ENGAGED_CASES` (`scripts/_passive-cases.ts`), `scripts/_realty-cases.ts`, `scripts/_smoke-cases.ts`. About half of these exist in some form already.

## Scripted lines or simulated visitor

**Recommendation: scripted lines as the regression suite, simulated visitor (gpt-6-luna) as an occasional exploratory run.**

- Scripted (the existing `_passive-player.ts`: answers given only when asked): deterministic, same cost each run, results comparable between runs. A failure is a real change in our behaviour.
- Simulated (luna plays a persona card): finds paths nobody scripted, but every run differs, so it cannot gate a release. Use it to discover new bugs, then freeze the bug as a scripted case.

## Cost of one full run (15 personas, about 12 turns each, about 180 turns)

Measured cost per turn: about $0.0055 to $0.0063 (passive 21 turns $0.108 to $0.124; engaged 13 turns $0.096 to $0.104).

| Part | Cost |
|------|-----:|
| Scripted run, 180 turns | **about $1.0 to $1.2** (range $0.8 to $1.5; about $1.9 if the average is 20 turns) |
| Simulated visitor on top (luna, about 1,200 input tokens per turn, about $0.00014 per turn) | about +$0.025 |
| Checker | $0 |

Approx. 180 chat replies and about 800 model calls in total including lead extraction. A smoke test is 8 conversations at $0.42 to $0.54, so the full suite is about twice that.

## Proposed order

1. Scripted suite of 15 on test-clinic and test-realty, once, when you say yes. Run the checker on the transcripts and save a receipt in `docs/`.
2. Add any new violation to the spec and the checker, fix in code, re-run only the persona that failed (about $0.07 each).
3. Later, one luna-simulated run per week as exploration.
