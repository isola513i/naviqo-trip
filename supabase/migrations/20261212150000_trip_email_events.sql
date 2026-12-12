-- Naviqo: clicks on links in the free-plan email (Pro, another trip, one-click feedback, social).
create table if not exists public.trip_email_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  request_id uuid not null references public.trip_plan_requests(id) on delete cascade,
  action text not null check (action in ('pro','another','fb_great','fb_ok','fb_bad','follow_fb','follow_ig','follow_tt')),
  is_test boolean not null default false
);
comment on table public.trip_email_events is 'Naviqo: clicks on links in the free-plan email, logged by trip-plan (service role only).';
create index if not exists trip_email_events_request_idx on public.trip_email_events (request_id);
create index if not exists trip_email_events_created_idx on public.trip_email_events (created_at);
alter table public.trip_email_events enable row level security;
revoke all on public.trip_email_events from anon, authenticated;
