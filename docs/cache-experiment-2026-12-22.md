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
