# CLAUDE.md

Standing instructions for any Claude session working in this repository,
local or cloud. README.md is the durable reference; docs/HANDOFF.md is
what is live and what is open. Read both before changing behaviour.

## The product

Naroxe: a multi-tenant AI sales assistant. It holds a business's
first-stage sales chat, collects lead details and hands qualified leads
to the sales team. The first customers are clinics, but **it is for all
businesses**: nothing industry-specific in code, prompts or data.

## Rules (no exceptions)

1. **Test tenants only.** Scripts talk only to `test-clinic` or
   `test-realty` (is_test). `prof-clinic` is the owner's own demo tenant,
   set up exactly like a real clinic; no real business uses it. Scripts
   still never run on it, and nothing writes to it unless the owner asks:
   reading it (diagnosis, counts) is fine.
2. **No paid model call without an explicit yes.** Before any script or
   check that calls OpenAI, state the number of calls and the estimated
   cost and wait for the owner to approve. Running out of credit takes
   production chat down.
3. **Any change to lead-step / conversation-flow logic** gets a local run
   of both the passive and engaged cases (`scripts/measure-passive-visitor.ts`,
   $0.066-0.073 measured, 2 conversations, 2 runs on 2026-12-22 after the
   cache layout; $0.18-0.21 before it) before pushing, even for small
   fixes. Production pushes that change app/, lib/, components/, public/ or
   supabase/ trigger the CI smoke test: 8 conversations, $0.156-0.157
   measured (2 runs, 2026-12-22; $0.42-0.54 in the 4 runs of 12-15 to
   12-17, before the cache layout). Anything else is skipped by the
   workflow for free, docs-only pushes included. A cold cache (the first
   call after about an hour idle) adds about $0.007 once.
4. **Code over prompt wording.** Behaviour is enforced by the per-turn
   state block and post-reply checks, not by rewording prompts. Measure,
   don't reason; put the receipt in `docs/` under a matching name.
5. **OpenAI is the only provider.** No Anthropic or other provider, no
   cross-provider fallback. Every model call records its usage/cost.
6. **A feature that adds a model call** states what it adds to the
   per-conversation cost in README.md before it is approved.
7. **Commit before any `git checkout` / `reset` / other destructive git
   command.**
8. **Secrets:** never print key values, never commit them, never edit
   `.env.local`. In cloud sessions keys come from the environment's
   network secrets.
9. **Fix small errors without changing what works.** Keep diffs narrow.
   Before pushing to any branch, run `npm run build` (lint included) and fix
   every error; `tsc` alone is not enough.
10. Code, comments, data and docs are in English. The assistant replies to
    visitors in their own language.

## Cloud sessions (phone)

- Production deploys from `master`. A cloud session works on its own
  `claude/...` branch; merging to `master` is a separate step the owner
  approves.
- Keys are injected by the agent proxy (network secrets on
  `api.openai.com` and the Supabase host). The env values of
  `OPENAI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are placeholders; the
  proxy replaces the Authorization header. Never try to read the real keys.
- Node needs `NODE_USE_ENV_PROXY=1` and
  `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`, or fetch fails.
- The tenants table is `tenants` (test flag in `settings.is_test`); leads
  are in `lead_profile`.

## Working with the owner

Always write in English: replies, reports, commit messages, everything.
The owner (Islam) may write in Arabic; still answer in English. Explain
plainly and step by step. Before running anything that costs money or changes
production, say what it does and why, then wait for a yes. Keep reports
short: what changed, what was measured, what it cost, what is next.
