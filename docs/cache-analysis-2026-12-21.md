# Why the cache reads fell, 2026-12-21 (free, from `usage_events`; nothing changed)

Source: `usage_events`, `call_type = chat_reply`, 12-01 to 12-21, 1442 calls. Hit rate = cache read / (read + write + fresh input).

| Period | Calls | Read per call | Write per call | Hit rate | Cost per call |
|---|---:|---:|---:|---:|---:|
| 12-01..12-07 | 255 | 2587 | 3135 | 45.2% | $0.00423 |
| 12-14 (before the 12-15 commits) | 194 | 2800 | 2929 | 48.8% | $0.00399 |
| 12-15..12-21 | 984 | 1895 | 3925 | 32.5% (29% of calls hit) | $0.00521 |

## How the request is built (verified in code)

`app/api/chat/route.ts` and `lib/reply-openai.ts`: instructions = static identity and behaviour prompt, then the knowledge section, then the RAG context for this question, then the fenced per-turn state block. The conversation history is sent after all of that, as `input`. Nothing that changes per turn sits before the static part: no date, no counter, no ordering that moves. So the answer to "did something volatile get put in front of the static part" is **no**. The route comment ("the per-turn state block last") is true of the instructions.

## What the numbers show

1. **Reads come in two sizes only: 0, or nearly the whole prompt (4500+ tokens).** In 12-01..07 55% of calls read 0 and 45% read 4500+; in 12-15..21, 71% read 0 and 29% read 4500+. Nothing in between: the static prefix (about 3k tokens) is never read on its own.
2. Inside a conversation the first 10 to 11 calls read 0 and write the whole prompt (5.4k to 6.0k tokens each). A read happens in the last turns of a conversation, when the prompt is the whole previous prompt plus a few tokens (read 5935, write 23). Calls minutes apart, or on a different tenant, do not help.
3. A first call of a new conversation reads the whole 5402-token prompt when an earlier conversation began identically (scripted replays: the same first line, the same state block).
4. Calls more than 30 minutes after the previous one read 0 (24 of 24).

## Likely cause

The cache matches a whole earlier prompt, not the shared static start. Our instructions put the per-turn state block and the RAG text before the history, so from turn to turn the prompt is the same only up to that block. Reads therefore happen when the state block did not change between two turns (or when a test replays an identical conversation).

Two things moved between the periods:
- **Traffic.** 12-01..07 and 12-14 were dominated by scripted runs repeated one after the other with identical lines, which produce identical prompts and whole-prompt hits.
- **State block.** The lines added from 12-14 (team, said-before, photo-hold) change from turn to turn, so fewer consecutive turns have an identical block. Hit rate of calls after the first: 47.1% before 12-08, 31.2% after 12-14.

Each uncached token is also billed as a cache write at $1.25 per million, 25% above the $1.00 input rate. A call that writes 3.9k and reads 1.9k costs about $0.0052; $0.0049 of it is the writes.

## Expected saving of a fix (estimate, not yet measured)

Two options, both a change in how the request is built, not in what the model is told:
- **A. Keep the static part first and put the volatile text (RAG and state block) after the history, in the last user message.** If the platform caches the static start (about 3.1k to 3.4k tokens: behaviour prompt about 1.4k, identity, 20 knowledge entries) and the history, a call would read about 3.2k plus the history and write only the tail. At $0.05 versus $1.25 per million that is about **$0.0038 less per `chat_reply` call, about 70% of its cost**; per reply (4.4 calls, one of them `chat_reply`) about **$0.0063 to about $0.0027, roughly -55%**.
- **B. Smaller volatile text** (cap the state block lines, drop the RAG block when it adds nothing). Saves tokens but not the cache problem; at most the -$0.0003 to -$0.0004 per reply the lines added.

**Not verified:** finding 1 suggests this platform may not reuse a shared start at all, in which case A saves less. The question can be settled for about $0.03 with the checkable experiment: one 6-turn local conversation twice, with the state block after the history, reading the cache columns of `usage_events`. Needs your yes.
