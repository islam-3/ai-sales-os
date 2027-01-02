# Handoff — 30 October 2026

The state of play at the end of a session, for whoever picks this up
next. README.md is the durable reference; this file is what is live,
what has been proven, and what is still open. The decisions from the
15 October handoff that still hold are kept at the end (§6).

---

## 0. Production

**URL: https://ai-sales-os-drab.vercel.app**

Check which commit is serving before any live check. A check that runs
against the previous build proves nothing about this one:

```sh
curl -s https://ai-sales-os-drab.vercel.app/api/version
```

CI holds the same URL as the `PRODUCTION_URL` secret.

**Chat is working.** The 12–15 October credit outage is over. Model
calls through `/api/chat` succeeded on 30 October (see §2).

**OpenAI is the only provider.** Every model call moved on 2026-11-20
(`f41ebdc`): classifier and coverage on gpt-6-luna; reply, lead
extraction, answer-gap judge, shortener and the dashboard greeting on
gpt-6.1-terra (`OPENAI_STACK`, lib/test-tenant.ts). The Anthropic SDK,
key, rollback switch and every Sonnet/Haiku branch were removed on
2026-11-27 (`0262e38`). Rolling back is a git revert. The reply falls
back inside OpenAI: retry, then the other model, then the safe fallback
sentence (lib/openai-fallback.ts), drilled live on 2026-11-20.

**Outage, found 2026-11-27.** The Supabase project had paused itself
after seven days without a request (the last was 2026-11-20 07:38), and
every chat answered 404 "Unknown chat link" for an unknown stretch,
since that answer leaves no trace. It was restored by hand; nothing was
lost. Since then:
- a database outage serves the safe fallback in the visitor's language
  (`degraded: true`) and logs "[chat] DATABASE UNREACHABLE"; the chat
  page says "temporarily unavailable" (`f86fe98`);
- `/api/health` and a daily Vercel Cron call to it keep the project
  from pausing (`87326e8`, vercel.json);
- `.github/workflows/health-check.yml` checks `/api/health` hourly (free)
  and one real chat turn on test-clinic every 6 hours (~$0.66 a month);
  a failed run emails the repository owner (`d0dad17`).

**For the owner, once:** delete `ANTHROPIC_API_KEY` from Vercel's
environment variables and from `.env.local`; nothing reads it any more.
In GitHub, Settings → Notifications → Actions: email on failed
workflows, so the health check can reach you.

---

## 0.5 R19: industry wording out of the code (2026-12-23)

Merged to `master` (`ac9be09`; smoke test passed, 8 sessions, **$0.1630**,
89% of input tokens read from the cache). Receipts: `docs/r19-round-2026-12-23.md`,
`docs/r19-persona-run-2026-12-23.md`, `docs/r19-persona-run-2026-12-23-b.md`.

- **What to ask visitors to send is the owner's setting.** `ask_for_photo`
  (yes/no) still decides whether the assistant asks at all. When yes, the
  Business page (Operations) holds a list `settings.photo_requests`: one row
  per service (service name, optionally with the words visitors use, then
  what to ask for in the owner's words) plus a default row (`lib/photo-request.ts`).
  The row is picked from the conversation with no model call (`pickPhotoAsk`);
  the fixed photo sentence, the state-block step line and the coverage need
  use its text exactly; empty list: "a photo or document about your case".
  Written on prof-clinic and test-clinic (dental, hair transplant, aesthetics,
  bariatric, default); test-realty has photos off.
- **Group C and B of the R19 classification are done:** photo trigger, need
  text, coverage probe, fixed sentences, count units (any unit after a figure),
  and the ten dental examples in prompts. R19 static scan: 23 hits -> 9, all
  legitimate detection lists and signup text (group A).
- **Photo counted as asked only on a real ask** (`asksItem`, `photoAskedIn`):
  a caveat naming the photos had closed the hair conversation without asking.
- **First reply asks nothing personal:** the name ask is stripped, and the
  reply ends on "What would you like help with?" (`withoutNameAsks`,
  `ensureHelpQuestion`); a price first message keeps the name as its light question.
- **Checker:** R23 (no dental or medical words for a tenant that is not a
  clinic, 7 languages), R24 (photos off: no photo or document ask, no WhatsApp
  photo line), R25 (the photo ask matches the conversation's service row). The
  checker reads the tenant read-only; `--no-tenant` skips R23-R25. Persona 16
  (hair transplant) added to the suite (16 personas, about $0.36).
- **Limit:** the owner's words are inserted as written; they are not translated.

## 0.14 Marketing site (2027-01-02, branch `claude/marketing-site`, NOT merged)

- "/" is now the marketing home (was a redirect to /dashboard); `/pricing` is new. Routes live in `app/(marketing)/`, components in `components/marketing/`. No model calls, no new dependencies, chat route untouched.
- Colours are the `mk` tokens in `tailwind.config.ts` (white and navy, fixed; the marketing pages ignore the dark theme). Geist via `next/font` with Inter and system-ui fallbacks.
- Server components throughout; the only client component is the monthly/yearly switch (`PricingPlans`). Prices come from `lib/plans.ts`. The header shows "Dashboard" instead of "Log in" when a Supabase session exists.
- `/terms`, `/privacy`, `/refund` are now "This page is being written." with noindex. The old draft Terms and Privacy text (and `components/legal/LegalPage.tsx`) was removed from the tree; it is in git history before this branch if a lawyer wants a starting point.
- **Later round:** the "paste your website link" auto-setup promised in the "Try it on your own business" band does not exist yet. Until it does, that copy is ahead of the product.
- Not matched: no Lighthouse run (no network to a public URL); only checked by screenshots at 360px and 1440px.

## 0.13 Usage rules and cost protection (2026-12-30)

**Before this, nothing protected cost:** plans, the trial window and the
per-period counter existed (`lib/plans.ts`, `lib/subscription.ts`,
`record_conversation_start`), but everything was advisory: any tenant, trial
ended or not, kept a full model chat forever. No rate limit, no message cap, no
lead locking.

Built (details and values in README "Usage rules and cost protection"):
`lib/usage-access.ts` (pure rules, fixed texts in 7 languages),
`lib/usage-gate.ts` (reads and writes), the gate in `app/api/chat/route.ts`
(before any model call), the contact form in `components/chat/ChatClient.tsx`
(`POST /api/chat` with `contactForm`), the lock flag in
`lead_profile.qualification_data.locked` (**no migration**), locked leads hidden
from the dashboard, lead page and conversation page, "N leads waiting" banner,
no new-lead email for a locked lead, honest banner wording
(`lib/subscription.ts`). Test: `scripts/test-usage-limits.ts`.

Notes for whoever continues:
- `past_due` grace runs from `current_period_end` (there is no `past_due_since`
  column); when Paddle lands, set the period end to the due date or add the column.
- The per-visitor count reads `conversations.meta->>visitor` (first reply of each
  conversation); an index on it would help at volume.
- Locked leads from a conversation with no number are not counted as "waiting".
- A lead that was locked and later unlocks gets no email (it appears on the
  dashboard); `qualification_data.was_locked` records it.
- **Tenants that were on an expired trial now get the form.** On 2026-12-30:
  prof-clinic (trial ended 2026-08-29) and demo-clinic (trial ended 2026-08-13).
  prof-clinic was moved (with the owner's yes, 2026-12-30) to status active, plan
  pro, period 2026-12-30 to 2027-01-30, counter 0; nothing else on it changed.
  An active plan whose period has lapsed counts from zero (renewal) and the
  database rolls the period on the next conversation, so it keeps its full chat
  every month with no further write (checked for dates through 2028).
  demo-clinic (expired trial) still gets the form.
- Smoke test of the merge (`e48f578`) passed, 8 sessions, no emails for smoke leads.
  Local pair: $0.1334 total (2 passive-English + 2 engaged runs), every bar met.

## 0.12 Email look restored (2026-12-29, merged `7391045`)

The designed look (WhatsApp and Open lead buttons, table, colours, order of
lines) is back, taken from `58302f0`. Kept: the text part, the subject
"New lead: <name> (<business>)", the Source wording, no tracking or
List-Unsubscribe headers, the keepAlive send, the `lead_email` status logic,
and the contacts line in Notifications. Smoke passed, 8 sessions, no email for
smoke leads.

Plain-text email look reached Gmail Inbox on 12-29; reverted to the designed look at the owner's request; if lead emails land in Promotions again, the buttons are the likely trigger.

(Section 0.11 below describes the plain look as current; the look is now the designed one.)

## 0.11 Inbox placement and photo requests in the visitor's language (2026-12-29, merged `967c736`)

Smoke test passed, 8 sessions, **$0.1464**, no email for smoke leads.
Local pair before merging: 3 passive conversations + 1 engaged, $0.1458
total, every bar met (`docs/passive-visitor-2026-12-29.md` holds the engaged
run; the passive three are in the console log only).

**Lead emails can land in Gmail Promotions; owner WhatsApp alerts are the stronger fix.**
(The prof-clinic email of 10:24 UTC was delivered but filed under Promotions.)
Changes toward Primary: the email is plain lines and two plain text links
(no buttons, colours, table, images, logo); a text part with the same content;
subject "New lead: <name> (<business>)"; Source line "Facebook (paid),
campaign: free-consultation"; no tracking, tags or List-Unsubscribe in the
send (the Resend call sets none; open/click tracking is off at domain level);
Profile > Notifications asks the owner to add leads@getnaroxe.com to contacts.
The send is now handed to the host with `keepAlive` (waitUntil) and the route
has `maxDuration = 60`. Not guaranteed: Gmail decides. The prof-clinic email
was not resent.

**Photo requests per language.** On saving the Business page, each new or
edited photo request (rows and default) is translated once by `gpt-6-luna`
into en/ar/ru/tr/es/zh/ja (the languages the fixed sentences exist in) and
stored beside the text (`ask_t`, with the exact source text, so an edited text
never shows a stale translation). Reply time uses the visitor's language, no
model call; a missing translation falls back to the owner's words and the turn
meta records `photoAskTranslation: "missing"`. Cost per save about $0.0004 for
5 texts, nothing per conversation (README). Files: `lib/photo-request-i18n.ts`,
`scripts/test-photo-request-i18n.ts`, `scripts/backfill-photo-translations.ts`.
Backfill: test-clinic written ($0.00045); test-realty has no photo requests;
**prof-clinic NOT written**: preview shown to the owner, waiting for a yes.
The visitor's language outside those 7 still gets the model's own wording.

## 0.10 Missed new-lead email, prof-clinic (2026-12-29, merged `7d211e8`)

Owner's manual chat (utm_source=facebook, paid, free-consultation) on prof-clinic:
lead captured (name, number, score 85), source stored correctly
(`qualification_data.source` and the first turn's meta), `owner_notified_at`
set 2 minutes after creation, no `degraded_turns` rows, no `notifications`
key (so on, address = account email), and no email in the inbox.

**Cause: not proven.** Vercel logs are not readable from here and Resend's
dashboard was not checked. What the data shows: the claim succeeded, so the
decision to send was yes; the lead's real stored data builds the email without
error (Source "Facebook ad · free-consultation · Dec"), so the ads-ready
Source line is not what broke it; a send that threw would have released the
claim (`owner_notified_at` would be empty), so either Resend accepted the mail
and it was lost on the way (spam, suppression, bounce: check Resend's Emails
list for that time), or the instance stopped between the claim and the send.
**A real hole was found and closed:** any throw after the claim but before the
send (building the email) went through the outer catch, which logged and left
the lead claimed with nothing sent, for good.

Fix: every exit after the claim now sends or releases it; the outcome is written
to the lead (`qualification_data.lead_email = {status: sending|sent|failed,
reason, at}`), so "why no email" is a database read; a claim still `sending`
after 2 minutes is retried once (compare-and-swap; leads without that status,
all older ones, are never re-sent); a failed read of the lead is logged; a Source
or Goal line that cannot be built costs that line, not the email. Test:
`scripts/test-lead-email-build.ts` (full source, referrer only, none, older
lead, odd stored values, failure after the claim, stale claim).

**The missed email for the prof-clinic lead** (`ce7167eb…`, session `d40341c9…`)
can be resent by clearing its `owner_notified_at` (a write to prof-clinic:
asked first, not done); the next turn on that conversation would then send it.

**Smoke test of this merge FAILED, unrelated to the change:** "turn 7: wrong
script (latin)" in the Chinese conversation. The reply to the number was
"…方便的话可以在这里发送photos of your teeth, or a recent dental X-ray if you
have one吗？": the lead step inserted the owner's English photo request into a
Chinese sentence. This is open item 3 in section 0.6 (translate the
`photo_requests` rows at save time), now seen by the smoke test. Cost
$0.1557. Not fixed (no push without asking).

## 0.9 Ads-ready round (2026-12-29, merged `1b6b569`)

Smoke test passed, 8 sessions, **$0.1463**, no new-lead email for smoke leads.
Local pair before merging: $0.0472 and $0.0242, every bar met
(`passive-visitor-2026-12-29-ads-*.md`). Checker over all receipts: unchanged
from the previous round.

0. **Test exit codes.** `scripts/test-exit-codes.ts` runs every `test-*.ts`
   twice from a copy: once with its failure counter starting at 1, once with
   every `check()` forced to fail, and requires a non-zero exit. Result: only
   `test-test-tenant-guard.ts` was silent (fixed the day before); the other 60
   exit correctly. Paid tests that skip without `LIVE=1` (the dialect judge)
   are checked by reading their exit line; `test-strip-markup.ts` counts
   failures its own way and is checked the same way. `check-conversation.ts`
   is a report, so it keeps exiting 0 by default; `--strict` makes it exit 1 on
   any real violation. **`test-capture-cap.ts` is flaky** (one red run in a full
   pass, three green re-runs; it writes to the database): on the open list
   (item 1a in section 0.6).
1. **Meta Pixel per tenant.** Business page, card "Advertising", field "Meta
   Pixel ID" (digits only, optional; `settings.meta_pixel_id`). Set: the chat
   page loads the pixel (`next/script`), sends PageView, and sends `Lead` once
   per conversation when a message first carries a number (7-15 digits),
   `eventID = lead-<sessionId>`; a resumed conversation that already gave a
   number does not fire again; the privacy line says so in the page's
   language. Empty: nothing loads. **Next step: server-side Conversions API**
   (reuse the same event id for deduplication); not built.
2. **Lead source.** The chat page reads the utm parameters, fbclid, gclid and
   the referrer host on the first load of a session (the widget passes the host
   page's referrer as `ref`), sends them as `source` with each message; the
   route validates them (`lib/lead-source.ts`), stores the first one in
   `lead_profile.qualification_data.source` and in the first turn's `meta`.
   Card and email show a line such as "Facebook ad · free-consultation · Dec",
   or "Direct". No migration.
3. **Website chat button.** `public/widget.js` + `GET /api/widget/config`
   (name, colour, language; public, CORS open). Shadow DOM, no cookies or
   storage, plain ASCII, one guard flag. Desktop: panel with the chat;
   phone (narrow window, or small touch screen): the full chat page in a new
   tab; host-page UTM parameters pass through. Snippet with copy button on the
   dashboard under the chat link. Tested in a real browser against a stub
   (`test-widget.ts`).

**Testing by hand.**
- Pixel: set a Pixel ID on test-clinic's Business page, open
  `/chat/test-clinic?utm_source=facebook&utm_campaign=x`, check in Meta's Pixel
  Helper (or DevTools Network, `facebook.com/tr`) for PageView, send a message
  with a phone number, see one `Lead` with the event id; clear the field and
  reload: no Meta request. Free scripted version (stubs `/api/chat` and Meta,
  writes nothing): `BASE_URL=... EXPECT_PIXEL=<id> npx tsx
  scripts/check-ads-browser.ts` (with the id temporarily saved on test-clinic).
- Source: open the chat link with the parameters above, give a name and number,
  open the lead in the dashboard: Source line; the email too. No parameters:
  "Direct".
- Widget: paste the snippet from the dashboard into any HTML page, open it on a
  desktop (panel) and a phone (full page), add `?utm_source=...` to the page and
  check the lead's source.

## 0.8 Batch fix round (2026-12-29, merged `f10f24b`)

Branch `claude/batch-fixes-2026-12-29`, merged to `master`. Vercel preview
passed. Smoke test passed, 8 sessions, **$0.1459**, no new-lead email sent for
smoke leads (`owner_notified_at` empty). Receipts:
`passive-visitor-2026-12-29-{before,after}-{passive,engaged}.md`,
`persona-suite-2026-12-29.md`. Free tests: all pass except
`test-test-tenant-guard.ts` ("check-chat-live.ts posts directly"). That one was
a real hole, fixed the same day: see "Guard fix" below.

1. **Timing re-asked, root cause.** "No" is in the acknowledgement list
   (correct everywhere else), so `collectedItems` and `nextLeadStep` did not
   count a bare "No" as an answer to the timing question; "Still in dont
   know", "ASAP" and "Didn't decide yet" were also not seen as answers. Second
   cause: `ASKS.timing` only knew a few phrasings, so "do you have dates or a
   month in mind?", "a rough month in mind" and "Is there a month you might be
   able to travel?" were not recognised as timing questions, and
   `withoutReaskedItems` could not remove them. Fix, in code: `isTimingAnswer`
   (no / don't know / not sure / not decided / flexible / ASAP / whenever, in
   the 7 languages; a plain yes/ok/thanks still is not an answer) used by both
   places, and a wider timing-question test (`TIMING_QUESTION*`) in
   `asksItem` and in the strip. Regression cases are the real conversations
   of Saleh, Hmido and Sam (`scripts/_regression-conversations.ts`,
   `scripts/test-timing-answers.ts`). Run on the master code, the three
   re-asks were not removed; they are now.
2. **Goal vs situation, root cause.** `visitorGoal()` kept the visitor's reply
   to "how is it affecting you?" as typed, so a phone number, a name or "ok"
   could be saved as `visitor_goal` ("+905521595286"), and the email printed
   `visitor_goal` under "Goal" (Saleh: "I can't eat or even smile").
   `lib/lead-goal.ts`: Goal = `main_concern` cut to the aim, Situation =
   `visitor_goal`; a number, e-mail address, the lead's name or an
   acknowledgement is never shown as either; "not stated" when missing. Used
   by the lead card (two lines, also on the lead page) and the email.
   `visitorGoal()` now rejects those answers at the source. The extraction
   prompt defines `main_concern` as the aim, in a few words. No new model call.
3. **Price question after the number is in:** `lib/quote-sent.ts`
   (`ensureQuoteSent`, after the price step): "We will send the quote to the
   number you gave." (7 languages) when the reply lacks it, then a next step
   (a light question, or the photo ask when the case is still to be seen).
4. **"A photo is fine."** is no longer asked for in the state line when the
   owner's photo words name photos, and `withoutPhotoFine` removes the
   sentence after an ask that names photos.
5. **Start a new chat:** small header action (shown once there are messages;
   7 languages) and `?new=1`, which clears the stored session; the parameter
   is removed from the address.
6. **Cost, honestly.** The reply's layout (static instructions first, per-turn
   state in a later message) was already in place for the answer-gap judge and
   the extraction. The one real difference was the extraction's
   `prompt_cache_key`, the session id: each new conversation wrote the static
   prefix again at 1.25x. It is now per tenant. Same two local cases
   (2 conversations), before on master / after on the branch:

   | call type | before | after |
   |---|---|---|
   | reply | $0.0378 | $0.0322 |
   | lead extraction | $0.0297 | $0.0286 |
   | signals + coverage | $0.0039 | $0.0038 |
   | **total** | **$0.0715** | **$0.0647** |

   Most of the reply difference is cache warmth (the before run started cold:
   6,387 vs 1,212 cache-write tokens), not a change to the reply. The
   extraction saving is about $0.001 for the two conversations (cache writes
   3,422 -> 2,424 tokens). About 70% of the extraction cost is output tokens
   ($5/M, about 114 tokens a turn of full JSON): that is the next lever, not
   changed. The judge is not exercised by these cases (capture is skipped).
7. **Prices (`lib/plans.ts`):** Starter $199, Growth $349, Pro $599 a month;
   annual $1,990, $3,490, $5,990 ("2 months free"); same limits; buttons still
   "Coming soon", no Paddle work.

**Guard fix (2026-12-29, scripts only, no smoke test).** The production health
check `scripts/check-chat-live.ts` posts to `/api/chat` itself, with the slug
from `SLUG`, around `say()`'s `is_test` check (added 2026-11-27; the guard test
started failing when it was written, and nobody saw it). `SLUG=prof-clinic`
would have sent a real turn to prof-clinic. It runs in CI without database
access, so it cannot use `say()`; it is now pinned to `test-clinic` and refuses
any other `SLUG` before building a request. The guard test allows it only
while pinned (reads the source and runs it with three other slugs).

**Checker, persona suite 12-29 vs 12-23-b:** R5 1 -> 1 (persona 08 gone,
persona 06 reply 8 new, same class), R13 auto 1 -> 0 (the hair reply is gone;
5 review items before, 5 after, all the justified "team will confirm the
price"), R6 0 -> 0 on the new run. The checker also flags one old receipt
(`persona-suite-2026-12-22-c.md`, persona 12 reply 8) that it could not see
before: timing re-asked after "maybe later", the same fault, now detected.
Pair: both bars met, $0.0414 and $0.0233.

---

## 0.7 New-lead email and WhatsApp button (2026-12-24, branch `claude/new-lead-email`, NOT merged)

No model call: adds $0 to the per-conversation cost.

- **What it does.** One email to the business owner the first time a lead's
  contact number is captured (`lib/new-lead-email.ts`, called at the end of
  `extractAndSaveLead`, which already runs after the reply through
  `keepAlive`: the chat is never slower and a mail failure is caught and
  logged, never thrown). The lead card has a green "WhatsApp" button next to
  the number (`whatsappLink` in `lib/phone-number.ts`: only a number with a
  country code that libphonenumber accepts; none otherwise).
- **Once per lead.** `lead_profile.owner_notified_at` is claimed with
  `update ... where owner_notified_at is null` *before* the send, so racing
  turns and a later number correction never send twice. A failed send gives
  the claim back, so the next turn retries.
- **Never for automated runs.** Every script's chat client (`scripts/_chat-client.ts`,
  `check-chat-live.ts`) sends `automated: true`; the route believes it only on a
  test tenant (`isAutomatedRun`), so a visitor of a real tenant cannot switch
  the owner's email off. Manual chats on test tenants do send.
- **Settings.** Profile page, "Notifications" card: switch (default on) and
  address (empty = the owner's account email, read when sending), stored in
  `tenants.settings.notifications` (no migration).
- **Config (Vercel, Production and Preview).** `RESEND_API_KEY` and
  `EMAIL_FROM` (the sender comes only from `EMAIL_FROM`). Optional `APP_URL`
  for the "Open lead" link (default: Vercel's production URL). If either
  required variable is missing nothing is sent and nothing is recorded, so
  the feature switches itself on once they exist.
- **SQL to run once in Supabase** (also `supabase/migrations/20261224000000_lead_owner_notified.sql`):
  `alter table public.lead_profile add column if not exists owner_notified_at timestamptz;`
  Without the column the claim fails and no email is sent (the chat is unaffected).
- **Launch list:** verify `getnaroxe.com` in Resend and set
  `EMAIL_FROM=Naroxe <leads@getnaroxe.com>`; until then
  `Naroxe <onboarding@resend.dev>` delivers only to the Resend account's own email.
- **2026-12-27:** "Open lead" opens the lead's own page `/dashboard/leads/[leadId]`
  (the card with details and photos open, and its link to the conversation), not
  the conversation. "Photo sent" reads "not yet" instead of "no", with one line
  under the details: "More details may arrive after this email; open the lead for
  the latest." The email is still immediate.
- **Tests:** `scripts/test-new-lead-email.ts` (53 checks: one email per lead, none
  for automated runs, switch off sends nothing, content, Resend call, card button).

---

## 0.6 Open list (batch fixes, not blocking)

Small conversation faults go on this list and are fixed in batches, not one
round per fault.

**Done in the batch round of 2026-12-29 (section 0.8):** former items 0
(timing answers), 6, 7 and 9, the goal/situation fault, the extraction cache
key, the new-chat action and the prices.

**MUST-DO, in the rounds named (2026-12-31):**

- **Paddle round, must-do:** the rule "an active plan with a lapsed period rolls
  into a fresh month" (`getSubscriptionState`, `decideAccess` in
  `lib/usage-access.ts`, and `record_conversation_start`) must apply only to
  owner demo tenants (prof-clinic). For paying tenants an active period must be
  confirmed by Paddle; a missed webhook must never mean free months (an active
  tenant whose period lapsed without a Paddle renewal gets the same treatment as
  past_due, then the form). Add a test for it.
- **Sign-up / onboarding round, must-do:** chats the logged-in owner starts with
  their own assistant (dashboard preview, or their own chat link while signed in)
  must not count toward the per-visitor 5-per-day cap, so an owner testing on day
  one never sees the contact form. They still count toward the plan and the daily
  free spending cap.
- **Launch, must-do:** review the $5 daily free-usage cap
  (`FREE_DAILY_SPEND_CAP_USD` in `lib/usage-access.ts`, the one place to change it)
  once several trials run at the same time, so real visitors of trial businesses
  do not get the contact form on a busy day.

0. **Native review of the fallback form text** (`GATE_TEXTS` in
   `lib/usage-access.ts`, 7 languages: form heading, labels, thanks, message-cap
   text, invalid-number text).
1a. **`test-capture-cap.ts` is flaky** (see 0.9): find which step and make it
   deterministic.
1. **R5:** a reply to "Can I talk to a real person?" gives contact details
   but no next step (persona 08, reply 1, `persona-suite-2026-12-23-b.md`).
   The first-reply help question did not appear; cause not found (offline the
   helpers keep it). Needs one diagnostic run with the stages logged.
2. **R13:** the model's own "have the team contact you" sentence next to our
   closing line (hair persona, reply 9): `withoutTeamMentions` should rewrite
   or drop it when the closing step is present.
4. **Spanish wording:** "Queremos que podamos orientarte" (fixed sentence).
5. **Native review of all fixed sentences before launch** (7 languages: lead
   steps, price step, WhatsApp, reach-us, hesitation door, photo frames, help
   questions).
6. **A reply to "Still I don't know" ended without a next step** (Sam,
   2026-12-27). The re-ask is gone (section 0.8); the missing next step may
   remain. Watch it.
7. **R5 in a new place:** persona 06 reply 8 (`persona-suite-2026-12-29.md`),
   a reply after "ok" to the photo ask ends on our WhatsApp line with no
   question. Same class as item 1.
8. **"Open lead" for a lead of another account** should show a clear message,
    not an empty page. Done for the new lead page (`/dashboard/leads/[leadId]`);
    the conversation page still says only "no longer available".
9. **Timing re-ask, Arabic (prof-clinic, 2026-12-29, Haitham):** the visitor
   answered the timing question with a bare "اسبوع" (a week) and the
   assistant asked again: "هل تقصد أنك تخطط للمجيء بعد أسبوع، وما التاريخ
   التقريبي؟". A bare duration word given as the reply to a timing question
   must count as a timing answer, in all supported languages. Add it to the
   timing regression tests when fixed.
10. **Inserted photo request phrasing, Arabic:** "...أو صورة أشعة سينية حديثة
    للأسنان إن كانت لديك هنا إن أمكن؟". The fixed "here if possible" tail is
    appended after a row that already ends in a condition ("إن كانت لديك"),
    which reads clumsily. Place "here" naturally and drop "if possible" when
    the row already has a condition, in all languages (`PHOTO_FRAMES` in
    `lib/lead-steps.ts`).

---

## 0.4 dropName before ";" and ":" (2026-12-22)

Merged to `master` (`9f4991e`). `dropName` now also removes a name before
`;`, `:`, `；`, `：` ("Sizi anlıyoruz Mehmet;"), the closed R8 gap of
section 0.3; 18 tests in all 7 languages (`scripts/test-conversation-fixes.ts`),
12 of them fail without the fix. Local pair $0.0476 + $0.0255, every bar
met, checker clean. Smoke test passed, 8 sessions, **$0.1571** (the one
before: $0.1560). New measured costs are in CLAUDE.md rule 3 and README
"Cost per conversation": pair about $0.07, smoke test about $0.157,
conversation about $0.022.

---

## 0.3 Cache layout in production (2026-12-22)

Merged to `master` (`e9065bb`). The reply request now sends the static
prompt as the instructions and the retrieved context plus the state block
as one `developer` message after the conversation (`lib/reply-openai.ts`).
Post-reply checks unchanged. Measured on the same cases: pair $0.200 ->
$0.066; 15 personas $1.2711 -> $0.3319; chat reply $0.0064 -> $0.0010;
cache reads 90% of input tokens (before 8%); smoke test **$0.1560**
against $0.5389 and $0.5417 before. Checker: no new violations (R8 1,
R13 4 justified). Receipts and tables: `docs/cache-layout-2026-12-22.md`.
- `dropName` missed a name before `;` (persona 10, Turkish): fixed in 0.4.
- A cold cache (first call after about an hour idle) writes the static
  prompt once, about $0.007.
- Roll back by reverting `e9065bb`'s `lib/reply-openai.ts` change.

---

## 0.2 Round of 2026-12-21 to 12-22: conversation spec, checker, persona suite, fixes

Merged to `master` (`ef63d45`; smoke test passed, 8 sessions, $0.5389).

- **Spec and checker.** `docs/conversation-spec.md` (22 rules, generated from
  `lib/conversation-rules.ts`) and the free checker
  `scripts/check-conversation.ts` (`--receipts <file> --verbose`, or live
  over 14 days). Decisions: R1 strict (first reply answers and asks one light
  question; a price question gets what is known and a light question, never
  the number); exception: a photo the visitor offers or sends may be answered
  in reply 1. R2: contact may come before timing; the only hard order is photo
  after contact. New R21 (WhatsApp instruction once per reply) and R22 (a
  refused number is never asked again).
- **Persona suite.** `scripts/_personas.ts`, `scripts/run-personas.ts`: 15
  scripted visitors (about $1.2-1.3, cap $1.50, about 25 minutes). Before the
  fixes 28 violations; after, 2 (an emoji after the name; a photo sentence
  after a deferral), both fixed afterwards and checked live on personas 02
  and 03: clean. Reports: `docs/persona-suite-report-2026-12-22.md`.
- **Code fixes (`lib/lead-steps.ts`, `lib/price-next-step.ts`,
  `lib/photo-order.ts`, `lib/conversation-state.ts`, route).** Titles with the
  name are dropped too (Bey, Mr, Dr, Sayin, ...); a refused number is
  detected in 7 languages, every contact ask is removed and the business
  WhatsApp number is given once (`ensureReachUs`); the price answer asks one
  light question; no photo mention after a decline or deferral
  (`withoutPhotoMentions`); the WhatsApp line is said once (`onceWhatsapp`);
  "maybe later" gets an open door (`ensureHesitationDoor`).
- **Lint.** The Vercel preview failed on two unused symbols in the checker.
  CLAUDE.md rule 9 now says: run `npm run build` (lint included) before
  pushing to any branch. Merge only after the Vercel preview succeeds.
- **Cache (`docs/cache-analysis-2026-12-21.md`, `docs/cache-experiment-2026-12-22.md`).**
  Until 2026-12-22 production read the cache in about 8% of replies, because the
  instructions text changes every turn and a shared start is not read on its
  own. Experiment on `claude/cache-layout-experiment` (static prompt as
  instructions, the rest as a later message): 11 of 12 calls hit, 84% of
  input tokens read, chat reply about $0.0015 against $0.0067 (-78%); the
  checker found nothing in 12 replies. In production since `e9065bb` (section 0.3).
- **Open:** R19 classification (`docs/r19-classification-2026-12-21.md`)
  waits for a separate round; the cache layout is done (0.3).

---

## 0.1 Changes of 2026-12-16 to 12-20

All merged to `master`, each with free offline tests and a local passive
and engaged run before the push (receipts in `docs/passive-visitor-2026-12-*.md`).

- **Photo marker is not a phone number.** `[Photo attached: …/<timestamp>-name]`
  was read as a number and the contact was never asked for (`withoutPhotoMarker`,
  `lib/phone-number.ts`).
- **Re-asks.** A timing or understand question for something the visitor
  already answered is dropped (`withoutReaskedItems`); a question already
  asked and replied to is dropped (`withoutRepeatedQuestion`). "Understand"
  now counts as collected once answered (prof-clinic "sam", 12-18). The
  reply still ends on a next step (`ensureLeadStep`, `ensureLeads`).
- **Number double-check** is the check alone, or one short thank-you then
  the check (`checkOnly`, `lib/lead-steps.ts`).
- **Greeting.** Language follows Accept-Language, then English, then
  `chat_language` (`lib/greeting-language.ts`). The description line is cut
  at the last whole sentence that fits 130 characters, never with "…"; if
  not even the first sentence fits there is no description line
  (`lib/chat-intro.ts`).
- **The team is named only for a hand-off or the closing step**
  (`lib/team-mentions.ts`, `lib/team-rewrite.ts`). A state-block line says
  "speak as we"; after the reply, team sentences are said as "we" in en,
  ar, ru, tr, es, zh, ja (verb conjugated, "so that the team can…", "help
  the team…", pronouns left behind). A sentence no rewrite fits is kept,
  never dropped: only pure filler goes. A hand-off is allowed when the free
  answer-gap gate (`shouldJudge`) fires, at most 2 replies per conversation.
  Replay over 34 receipts: 4.9 mentions a conversation -> 1.1.
  The fixed sentences in `lead-steps.ts` and `price-next-step.ts` say "we";
  the closing `next` sentences still name the team on purpose.
- **Repeated statements** (`lib/said-before.ts`). A sentence that closely
  matches one of an earlier reply (same words, or the same figures
  reworded) is dropped, in all seven languages. Never a question, an ask,
  a number, WhatsApp, the closing, a fixed sentence or the safe fallback;
  said again when the visitor asks about suitability, price or the same
  thing. The state block lists what was already said. Found on test-clinic,
  visitor "Nana", 12-18: the same caveat in four replies, the two-visit
  process twice. In the last local run the check dropped nothing: the
  state-block line already steered the model.
- **CLAUDE.md rule 1:** `prof-clinic` is the owner's demo tenant, set up
  like a real clinic; scripts still run only on test tenants.

- **Contact before photo; the photo as a photo; WhatsApp only after a
  deferral** (`lib/photo-order.ts`, 2026-12-20). Found on prof-clinic,
  visitor "Soma" (10:17), the same on test-clinic "Nana" (12-18) and in a
  local run (passive reply 6):
  - *Why the photo came first:* the reply after an answered ask (here the
    timing) is a pause with no lead step, so the model asks what it likes;
    `LEAD_ITEM_ORDER` only governs the steps we force. An X-ray named in a
    caveat ("we'd need to see your X-ray") also counted as the photo
    asked. Now, while the contact is open (the tenant collects one, none
    given, not asked twice) a reply may not ask for a photo or document:
    the ask and the sentence giving its reason go, the contact step takes
    its place. Not when the visitor sent or offered a photo.
  - *Why the WhatsApp line came early:* `photoDeferred` read any message
    after a reply that merely mentioned a photo as a deferral. The photo
    must now be the reply's last question; the line follows only after
    that question is answered with something other than a photo, once.
  - *Why "a recent dental X-ray":* the model's own free-turn ask. A
    document-only photo ask (no photo/picture word) is replaced with the
    tenant's fixed photo sentence ("If you can, a photo would help us…"),
    where the tenant needs photos (`requiredLeadItems`). `ASKS.photo` now
    also knows рентген, томограф, レントゲン.
  - Replay over 36 receipts: 7 conversations asked for a photo before
    the number, 0 after the fix. In the last local run the model followed
    the state-block line and the post-check did not fire.

**Open from these changes:**

- **Native review of the fixed sentences before launch.** Every fixed
  sentence in `LEAD_STEP_SENTENCES`, `PRICE_STEP_SENTENCES`, `LEAD_OFFERS`,
  `WHATSAPP_SENTENCES` and the greeting strings, in all seven languages,
  was written and reworded here, not reviewed by a native speaker.
- **Spanish "Queremos que podamos orientarte"** (from "Queremos que nuestro
  equipo pueda orientarte"): grammatical but awkward. The rewrite keeps the
  meaning; a better wording needs a rule of its own.
- Arabic and Russian plural team subjects ("the doctors will…") are not
  conjugated; they stay as written (allowed, never dropped).
- Repeated empathy lines ("we understand two trips are hard") are dropped
  by the repeated-statement check, by design.

---

## 1. What is live

Production is serving `c2600ce` plus docs/scripts-only commits on top.

| Commit | What |
|---|---|
| `8dc247f` | Doc: nothing in the app ingests an auth link |
| `3819734` | `.gitignore` for the Supabase CLI scratch directory |
| `eb6358e` | "No answer yet" list shows the top 3 by count, then "Show all N questions". Compact rows: count and "Read the conversation" kept, script labels gone, 28px buttons. **"View conversation"** on each lead card |
| `9296a21` | **Dismiss** on the starter suggestions (`settings.dismissed_starters`, no undo). **Smoke test skips capture** via `skipCapture`, honoured only on an `is_test` tenant (`shouldSkipCapture` in `lib/test-tenant.ts`) |
| `6a1e1cc` | Corrected the `LeadProfile.session_id` comment. The column has been NOT NULL since it was created |
| `f0e5f77` `73a5d06` | Grouping candidate, its labels (committed before the run), and the validation output |
| `82f4625` | **Grouping is decided by the model**, see §1.1 |
| `c2600ce` | Conversation page "Back" link follows `?from=leads` / `?from=questions`. Missing or unknown goes to leads |
| `79b5345` | `scripts/live-grouping-check.ts` |

### 1.1 Grouping, as built

The 0.75 embedding threshold no longer decides anything. It
under-merged exactly as its own measurement predicted: test-clinic has
three separate lines asking for the steps of the process.

Now the shortening call, which already ran once per captured question,
also picks the group (`shortenAndMatch` in `lib/question-short.ts`):

- **It is shown at most 10 existing groups** (`MATCH_CANDIDATES`). With
  10 or fewer, all are sent and nothing is ranked, which is exactly the
  validated condition. With more than 10, the 10 nearest are sent
  (`nearestGroups`).
- **The ranking embeds the customer's raw words**, not the short line.
  The short line is the output of the very call the candidates are for,
  so it can't be used to choose them. Raw Arabic against English titles
  ranks less well than English against English.
- **Every way it fails ends in a duplicate line, never a hidden
  question.** A group that isn't shown can't be chosen, an unreadable
  reply counts as "new", and a failed ranking embedding sends no
  candidates.
- **Cost:** the call goes from $0.00123 to **$0.0022**, flat however
  many groups a tenant has. That's +$0.00097 per captured question and
  +$0.0039 per conversation at the row cap. It's in README.md, along
  with the call type `question_candidate_embedding`.

**Existing rows are not regrouped.** test-clinic still shows three
"steps" lines and two price lines. New asks join one of them.

---

## 2. What is verified

| What | How | Result |
|---|---|---|
| Grouping, offline | `scripts/measure-question-match.ts`, 41 labelled cases × 3 runs, 10 groups. Labels committed before the run | **0 wrong merges, 0 splits**, all rewritten questions passed their checks. `docs/question-match-2026-10-30.txt`. $0.2647, against ~$0.20 quoted: the per-call cost was $0.0022, not the $0.0015 estimated |
| Grouping, live | `scripts/live-grouping-check.ts` against `c2600ce`. test-clinic had **11** groups, so the over-10 ranking ran | **Both PASS.** English "how does the treatment go, step by step?" and Arabic "ممكن تشرح لي مراحل العلاج خطوة بخطوة؟" each joined "What are the detailed steps of the treatment?". $0.063 total, $0.0022 per shorten-and-match call, as README says |
| Smoke test skips capture | test-clinic since 29 Oct: ~14 smoke sessions across three runs, **0 captured rows, 0 judge calls**. The only two judge calls were the live grouping check | Works in production. The `is_test` restriction is checked by `scripts/test-capture-skip.ts` |
| Smoke CI | GitHub check runs | `6a1e1cc` pass, **`82f4625` fail** (below), `c2600ce` pass |
| Code | `tsc`, `next build`, `test-unanswered-questions`, `test-capture-skip`, `test-test-tenant-guard`, `test-business-facts` | All pass |

**The `82f4625` smoke failure:** Arabic turn 5 answered the hesitation
in 41 words, which was 64% of its longest earlier reply (64 words),
against a 60% maximum. The hesitation reply was normal length; the
calibration run had it at 39 words. What was unusual was the
denominator: that run's earlier replies were short, where the
calibration run's longest was 116. Grouping can't have caused it,
because capture runs after the reply and the smoke test skips capture.
The next deployment passed. Logged as an open item, not fixed.

**Browser: verified by the user on 2 November 2026**, against the §5
checklist. All of these passed:

- the conversation view, with back links from both entry points
- the top-3 question list
- starter Dismiss, including after a reload and after a Business-page
  save

Not reported: §5 item 4 (no `?from=` falls back to leads) and item 6
(light/dark theme, phone width).

---

## 3. Open items

**Measure before changing:**

1. **Grouping recall with more than 10 groups.** How often the right
   group makes the top 10 when ranking a customer's raw words against
   English short lines, across the six failure classes. Embedding calls
   only (a fraction of a cent), but per the standing rule state it and
   wait for a yes. Not urgent: no real tenant has more than 10 groups.
   test-clinic has 11, nearly all from test traffic. Do it before any
   real tenant gets near 10.
2. **The smoke test's hesitation ratio** (`HESITATION_MAX_RATIO = 0.6`,
   `scripts/smoke-test.ts`) is sensitive to how long the earlier
   replies happened to be. One failure in three runs so far. Don't move
   the number by eye; if it recurs, measure across runs and consider a
   different denominator.
3. **`live-capture-check.ts`** (five-key gate plus the settings fix,
   ~50 calls, ~$0.19) and **`SPLIT=heldout`** on the ten Turkish-weighted
   answer-gap cases (132 calls, ~$0.25). Neither has a receipt in
   `docs/`, so treat both as not run. Capture working live (§2) is
   evidence for the five-key gate, not proof of it. Both messages in
   that check also ended in a question mark.

**Known, accepted:**

4. Starter dismissals have no undo. They are our generic suggestions,
   not something a customer asked.
5. The README's deferred-batching table still uses the old $0.00123
   rewrite cost. It says so above the table; the trend is unchanged.

**Carried from 15 October, still open:**

6. `detectScript` misses short CJK (`MIN_CHARS = 8` in
   `lib/visitor-language.ts`). It needs the six-class measurement
   before and after.
7. `judge_note` comes back in the visitor's language. Nothing renders
   it yet.
8. **Launch blocker:** CI holds a service-role key that can read every
   tenant's leads. Scope it to `is_test` tenants before the first
   paying clinic.
9. Title index for the judge once `RAG_RETRIEVAL_ENABLED` goes true.

---

## 4. Next step

**Real pricing, from the measured cost per conversation.** The figure and
its breakdown are in README.md under "Cost per conversation". Regenerate
it first with `scripts/report-cost-per-conversation.ts`, which makes no
model calls.

Separately, the smoke-test split into hard and style assertions is
proposed and waiting for a yes. It would close item 2.

---

## 5. Browser checklist

**Verified by the user on 2 November 2026; see §2 for what was
covered.** Kept as the checklist to repeat after any change to these
pages.

First, `/api/version` should show `c2600ce` or later.

1. **`/dashboard/settings` on test-clinic:**
   - At most 3 lines, then "Show all N questions". Expanding shows
     "Show fewer".
   - Each row reads "N customers asked · Read the conversation". No
     script labels, small buttons.
2. **Read the conversation** from that list: the back link says
   "Back to the knowledge base" and goes to settings.
3. **`/dashboard` (leads):** "View conversation" next to the date opens
   that lead's transcript. The back link says "Back to leads" and goes
   to `/dashboard`.
4. Open `/dashboard/conversations/<id>` with no `?from=`: the back link
   says "Back to leads".
5. **Starter Dismiss** needs a tenant with **no** captured questions;
   test-clinic has 48.
   - Dismiss one: it goes, and the other three stay.
   - Reload: still gone.
   - Save the Business page's brand settings and come back: still gone.
     This is the round trip the parser change protects.
6. Light and dark theme, and phone width.

---

## 6. Decisions from 15 October that still hold

### 6.1 Sonnet for the judge, not Haiku

Haiku reached 100% recall on the tune split and produced **three false
gaps** — each one telling an owner to rewrite something they had already
written. It would not accept that a customer's everyday word for a part
("screws that go in the jaw") is the business's technical name for it
("Implant Swiss"), even while naming the brand in its own note. A prompt
rule took it from 5 to 3, not to 0.

Sonnet: **zero false gaps, all four languages, both splits.**

Held-out numbers, run once at the end (`docs/answer-gap-heldout.txt`):

- precision **100%** in en/ar/ru/tr
- recall **75%** overall, **60%** Turkish
- partials **4 of 8** — the known weak spot, shipped knowingly

Precision over recall is the standing trade: a missed gap costs a
dashboard row nobody sees; a false gap costs the owner's trust, which is
what killed the previous design.

Ten more cases were added to `scripts/answer-gap-cases.ts` after that
run, weighted to Turkish, labelled before running and **not yet
measured**. Credit is back, so nothing blocks it except the standing
rule. Run `SPLIT=heldout` once after stating its cost (132 calls,
~$0.25) and getting a yes.

### 6.2 The five-key gate

`CONTAINS_QUESTION` was free and caught **nothing**: 0 of 57 visitor
messages on prof-clinic contain a question mark, in any script. People
type fragments — `give me the price`, `dental implants`, `اعطيني السعر`.

A keyword list was not an option: the lists this project's classifier
replaced scored **zero recall** on every signal in five of six scripts.

So the gate became one more key on the Haiku classifier that already
runs every turn (~$0.00005/turn). Validated at 570 calls, 3 runs, 120
cases, paired against the four-key prompt in the same run
(`docs/classifier-five-key-2026-10-11.log`):

| | Precision | Recall |
|---|---|---|
| `asking_for_information` alone | **100%** | 42% |
| `… \|\| direct_request` | **100%** | **97.7%** |

**Zero false positives in 360 calls**, all six classes. The 42% is one
systematic behaviour — the model partitions the keys, so a request to be
shown photos sets `direct_request` and leaves this one false, in every
class and every run. `direct_request` scored 100/100 in the same run and
there is no labelled case where it is true and the new key false, so the
OR adds no false-positive surface.

**Adding a key did not cost the other four**: `accepts_offer` +3/+3,
`direct_request` precision +8, the other two unchanged, nothing worse in
any class. Do not read that as "key changes are safe" — read it as "key
changes move the other keys, in either direction, so measure them". Two
previous experiments lost 45 and 38 points by *removing* keys.

Capture now **fails closed** on the classifier: a timeout returns
NO_SIGNALS and nothing is captured. A degraded classifier means a
quietly empty dashboard as well as a quietly blunted assistant.

### 6.3 `businessFactLines()` as the single source

**A real false gap, found by reading two call sites side by side.**

The reply's system prompt carries the business's location, opening
hours, languages, service area, currency and customer-facing contact
details from `tenants.settings`. The judge was handed `knowledge_base`
rows and nothing else.

So a business that filled in "Opening hours" would be told on its own
dashboard that customers asked about opening hours and it has no answer
— for a question the assistant had just answered correctly from that
field. test-clinic has `opening_hours: "24/7"` and
`service_area: "Istanbul"`, and the live check I had written asked
`what are your opening hours?` and asserted it *should* be captured. It
would have reported a false gap as a pass.

Fixed structurally: `businessFactLines()` is the one source,
`buildIdentityBlock` composes from it, `businessFactsForJudge()` wraps
the same lines as one titled entry. **Anything added to that function
reaches both; anything added to the identity block instead reaches only
the reply** — which is what `scripts/test-business-facts.ts` checks,
field by field, with sentinel values. Verified it fails when the bug is
reintroduced (six fields reported by name).

`contact.owner_phone` reaches neither, deliberately: the judge is a
second route to the same exposure, because its material becomes
`question_short`, which is stored and rendered.

### 6.4 Grouping threshold 0.75, and why it under-merges

**Superseded 30 October** (§1.1): the model now decides grouping, and
the threshold only explains why similarity ranks rather than decides.
Kept for the measurement.

Measured, not picked (`scripts/measure-question-grouping.ts`). The
distributions **overlap** — there is no separating threshold:

```
same-meaning pairs       min 0.501  median 0.732  max 0.941
different-meaning pairs  min 0.151  median 0.460  max 0.685
```

`how much does it cost?` vs `what are your prices?` scores **0.529** —
lower than `is the hotel included?` vs `how many nights?` at 0.685,
which are different questions.

So the bar is set by which error is worse. A wrong **merge** hides a
question forever; a wrong **split** shows one twice and is cleared by
answering it once. 0.75 sits 0.065 above the worst different-meaning
pair: zero wrong merges, 9 of 14 same pairs split.

**This was visible on test-clinic**: "What are the steps of the
entire process?" and "What are the detailed steps of the treatment?" are
two lines that arguably should be one. The measurement predicted it.

The fix for under-merging was not a lower number, and it turned out not
to need an extra call either. Grouping now uses the shortening call that
already ran for every captured question (§1.1). It costs more input
tokens per call, but no additional call per question.

### 6.5 Deferred batching: a ready lever, not built

Recorded in README.md under "Ready lever". **Trigger: build it when any
tenant exceeds ~5 conversations/day.**

It saves nothing at one conversation a day (one cold cache write is
unavoidable) and costs the day-one experience, which is the moment an
owner decides whether the product works. Full cost table and the five
things it breaks — day one, silent cron, cap placement, `asked_at`,
per-tenant daily cap — are in the README.

Vercel, from the docs: Hobby allows 100 cron jobs, minimum once per day,
±59 min precision; Pro allows once per minute. Function duration is 300s
hard max on Hobby, which caps one invocation at roughly 50
conversations/day for a tenant.

### 6.6 Cost per conversation

The production smoke run of 2026-11-27 measured $0.0276 per 7-turn
conversation (174 usage rows, all OpenAI), in line with the figure
below.

**2.84¢** on test-clinic since the switch to OpenAI (2026-11-20), at
6.28 visitor turns: reply $0.02183, lead extraction $0.00595,
classifier $0.00041, coverage $0.00009. Capture adds at most +36% (cold
cache, both caps hit). Measured from the post-deploy smoke run;
README.md "Cost per conversation" is the source.

Before the switch (Sonnet and Haiku): **7.35¢** on test-clinic, from `usage_events`. Reply and classifier:
4,998 recorded calls across 405 conversations. Lead extraction: 43
calls measured after it moved to every turn with caching on
2026-11-04. Regenerate with `scripts/report-cost-per-conversation.ts`
(**no model calls**).

| Call | Per conv | Subtotal |
|---|---|---|
| reply (Sonnet) | 6.28 | $0.03879 |
| lead extraction (Sonnet, every turn, cached) | 6.28 | $0.03121 |
| classifier (Haiku, six keys since 2026-11-12) | 6.28 | $0.00352 |
| **total** | | **$0.07352** |

Extraction was 4.38 calls at $0.00784 ($0.03435) before it ran on every
turn. Caching brought a call to $0.00497. The README has the
measurement and its limits.

Capture adds **+8%** in the common case and **+55%** in the worst case
(judge cap and row cap both hit, cold cache). Both figures include the
grouping cost. **README.md "Cost per conversation" is the source** for
these numbers and their scenario table; update it there first and copy
here only if needed.

Four model calls were **unmetered for months** — the classifier,
coverage, and both halves of capture — which made every cost figure this
project had quoted a floor reported as a total. All now call
`recordUsage`. **Every model call must.**

---

## 7. Standing rules

1. **test-clinic only.** No script holds a conversation with a real
   tenant; `scripts/_chat-client.ts` enforces it before the first
   message and `scripts/test-test-tenant-guard.ts` sweeps for bypasses.
   prof-clinic is read-only, and only for diagnosis.
2. **No script that calls Anthropic or OpenAI runs without first stating
   the number of calls and the estimated cost, and waiting for a yes.**
   Credit running out takes production chat with it: it happened
   12–15 October 2026, three days of degraded replies on a real clinic.
3. **Commit before any `git checkout`/`reset`.** Uncommitted work in two
   lib files was destroyed that way earlier in this project.
4. **A feature that adds a model call states what it adds to the cost
   number in README.md before it is approved.**
5. Code over prompt wording. Measure, don't reason. Never claim a
   limitation we do not have.

---

## 8. Where the receipts are

`docs/` holds every measurement, before and after. If a number appears
in a code comment, the run behind it is in there under a matching name.
If you change a threshold, add the run that justifies it.

This session: `question-match-2026-10-30.txt`.
