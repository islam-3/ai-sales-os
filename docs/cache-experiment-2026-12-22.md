# Cache experiment, 2026-12-22 (nothing in the prompt changed)

`scripts/measure-cache.ts`: two 6-turn conversations on test-clinic, played one right after the other from fixed lines, local route, current code. Cost **$0.0916** for all calls (chat replies $0.0809, extraction and other calls $0.0107). That is above the ~$0.07 stated: a turn costs about $0.0076 with extraction, not $0.0055.

| Reply | A: read / write | B: read / write |
|---|---|---|
| 1 | 0 / 5377 | **5371** / 11 |
| 2 | 0 / 5704 | 0 / 5684 |
| 3 | 0 / 5581 | 0 / 5675 |
| 4 | 0 / 5609 | 0 / 5686 |
| 5 | 0 / 5690 | 0 / 5852 |
| 6 | 0 / 6026 | 0 / 5975 |

- **Hit rate:** 1 call in 12 read the cache; 5371 of about 69,000 input tokens (7.8%). Cost per reply $0.0069–0.0078, except B's first, which cost $0.0005.
- **What was cached:** B's first reply read 5371 of its 5382 tokens: everything except the visitor's own message. A's first call had written the same instructions (static prompt, knowledge, first-turn state block), and B's first turn builds identical instructions. So an exact match on the whole instruction text is read.
- **What was not:** from reply 2 on nothing was read, although the first ~3k tokens (the static prompt and knowledge entries) are identical in every call of both conversations, and A had just written them. The state block changes every turn, and with it the instruction text. So the cache here reads a previously written entry only when the whole instruction text matches; it does **not** read the shared start on its own. This confirms the first finding of `docs/cache-analysis-2026-12-21.md` with a controlled test.

## Does the 55% estimate hold?

Not as written. The estimate assumed the static part (~3.2k tokens) would be read once the changing text is moved behind it. This experiment shows a shared start is **not** read by itself, so moving the state block after the history in the same request would not by itself bring the saving. What the data supports: a hit happens when the text up to a write point is identical. The fix to test is therefore to make the static part a request of its own up to that point: the static prompt alone as the instructions, and the state block as a later message. If the write point then falls at the end of the static part (~3.2k tokens), each call would read it (about $0.0038 less per chat call, 55% per reply, as estimated), and the history messages could be read too. Unproven; one more experiment of the same size (about $0.09) would show it. No change to the prompt order was made.

---

# Second experiment: static prompt as the instructions, state block as a later message

Branch `claude/cache-layout-experiment` (experiment only, **never merged**; `CACHE_LAYOUT=static-first` in `lib/reply-openai.ts`). Same two 6-turn conversations on test-clinic, same fixed lines, local route. The first prompt block (static prompt) is the instructions; the knowledge section, RAG block and per-turn state block go after it as one `developer` message following the history.

| Reply | A: read / write / fresh | B: read / write / fresh |
|---|---|---|
| 1 | 0 / 5190 / 384 | 5184 / 11 / 193 |
| 2 | 5190 / 60 / 532 | 5195 / 62 / 438 |
| 3 | 5250 / 28 / 457 | 5257 / 37 / 391 |
| 4 | 5278 / 35 / 380 | 5294 / 48 / 381 |
| 5 | 5313 / 34 / 473 | 5342 / 92 / 487 |
| 6 | 5347 / 43 / 603 | 5434 / 38 / 569 |

- **Hit rate:** 11 of 12 calls read the cache (before: 1 of 12). 58,084 of 69,050 input tokens were read: **84.1%** (before 7.8%). The only miss is the very first call (cold).
- **Cost per chat reply:** $0.0009–0.0012 after the first call, mean **$0.00146 over all 12** (first call included), against **$0.0067** before (6 chat replies of the first experiment averaged $0.0072 on A; the 12-reply mean was $0.0067). That is about **−78%** per reply. All calls of the 12 turns (replies, extraction, other): **$0.0286 against $0.0916 (−69%)**.
- **The earlier 55% estimate was too low**, and its mechanism was wrong: the whole prefix (static prompt plus the knowledge text and history growth) is read, because the changing text now sits at the end.
- **Reply quality:** the checker found 0 violations in the 12 replies (R1–R22). I read both conversations: the replies are on topic and in order (name, understand, timing, contact, price/process). This is **not** the passive/engaged bar run, and only 12 short replies on one tenant. The state block now arrives as a `developer` message after the history rather than as instructions; whether it is followed as firmly in 21-turn conversations, in other languages and on test-realty is **unproven**. Before any production change: both local bars, the 15 personas (about $1.3, less after the change), then the smoke test.
- **Production prompt order: not changed.** That is its own round if you approve it.
