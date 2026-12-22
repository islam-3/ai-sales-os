# Cache layout in production, 2026-12-22

Change (`lib/reply-openai.ts`, `e9065bb`): the first system block (tenant static prompt and knowledge) is the instructions; the retrieved context and the per-turn state block (which holds the said-before lines) go as one `developer` message at the end of `input`, after the conversation. Every post-reply check is unchanged.

## Before and after, same cases (local route, test tenants)

| | Before (master `ef63d45`) | After (`claude/cache-layout`) |
|---|---:|---:|
| Passive case, 21 turns | $0.1087 | $0.0401 |
| Engaged case, 13 turns | $0.0916 | $0.0256 |
| 15 personas, total | $1.2711 | $0.3319 |
| Persona, mean per conversation | $0.0847 | $0.0221 |
| Chat reply, mean | $0.00636 | $0.00096 |
| Cache hit, calls with a read | 1 of 12 (first experiment) | 170 of 171 |
| Cache hit, input tokens read | 7.8% | about 91% |
| Smoke test, 8 sessions | $0.5389 (previous: $0.5417; 4 runs of 12-15..12-17: $0.42-0.54) | **$0.1560** (76 chat replies, 90% read) |

Per conversation about -74%, per reply about -85%. Hit rates are in a warm window: the first call after the cache has expired writes the static prompt once (about $0.007).

## Violations, checker over the same receipts

| Rule | Before (15 personas) | After (15 personas) |
|---|---:|---:|
| R8 | 1 | 1 |
| R12 | 1 | 0 |
| R13 (review, justified hand-offs) | 4 | 4 |
| all others | 0 | 0 |

Pair, before and after: checker clean. Both bars met in both.

"Before" had two real faults that were fixed afterwards and re-run clean on personas 02 and 03. "After" has one real fault, **R8 in persona 10 (Turkish), reply 4**: "Sizi anlıyoruz Mehmet; rahatça…" after "Memnun olduk Mehmet" in reply 3. Cause: `dropName` (lib/lead-steps.ts) removes a name before `. ! ? , emoji` but not before `;`. A code gap, independent of the layout; **not fixed yet** (awaits the owner).

## State-block compliance (the owner asked to look closely)

Arabic (09), Turkish (10), test-realty (11), the long talker (14) and the rest: the order (name, understand, timing, contact), the single question per reply, the international contact ask, the closing and the no-repeat lines all held; the checker found nothing in them besides the R8 above and the justified hand-offs. In realty (11) the visitor volunteered the number in reply 9 after replies about price, viewings and buying; the contact was not asked earlier, which the R2 decision of 12-21 allows. The Arabic reply 6 offers the package details as a light question. Nothing indicated a state-block instruction was followed less firmly than before.
