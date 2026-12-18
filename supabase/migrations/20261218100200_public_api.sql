-- =====================================================================
-- Al Manhal Interactive — 03: public API (students, no accounts)
-- The ONLY way anonymous visitors touch data. Every function:
--   * runs as SECURITY DEFINER with an empty search_path,
--   * validates its input on the server,
--   * returns {ok:false, error:"code"} instead of raising, so that
--     rate-limit counters are kept even when a request is rejected.
-- Scores are computed here from the stored answer keys; nothing the
-- browser sends about points is ever trusted.
-- =====================================================================

-- Limits (per fixed window). Tuned for a school where many students share one Wi-Fi IP.
--   registration per IP:        150 / 10 min
--   registration per campaign:  1500 / hour
--   resume-code tries per IP:   30 / 10 min
--   answers per attempt:        90 / 10 min

create or replace function public.list_campaigns() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'campaigns', coalesce(
    jsonb_agg(private.campaign_public(c) order by (c.status = 'active') desc, c.starts_at desc nulls last, c.created_at desc),
    '[]'::jsonb))
  from public.campaigns c
  where c.status in ('active', 'closed')
$$;

create or replace function public.get_campaign(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.campaigns;
begin
  select * into c from public.campaigns where slug = lower(btrim(coalesce(p_slug, '')));
  if not found or c.status not in ('active', 'closed') then
    return private.api_error('campaign_not_found');
  end if;
  return jsonb_build_object('ok', true, 'campaign', private.campaign_public(c));
end $$;

create or replace function public.register_student(
  p_slug text, p_full_name text, p_grade text, p_hp text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip text := private.client_ip();
  c public.campaigns;
  s public.students;
  v_name text;
  v_key text;
  v_total int;
  v_count int;
  v_open int;
  v_token text;
  v_code text;
  v_attempt public.attempts;
begin
  if not private.rate_limit_hit('reg:ip:' || md5(v_ip), 150, 600) then
    return private.api_error('rate_limited');
  end if;

  select * into c from public.campaigns where slug = lower(btrim(coalesce(p_slug, '')));
  if not found or c.status not in ('active', 'closed') then
    return private.api_error('campaign_not_found');
  end if;
  if not private.registration_is_open(c) then
    return private.api_error('registration_closed');
  end if;
  if not private.rate_limit_hit('reg:c:' || c.id::text, 1500, 3600) then
    return private.api_error('rate_limited');
  end if;

  -- honeypot field: real students never see or fill it
  if btrim(coalesce(p_hp, '')) <> '' then
    return private.api_error('invalid_request');
  end if;

  v_name := private.clean_full_name(p_full_name);
  if not private.valid_full_name(v_name) then
    return private.api_error('invalid_name');
  end if;
  if p_grade is null or not (p_grade = any (c.allowed_grades))
     or not exists (select 1 from public.grade_levels g where g.code = p_grade) then
    return private.api_error('invalid_grade');
  end if;

  select coalesce(sum(points), 0)::int into v_total from public.challenges where campaign_id = c.id;
  if v_total = 0 then
    return private.api_error('campaign_not_ready');
  end if;

  v_key := private.name_key(v_name);
  -- serialise two simultaneous registrations of the same student
  perform pg_advisory_xact_lock(hashtextextended(c.id::text || '|' || v_key || '|' || p_grade, 0));

  select * into s from public.students
   where campaign_id = c.id and name_key = v_key and grade_code = p_grade;

  if found then
    select count(*), count(*) filter (where status = 'in_progress')
      into v_count, v_open
      from public.attempts where student_id = s.id;
    if c.participation_policy = 'single' and v_count >= 1 then
      return private.api_error('already_registered');
    end if;
    if v_open > 0 then
      return private.api_error('attempt_in_progress');
    end if;
    if v_count >= c.max_attempts then
      return private.api_error('max_attempts_reached');
    end if;
  else
    insert into public.students (campaign_id, full_name, name_key, grade_code)
    values (c.id, v_name, v_key, p_grade)
    returning * into s;
    v_count := 0;
  end if;

  v_token := private.new_token();
  v_code := private.new_code(8);
  insert into public.attempts (campaign_id, student_id, attempt_no, max_score, token_hash, resume_code_hash)
  values (c.id, s.id, v_count + 1, v_total, private.sha256_hex(v_token), private.sha256_hex(v_code))
  returning * into v_attempt;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'resume_code', substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4),
    'attempt_no', v_attempt.attempt_no,
    'student_name', s.full_name);
end $$;

-- Continue on another device with the code shown at registration.
create or replace function public.resume_attempt(p_slug text, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip text := private.client_ip();
  c public.campaigns;
  a public.attempts;
  v_token text;
  v_code text := private.normalize_code(p_code);
begin
  if not private.rate_limit_hit('resume:ip:' || md5(v_ip), 30, 600) then
    return private.api_error('rate_limited');
  end if;
  select * into c from public.campaigns where slug = lower(btrim(coalesce(p_slug, '')));
  if not found or c.status not in ('active', 'closed') then
    return private.api_error('campaign_not_found');
  end if;
  if char_length(v_code) <> 8 then
    return private.api_error('invalid_code');
  end if;
  select * into a from public.attempts
   where campaign_id = c.id and resume_code_hash = private.sha256_hex(v_code)
   for update;
  if not found then
    return private.api_error('invalid_code');
  end if;
  v_token := private.new_token();
  update public.attempts
     set token_hash = private.sha256_hex(v_token), last_activity_at = now()
   where id = a.id;
  return jsonb_build_object('ok', true, 'token', v_token);
end $$;

create or replace function public.get_attempt(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_token is null or char_length(p_token) < 20 or char_length(p_token) > 100 then
    return private.api_error('invalid_token');
  end if;
  select id into v_id from public.attempts where token_hash = private.sha256_hex(p_token);
  if v_id is null then
    return private.api_error('invalid_token');
  end if;
  return jsonb_build_object('ok', true) || private.attempt_state(v_id, false);
end $$;

create or replace function public.submit_answer(p_token text, p_challenge_id uuid, p_response jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  a public.attempts;
  c public.campaigns;
  ch public.challenges;
  prev public.answers;
  g record;
  v_station_done boolean;
  v_station jsonb;
  v_new_rewards jsonb;
  v_total int;
  v_completed boolean := false;
  v_cert text;
begin
  if p_token is null or char_length(p_token) < 20 or char_length(p_token) > 100 then
    return private.api_error('invalid_token');
  end if;
  select * into a from public.attempts where token_hash = private.sha256_hex(p_token) for update;
  if not found then
    return private.api_error('invalid_token');
  end if;
  select * into c from public.campaigns where id = a.campaign_id;

  select * into ch from public.challenges where id = p_challenge_id and campaign_id = a.campaign_id;
  if not found then
    return private.api_error('challenge_not_found');
  end if;

  -- Idempotent: a repeated submission (e.g. a retry after a dropped connection)
  -- returns the stored result and never changes it.
  select * into prev from public.answers where attempt_id = a.id and challenge_id = ch.id;
  if found then
    return jsonb_build_object(
      'ok', true, 'duplicate', true,
      'is_correct', prev.is_correct, 'points_awarded', prev.points_awarded,
      'reveal', private.reveal(ch.kind, ch.answer_key), 'explanation', ch.explanation,
      'score', a.score, 'answered_count', a.answered_count, 'new_rewards', '[]'::jsonb,
      'attempt_completed', a.status = 'completed');
  end if;

  if a.status = 'completed' then
    return private.api_error('attempt_completed');
  end if;
  if c.status <> 'active' then
    return private.api_error('campaign_closed');
  end if;
  if not private.rate_limit_hit('ans:' || a.id::text, 90, 600) then
    return private.api_error('rate_limited');
  end if;

  if c.sequential_stations and exists (
      select 1
      from public.stations ps
      join public.stations cs on cs.id = ch.station_id
      join public.challenges pc on pc.station_id = ps.id
      where ps.campaign_id = a.campaign_id
        and ps.position < cs.position
        and not exists (select 1 from public.answers x where x.attempt_id = a.id and x.challenge_id = pc.id)) then
    return private.api_error('station_locked');
  end if;

  begin
    select * into g from private.grade(ch.kind, ch.payload, ch.answer_key, p_response, ch.points);
  exception when others then
    return private.api_error('invalid_response');
  end;

  insert into public.answers (attempt_id, challenge_id, response, is_correct, points_awarded)
  values (a.id, ch.id, p_response, g.is_correct, g.points);

  select count(*) into v_total from public.challenges where campaign_id = a.campaign_id;

  update public.attempts t
     set score = x.score, correct_count = x.correct, answered_count = x.answered, last_activity_at = now()
    from (select coalesce(sum(points_awarded), 0)::int as score,
                 count(*) filter (where is_correct)::int as correct,
                 count(*)::int as answered
          from public.answers where attempt_id = a.id) x
   where t.id = a.id
  returning t.* into a;

  if a.answered_count >= v_total then
    v_cert := 'AM-' || private.new_code(4) || '-' || private.new_code(4);
    update public.attempts
       set status = 'completed', completed_at = now(), certificate_code = v_cert
     where id = a.id
    returning * into a;
    v_completed := true;
  end if;

  v_new_rewards := private.award_rewards(a.id);

  select jsonb_build_object(
           'id', ch.station_id,
           'answered', count(an.id), 'total', count(*),
           'completed', count(an.id) = count(*),
           'points_earned', coalesce(sum(an.points_awarded), 0),
           'points_total', coalesce(sum(sc.points), 0))
    into v_station
    from public.challenges sc
    left join public.answers an on an.challenge_id = sc.id and an.attempt_id = a.id
   where sc.station_id = ch.station_id;

  return jsonb_build_object(
    'ok', true, 'duplicate', false,
    'is_correct', g.is_correct, 'points_awarded', g.points, 'detail', g.detail,
    'reveal', private.reveal(ch.kind, ch.answer_key), 'explanation', ch.explanation,
    'score', a.score, 'max_score', a.max_score, 'answered_count', a.answered_count, 'total_challenges', v_total,
    'station', v_station, 'new_rewards', v_new_rewards,
    'attempt_completed', v_completed or a.status = 'completed');
end $$;
