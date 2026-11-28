-- Puzzles: one number per Stockholm day, same pattern as the other Ellenial apps.
-- Applied 28 Nov 2026 to the shared Ellenial Supabase project; ops.dashboard() now lists 'puzzles' too.
create schema if not exists ellenial_puzzles;
create table if not exists ellenial_puzzles.daily_visits (
  day date primary key,
  visits integer not null default 0 check (visits between 0 and 50000)
);
alter table ellenial_puzzles.daily_visits enable row level security;
revoke all on schema ellenial_puzzles from public, anon, authenticated;
revoke all on ellenial_puzzles.daily_visits from public, anon, authenticated;

create or replace function public.puzzles_count_visit()
returns void
language sql
security definer
set search_path to ''
as $$
  insert into ellenial_puzzles.daily_visits as d (day, visits)
  values ((now() at time zone 'Europe/Stockholm')::date, 1)
  on conflict (day) do update
    set visits = least(d.visits + 1, 50000);
$$;
revoke all on function public.puzzles_count_visit() from public, authenticated;
grant execute on function public.puzzles_count_visit() to anon;
