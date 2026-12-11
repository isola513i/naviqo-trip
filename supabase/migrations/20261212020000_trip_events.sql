-- Funnel events from the site (nqTrack). Home and premium page visits stay in
-- trip_page_views; this table records what visitors do after they arrive.
-- Anyone can insert; only the service role (trip-dashboard) can read.
create table public.trip_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null check (event in (
    'sample_trip_view', 'free_cta_clicked', 'trip_form_started', 'trip_step_completed',
    'trip_submitted', 'premium_waitlist_joined')),
  visitor text check (char_length(visitor) <= 40),
  path text check (char_length(path) <= 200),
  lang text check (lang in ('th', 'en')),
  step smallint check (step between 1 and 4),
  tier text check (tier in ('free', 'plus', 'pro'))
);
comment on table public.trip_events is 'Naviqo: funnel events sent by the site (nqTrack)';
create index trip_events_created_at on public.trip_events (created_at);

alter table public.trip_events enable row level security;
grant insert on public.trip_events to anon;
create policy "anyone can log a funnel event" on public.trip_events
  for insert to anon with check (true);

-- Same idea as the page-view throttle: drop (not reject) floods, so the page never sees an error.
create function public.trip_events_throttle() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.visitor is not null then
    select count(*) into n from public.trip_events where created_at > now() - interval '1 minute' and visitor = new.visitor;
    if n >= 60 then return null; end if;
  end if;
  select count(*) into n from public.trip_events where created_at > now() - interval '1 minute';
  if n >= 1200 then return null; end if;
  return new;
end $$;
revoke execute on function public.trip_events_throttle() from public, anon, authenticated;

create trigger trip_events_throttle before insert on public.trip_events
  for each row execute function public.trip_events_throttle();
