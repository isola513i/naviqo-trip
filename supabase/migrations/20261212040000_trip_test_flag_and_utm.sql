-- Naviqo only. Additive: test flag (set by the server) and marketing source on requests and page views.
alter table public.trip_plan_requests
  add column if not exists is_test boolean not null default false,
  add column if not exists utm_source text, add column if not exists utm_medium text,
  add column if not exists utm_campaign text, add column if not exists utm_content text,
  add column if not exists referrer text;
alter table public.trip_premium_requests
  add column if not exists is_test boolean not null default false,
  add column if not exists utm_source text, add column if not exists utm_medium text,
  add column if not exists utm_campaign text, add column if not exists utm_content text,
  add column if not exists referrer text;
alter table public.trip_page_views
  add column if not exists utm_medium text, add column if not exists utm_campaign text,
  add column if not exists utm_content text;

-- The browser can never set is_test; the server decides it from the email and name, and trims the source fields.
create or replace function public.trip_mark_test() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.is_test := coalesce(
    lower(split_part(new.email, '@', 2)) ~ '^(example\.(com|org|net)|.*\.(test|invalid|example|localhost))$'
    or new.name ~* '(^|[^a-z])test([^a-z]|$)' or new.name like '%ทดสอบ%', false);
  new.utm_source := nullif(left(btrim(new.utm_source), 100), '');
  new.utm_medium := nullif(left(btrim(new.utm_medium), 100), '');
  new.utm_campaign := nullif(left(btrim(new.utm_campaign), 100), '');
  new.utm_content := nullif(left(btrim(new.utm_content), 100), '');
  new.referrer := nullif(left(btrim(new.referrer), 300), '');
  return new;
end $$;
revoke all on function public.trip_mark_test() from public, anon, authenticated;
drop trigger if exists trip_plan_requests_mark_test on public.trip_plan_requests;
create trigger trip_plan_requests_mark_test before insert on public.trip_plan_requests
  for each row execute function public.trip_mark_test();
drop trigger if exists trip_premium_requests_mark_test on public.trip_premium_requests;
create trigger trip_premium_requests_mark_test before insert on public.trip_premium_requests
  for each row execute function public.trip_mark_test();

-- Page views: the browser may only add rows, with short values.
revoke all on public.trip_page_views from anon, authenticated;
grant insert on public.trip_page_views to anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trip_page_views_utm_len') then
    alter table public.trip_page_views add constraint trip_page_views_utm_len check (
      coalesce(length(utm_source),0) <= 100 and coalesce(length(utm_medium),0) <= 100
      and coalesce(length(utm_campaign),0) <= 100 and coalesce(length(utm_content),0) <= 100) not valid;
  end if;
end $$;

-- Mark the rows already known to be tests (no rows are deleted).
update public.trip_plan_requests set is_test = true where name like '%ทดสอบ%' or email ilike '%@example.com';
update public.trip_premium_requests set is_test = true
  where email ilike '%@example.com' or name ilike 'stripe test%' or name ilike 'claude test%';

create index if not exists trip_plan_requests_created_test on public.trip_plan_requests (created_at desc) where not is_test;
