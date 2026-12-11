-- Funnel counts for the dashboard, computed in the database so the API's row cap
-- can't cut off events. Unique visitors per step over the last 90 days, counted
-- from the first tracked event so older page views don't dilute the funnel.
-- Only the service role (trip-dashboard) may call it.
create function public.trip_funnel() returns jsonb
language sql stable security definer set search_path = public as $$
  with e as (select event, visitor, step, tier from trip_events where created_at > now() - interval '90 days' and visitor is not null),
  s as (select min(created_at) t from trip_events where created_at > now() - interval '90 days'),
  v as (select pv.visitor, pv.path from trip_page_views pv, s where s.t is not null and pv.created_at >= s.t and pv.visitor is not null)
  select jsonb_build_object(
    'since', (select t from s),
    'home', (select count(distinct visitor) from v where path in ('/', '/index', '/index.html')),
    'premium', (select count(distinct visitor) from v where path in ('/premium', '/premium.html')),
    'sample', (select count(distinct visitor) from e where event = 'sample_trip_view'),
    'sampleTiers', jsonb_build_object(
      'free', (select count(distinct visitor) from e where event = 'sample_trip_view' and tier = 'free'),
      'plus', (select count(distinct visitor) from e where event = 'sample_trip_view' and tier = 'plus'),
      'pro', (select count(distinct visitor) from e where event = 'sample_trip_view' and tier = 'pro')),
    'cta', (select count(distinct visitor) from e where event = 'free_cta_clicked'),
    'started', (select count(distinct visitor) from e where event = 'trip_form_started'),
    'step1', (select count(distinct visitor) from e where event = 'trip_step_completed' and step = 1),
    'step2', (select count(distinct visitor) from e where event = 'trip_step_completed' and step = 2),
    'step3', (select count(distinct visitor) from e where event = 'trip_step_completed' and step = 3),
    'submitted', (select count(distinct visitor) from e where event = 'trip_submitted'),
    'waitlist', (select count(distinct visitor) from e where event = 'premium_waitlist_joined'))
$$;
revoke execute on function public.trip_funnel() from public, anon, authenticated;
grant execute on function public.trip_funnel() to service_role;
