-- =====================================================================
-- Al Manhal Interactive — 05: Row Level Security and privileges
-- Model:
--   * anon (visitors/students): NO table privileges at all. They can only
--     EXECUTE the public API functions listed below.
--   * authenticated: SELECT only, and RLS limits every row to active
--     staff (admin_profiles). No INSERT/UPDATE/DELETE on any table —
--     all writes go through the checked server functions.
--   * Results and points can therefore never be edited from a browser.
-- Safe to re-run.
-- =====================================================================

-- 1) RLS on every table --------------------------------------------------
alter table public.grade_levels    enable row level security;
alter table public.campaigns       enable row level security;
alter table public.students        enable row level security;
alter table public.stations        enable row level security;
alter table public.challenges      enable row level security;
alter table public.rewards         enable row level security;
alter table public.attempts        enable row level security;
alter table public.answers         enable row level security;
alter table public.attempt_rewards enable row level security;
alter table public.admin_profiles  enable row level security;
alter table public.staff_invites   enable row level security;
alter table public.audit_log       enable row level security;
alter table private.rate_limits    enable row level security;

-- 2) Table privileges: remove Supabase's broad defaults, then grant the minimum
revoke all on table
  public.grade_levels, public.campaigns, public.students, public.stations, public.challenges, public.rewards,
  public.attempts, public.answers, public.attempt_rewards, public.admin_profiles, public.staff_invites, public.audit_log
from anon, authenticated;
revoke all on table private.rate_limits from public, anon, authenticated;
revoke all on sequence public.audit_log_id_seq from anon, authenticated;

grant select on table public.grade_levels to anon, authenticated;
grant select on table
  public.campaigns, public.students, public.stations, public.challenges, public.rewards,
  public.attempts, public.answers, public.attempt_rewards, public.admin_profiles, public.staff_invites, public.audit_log
to authenticated;

-- 3) Policies (SELECT only; there are deliberately no write policies) ----
drop policy if exists grade_levels_read on public.grade_levels;
create policy grade_levels_read on public.grade_levels for select to anon, authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['campaigns', 'students', 'stations', 'challenges', 'rewards', 'attempts', 'answers', 'attempt_rewards'] loop
    execute format('drop policy if exists staff_read on public.%I', t);
    execute format('create policy staff_read on public.%I for select to authenticated using ((select private.is_staff()))', t);
  end loop;
end $$;

drop policy if exists own_or_admin_read on public.admin_profiles;
create policy own_or_admin_read on public.admin_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists admin_read on public.staff_invites;
create policy admin_read on public.staff_invites for select to authenticated using ((select private.is_admin()));

drop policy if exists admin_read on public.audit_log;
create policy admin_read on public.audit_log for select to authenticated using ((select private.is_admin()));

-- 4) Function privileges: deny everything, then allow-list ---------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- helpers referenced inside RLS policies
grant execute on function private.is_staff(), private.is_admin(), private.staff_role() to authenticated;

-- public API: visitors and students
grant execute on function
  public.list_campaigns(),
  public.get_campaign(text),
  public.register_student(text, text, text, text),
  public.resume_attempt(text, text),
  public.get_attempt(text),
  public.submit_answer(text, uuid, jsonb)
to anon, authenticated;

-- admin API: signed-in users only (each function re-checks staff role in the database)
grant execute on function
  public.admin_me(),
  public.admin_overview(uuid),
  public.admin_list_attempts(uuid, text, text, text, int, int),
  public.admin_attempt_detail(uuid),
  public.admin_export_attempts(uuid, text, text, text),
  public.admin_list_campaigns(),
  public.admin_save_campaign(uuid, jsonb),
  public.admin_set_campaign_state(uuid, text, boolean),
  public.admin_get_content(uuid),
  public.admin_import_content(uuid, jsonb),
  public.admin_reissue_resume_code(uuid),
  public.admin_lookup_certificate(text),
  public.admin_list_staff(),
  public.admin_invite_staff(text, text, text),
  public.admin_set_staff(uuid, text, boolean),
  public.admin_audit_log(int)
to authenticated;
