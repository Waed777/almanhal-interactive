-- =====================================================================
-- Al Manhal Interactive — 04: admin API (Supabase Auth staff only)
-- Every function starts with private.require_staff(), which checks the
-- caller's JWT against public.admin_profiles in the database.
-- Roles: admin (full control) · teacher (read results, export, help students).
-- =====================================================================

create or replace function public.admin_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.admin_profiles := private.require_staff(false);
begin
  return jsonb_build_object('user_id', p.user_id, 'email', p.email, 'full_name', p.full_name, 'role', p.role);
end $$;

create or replace function public.admin_overview(p_campaign_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_staff(false);
  with a as (
    select at.*, s.grade_code
    from public.attempts at join public.students s on s.id = at.student_id
    where p_campaign_id is null or at.campaign_id = p_campaign_id
  )
  select jsonb_build_object(
    'total',        (select count(*) from a),
    'completed',    (select count(*) from a where status = 'completed'),
    'in_progress',  (select count(*) from a where status = 'in_progress'),
    'avg_score_completed', (select round(avg(score)::numeric, 1) from a where status = 'completed'),
    'avg_percent_completed', (select round(avg(case when max_score > 0 then 100.0 * score / max_score end)::numeric, 1) from a where status = 'completed'),
    'by_grade', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', g.code, 'label', g.label,
               'total', (select count(*) from a where a.grade_code = g.code),
               'completed', (select count(*) from a where a.grade_code = g.code and a.status = 'completed'),
               'avg_score', (select round(avg(score)::numeric, 1) from a where a.grade_code = g.code and a.status = 'completed'))
             order by g.sort_order)
      from public.grade_levels g), '[]'::jsonb),
    'last_activity', (select max(last_activity_at) from a)
  ) into v;
  return v;
end $$;

create or replace function public.admin_list_attempts(
  p_campaign_id uuid default null, p_grade text default null, p_status text default null,
  p_search text default null, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb; v_total int; v_q text := nullif(btrim(coalesce(p_search, '')), ''); v_key text;
begin
  perform private.require_staff(false);
  v_key := private.name_key(v_q);
  with f as (
    select at.id, at.status, at.score, at.max_score, at.attempt_no, at.started_at, at.completed_at, at.certificate_code,
           at.answered_count, s.full_name, s.grade_code, g.label as grade_label, g.sort_order as grade_sort,
           c.id as campaign_id, c.title as campaign_title, c.slug as campaign_slug
    from public.attempts at
    join public.students s on s.id = at.student_id
    join public.grade_levels g on g.code = s.grade_code
    join public.campaigns c on c.id = at.campaign_id
    where (p_campaign_id is null or at.campaign_id = p_campaign_id)
      and (p_grade is null or s.grade_code = p_grade)
      and (p_status is null or at.status = p_status)
      and (v_q is null
           or s.full_name ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%'
           or (char_length(v_key) >= 2 and s.name_key like '%' || v_key || '%')
           or at.certificate_code = upper(v_q))
  )
  select (select count(*) from f),
         coalesce((select jsonb_agg(to_jsonb(p) - 'grade_sort') from (
           select * from f order by started_at desc
           limit least(greatest(coalesce(p_limit, 50), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) p), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

create or replace function public.admin_attempt_detail(p_attempt_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; a public.attempts;
begin
  perform private.require_staff(false);
  select * into a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  v := private.attempt_state(a.id, true);
  return v || jsonb_build_object(
    'attempt_id', a.id, 'certificate_code', a.certificate_code, 'last_activity_at', a.last_activity_at,
    'campaign_id', a.campaign_id);
end $$;

create or replace function public.admin_export_attempts(
  p_campaign_id uuid default null, p_grade text default null, p_status text default null, p_search text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_rows jsonb; v_q text := nullif(btrim(coalesce(p_search, '')), ''); v_key text;
begin
  perform private.require_staff(false);
  v_key := private.name_key(v_q);
  select coalesce(jsonb_agg(r order by r.campaign_title, r.grade_sort, r.full_name), '[]'::jsonb) into v_rows
  from (
    select s.full_name, g.label as grade_label, g.sort_order as grade_sort, c.title as campaign_title,
           at.attempt_no, at.status, at.score, at.max_score, at.correct_count, at.answered_count,
           at.started_at, at.completed_at, at.certificate_code,
           (select jsonb_object_agg(st.position::text, coalesce(x.pts, 0))
              from public.stations st
              left join lateral (select sum(an.points_awarded) as pts
                                 from public.answers an join public.challenges ch on ch.id = an.challenge_id
                                 where an.attempt_id = at.id and ch.station_id = st.id) x on true
             where st.campaign_id = at.campaign_id) as station_points,
           (select string_agg(r.title, '، ' order by r.sort_order)
              from public.attempt_rewards ar join public.rewards r on r.id = ar.reward_id
             where ar.attempt_id = at.id) as rewards
    from public.attempts at
    join public.students s on s.id = at.student_id
    join public.grade_levels g on g.code = s.grade_code
    join public.campaigns c on c.id = at.campaign_id
    where (p_campaign_id is null or at.campaign_id = p_campaign_id)
      and (p_grade is null or s.grade_code = p_grade)
      and (p_status is null or at.status = p_status)
      and (v_q is null
           or s.full_name ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%'
           or (char_length(v_key) >= 2 and s.name_key like '%' || v_key || '%')
           or at.certificate_code = upper(v_q))
  ) r;
  perform private.audit('results_exported', 'campaign', coalesce(p_campaign_id::text, 'all'),
    jsonb_build_object('rows', jsonb_array_length(v_rows), 'grade', p_grade, 'status', p_status, 'search', v_q is not null));
  return jsonb_build_object('rows', v_rows);
end $$;

create or replace function public.admin_list_campaigns() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(false);
  return coalesce((
    select jsonb_agg(to_jsonb(c) - 'theme' || jsonb_build_object(
             'registration_is_open', private.registration_is_open(c),
             'stats', private.campaign_public(c) -> 'stats',
             'attempts', (select count(*) from public.attempts a where a.campaign_id = c.id),
             'completed', (select count(*) from public.attempts a where a.campaign_id = c.id and a.status = 'completed'))
           order by c.created_at desc)
    from public.campaigns c), '[]'::jsonb);
end $$;

-- Create (p_id null) or update a campaign. Admin role only.
create or replace function public.admin_save_campaign(p_id uuid, p_data jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me public.admin_profiles := private.require_staff(true);
  c public.campaigns;
  d jsonb := coalesce(p_data, '{}'::jsonb);
  v_grades text[];
  v_instr text[];
  v_has_attempts boolean;
begin
  if jsonb_typeof(d) <> 'object' then raise exception 'invalid_data'; end if;
  if d ? 'allowed_grades' then
    select coalesce(array_agg(x), '{}') into v_grades from jsonb_array_elements_text(d -> 'allowed_grades') x;
    if exists (select 1 from unnest(v_grades) x where not exists (select 1 from public.grade_levels g where g.code = x)) then
      raise exception 'invalid_grade';
    end if;
  end if;
  if d ? 'instructions' then
    select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}') into v_instr from jsonb_array_elements_text(d -> 'instructions') x;
  end if;

  if p_id is null then
    insert into public.campaigns (slug, title, tagline, description, occasion, organizer_name, cover_url,
                                  starts_at, ends_at, status, registration_open, allowed_grades,
                                  participation_policy, max_attempts, certificate_enabled, certificate_min_score,
                                  certificate_upload_url, instructions, created_by)
    values (lower(btrim(d ->> 'slug')), btrim(d ->> 'title'), nullif(btrim(d ->> 'tagline'), ''), nullif(btrim(d ->> 'description'), ''),
            nullif(btrim(d ->> 'occasion'), ''), nullif(btrim(d ->> 'organizer_name'), ''), nullif(btrim(d ->> 'cover_url'), ''),
            nullif(d ->> 'starts_at', '')::timestamptz, nullif(d ->> 'ends_at', '')::timestamptz,
            coalesce(d ->> 'status', 'draft'), coalesce((d ->> 'registration_open')::boolean, false),
            coalesce(v_grades, array['M1', 'M2', 'M3', 'S1', 'S2', 'S3']),
            coalesce(d ->> 'participation_policy', 'single'), coalesce((d ->> 'max_attempts')::int, 1),
            coalesce((d ->> 'certificate_enabled')::boolean, true), coalesce((d ->> 'certificate_min_score')::int, 0),
            nullif(btrim(d ->> 'certificate_upload_url'), ''), coalesce(v_instr, '{}'), me.user_id)
    returning * into c;
  else
    select * into c from public.campaigns where id = p_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    select exists (select 1 from public.attempts where campaign_id = c.id) into v_has_attempts;
    if d ? 'slug' and lower(btrim(d ->> 'slug')) <> c.slug and v_has_attempts then
      raise exception 'slug_locked';
    end if;
    update public.campaigns set
      slug                   = case when d ? 'slug' then lower(btrim(d ->> 'slug')) else slug end,
      title                  = case when d ? 'title' then btrim(d ->> 'title') else title end,
      tagline                = case when d ? 'tagline' then nullif(btrim(d ->> 'tagline'), '') else tagline end,
      description            = case when d ? 'description' then nullif(btrim(d ->> 'description'), '') else description end,
      occasion               = case when d ? 'occasion' then nullif(btrim(d ->> 'occasion'), '') else occasion end,
      organizer_name         = case when d ? 'organizer_name' then nullif(btrim(d ->> 'organizer_name'), '') else organizer_name end,
      cover_url              = case when d ? 'cover_url' then nullif(btrim(d ->> 'cover_url'), '') else cover_url end,
      starts_at              = case when d ? 'starts_at' then nullif(d ->> 'starts_at', '')::timestamptz else starts_at end,
      ends_at                = case when d ? 'ends_at' then nullif(d ->> 'ends_at', '')::timestamptz else ends_at end,
      status                 = case when d ? 'status' then d ->> 'status' else status end,
      registration_open      = case when d ? 'registration_open' then (d ->> 'registration_open')::boolean else registration_open end,
      allowed_grades         = coalesce(v_grades, allowed_grades),
      participation_policy   = case when d ? 'participation_policy' then d ->> 'participation_policy' else participation_policy end,
      max_attempts           = case when d ? 'max_attempts' then (d ->> 'max_attempts')::int else max_attempts end,
      certificate_enabled    = case when d ? 'certificate_enabled' then (d ->> 'certificate_enabled')::boolean else certificate_enabled end,
      certificate_min_score  = case when d ? 'certificate_min_score' then (d ->> 'certificate_min_score')::int else certificate_min_score end,
      certificate_upload_url = case when d ? 'certificate_upload_url' then nullif(btrim(d ->> 'certificate_upload_url'), '') else certificate_upload_url end,
      instructions           = coalesce(v_instr, instructions)
    where id = c.id
    returning * into c;
  end if;
  return to_jsonb(c);
end $$;

-- Quick switches: activate / close / archive, open or pause registration. Admin role only.
create or replace function public.admin_set_campaign_state(p_id uuid, p_status text default null, p_registration_open boolean default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare c public.campaigns;
begin
  perform private.require_staff(true);
  if p_status is not null and p_status not in ('draft', 'active', 'closed', 'archived') then
    raise exception 'invalid_status';
  end if;
  update public.campaigns
     set status = coalesce(p_status, status),
         registration_open = case
           when coalesce(p_status, status) <> 'active' then false
           else coalesce(p_registration_open, registration_open) end
   where id = p_id
  returning * into c;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return to_jsonb(c);
end $$;

create or replace function public.admin_get_content(p_campaign_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(false);
  return private.export_content(p_campaign_id);
end $$;

-- Replace stations/challenges/rewards from JSON. Refused once students have started,
-- so scores already earned can never change underneath them.
create or replace function public.admin_import_content(p_campaign_id uuid, p_content jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_staff(true);
  if not exists (select 1 from public.campaigns where id = p_campaign_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.attempts where campaign_id = p_campaign_id) then
    raise exception 'content_locked';
  end if;
  v := private.import_content(p_campaign_id, p_content);
  perform private.audit('content_imported', 'campaign', p_campaign_id::text, v);
  return v;
end $$;

-- A student lost her device and her continue-code: staff can issue a new code.
create or replace function public.admin_reissue_resume_code(p_attempt_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_code text := private.new_code(8);
begin
  perform private.require_staff(false);
  update public.attempts set resume_code_hash = private.sha256_hex(v_code) where id = p_attempt_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.audit('resume_code_reissued', 'attempt', p_attempt_id::text, '{}'::jsonb);
  return jsonb_build_object('resume_code', substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4));
end $$;

create or replace function public.admin_lookup_certificate(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_staff(false);
  select id into v_id from public.attempts where certificate_code = upper(btrim(coalesce(p_code, '')));
  return jsonb_build_object('attempt_id', v_id);
end $$;

-- ---------- team ------------------------------------------------------
create or replace function public.admin_list_staff() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(true);
  return jsonb_build_object(
    'staff', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.admin_profiles p), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from public.staff_invites i where i.claimed_at is null), '[]'::jsonb));
end $$;

create or replace function public.admin_invite_staff(p_email text, p_role text, p_full_name text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me public.admin_profiles := private.require_staff(true); v_email text := lower(btrim(coalesce(p_email, ''))); v_uid uuid;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if p_role not in ('admin', 'teacher') then raise exception 'invalid_role'; end if;
  insert into public.staff_invites (email, role, full_name, invited_by)
  values (v_email, p_role, nullif(btrim(p_full_name), ''), me.user_id)
  on conflict (email) do update set role = excluded.role, full_name = excluded.full_name, invited_by = excluded.invited_by;
  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is not null then
    insert into public.admin_profiles (user_id, email, full_name, role)
    values (v_uid, v_email, nullif(btrim(p_full_name), ''), p_role)
    on conflict (user_id) do update set role = excluded.role, is_active = true;
    update public.staff_invites set claimed_at = now() where email = v_email;
  end if;
  perform private.audit('staff_invited', 'staff', v_email, jsonb_build_object('role', p_role, 'account_exists', v_uid is not null));
  return jsonb_build_object('email', v_email, 'role', p_role, 'account_exists', v_uid is not null);
end $$;

create or replace function public.admin_set_staff(p_user_id uuid, p_role text default null, p_active boolean default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me public.admin_profiles := private.require_staff(true); p public.admin_profiles;
begin
  if p_user_id = me.user_id then raise exception 'cannot_change_self'; end if;
  if p_role is not null and p_role not in ('admin', 'teacher') then raise exception 'invalid_role'; end if;
  update public.admin_profiles
     set role = coalesce(p_role, role), is_active = coalesce(p_active, is_active)
   where user_id = p_user_id
  returning * into p;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.audit('staff_updated', 'staff', p.email, jsonb_build_object('role', p.role, 'active', p.is_active));
  return to_jsonb(p);
end $$;

create or replace function public.admin_audit_log(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(true);
  return coalesce((
    select jsonb_agg(to_jsonb(l) order by l.id desc)
    from (select * from public.audit_log order by id desc limit least(greatest(coalesce(p_limit, 100), 1), 500)) l), '[]'::jsonb);
end $$;
