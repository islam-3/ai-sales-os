-- One new-lead email per lead: set when the owner has been emailed, claimed
-- atomically (update ... where owner_notified_at is null) before sending.
alter table public.lead_profile
  add column if not exists owner_notified_at timestamptz;

comment on column public.lead_profile.owner_notified_at is
  'When the business owner was emailed about this lead. Null: not yet. Set once; never cleared except to retry after a failed send.';
