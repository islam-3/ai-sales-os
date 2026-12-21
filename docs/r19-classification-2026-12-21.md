# R19 hits classified, 2026-12-21 (nothing changed in code)

The 23 hits of `check-conversation.ts --static`. Three groups.

## A. Legitimate: detection or suggestion lists across many industries (9)

| Where | What | Why it is fine |
|---|---|---|
| `lib/chat-intro.ts:140` | chip match `doctor\|dentist\|surgeon\|staff\|team\|our people` | Detection of which FAQ chip a question belongs to, in a list of many roles. |
| `lib/team-mentions.ts:34` | team words (`doctors?`, `dentists?`, `agents?`, `consultants?`…) | Detection list for the rule "we, not the team"; covers many industries. |
| `lib/team-rewrite.ts:26` | `EN_WHO` team words | Same list, for the rewrite. |
| `lib/tenant-settings.ts:386-389` | `INDUSTRY_SUGGESTIONS` (Dental, Medical, Cosmetic surgery, Veterinary) | Suggestions in a signup list next to Law firm, Real estate agency…; the owner can type any industry. |
| `app/signup/page.tsx:168` | placeholder "Dental clinic, law firm, salon" | Example text, mixed industries. |
| `app/terms/page.tsx:72` | "medical, dental, legal, financial…" | Legal disclaimer, intentionally broad. |

## B. Examples inside prompts sent for every tenant (10): replace with neutral wording, low risk

The text is an illustration, not logic, but every tenant's model sees it and it can pull a realty or law visitor toward teeth.

| Where | What |
|---|---|
| `lib/business-prompt.ts:52` | "lived ten years without teeth" (the behaviour prompt) |
| `lib/question-short.ts:50,56` | examples "implants", "denta…" in the question-shortening prompt |
| `lib/visitor-signals.ts:162,163,183,204,205` | examples "dental implants", "I lost my teeth" in the signal classifier prompt |
| `lib/coverage-answered.ts:55` | "photo, X-ray or scan" in the photos judge |
| `lib/team-mentions.ts:78` | the state-block line quoting "we'd need to see your X-ray" |

## C. Real hardcoding that should move to tenant settings (4)

| Where | What | Needed |
|---|---|---|
| `lib/conversation-state.ts:428` | the "photos" dimension trigger: `x-ray\|scan\|ct\|panoramic\|bone density\|gum\|…` | The trigger should come from the tenant's own knowledge or a setting, not dental words. |
| `lib/conversation-state.ts:435` | need text "a photo or X-ray of their own case" | Tenant-configurable wording (or "photos or documents"). |
| `lib/coverage-relevance.ts:73` | "photographs of the affected area, an X-ray or a scan… tissue, the bone" | Neutral or tenant text. |
| `lib/reply-accuracy.ts:43` | `COUNT_UNITS`: `teeth\|tooth\|implant\|crown\|patient…` | Count units for the number-accuracy check; realty has bedrooms, sqm. Make generic or from settings. |

Suggested order: C first (behaviour), then B (prompt examples, needs the passive and engaged runs since prompts change).
