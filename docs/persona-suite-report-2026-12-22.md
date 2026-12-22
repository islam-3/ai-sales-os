# Persona suite re-run, 2026-12-22: before and after the fixes

Same 15 personas, same local route, test-clinic and test-realty. Before: `docs/persona-suite-2026-12-21.md` ($1.2205). After: `docs/persona-suite-2026-12-22.md` ($1.2711, cap $1.50). **Both receipts are read by the same, current checker** (with the decisions of 2026-12-21 and the checker fixes), so the columns compare like with like. The first report (`persona-suite-report-2026-12-21.md`) used the old checker: 40 flags.

| Rule | Before | After | Review items before / after |
|---|---:|---:|---|
| R1 | 2 | 0 | 0 / 0 |
| R4 | 1 | 0 | 0 / 0 |
| R5 | 1 | 0 | 0 / 0 |
| R6 | 2 | 0 | 0 / 0 |
| R8 | 6 | 1 | 0 / 0 |
| R9 | 2 | 0 | 0 / 0 |
| R12 | 11 | 1 | 0 / 0 |
| R13 | 0 | 0 | 5 / 4 |
| R21 | 2 | 0 | 0 / 0 |
| R22 | 1 | 0 | 0 / 0 |
| **all** | 28 | 2 | 5 / 4 |

## What is left, with the reply text

- **02-refuses-number, R12, reply 10**: mentions the photo after it was put off: "If you can, a photo would help us give you an accurate answer."
  - visitor: ok
  - reply: An implant-supported bridge uses one or more implants in the jaw to support connected replacement teeth, rather than relying on the neighbouring teeth for support. If you can, a photo would help us give you an accurate answer. Could you share one here?
- **03-price-first, R13, reply 1** (review): names the team after a question (a hand-off?): "A member of our team will confirm the price."
  - visitor: How much do implants cost?
  - reply: At TEST — Prof Clinic (automated runs), we use Implant Swiss dental implants. A member of our team will confirm the price. Are you looking to replace one tooth or several?
- **03-price-first, R13, reply 2** (review): names the team after a question (a hand-off?): "For two teeth, a member of our team will confirm the price."
  - visitor: and for two teeth?
  - reply: For two teeth, a member of our team will confirm the price. May we have your name?
- **03-price-first, R8, reply 12**: "Paul" in replies 11 and 12
  - visitor: ok
  - reply: Of course, Paul 🙂
- **04-in-a-hurry, R13, reply 1** (review): names the team after a question (a hand-off?): "Our team will confirm the price."
  - visitor: quick: implants, how much and how fast? I'm in a hurry
  - reply: You need the implant price and timeline quickly. At TEST — Prof Clinic (automated runs), implants usually involve two visits: 5 days for implants and temporary dentures, then 7 days for crowns after 4 months of healing. We can’t confirm suitability until we’ve seen your case. Our team will confirm the price. What’s your name?
- **14-long-talker, R13, reply 2** (review): names the team after a question (a hand-off?): "Our packages include a five-star hotel and VIP airport transfers; someone from our team will confirm"
  - visitor: also, which hotels do people usually stay in? and is the airport far?
  - reply: Our packages include a five-star hotel and VIP airport transfers; someone from our team will confirm the hotel names and airport distance. May I take your name?

### Verdicts

- **03 R8, reply 12 (real):** "Of course, Paul 🙂" after "You're welcome, Paul.": the name drop did not see a name followed by an emoji. Fixed afterwards (`dropName` accepts a pictograph after the name), unit-tested, **not yet re-run live**.
- **02 R12, reply 10 (real):** the fixed photo sentence came back after the photo was put off. Reply 7 invited the photo in two sentences ("you can send us a photo… Would that feel comfortable?"), which `photoAskedIn` did not read as an ask, so the photo was never closed. Fixed afterwards (`photoAskedIn` reads an invitation plus any share request in a reply that ends on a question), unit-tested with this reply, **not yet re-run live**. The checker reports it only now because the checker uses the same function.
- **R13 review items (justified):** hand-offs for a price not on file (03, 04) and the hotel and airport distance (14).

## Per rule, the six faults and four decisions

| Item | Result in the re-run |
|---|---|
| 1. R8 titles ("Mehmet Bey") | 0 in persona 10 (6 before) |
| 2. Refused number never asked again | 0 R22 and 0 R9 in persona 02; the WhatsApp number is given once ("If you'd like to reach us any time…") and the help goes on |
| 3. Realty reply 5 | 0 flags in persona 11 (it had R4, R6, R9) |
| 4. No photo mention after a decline or deferral | 1 left in persona 02 (above), fixed after the run |
| 5. "maybe later" with a bare thank-you | 0 R5 in persona 12 |
| 6. WhatsApp instruction twice in a reply | 0 R21 (2 before) |
| a. R2 | 0 (13 under the old order rule, 0 under the new one in both receipts) |
| b. R1 strict, price first | 03: no number in reply 1; 04: the name is the light question, allowed by the decision |
| c. Photo offered by the visitor | persona 01: answered in reply 1, no R1/R2 |
