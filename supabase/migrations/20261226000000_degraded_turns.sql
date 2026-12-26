-- Every chat turn that was answered with the safe fallback, and why, so a
-- fallback can be diagnosed from the database without the Vercel logs.
-- Written by app/api/chat/route.ts after the reply has gone out; a failure
-- to write here never touches the chat. Service role only (RLS on, no policy).
create table if not exists public.degraded_turns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- 'model' (an OpenAI or pipeline error) or 'database' (the tenant lookup failed).
  source text not null,
  -- The classifier's kind: no_credit, auth, rate_limited, overloaded, timeout,
  -- bad_request, unreachable, unknown (or 'database').
  kind text not null,
  status integer,
  retryable boolean,
  -- Not a foreign key: the row must be writable even when a tenant cannot be resolved.
  tenant_id uuid,
  slug text,
  session_id text,
  -- The error's own message, cut to 300 characters. Never the visitor's text.
  detail text
);

create index if not exists degraded_turns_created_at_idx on public.degraded_turns (created_at desc);

alter table public.degraded_turns enable row level security;
