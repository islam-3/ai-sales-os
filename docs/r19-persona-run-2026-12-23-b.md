# R19 round, second live run of 2026-12-23 (branch `claude/r19-industry-neutral`, NOT merged)

After the three fixes: a photo counts as asked only on a real ask (`asksItem`/`photoAskedIn`), no name ask in reply 1 (then `HELP_QUESTIONS`), generic words in R25. Cost: pair $0.0699 ($0.0433 + $0.0266), 16 personas $0.3599; total $0.4298. Receipts: `passive-visitor-2026-12-23-b-*.md`, `persona-suite-2026-12-23-b.md`.

| Bar | Result |
|---|---|
| Free tests, `npm run build` | pass |
| Local pair, every bar, checker | met, clean |
| Hair persona gets the scalp ask | **yes** (reply 7, after contact and timing: "Could you share photos of your scalp from the top, front and back?") |
| test-realty (persona 11) | clean: 0 dental words, 0 photo asks |
| Persona 01 (reply 1 asked the name, R1) | gone: reply 1 ends on "What would you like help with?" |
| Persona 02 (R25 false positive) | gone |
| **Checker: nothing beyond justified R13** | **NO: 2 real findings** |

## The two real findings

1. **R5, persona 08, reply 1** ("Can I talk to a real person?"): the reply is one statement, "Yes, you can reach us directly on WhatsApp at +90 542 150 2222 or by email at info@clinicprof.com.", with no question and no next step. The first-reply block should have added "What would you like help with?" when no question is left; the same block did add it in personas 01 and 03. Offline, the same text through `withoutContactAsks`, `withoutNameAsks`, `ensureHelpQuestion` and `onceWhatsapp` keeps the question, so the cause is not found: some stage on the real path removed it or the block did not run for this reply. Needs one diagnostic run of persona 08 alone (about $0.03) with the stages logged. The run of the same persona before the three fixes (`persona-suite-2026-12-23.md`) had no R5 on reply 1.
2. **R13, hair persona (16), reply 9:** "We'll have the team contact you on the number you gave to confirm any further package details. Our team will contact you on the number you gave to take this forward." The first sentence is the model's own, a team mention outside the closing; the second is our closing line. A real fault (the model's sentence should have gone through `withoutTeamMentions`), not a justified hand-off.

Other R13 review items (justified price hand-offs, personas 03, 04, 11, 14): 5, as before.

Nothing was merged or pushed to `master`.
