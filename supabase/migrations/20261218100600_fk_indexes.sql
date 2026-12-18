-- Al Manhal Interactive — 07: covering indexes for foreign keys (Supabase performance advisor). Safe to re-run.
create index if not exists campaigns_created_by_idx on public.campaigns (created_by);
create index if not exists rewards_station_idx on public.rewards (station_id);
create index if not exists staff_invites_invited_by_idx on public.staff_invites (invited_by);
create index if not exists students_grade_idx on public.students (grade_code);
