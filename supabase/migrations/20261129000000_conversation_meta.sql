-- What decided each reply, stored on its own row.
--
-- On 2026-11-29 a passive visitor on prof-clinic was never asked for a
-- name or a number, and the diagnosis had to be reconstructed: the
-- classifier's answers and the state block of each turn were stored
-- nowhere. The chat route now writes, on each assistant row, the
-- classifier's signals, how long it took, the lead step it decided and
-- whether the reply asked it, the price step, and the reply model.
--
-- Nullable and additive: rows written before this stay as they are, and
-- the route writes meta in a separate best-effort update, so a turn is
-- saved even when this column does not exist yet.

alter table public.conversations
  add column if not exists meta jsonb;

comment on column public.conversations.meta is
  'Per-turn decision record for assistant rows (signals, classifierMs, leadStep, leadStepOutcome, priceStep, replyModel). Written by app/api/chat/route.ts. Null on visitor rows and on rows before 2026-11-29.';
