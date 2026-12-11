-- Free wizard: optional arrival/departure times and must-visit places, used by the trip-plan prompt.
alter table public.trip_plan_requests
  add column if not exists arrive_time time,
  add column if not exists depart_time time,
  add column if not exists must_visit text check (char_length(must_visit) <= 300);
comment on column public.trip_plan_requests.arrive_time is 'Optional: when the traveller reaches the destination on day 1';
comment on column public.trip_plan_requests.depart_time is 'Optional: when the traveller leaves on the last day';
comment on column public.trip_plan_requests.must_visit is 'Optional: places the plan must include';

-- Several travel styles joined with ", " can pass 60 characters (all six = 104), which made the insert fail.
alter table public.trip_plan_requests drop constraint trip_plan_requests_style_check;
alter table public.trip_plan_requests add constraint trip_plan_requests_style_check check (char_length(style) <= 300);
