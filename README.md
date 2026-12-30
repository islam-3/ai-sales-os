# AI Sales OS

A multi-tenant AI sales chat. A clinic or other business fills in a
profile and a knowledge base; visitors land on `/chat/<slug>` and have a
conversation; the business gets a qualified lead with a transcript, a
summary and the practical details its team needs to follow up.

The visitors are international and write in whatever language they like.
Most of the hard-won engineering in here exists because of that.

Next.js 14 (App Router) · Supabase (Postgres, Auth, Storage, pgvector) ·
Anthropic for the conversation · OpenAI for embeddings · Vercel.

For how to run the checks and push safely, see
[CONTRIBUTING.md](CONTRIBUTING.md). This file is about what exists and
why.

---

## The three rules

Everything below is an application of these. They were each learned by
getting it wrong in front of a real visitor.

### 1. Code over prompt wording

A rule written into the prompt is a hope. A rule computed from the
transcript and stated as a fact is a mechanism.

Measured: telling the model to "let your replies look different" moved
nothing. Counting the last two replies' shapes and telling it *"your last
two replies were both two paragraphs ending in a question"* moved it.
Removing a mandatory checklist from the prompt moved the two-paragraph
rate 25 points, where rewording the loudest instruction moved it 6.

So anything checkable is checked in code — markdown stripping, one
question per message, reply shape, reply density, coverage, the reply
guard. The prompt is left to make the judgements that genuinely need
judgement.

The honest corollary, recorded because it keeps being rediscovered: when
something *can't* be enforced in code, a prompt instruction is still
worth having — but do not report it as a fix unless a measurement says it
worked. The dialect-mirroring instruction is the live example. It is
correct, it is cheap, and it did not measurably reduce the thing it
targets.

### 2. Measure, don't reason

No threshold is set by eye. No regex is deleted because it "looks dead".
No fix is called a fix without a before and an after.

This project has shipped a threshold chosen by eye (1.04) that rejected a
correct answer at 1.03, and a classifier budget set at the measured p50
(a coin flip) that aborted two calls in three. Both looked reasonable.

Run measurements **more than once**. Dialect drift showed 0/5 on one pass
and 3/20 across four — a single pass would have reported "cannot
reproduce".

And validate the instrument before quoting it. A model-judge that had
passed five blatant samples went on to flag `سنة` ("year") as a regional
dialect marker, and reported drift *rising* after a change that could not
have caused it. See `scripts/test-dialect-judge.ts`: ten of its sixteen
samples are deliberately hard negatives.

### 3. Never claim a limitation we don't have

The assistant once told an Arabic visitor it could not send pictures.
That was untrue of the business, and we had put it in its mouth
ourselves. It also promised a photo on four consecutive turns and never
sent one.

Not sending images is simply not a topic. The assistant may say the
business has before-and-after cases if its material says so; it may not
imply one is coming, and it may not describe not sending as a limitation.
Enforced by `lib/no-images.ts` and checked by `scripts/test-no-images.ts`,
which asks the model itself in four scripts.

---

## The six failure classes

Every control that reads text is measured across these, never across "six
languages". The properties are what break code; the languages are
examples.

| Class | Example | What breaks |
|---|---|---|
| Latin baseline | English | — |
| Right-to-left | Arabic | `؟` U+061F is not `?` |
| Cyrillic | Russian | no Latin letters |
| No spaces between words | Chinese | word counts, sentence splitting |
| Dotted/dotless i | Turkish | `I`.toLowerCase() is not `i` |
| Inverted punctuation | Spanish | `¿` opens, `?` closes |

Why it matters, measured: the keyword lists that detected hesitation and
impatience scored **zero recall** in five of six — not degraded, zero.
Every control built on them was switched off for any visitor not writing
English, and every English test passed the whole time.

Before changing any detector that reads text, measure it across all six.

---

## Cost per conversation

### Since 2026-12-22 (cache layout, `e9065bb`)

**About 2.2 cents** per conversation of 11.4 turns (mean of the 15
scripted personas, test tenants, `docs/persona-suite-2026-12-22-c.md`,
$0.3319 for 171 turns), **0.19 cents per turn**. The reply is sent as
the static prompt (instructions) plus one developer message at the end
holding the retrieved context and the per-turn state, so about 90% of the
input tokens are read from OpenAI's cache. Measured per call:

| Call | Calls | Each | Per conversation |
|---|---|---|---|
| reply | 171 | $0.000955 | $0.01089 |
| lead extraction | 171 | $0.000885 | $0.01009 |
| classifier (visitor signals) | 164 | $0.000064 | $0.00070 |
| coverage | 78 | $0.000085 | $0.00044 |
| business facts query | 171 | $0.000001 | negligible |
| | | | **$0.0221** |

Other measures the same day: the passive case (21 turns) $0.040-0.048,
the engaged case (13 turns) $0.026, the CI smoke test (8 conversations)
$0.156-0.157. The figures below are the 2026-11-20 measurement, before
the layout; the reply was $0.0035 a call then, $0.00096 now. A cold cache
(first call after about an hour idle) writes the static prompt once,
about $0.007. Details: `docs/cache-layout-2026-12-22.md`.


**2.84 cents** at 6.28 visitor turns, test-clinic, on OpenAI since
2026-11-20 (f41ebdc). Measured from the post-deploy smoke run: 6
conversations of 7 turns, 174 usage rows, every one OpenAI, $0.0315
per 7-turn conversation. Regenerate with
`scripts/check-provider-since.ts <ISO time> test-clinic` (no model
calls; it reads usage_events).

| Call | Model | Per conv | Each | Subtotal (6.28 turns) |
|---|---|---|---|---|
| reply | gpt-6.1-terra | 6.28 | $0.003476 | **$0.02183** |
| lead extraction (every turn, cached) | gpt-6.1-terra | 6.28 | $0.000948 | **$0.00595** |
| classifier (six keys) | gpt-6-luna | 6.28 | $0.000065 | **$0.00041** |
| coverage | gpt-6-luna | near a close, ~1 | $0.000093 | **$0.00009** |
| business facts query | text-embedding-3-small | 6.28 | $0.000001 | negligible |
| | | | | **$0.02828** |

**−62%** against the 7.35¢ below. The reply is three quarters of what is
left. On test-realty, a smaller knowledge base, the same stack measured
$0.018 per conversation (docs/reply-provider-2026-11-20-realty.md).

Capture on OpenAI, measured in the migration's step 4 on test-clinic's
23 entries (docs/answer-gap-*-terra-2026-11-19.txt,
docs/question-match-terra-2026-11-19.txt): the judge is $0.0053 when it
writes the knowledge base to OpenAI's cache and $0.00033 when it reads
it; the rewrite and group match $0.00065.

| Scenario | Warm cache | Cold cache |
|---|---|---|
| 0 questions asked | $0 | $0 |
| 2 questions, both answered | $0.00066 | $0.00563 |
| 2 questions, 1 gap | $0.00131 | $0.00628 |
| 4 questions, 2 gaps | $0.00262 | $0.00759 |
| **8 questions (judge cap), 4 gaps (row cap)** | **$0.00524** | **$0.01021** |

Worst case **+36%** on the 2.84¢ total with a cold cache, +19% warm.

OpenAI is the only provider. The Anthropic SDK, key and rollback switch
were removed on 2026-11-27 (`0262e38`); going back is a git revert.

### Before the switch: Sonnet and Haiku (kept for comparison)

**7.35 cents**, test-clinic. Reply and classifier: 4,998 recorded calls
across 405 conversations. Lead extraction: 43 calls measured after it
moved to every turn with caching on 2026-11-04 (below). Regenerate with:

```sh
DOTENV_CONFIG_PATH=.env.local SLUG=test-clinic \
  npx tsx -r dotenv/config scripts/report-cost-per-conversation.ts
```

That script makes **no model calls**. It reads `usage_events`, which is a
record of calls already made and paid for.

| Call | Model | Per conv | Each | Subtotal | Source |
|---|---|---|---|---|---|
| reply | Sonnet | 6.28 | $0.00618 | **$0.03879** | measured |
| lead extraction | Sonnet | 6.28 (every turn) | $0.00497 | **$0.03121** | measured² |
| classifier (six keys) | Haiku | 6.28 | $0.00056 | **$0.00352** | derived³ |
| coverage | Haiku | near a close only | — | — | not yet recorded |
| answer-gap judge | Sonnet | 0–8 | $0.00195 warm / $0.01818 cold | **see below** | derived |
| question rewrite + group match | Sonnet | only on a gap | $0.0022 | **see below** | measured¹ |
| question embedding | OpenAI | only on a gap | $0.0000003 | negligible | derived |
| candidate embedding | OpenAI | on a gap, only over 10 groups | $0.0000003 | negligible | derived |
| | | | | **$0.07352** | |

² Lead extraction runs after **every** visitor turn since 2026-11-04.
Before that it ran on turns 1, 2, every third turn and anything matching
a contact regex, 4.38 calls per conversation at $0.00784 each
($0.03435). That gate lost the final turn when a conversation ended on
a skipped one: 4 of the last 10 real conversations did. The regex also
missed a name on its own, grouped local numbers and Arabic-Indic digits.

It is paid for by caching the transcript turn by turn
(`lib/lead-extraction.ts`). Each call reads everything before the
newest exchange at 0.1×. Measured on the first 43 calls after deploy
(six smoke conversations and one single turn):
- every call after a conversation's first read the cache, 36 of 36;
- per call: 1,242 tokens read from cache, 270 written, 26 uncached
  input, 234 output;
- **$0.00497 per call**, down from $0.00784 (−37%).

Per conversation that is **$0.03121** at the table's 6.28 visitor
turns, against $0.03435 before: about 9% cheaper, while reading every
turn instead of 4.38 of them. About 70% of what is left is output
tokens, which caching cannot touch.

Two limits on that figure:
- the smoke turns come seconds apart, so the cache was always warm;
- real visitors on prof-clinic left 7% of gaps longer than the 5-minute
  cache, and each of those calls pays a full write.

³ Since 2026-11-12 the classifier asks a sixth key, `asks_about_price`,
which lib/price-next-step.ts uses to make every reply to a price
question end with a concrete next step. Measured on test-clinic, five-key
calls (the 2026-11-08 experiment, 248 calls) against six-key calls
(Phase 1, 108 calls): +78 input and +9 output tokens per call, $0.000628
to $0.000750. That is **+$0.00012 per call, +$0.00077 per conversation**
at 6.28 turns. It was estimated beforehand at $0.0003; the measurement
is about 2.5 times that. The row above is the old $0.00044 plus the
measured +$0.00012. No model call was added: the key rides on the
classifier call every turn already makes. The key itself measured 100%
precision and recall in all six classes
(docs/classifier-price-key-2026-11-12.log), and the capture gate that
now includes it measured 100% / 100% (docs/capture-gate-2026-11-12.log).

The format change was checked before deploy on 96 calls over stored
transcripts (`docs/lead-extraction-format-2026-11-04.txt`). No field
disagreed between the old and new formats more than each disagrees with
itself, and a constructed final turn with a name, `0532 111 22 33` and
`٠٥٣٢١١١٢٢٣٣` was read correctly 2 of 2.

¹ The rewrite also picks the question's group. It is shown the tenant's
existing groups, at most ten, the nearest by embedding. That raised it
from $0.00123 to **$0.0022**, measured over 123 calls with ten groups
listed (`docs/question-match-2026-10-30.txt`). Ten is the ceiling,
because no more are ever sent, so the cost stays flat however long a
tenant's list grows. A tenant with fewer groups pays slightly less.
Grouping adds **+$0.00097 per captured question**, or **+$0.0039 per
conversation at the four-row cap**. Over ten groups it adds one more
embedding, of the customer's own words, to rank the candidates.

The judge and the rewrite are *not* in the total, because how often they
run is the thing that varies most and no single figure is honest:

| Scenario | Warm cache | Cold cache | No caching |
|---|---|---|---|
| 0 questions asked | $0 | $0 | $0 |
| 2 questions, both answered | $0.00390 | $0.02013 | $0.02930 |
| 2 questions, 1 gap | $0.00610 | $0.02233 | $0.03150 |
| 4 questions, 2 gaps | $0.01220 | $0.02843 | $0.06300 |
| **8 questions (judge cap), 4 gaps (row cap)** | **$0.02440** | **$0.04063** | **$0.12600** |

Common case **+8%**, worst case **+55%**, worst case with caching off
**+171%** (against the 7.35¢ total above) — the caching work is what stands between those two. The
judge's cost scales with the *knowledge base*, not the conversation: 23
entries is a 4,703-token prefix, and ten times the material is ten times
the cost per call.

### The two caps, and why the worst case used to be understated

There are two, both enforced in Postgres by `reserve_capture_slot`:

| Cap | Value | Bounds |
|---|---|---|
| `MAX_CAPTURED_ROWS_PER_CONVERSATION` | 4 | what one conversation can put on the dashboard |
| `MAX_JUDGE_CALLS_PER_CONVERSATION` | 8 | what one conversation can spend |

Until 2026-10-19 there was one constant, named for judge calls and
enforced by counting captured **rows**. So a question the business
*could* answer cost a judge call and counted toward nothing, and the
`0–4` in the table above was not a ceiling — it was the number of rows,
reported as the number of calls. Measured against production: a
nine-turn session made **eight** judge calls, three of them on questions
that were answered and captured nothing.

Capping rows alone cannot fix that without costing recall, because the
answered questions come first: that same session asked three answerable
questions *before* its four real gaps, so a four-judge-call limit would
have caught one gap instead of four. Hence two numbers rather than one.

And the row cap itself was not a bound. It was a `SELECT` taken before
the judge call, with a judge, a rewrite and an embedding between it and
the `INSERT` — several seconds, all of it after the reply has gone out.
A visitor whose next message landed inside that window got a second
capture counting the same stale total, and the same session captured
**five** rows against a cap of four. A cap that can be raced is a budget
that can be raced, so the slot is now reserved *before* the judge call,
under an advisory lock on the session, and `scripts/test-capture-cap.ts`
fires fourteen at once to prove it.

Three things worth knowing before quoting any of it:

- **A cold cache write costs 24% *more* than no caching at all** — a
  write bills at 1.25× input. Caching only pays once a second call
  reuses the prefix, and the cache is per *tenant*, not per conversation.
- **The rewrite cannot be cached.** Its prefix is 265 tokens, under
  Anthropic's 1,024-token minimum. Marking it would bill a write at
  1.25× and never be read back.
- **Rates live in one place**, `lib/ai-pricing.ts`, which carries a
  warning to verify them. Every number above is only as good as that file.

### Ready lever: defer the judge to a daily batch

**Not built. Build it when any tenant exceeds ~5 conversations a day.**

The judge runs in real time today, after the reply, so every conversation
on a quiet tenant opens its own cold cache window and pays the write.
Deferring it — capture stores the request as *pending*, a once-a-day
Vercel cron judges a tenant's pending requests back to back, then
rewrites, embeds and groups as now — means **one** cold write per tenant
per day instead of one per conversation. Same judge prompt and model, so
no re-validation.

What it would save, from the measured per-call figures (cold $0.01818,
warm $0.00195, rewrite $0.00123) against the 7.69¢ baseline. The rewrite
is now $0.0022 with grouping, so every Added/conv figure below is about
$0.001 per captured question low. Not recomputed: the table is there to
show the trend, and the trend is unchanged:

| Conv/day | Requests | Added/conv | vs real-time | Total/conv |
|---|---|---|---|---|
| 1 | 1.6 | $0.02033 | 0% | 9.72¢ |
| 2 | 3.2 | $0.01222 | −40% | 8.91¢ |
| 5 | 8 | $0.00735 | −64% | 8.42¢ |
| 10 | 16 | $0.00573 | −72% | 8.26¢ |
| 20 | 32 | $0.00492 | −76% | 8.18¢ |
| 50 | 80 | $0.00443 | −78% | 8.13¢ |
| floor | ∞ | $0.00410 | −80% | 8.10¢ |

**It buys exactly nothing at one conversation a day** — one cold write is
unavoidable when there is one conversation. What it really buys is making
a quiet tenant pay the *busy*-tenant rate, because "busy" was never about
volume, it was about cache warmth, and a batch manufactures warmth.
Hence the trigger: below ~5 conversations a day it is not worth the
problems below.

Vercel, from the docs: **Hobby** allows 100 cron jobs but a minimum
interval of once per day with ±59 min precision; **Pro** allows once per
minute. A daily batch fits Hobby. Function duration with fluid compute is
**300s hard max on Hobby** (Pro: 800s, 1800s in beta), and at ~2.5s per
judge call that caps a single invocation at roughly 50 conversations a
day for one tenant — past that it needs a cursor and chunking, or Pro.

What it breaks, all of which has to be handled in the same change:

- **Day one reads as broken.** An owner sets up, tests the chat, opens
  this page and sees nothing until tomorrow — at the exact moment they
  are deciding whether the product works. Starter suggestions cover an
  empty list, but their own test questions vanishing is worse than an
  empty state. Needs an immediate judge for a tenant's first few
  requests, or a "check now" button.
- **A silently broken cron is invisible.** The list just stops updating.
  Same shape as the empty test tenant that went unnoticed for days.
  Needs a visible `last_judged_at` and pending count.
- **The caps move.** Both are enforced today by `reserve_capture_slot`,
  taken before the judge call. Deferred, the reservation has to move to
  the *pending insert* per session — a conversation that stores 50
  pending rows has spent nothing yet, and the batch would then judge all
  50. The work is smaller than it was: the reservation already exists
  and is already atomic, so what changes is when it is taken.
- **A per-tenant daily cap becomes necessary.** One invocation making
  unbounded Sonnet calls is a failure mode real time does not have,
  because real time is bounded per conversation.
- **`asked_at` must stay the ask time**, not the judge time, or the
  "returns after 3 asks since dismissal" rule breaks silently — a whole
  day's asks would share one timestamp.

Three things would get better: a gap answered by the owner during the day
is judged against the new knowledge base and correctly never appears;
grouping is more consistent, done in one pass against a fixed set rather
than one at a time against a moving one; and two model calls leave the
post-response path, so capture becomes a single INSERT that cannot be
killed mid-judge.

### Owner-initiated: photo request translation (2026-12-29)

When the owner saves the Business page and a photo request text is new or
edited, one `gpt-6-luna` call translates every new or edited photo request
row (and the default) into the seven languages the fixed photo sentence
exists in (en, ar, ru, tr, es, zh, ja). Cost **per save**: about 300 input
and 400 output tokens per text, so roughly **$0.0003 per text, $0.001 for a
full list of 12 rows**; a save that changed no photo request makes no call.
It adds **nothing per conversation**: the reply picks the stored version for
the visitor's language with no model call. Metered as
`photo_request_translation`.

### Usage rules and cost protection (2026-12-30)

Every free or unpaid conversation costs about 2.2 cents, so one function,
`decideAccess` (`lib/usage-access.ts`), answers "may this tenant use the model
now, and are new leads locked". It reads the subscription columns (trial /
active / past_due / canceled; Paddle will set them later). No model is called
anywhere in the gate (`lib/usage-gate.ts`), and a test fails if one is imported.

| Rule | What happens |
|---|---|
| Over the plan, up to +20% | The chat keeps running; the lead is **locked** (hidden from the dashboard, no email). Starter: conversations 1,501-1,800. |
| Past +20%, no active plan (trial over, cancelled, past due beyond grace) | **No model call.** The visitor sees a short contact form in their language (fixed text, 7 languages); what they leave is a locked lead. |
| Locked leads | Unlock when the next period starts (they count toward that month) and at once on an upgrade (as many as the plan has room for, oldest first). The dashboard says "N leads waiting". |
| past_due | 3 days of grace after the due date (`current_period_end`) with the full chat, then the form. |
| Trial | 7 days or 100 conversations, whichever first, then the form (no 20% on a trial). |

Count limits decide only when a conversation **starts**; one under way is never
cut off. Time and status (trial over, cancelled) apply to every turn.

Caps, and why these values (all in `lib/usage-access.ts`; test tenants are exempt from every one):

- **30 visitor messages per conversation**, all tenants. Real conversations
  (prof-clinic, 22): median 9, 90th percentile 13, longest 17; scripted personas
  run 13-21. 30 is about 2x the longest real one; it ends politely in the
  visitor's language and keeps the lead (asks for a contact if there is none).
- **5 new conversations per visitor per 24 hours**, free/trial tenants only. The
  visitor is a short hash of their address, stored on the first reply's meta. A
  person opens one or two; a script opens dozens. Cost bound: 5 x $0.022 = $0.11
  per visitor per day.
- **$5 a day across all free/trial usage** (non-test tenants, UTC day, read from
  `usage_events`): about 225 conversations, or two full 100-conversation trials a
  day. Reached: new free conversations get the form until the next UTC day, and
  `[usage] DAILY FREE SPEND CAP REACHED` is logged once a day per instance.
  Paying tenants are never held by the last two.

The gate adds two reads per turn on non-test tenants and nothing per model call;
the fixed form text costs nothing. No model call is added (rule 6): the cost per
conversation in this README is unchanged.

### The rule

**Every model call in the product calls `recordUsage`.** A call missing
from `UsageCallType` is a call missing from the number above — four were
missing for months (the classifier, coverage, and both halves of capture),
which made the headline a floor reported as a total. Adding a model call
means adding a member to that union and a `recordUsage` beside it, in the
same change.

**A feature that adds a model call states what it adds to this number
before it is approved.** Measured on real usage where that is possible,
derived from prompt size where it is not, and labelled either way — the
script prints `MEASURED` or `DERIVED` per line and flips to the first on
its own as traffic flows.

**No script that calls Anthropic or OpenAI runs without stating the
number of calls and the estimated cost first, and waiting.** Production
chat goes down when credit runs out, so an unannounced measurement run
is an outage risk, not just a bill.

---

## The detectors, and what each is for

### Reading the visitor

| Module | Question it answers | How |
|---|---|---|
| `visitor-signals.ts` | Is this visitor hesitating, impatient, or asking for something? | Haiku classifier, 2s budget, falls back to "no" |
| `visitor-language.ts` | What script and language is this? | Script detection vetoes a model's guess |
| `coverage-answered.ts` | Which practical details have they already given? | Haiku, only near a close |
| `punctuation.ts` | Where do sentences end, how many words is this? | Every mark declared by **codepoint** |

`punctuation.ts` is declared by codepoint on purpose: U+037E, the Greek
question mark, is visually identical to `;`. A literal in a regex is a
bug nobody can see.

### The fifth key, and what adding one costs

`asking_for_information` is the gate for answer-gap capture. The gate it
replaced was a question mark, which is free and catches **nothing**: 0 of
57 visitor messages on the real clinic's tenant contain one, in any
script. People type fragments — `give me the price`, `dental implants`.
A keyword list was not available either, for the reason below.

Measured paired against the four-key prompt, same 120 cases, same run
(`docs/classifier-five-key-2026-10-11.log`, 570 calls):

| | Precision | Recall |
|---|---|---|
| `asking_for_information` alone | **100%** | 42% |
| `asking_for_information \|\| direct_request` | **100%** | **97.7%** |

**Zero false positives in 360 calls, in all six classes.** That is the
mistake that matters: a false positive is a judge call *and* a row
reading `khaled` under "customers asked — no answer yet".

The 42% is one systematic behaviour, not scattered weakness: 24 of the
25 misses per run are requests to be shown photos, where the model sets
`direct_request` and leaves this key false. The model partitions the
keys. Identical in all six classes, all three runs — so the gate is the
OR, and `direct_request` scored 100/100 in the same run with **no**
labelled case where it is true and this key is false.

**Adding a key did not cost the other four.** `accepts_offer` +3/+3,
`direct_request` precision +8, the other two unchanged, nothing worse in
any class. That is the opposite of the two experiments below and
consistent with their explanation: removing a box cost precision because
the model had nowhere to put what it saw, so adding one gives it
somewhere. Do not read this as "key changes are safe" — read it as "key
changes move the other keys, in whichever direction, so measure them".

Capture now **fails closed** on the classifier: a timeout returns
NO_SIGNALS and nothing is captured. A degraded classifier means a
quietly empty dashboard as well as a quietly blunted assistant.

The classifier is asked for five signals and only three are read.
`accepts_offer` and `direct_request` decide nothing since image sending
was removed — but removing either from the prompt costs precision on the
live ones, measured twice (100%→55% on one, 95%→57% on the other). With
no box for "they are saying yes", the model files it under the nearest
box it has. **A classifier needs a box for each thing it sees, even one
nobody reads.**

### Reading the business

| Module | Question |
|---|---|
| `coverage-relevance.ts` | Which pre-close questions does *this business* call for? |
| `vectors.ts` | Cosine similarity over stored embeddings |

Relevance is a property of the **business**, not of the conversation. A
clinic whose work spans two visits needs travel dates asked whatever
language the visitor writes in, and the server already knows what that
clinic does — it supplied the knowledge base. Derived by comparing the
tenant's own entries against fixed English probes; the embedding model is
multilingual, which is the whole point.

Embeddings answer **which**, never **whether**. Ranking across languages
works; absolute magnitude is language-bound (0.55 English vs 0.17 Arabic
for the same meaning), so a similarity threshold is not a yes/no.

### Shaping the reply

| Module | Brake |
|---|---|
| `conversation-state.ts` | Repeated shape, offers already made, coverage gaps, impatience, hesitation, closing |
| `reply-density.ts` | How much one reply asks the reader to absorb |
| `strip-markup.ts` | Markdown out, one question per message |
| `reply-guard.ts` / `safe-fallback.ts` | Discard a broken reply, in the visitor's language |
| `reply-accuracy.ts` | Figures that trace to nothing the business said (watch-only) |

`reply-density.ts` counts **figures + names + lines**. A reply carrying
the implant brand, the crown brand, both warranties, three stages and a
question is four replies' worth. Note what it cannot see: a spelled-out
number, or a brand written in Chinese characters. It undercounts
consistently, which is fine for a bar calibrated on the same measure and
would not be fine if the number were reported as "facts".

### Reading the gap between them

| Module | Question it answers | How |
|---|---|---|
| `answer-gap.ts` | Does the business's own material answer what was just asked? | Sonnet, after the reply, names the entry — the boolean is derived in code |
| `question-short.ts` | What is this question, in the team's language, with no personal detail? | Sonnet, then checked in code |
| `unanswered-questions.ts` | Is this the same question someone already asked, and has it been dismissed? | Cosine over the *short* version, plus two tested rules |
| `capture-unanswered.ts` | Orchestrates the four steps, cheapest gate first | Classifier key → reserve a slot → judge → record |

This is the one detector pointed at the **business**, not the visitor:
its output is a dashboard list, "Customers asked — no answer yet", at the
top of the knowledge base page.

Three things about it are load-bearing.

**It never reads the reply.** A reply sounding unsure is not evidence: a
good assistant hedges about a price it does not have *and* about one it
does. The only question asked is whether the written material contains
the answer, asked of the material directly. Detection is structural or it
is nothing.

**Similarity was tried first and failed conclusively.** Cosine against
the stored entries overlapped in all four languages with no usable bar —
"how much do implants cost?" scores 0.520 against a knowledge base full
of implant entries, none carrying a price. The run is in
`docs/answerability-detection.txt` and the rejected harness is kept as
evidence. Similarity measures *topic*; this question is about *presence*.

**The judge is asked for evidence, not a verdict.** It must name the
numbered entry that answers the question, and `answered` is computed here
from whether that index is real. Asking a model for a boolean beside its
reasoning produced answers where the two disagreed.

It fails toward "answered", always. A missed gap costs a dashboard row
nobody sees; a false gap tells an owner to re-add their own warranty,
which is exactly what made the card before this unusable.

**When retrieval comes back, this needs one change.** The judge
deliberately sees the *whole* knowledge base rather than what retrieval
selected, because a question answered by an entry retrieval *missed* is
our bug and must never reach an owner's dashboard as their homework.
Once `RAG_RETRIEVAL_ENABLED` is true, add a title index to the judge's
material so a verdict can distinguish "not in the knowledge base at all"
from "in it but not retrieved" — the second is an engineering ticket, not
an owner's to-do. Not built now: with retrieval off the two are the same
thing, and building for a branch nobody takes is how dead paths start.

### Protecting the business

| Module | Rule |
|---|---|
| `tenant-settings.ts` | `contact.owner_phone` is private and never reaches the model; only `contact.whatsapp` may be shared |
| `phone-number.ts` | Flags a stored number with no country code, so a rep abroad can dial it |
| `test-tenant.ts` | No script may hold a conversation with a real tenant |
| `keep-alive.ts` | Work that must outlive the response actually does |

`keep-alive.ts` exists because `void extractAndSaveLead()` before
`return` is killed on Vercel. Reproduced 4/4 on production before the
fix, 4/4 after. It checks for the request context itself rather than
trusting `waitUntil` to no-op silently.

---

## Test harnesses, and when to run which

### `test-*.ts` — pure, fast, free

No network, no model, no database. Run the lot before any push; the
pre-push hook runs the typecheck and build but not these.

One exception, and it is deliberate: `test-capture-cap.ts` talks to the
database, because the bound it checks is a Postgres advisory lock and a
faked lock proves nothing. It still makes no model call.

**Free is enforced, not assumed.** `test-live-gate.ts` follows every
test- script's imports down to the model clients. It fails if any script
loads a client when it starts, or loads one later without a
`process.env.LIVE` gate. Two scripts have a live part, and both skip it
without `LIVE=1`:

- `test-no-images.ts`
- `test-dialect-judge.ts`: 16 Sonnet calls, which ran unguarded until
  3 November

`test-capture-cap.ts` is a checked exception. It loads the OpenAI
client, but its fake judge stops capture before any call, and the sweep
re-checks that every run.

```sh
npx tsx scripts/test-punctuation.ts     # and every other test-*
```

Three deserve special mention:

- **`test-test-tenant-guard.ts`** sweeps every script for a direct
  `fetch` to `/api/chat`. It also checks its own matcher against a sample
  of a forbidden call and an allowed one — because the pattern was once
  narrowed to let a script through, and "narrower" is one edit from
  "switched off".
- **`test-no-images.ts`** has a structural leg and a `LIVE=1` leg that
  asks the model in four scripts.
- **`test-dialect-judge.ts`** validates a *measurement instrument*, not
  the product. Needs the API.

### `measure-*.ts` — numbers, cost money

Produce before/after figures, written to `docs/`. Use `LABEL=before` /
`LABEL=after`, and keep both files.

| Script | Reports |
|---|---|
| `measure-coverage.ts` | Does pre-close coverage fire, per class |
| `measure-coverage-answered.ts` | Does it re-ask what was already answered |
| `measure-coverage-photos.ts` | Asks once, accepts a refusal, stays quiet for a price-list business |
| `measure-reply-density.ts` | Units/blocks per reply, and dialect mirroring |
| `measure-latency.ts` | End-to-end round trip **with reply word counts** |
| `measure-shape.ts` | Paragraph and question-ending distribution |
| `classify-eval.ts` | Precision/recall against 71 labelled cases |
| `measure-answer-gap.ts` | Precision/recall of the answer-gap judge, per language, `SPLIT=tune\|heldout` |
| `measure-answer-gap-cost.ts` | What the judge adds per conversation, and whether caching holds |
| `measure-question-grouping.ts` | Whether a similarity threshold can group two short questions |

`measure-answer-gap.ts` reads `SPLIT`. Tune on `tune`; run `heldout`
**once**, at the end, and report that. The labels and the split live in
`scripts/answer-gap-cases.ts` and were committed *before* the judge
existed — a label adjusted after seeing a verdict is a label fitted to
the verdict.

Both answer-gap scripts refuse to report a clean sheet on nothing. The
first run of the measurement harness had every call fail on a billing
refusal and printed "precision 100%, recall 100%, ZERO false gaps",
because an empty tally defaulted to perfect. Null scores now print `—`
and any unreachable call exits 1. The cost script has the same guard
from the other direction: it forces a cold cache with a run-stamped
marker and exits 1 if the first call is a cache *read*, because a warm
window made it report a per-conversation cost five times too low.

`measure-latency.ts` records word counts because latency without output
length is uninterpretable: a turn that got slower because the model wrote
more is a different finding from one that got slower because the route
does more. Its turns are **frozen** so runs stay comparable with every
number in `docs/latency-*.txt`.

### `smoke-test.ts` — the real deployment, after every push

Six conversations, one per failure class, against the production URL.
Runs in CI on Vercel's `deployment_status` event. Two kinds of check:

- **Hard checks fail the run:**
  - no safe fallback
  - every reply in the visitor's script
  - the step-back classified as hesitation, in every class
  - the classifier answering on most turns
  - the lead saved with name and number
  - every signed-in dashboard check
- **Style checks only warn, in the job summary:** today, whether the
  reply to the step-back was short. That one compares two random reply
  lengths and failed on 82f4625 with nothing broken. A check that fails
  at random teaches everyone to ignore a red run.

The classifier's verdict comes back in the chat response only when the
request asks for it **and** the tenant is a test tenant
(`testOnlyResponseFields` in `lib/test-tenant.ts`). A real tenant never
receives it; `scripts/test-capture-skip.ts` checks that.

Every conversation asks for the process **step by step** on purpose: the
guard bug only fired on replies formatted as a list, and a first draft of
this file passed against the broken build because no turn ever provoked
one. *A smoke test that cannot fail on a known-bad deployment is
decoration.*

### `live-*.ts` and `diagnose-*.ts`

Run by hand against a deployment when chasing something specific.

---

## What is deliberately NOT built

The reasons matter more than the list.

**Image sending.** Removed entirely after three sessions where every fix
revealed another layer. 3,500 lines deleted. Dashboard photo upload went
with it — a dead path nobody exercises is how an empty test tenant went
unnoticed for days. Visitors uploading *their own* photos is a different
path and is core to the product.

**RAG retrieval of knowledge entries** (`RAG_RETRIEVAL_ENABLED`). Off: it
duplicated the category dump already in the prompt and cost a round trip
on the critical path. Embeddings are still used — for coverage relevance.

**A two-signal classifier prompt.** Tried, measured, rejected. See above.

**Asking the business our own questions.** Built as a twelve-question
guided-entry card, used by an owner, removed — 1,845 lines. Not buggy;
the wrong shape. It read "0 of 12" while the warranty, the brands, the
durations and the packages all sat in the list below it, so the owner was
being asked to redo work they had done. What replaced it asks the
business nothing and shows it what real customers asked instead.

**A similarity pre-filter in front of the answer-gap judge.** It would
only have been a cost saving, and the measurement says similarity cannot
tell answered from unanswered at any threshold — so the filter would
have discarded real gaps before the judge ever saw them.

**Model-judged grouping of captured questions.** Grouping uses cosine
over the short version, and the distributions overlap: no threshold
separates "same question, different words" from "same topic, different
question". The bar is set high (0.75) so it never merges wrongly, which
means it sometimes lists one question twice. A model call per captured
question would fix it and is not worth it — a duplicate line is visible,
self-correcting, and costs an owner nothing.

**Lead deduplication beyond 24 hours.** Resume restores a conversation
for 24h, measured from its *first* message. A visitor returning on day
three gets a new session, a correctly-counted conversation and a second
lead row. Fixing that wants a long-lived *visitor id* that links leads
without resuming anything. Widening the resume window would be the wrong
fix: metering is idempotent per session id, so a 30-day session is 30
days of conversation for the price of one.

**`conversations.media_url`.** Dead in code, not dropped. Unlike
`pending_offer` it is a *record* — which image was actually sent to a real
visitor. Deleting it would destroy history to tidy a schema.

**Trimming an over-long reply in code.** Density is reported to the model
as a fact about its *last* reply; nothing truncates prose. This project
has already shipped one truncated reply.

---

## Known limitations, stated plainly

- **The density brake is reactive, and its measured effect is modest.**
  It catches the second wall of text, not the first; the standing prompt
  instruction aims at the first and is weaker by construction. Measured
  over 70 replies (`docs/reply-density-*.txt`), overloaded replies went
  from 17/70 to 13/70 — but that splits into 11/42 → 5/42 on a single
  pass of six classes and 6/28 → **8/28** on four repeats of Arabic. The
  six-class figure alone reads as a halving and should not be quoted on
  its own. Worst case fell (12 units → 10) and the shape of the worst
  replies improved, but at n=70 this is a nudge, not a fix.
- **Dialect mirroring did not work.** Drift is real — the judge catches
  genuine Levantine and Egyptian markers (`تقدر`, `يبقى`, `نقدر`) in
  replies to a Modern Standard Arabic visitor. But it runs at roughly 1
  in 25, and after the instruction the rate went 2/50 → 4/50, i.e. up.
  Some of those are judge imprecision — `لما` was flagged and is ordinary
  Modern Standard Arabic — so the true rate is lower than either figure
  and the two are indistinguishable at this sample size. The instruction
  is kept because it is correct and costs nothing. It is **not** a fix,
  and `scripts/test-dialect-judge.ts` plus the harness are the only
  durable things that came out of this.
- **Resume dedupes a returning browser, not a returning person.** Phone
  then laptop is still two leads.
- **The answer-gap judge is weak on partially answered questions.**
  Held-out: precision 100% in all four languages, recall 75% overall
  (Turkish 60%), and only 4 of 8 partials caught. A question the material
  answers *in part* — "a 5-star hotel is included" against "how many
  nights?" — reads as answered to the judge about half the time. Shipped
  knowingly: precision over recall stands, because the error that costs
  trust is telling an owner to write what they already wrote. Ten more
  cases were added after that run to tell a real Turkish weakness from a
  small sample.
- **Captured questions can appear twice.** See grouping, above. At the
  shipped threshold, 9 of 14 labelled same-meaning pairs stay separate.
- **A captured question's short version is checked, not verified.** The
  code rejects an empty line, a second line, an over-long one, a long
  digit run and a contact detail. It cannot check that a name was
  removed. That is why the customer's own words stay in `question_raw`
  and the dashboard links to the transcript — the short version is a
  convenience, never the record.
- **No route ingests a Supabase auth link, and the Site URL points at a
  page that runs no JavaScript.** The only place a link becomes a
  session is the *browser* client in `lib/supabase.ts`, whose
  `detectSessionInUrl` writes it into cookies for middleware to read —
  so a link only works if it lands on a page that mounts that client.
  There is no `/auth/callback`. The Site URL is the bare origin, and
  `app/page.tsx:22` is a server component whose whole body is
  `redirect("/dashboard")`, which then fails middleware and goes to
  `/login`. The session never arrives: `/auth/v1/verify` returns it in
  the URL **hash**, and a hash is never sent to a server.

  Measured on 2026-10-21, not reasoned: an admin-generated magic link
  aimed at the Site URL consumed its token — `last_sign_in_at` moved —
  and still landed signed-out. Pointed at `/login` instead, which is
  `"use client"` and imports the browser client, the same link works.

  **Why it is not breaking signup today:** email confirmation is OFF.
  `/auth/v1/settings` reports `mailer_autoconfirm: true`, and both
  existing accounts were confirmed within 0.1s of being created, so
  `signUp` returns a session immediately and `app/signup/page.tsx:102`
  can push straight to `/dashboard`.

  **What happens the day it is turned on:** `signUp` at
  `app/signup/page.tsx:87` passes no `emailRedirectTo`, so every
  confirmation link falls back to the Site URL — and every new customer
  dead-ends on `/login` at their first interaction with the product.
  The push to `/dashboard` would bounce too, so signup would look broken
  before the email was even opened. The fix is an `/auth/callback` route
  that ingests the session before redirecting, plus an explicit
  `emailRedirectTo` on every link; not built, because with
  autoconfirm on there is no link to catch, and building for a branch
  nobody takes is how dead paths start.

  **One live flow already has the narrow version of this.** The email
  change in `components/dashboard/profile/EmailForm.tsx:32` sends its
  confirmation to `/dashboard/profile`, which is behind the middleware
  matcher — so it works only when the link is opened in a browser that
  still holds a valid session cookie, and dead-ends anywhere else.
- **The assistant can commit the TEAM to sending photos.** Rule 3 stops
  it claiming a limitation it does not have, and `lib/no-images.ts`
  stops it implying it will send an image itself. Neither covers what it
  said to an Arabic visitor on 2026-10-17: *"فريقنا سيرسل لك صور قبل
  وبعد مباشرةً على الواتساب"* — our team will send you before-and-after
  photos directly on WhatsApp. For prof-clinic that is approved and
  true: the clinic has three before-and-after entries and a WhatsApp
  number, and a human does send them. It is a promise made on the
  business's behalf, though, and nothing checks the business ever agreed
  to it. **Open:** for a tenant that does not share photos, a reply like
  this is a commitment it cannot keep, and the fix is probably a fact
  the business states rather than a prompt rule. Not built — no tenant
  is in that position today. A read-only check on 2026-11-18 found it
  systematic where it can happen: both visitors who asked to see
  before-and-afters since 2026-10-15 (both Arabic, test-clinic) were
  promised the team would send them. **Planned, after the migration:**
  a business setting, "shares example photos on request: yes / no / not
  set". The classifier already reads "asking to be shown something", so
  code states that fact for the turn. On "no" or "not set" the assistant
  may not promise photos and passes the question to the team.
- **CI holds a service-role key** that can read every tenant's leads.
  Acceptable while there is no real customer data. **Launch blocker:**
  replace it with a narrow read-only endpoint scoped to `is_test` tenants
  before the first paying clinic goes live.

---

## Before the first paying customer

Nothing here is needed while test-clinic and prof-clinic are the only
tenants and nobody is paying. Every item is a thing that is survivable
today and is not survivable the day a clinic is paying for uptime.

- **Enable auto-recharge on the OpenAI account** (every model call is
  OpenAI since 2026-11-20). Anthropic credit ran out on 2026-10-12 and
  production chat served the safe fallback to every visitor for three
  days. A billing threshold crossed on a Friday is a weekend of degraded
  chat; the 6-hourly chat check below would now email within six hours,
  but would not prevent it.
- **Move the database off the free plan, or keep the keep-alive
  running.** The Supabase project paused itself after seven days
  without a request and was found on 2026-11-27, when every chat had
  been answering "Unknown chat link" for an unknown stretch. A daily
  Vercel Cron call to `/api/health` (vercel.json) now keeps it awake; a
  paid plan removes the pause altogether.
- ~~Build a degraded-chat alert.~~ **Built 2026-11-27**:
  `.github/workflows/health-check.yml` checks `/api/health` every hour
  (free) and makes one real chat turn on test-clinic every 6 hours
  (`scripts/check-chat-live.ts`, about $0.66 a month), failing on a
  non-200, degraded, empty or safe-fallback answer. A failed scheduled
  run emails the GitHub account that owns the repository, if its
  notification settings allow it (Settings → Notifications → Actions).
  It does not read real traffic: a degraded reply to a real visitor is
  still only in Vercel's logs ("[chat] DATABASE UNREACHABLE", "[chat]
  degraded to safe fallback").
- **Replace CI's service-role key** with a narrow read-only endpoint
  scoped to `is_test` tenants. Stated in full under Known limitations:
  the key can read every tenant's leads, which is acceptable only while
  no tenant holds real customer data.
- **Build `/auth/callback` before turning email confirmation on.**
  Stated in full under Known limitations. Confirmation is off today
  (`mailer_autoconfirm: true`), which is the only reason signup works:
  nothing in the app can turn an auth link into a session unless the
  link lands on a page that mounts the browser client, and the Site URL
  is a server-only redirect. Switching confirmation on without the
  route dead-ends every new customer on their first interaction. These
  two belong together — a real signup is the first paying customer's
  first minute.
- **Verify `getnaroxe.com` in Resend, then set `EMAIL_FROM` to
  `Naroxe <leads@getnaroxe.com>`** (Vercel, Production and Preview; no
  code change). Until then the sender is Resend's test sender
  `Naroxe <onboarding@resend.dev>`, which delivers only to the Resend
  account's own email: fine while every tenant is ours, wrong the day a
  real owner expects a new-lead email. See "New-lead email" in
  docs/HANDOFF.md section 0.7.
- **Native review of the price next-step sentences.** `PRICE_STEP_SENTENCES`
  in lib/price-next-step.ts is appended to a reply to a price question
  when the model leaves the step out. That never happened in the
  2026-11-12 run, where both models wrote the step themselves 36/36, but
  it is customer-facing text the moment it does. English and Arabic are
  reviewed. These 10 are not, two per language (with photo / with
  details): Russian, Turkish, Spanish, Chinese, Japanese. Each needs a
  native speaker to confirm it reads naturally and politely, with no
  industry words (scripts/test-price-next-step.ts enforces that last
  part).

### Lead card improvements (not built)

Both replace something the extraction model writes with a fact code
already has. Neither is a launch blocker.

- **Travel country from the phone prefix.** Parse `contact_info` with
  libphonenumber-js, which tells `+7 7xx` (Kazakhstan) from `+7 9xx`
  (Russia). Only for numbers written internationally (`+` or `00`); a
  local number gets nothing, never a guess. Stored as its own value
  (`qualification_data.phone_country`), never over `travel_country`,
  and shown as "Kazakhstan (from phone prefix)" only when the visitor
  did not say a country. Why: Sonnet fills `travel_country` from the
  visitor's language or prefix when nobody said it (27 of 58 in
  docs/extraction-schema-2026-11-18.md), and a stated country must win:
  the +7 visitor who said Kazakhstan was right, her prefix alone was
  not.
- **"Photo sent / no photo yet" badge** counted from
  `qualification_data.attachments`, which the upload path already
  records in code. Plus a prompt line telling extraction not to note
  photo status, which goes stale ("No photo sent yet" in Sonnet's notes).

---

## Where the receipts are

`docs/` holds every measurement that has been taken, before and after.
When a number appears in a code comment, the run behind it is in there
under a matching name. If you change a threshold, add the run that
justifies it.
