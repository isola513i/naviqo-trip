-- Plus/Pro are not on sale yet: the premium page collects an email per tier
-- instead of a full pre-order. Anyone can join; nobody can read it but the
-- service role (the trip-dashboard function).
create table public.trip_premium_waitlist (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  tier text not null check (tier in ('plus', 'pro')),
  lang text not null default 'th' check (lang in ('th', 'en'))
);
comment on table public.trip_premium_waitlist is 'Naviqo: emails waiting for Plus/Pro to open';

-- One row per email and tier; a repeat sign-up returns 409, which the page treats as success.
create unique index trip_premium_waitlist_email_tier on public.trip_premium_waitlist (lower(email), tier);

alter table public.trip_premium_waitlist enable row level security;
grant insert on public.trip_premium_waitlist to anon;
create policy "anyone can join the premium waitlist" on public.trip_premium_waitlist
  for insert to anon with check (true);

create function public.trip_premium_waitlist_throttle() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from public.trip_premium_waitlist where created_at > now() - interval '1 hour';
  if n >= 200 then raise exception 'rate limit' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.trip_premium_waitlist_throttle() from public, anon, authenticated;

create trigger trip_premium_waitlist_throttle before insert on public.trip_premium_waitlist
  for each row execute function public.trip_premium_waitlist_throttle();
