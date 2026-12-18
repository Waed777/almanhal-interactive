-- =====================================================================
-- Al Manhal Interactive — 02: internal helpers (schema "private")
-- None of these are reachable through the Supabase API.
-- =====================================================================

-- ---------- roles ----------------------------------------------------
create or replace function private.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role
  from public.admin_profiles p
  where p.user_id = auth.uid()
    and p.is_active
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.staff_role() is not null
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.staff_role() = 'admin', false)
$$;

create or replace function private.require_staff(p_admin_only boolean default false)
returns public.admin_profiles
language plpgsql stable security definer set search_path = '' as $$
declare p public.admin_profiles;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into p from public.admin_profiles where user_id = auth.uid() and is_active;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_admin_only and p.role <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return p;
end $$;

create or replace function private.audit(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (auth.uid(), auth.jwt() ->> 'email', p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- ---------- API error shape -----------------------------------------
create or replace function private.api_error(p_code text, p_extra jsonb default '{}'::jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('ok', false, 'error', p_code) || coalesce(p_extra, '{}'::jsonb)
$$;

-- ---------- tokens and codes ----------------------------------------
create or replace function private.sha256_hex(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(convert_to(coalesce(p, ''), 'UTF8'), 'sha256'), 'hex')
$$;

create or replace function private.new_token() returns text
language sql volatile set search_path = '' as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_')
$$;

-- Unambiguous alphabet (no I, O, 0, 1). 256 is a multiple of 32, so there is no modulo bias.
create or replace function private.new_code(p_len int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(p_len);
  s text := '';
  i int;
begin
  for i in 0 .. p_len - 1 loop
    s := s || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return s;
end $$;

create or replace function private.normalize_code(p text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

-- ---------- names ----------------------------------------------------
-- Display form: remove tatweel, invisible/bidi characters and extra spaces.
create or replace function private.clean_full_name(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
           regexp_replace(coalesce(p, ''), '[\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]', '', 'g'),
           '\s+', ' ', 'g'))
$$;

-- Arabic or Latin letters (diacritics allowed), at least two words of 2+ letters, 5–60 characters.
create or replace function private.valid_full_name(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null
     and char_length(p) between 5 and 60
     and p ~ '^[\u0621-\u063A\u0641-\u064A\u064B-\u065F\u0670A-Za-z]+( [\u0621-\u063A\u0641-\u064A\u064B-\u065F\u0670A-Za-z]+)+$'
     and (select bool_and(char_length(regexp_replace(w, '[\u064B-\u065F\u0670]', '', 'g')) >= 2)
          from unnest(string_to_array(p, ' ')) as w)
$$;

-- Duplicate-detection key: removes diacritics, unifies hamza/alef/taa marbuta/yaa forms and spaces.
create or replace function private.name_key(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
           translate(
             regexp_replace(lower(coalesce(p, '')), '[\u064B-\u065F\u0670\u0640]', '', 'g'),
             'أإآٱىةؤئ', 'اااايهوي'),
           '[^\u0621-\u063A\u0641-\u064Aa-z]', '', 'g')
$$;

-- ---------- request context & rate limiting --------------------------
create or replace function private.client_ip() returns text
language plpgsql stable set search_path = '' as $$
declare h jsonb; ip text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    h := null;
  end;
  if h is null then return 'unknown'; end if;
  ip := nullif(btrim(h ->> 'cf-connecting-ip'), '');
  if ip is null then ip := nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''); end if;
  if ip is null then ip := nullif(btrim(h ->> 'x-real-ip'), ''); end if;
  return coalesce(ip, 'unknown');
end $$;

-- Fixed-window counter. Returns true when the request is allowed.
create or replace function private.rate_limit_hit(p_bucket text, p_max int, p_window_seconds int) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into private.rate_limits as r (bucket, window_start, hits)
  values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into n;
  if random() < 0.02 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return n <= p_max;
end $$;

-- ---------- campaign helpers -----------------------------------------
create or replace function private.registration_is_open(c public.campaigns) returns boolean
language sql stable set search_path = '' as $$
  select c.status = 'active'
     and c.registration_open
     and (c.starts_at is null or now() >= c.starts_at)
     and (c.ends_at is null or now() < c.ends_at)
$$;

create or replace function private.campaign_public(c public.campaigns) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', c.slug,
    'title', c.title,
    'tagline', c.tagline,
    'description', c.description,
    'occasion', c.occasion,
    'school_name', c.school_name,
    'department', c.department,
    'organizer_name', c.organizer_name,
    'cover_url', c.cover_url,
    'starts_at', c.starts_at,
    'ends_at', c.ends_at,
    'status', c.status,
    'registration_open', private.registration_is_open(c),
    'participation_policy', c.participation_policy,
    'max_attempts', c.max_attempts,
    'certificate_enabled', c.certificate_enabled,
    'instructions', to_jsonb(c.instructions),
    'theme', c.theme,
    'stats', jsonb_build_object(
      'stations',   (select count(*) from public.stations s where s.campaign_id = c.id),
      'challenges', (select count(*) from public.challenges ch where ch.campaign_id = c.id),
      'total_points', (select coalesce(sum(ch.points), 0) from public.challenges ch where ch.campaign_id = c.id),
      'rewards',    (select count(*) from public.rewards r where r.campaign_id = c.id)
    ),
    'grades', coalesce((
      select jsonb_agg(jsonb_build_object('code', g.code, 'label', g.label) order by g.sort_order)
      from public.grade_levels g where g.code = any (c.allowed_grades)
    ), '[]'::jsonb)
  )
$$;

-- ---------- grading (server-side only) --------------------------------
create or replace function private.reveal(p_kind text, p_key jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case p_kind
    when 'order'      then jsonb_build_object('sequence', p_key -> 'accepted' -> 0)
    when 'spot_error' then jsonb_build_object('error', p_key -> 'error', 'correction', p_key -> 'correction')
    when 'match'      then jsonb_build_object('pairs', p_key -> 'pairs')
    else jsonb_build_object('correct', p_key -> 'correct')
  end
$$;

create or replace function private.grade(
  p_kind text, p_payload jsonb, p_key jsonb, p_response jsonb, p_points int,
  out is_correct boolean, out points int, out detail jsonb)
language plpgsql immutable set search_path = '' as $$
declare n_total int; n_ok int; ids text[];
begin
  detail := '{}'::jsonb;
  if p_response is null or jsonb_typeof(p_response) <> 'object' or char_length(p_response::text) > 2000 then
    raise exception 'invalid_response';
  end if;

  if p_kind in ('choice', 'complete') then
    if jsonb_typeof(p_response -> 'choice') is distinct from 'string'
       or not exists (select 1 from jsonb_array_elements(p_payload -> 'options') o where o ->> 'id' = p_response ->> 'choice') then
      raise exception 'invalid_response';
    end if;
    is_correct := (p_response ->> 'choice') = (p_key ->> 'correct');

  elsif p_kind = 'true_false' then
    if jsonb_typeof(p_response -> 'value') is distinct from 'boolean' then raise exception 'invalid_response'; end if;
    is_correct := (p_response -> 'value') = (p_key -> 'correct');

  elsif p_kind = 'order' then
    select array_agg(t ->> 'id' order by t ->> 'id') into ids from jsonb_array_elements(p_payload -> 'tokens') t;
    if jsonb_typeof(p_response -> 'sequence') is distinct from 'array'
       or (select array_agg(x order by x) from jsonb_array_elements_text(p_response -> 'sequence') x) is distinct from ids then
      raise exception 'invalid_response';
    end if;
    is_correct := exists (select 1 from jsonb_array_elements(p_key -> 'accepted') a where a = p_response -> 'sequence');

  elsif p_kind = 'spot_error' then
    if jsonb_typeof(p_response -> 'token') is distinct from 'string'
       or not exists (select 1 from jsonb_array_elements(p_payload -> 'tokens') t where t ->> 'id' = p_response ->> 'token') then
      raise exception 'invalid_response';
    end if;
    is_correct := (p_response ->> 'token') = (p_key ->> 'error');

  elsif p_kind = 'match' then
    if jsonb_typeof(p_response -> 'pairs') is distinct from 'object'
       or (select array_agg(k order by k) from jsonb_object_keys(p_response -> 'pairs') k)
          is distinct from (select array_agg(k order by k) from jsonb_object_keys(p_key -> 'pairs') k)
       or exists (select 1 from jsonb_each(p_response -> 'pairs') e
                  where jsonb_typeof(e.value) <> 'string'
                     or not exists (select 1 from jsonb_array_elements(p_payload -> 'right') r where r ->> 'id' = e.value #>> '{}'))
       or (select count(distinct e.value #>> '{}') from jsonb_each(p_response -> 'pairs') e)
          <> (select count(*) from jsonb_each(p_response -> 'pairs')) then
      raise exception 'invalid_response';
    end if;
    select count(*), count(*) filter (where (p_response -> 'pairs' ->> e.key) = (e.value #>> '{}'))
      into n_total, n_ok
      from jsonb_each(p_key -> 'pairs') e;
    is_correct := n_ok = n_total;
    points := (p_points * n_ok) / n_total;   -- partial credit, integer division (rounds down)
    detail := jsonb_build_object('correct_pairs', n_ok, 'total_pairs', n_total);
    return;

  else
    raise exception 'unsupported_kind';
  end if;

  points := case when is_correct then p_points else 0 end;
end $$;

-- ---------- content import / validation --------------------------------
create or replace function private.ids_of(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(e ->> 'id'), '{}') from jsonb_array_elements(coalesce(p, '[]'::jsonb)) e
$$;

create or replace function private.valid_items(p jsonb, p_min int) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) >= p_min
     and not exists (select 1 from jsonb_array_elements(p) e
                     where jsonb_typeof(e -> 'id') is distinct from 'string'
                        or btrim(coalesce(e ->> 'id', '')) = ''
                        or jsonb_typeof(e -> 'text') is distinct from 'string'
                        or btrim(coalesce(e ->> 'text', '')) = '')
     and (select count(distinct e ->> 'id') from jsonb_array_elements(p) e) = jsonb_array_length(p)
$$;

create or replace function private.validate_challenge(c jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare k text := c ->> 'kind'; p jsonb := coalesce(c -> 'payload', '{}'::jsonb); a jsonb := c -> 'answer_key'; ids text[];
begin
  if char_length(btrim(coalesce(c ->> 'prompt', ''))) not between 3 and 500 then return 'prompt must be 3-500 characters'; end if;
  if jsonb_typeof(c -> 'points') is distinct from 'number' or (c ->> 'points')::numeric <> floor((c ->> 'points')::numeric)
     or (c ->> 'points')::int not between 0 and 1000 then return 'points must be an integer 0..1000'; end if;
  if jsonb_typeof(a) is distinct from 'object' then return 'answer_key must be an object'; end if;

  if k in ('choice', 'complete') then
    if not private.valid_items(p -> 'options', 2) then return 'options: at least 2 items with unique id and text'; end if;
    if not ((a ->> 'correct') = any (private.ids_of(p -> 'options'))) then return 'answer_key.correct must be an option id'; end if;
    if k = 'complete' and jsonb_typeof(p -> 'before') is distinct from 'string' and jsonb_typeof(p -> 'after') is distinct from 'string' then
      return 'complete: payload.before or payload.after is required';
    end if;
  elsif k = 'true_false' then
    if jsonb_typeof(a -> 'correct') is distinct from 'boolean' then return 'answer_key.correct must be true/false'; end if;
  elsif k = 'order' then
    if not private.valid_items(p -> 'tokens', 2) then return 'tokens: at least 2 items with unique id and text'; end if;
    ids := (select array_agg(x order by x) from unnest(private.ids_of(p -> 'tokens')) x);
    if jsonb_typeof(a -> 'accepted') is distinct from 'array' or jsonb_array_length(a -> 'accepted') = 0 then
      return 'answer_key.accepted must be a non-empty array of sequences';
    end if;
    if exists (select 1 from jsonb_array_elements(a -> 'accepted') s
               where jsonb_typeof(s) <> 'array'
                  or (select array_agg(x order by x) from jsonb_array_elements_text(s) x) is distinct from ids) then
      return 'each accepted sequence must use every token id exactly once';
    end if;
  elsif k = 'spot_error' then
    if not private.valid_items(p -> 'tokens', 2) then return 'tokens: at least 2 items with unique id and text'; end if;
    if not ((a ->> 'error') = any (private.ids_of(p -> 'tokens'))) then return 'answer_key.error must be a token id'; end if;
    if btrim(coalesce(a ->> 'correction', '')) = '' then return 'answer_key.correction is required'; end if;
  elsif k = 'match' then
    if not private.valid_items(p -> 'left', 2) or not private.valid_items(p -> 'right', 2) then return 'left/right: at least 2 items each'; end if;
    if jsonb_array_length(p -> 'left') <> jsonb_array_length(p -> 'right') then return 'left and right must have the same length'; end if;
    if jsonb_typeof(a -> 'pairs') is distinct from 'object' then return 'answer_key.pairs must be an object'; end if;
    if (select array_agg(x order by x) from jsonb_object_keys(a -> 'pairs') x)
       is distinct from (select array_agg(x order by x) from unnest(private.ids_of(p -> 'left')) x) then
      return 'answer_key.pairs keys must be exactly the left ids';
    end if;
    if (select array_agg(e.value #>> '{}' order by e.value #>> '{}') from jsonb_each(a -> 'pairs') e)
       is distinct from (select array_agg(x order by x) from unnest(private.ids_of(p -> 'right')) x) then
      return 'answer_key.pairs values must use every right id exactly once';
    end if;
  else
    return 'unknown kind: ' || coalesce(k, 'null');
  end if;
  return null;
end $$;

-- Replaces a campaign's stations, challenges and rewards from one JSON document.
-- Callers must make sure the campaign has no attempts yet.
create or replace function private.import_content(p_campaign_id uuid, p_content jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  st jsonb; ch jsonb; rw jsonb; st_id uuid; err text; st_pos int; ch_pos int;
  n_st int := 0; n_ch int := 0; n_rw int := 0; total int := 0;
begin
  if jsonb_typeof(p_content -> 'stations') is distinct from 'array' or jsonb_array_length(p_content -> 'stations') = 0 then
    raise exception 'invalid_content: stations must be a non-empty array';
  end if;
  if jsonb_array_length(p_content -> 'stations') > 20 then raise exception 'invalid_content: at most 20 stations'; end if;

  delete from public.rewards where campaign_id = p_campaign_id;
  delete from public.stations where campaign_id = p_campaign_id;   -- cascades to challenges

  for st in select value from jsonb_array_elements(p_content -> 'stations') loop
    n_st := n_st + 1;
    st_pos := coalesce((st ->> 'position')::int, n_st);
    if char_length(btrim(coalesce(st ->> 'title', ''))) not between 2 and 80 then
      raise exception 'invalid_content: station % needs a title of 2-80 characters', st_pos;
    end if;
    if jsonb_typeof(st -> 'challenges') is distinct from 'array' or jsonb_array_length(st -> 'challenges') = 0 then
      raise exception 'invalid_content: station % needs challenges', st_pos;
    end if;
    insert into public.stations (campaign_id, position, title, subtitle, intro, icon)
    values (p_campaign_id, st_pos, st ->> 'title', st ->> 'subtitle', st ->> 'intro', st ->> 'icon')
    returning id into st_id;

    ch_pos := 0;
    for ch in select value from jsonb_array_elements(st -> 'challenges') loop
      ch_pos := ch_pos + 1;
      err := private.validate_challenge(ch);
      if err is not null then
        raise exception 'invalid_content: station % challenge %: %', st_pos, coalesce((ch ->> 'position')::int, ch_pos), err;
      end if;
      insert into public.challenges (campaign_id, station_id, position, kind, skill, prompt, instructions, payload, answer_key, explanation, hint, points)
      values (p_campaign_id, st_id, coalesce((ch ->> 'position')::int, ch_pos), ch ->> 'kind', ch ->> 'skill', ch ->> 'prompt',
              ch ->> 'instructions', coalesce(ch -> 'payload', '{}'::jsonb), ch -> 'answer_key', ch ->> 'explanation', ch ->> 'hint',
              (ch ->> 'points')::int);
      n_ch := n_ch + 1;
      total := total + (ch ->> 'points')::int;
    end loop;
  end loop;

  for rw in select value from jsonb_array_elements(coalesce(p_content -> 'rewards', '[]'::jsonb)) loop
    n_rw := n_rw + 1;
    insert into public.rewards (campaign_id, code, title, description, icon, rule, station_id, threshold, sort_order)
    values (p_campaign_id, rw ->> 'code', rw ->> 'title', rw ->> 'description', rw ->> 'icon', rw ->> 'rule',
            (select s.id from public.stations s where s.campaign_id = p_campaign_id and s.position = (rw ->> 'station_position')::int),
            (rw ->> 'threshold')::int, coalesce((rw ->> 'sort_order')::int, n_rw));
  end loop;

  if p_content ? 'expected_total_points' and (p_content ->> 'expected_total_points')::int <> total then
    raise exception 'invalid_content: total points % does not match expected_total_points %', total, p_content ->> 'expected_total_points';
  end if;

  update public.campaigns set content_version = content_version + 1 where id = p_campaign_id;
  return jsonb_build_object('stations', n_st, 'challenges', n_ch, 'rewards', n_rw, 'total_points', total);
end $$;

create or replace function private.export_content(p_campaign_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'expected_total_points', (select coalesce(sum(points), 0) from public.challenges where campaign_id = p_campaign_id),
    'stations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'position', s.position, 'title', s.title, 'subtitle', s.subtitle, 'intro', s.intro, 'icon', s.icon,
        'challenges', (select jsonb_agg(jsonb_build_object(
            'position', ch.position, 'kind', ch.kind, 'skill', ch.skill, 'prompt', ch.prompt, 'instructions', ch.instructions,
            'payload', ch.payload, 'answer_key', ch.answer_key, 'explanation', ch.explanation, 'hint', ch.hint, 'points', ch.points)
          order by ch.position) from public.challenges ch where ch.station_id = s.id)
      ) order by s.position) from public.stations s where s.campaign_id = p_campaign_id), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'code', r.code, 'title', r.title, 'description', r.description, 'icon', r.icon, 'rule', r.rule,
        'station_position', s.position, 'threshold', r.threshold, 'sort_order', r.sort_order)) order by r.sort_order)
      from public.rewards r left join public.stations s on s.id = r.station_id where r.campaign_id = p_campaign_id), '[]'::jsonb)
  )
$$;

-- ---------- attempt state -----------------------------------------------
create or replace function private.challenge_view(ch public.challenges, an public.answers, p_staff boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
      'id', ch.id, 'position', ch.position, 'kind', ch.kind, 'skill', ch.skill, 'prompt', ch.prompt,
      'instructions', ch.instructions, 'payload', ch.payload, 'hint', ch.hint, 'points', ch.points,
      'answer', case when an.id is null then null else jsonb_build_object(
          'response', an.response, 'is_correct', an.is_correct, 'points_awarded', an.points_awarded,
          'answered_at', an.answered_at, 'reveal', private.reveal(ch.kind, ch.answer_key), 'explanation', ch.explanation) end)
    || case when p_staff then jsonb_build_object('answer_key', ch.answer_key, 'explanation', ch.explanation) else '{}'::jsonb end
$$;

create or replace function private.attempt_state(p_attempt_id uuid, p_staff boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a public.attempts; c public.campaigns; s public.students; g_label text;
  v_stations jsonb; v_rewards jsonb; v_total int; v_cert jsonb := null;
begin
  select * into a from public.attempts where id = p_attempt_id;
  if not found then return null; end if;
  select * into c from public.campaigns where id = a.campaign_id;
  select * into s from public.students where id = a.student_id;
  select label into g_label from public.grade_levels where code = s.grade_code;
  select count(*) into v_total from public.challenges where campaign_id = a.campaign_id;

  with st as (
    select st.id, st.position, st.title, st.subtitle, st.intro, st.icon,
           count(ch.id) as total,
           count(an.id) as answered,
           count(an.id) filter (where an.is_correct) as correct,
           coalesce(sum(ch.points), 0) as points_total,
           coalesce(sum(an.points_awarded), 0) as points_earned
    from public.stations st
    left join public.challenges ch on ch.station_id = st.id
    left join public.answers an on an.challenge_id = ch.id and an.attempt_id = a.id
    where st.campaign_id = a.campaign_id
    group by st.id
  ), st2 as (
    select st.*,
           (st.total > 0 and st.answered = st.total) as completed,
           coalesce(bool_and(st.total > 0 and st.answered = st.total)
                    over (order by st.position rows between unbounded preceding and 1 preceding), true) as prev_completed
    from st
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', st2.id, 'position', st2.position, 'title', st2.title, 'subtitle', st2.subtitle, 'intro', st2.intro, 'icon', st2.icon,
      'total', st2.total, 'answered', st2.answered, 'correct', st2.correct,
      'points_total', st2.points_total, 'points_earned', st2.points_earned, 'completed', st2.completed,
      'unlocked', (not c.sequential_stations) or st2.prev_completed,
      'challenges', (select coalesce(jsonb_agg(private.challenge_view(ch, an, p_staff) order by ch.position), '[]'::jsonb)
                     from public.challenges ch
                     left join public.answers an on an.challenge_id = ch.id and an.attempt_id = a.id
                     where ch.station_id = st2.id)
    ) order by st2.position), '[]'::jsonb)
  into v_stations from st2;

  select coalesce(jsonb_agg(jsonb_build_object(
      'code', r.code, 'title', r.title, 'description', r.description, 'icon', r.icon, 'rule', r.rule,
      'station_position', rs.position, 'threshold', r.threshold,
      'earned', ar.attempt_id is not null, 'earned_at', ar.earned_at) order by r.sort_order), '[]'::jsonb)
  into v_rewards
  from public.rewards r
  left join public.stations rs on rs.id = r.station_id
  left join public.attempt_rewards ar on ar.reward_id = r.id and ar.attempt_id = a.id
  where r.campaign_id = a.campaign_id;

  if a.status = 'completed' and c.certificate_enabled and a.score >= c.certificate_min_score then
    v_cert := jsonb_build_object(
      'student_name', s.full_name, 'grade_label', g_label,
      'campaign_title', c.title, 'tagline', c.tagline, 'occasion', c.occasion,
      'school_name', c.school_name, 'department', c.department, 'organizer_name', c.organizer_name,
      'score', a.score, 'max_score', a.max_score, 'completed_at', a.completed_at, 'code', a.certificate_code);
  end if;

  return jsonb_build_object(
    'campaign', jsonb_build_object(
      'slug', c.slug, 'title', c.title, 'tagline', c.tagline, 'occasion', c.occasion, 'status', c.status,
      'school_name', c.school_name, 'department', c.department, 'organizer_name', c.organizer_name,
      'sequential_stations', c.sequential_stations, 'certificate_enabled', c.certificate_enabled,
      'certificate_upload_url', c.certificate_upload_url, 'theme', c.theme),
    'student', jsonb_build_object('full_name', s.full_name, 'grade_code', s.grade_code, 'grade_label', g_label),
    'attempt', jsonb_build_object(
      'attempt_no', a.attempt_no, 'status', a.status, 'score', a.score, 'max_score', a.max_score,
      'correct_count', a.correct_count, 'answered_count', a.answered_count, 'total_challenges', v_total,
      'started_at', a.started_at, 'completed_at', a.completed_at),
    'stations', v_stations,
    'rewards', v_rewards,
    'certificate', v_cert);
end $$;

-- Awards any rewards that became due; returns the newly earned ones.
create or replace function private.award_rewards(p_attempt_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a public.attempts; v jsonb;
begin
  select * into a from public.attempts where id = p_attempt_id;
  with st as (
    select ch.station_id,
           count(*) as total,
           count(an.id) as answered,
           count(an.id) filter (where an.is_correct) as correct
    from public.challenges ch
    left join public.answers an on an.challenge_id = ch.id and an.attempt_id = a.id
    where ch.campaign_id = a.campaign_id
    group by ch.station_id
  ), due as (
    select r.id
    from public.rewards r
    left join st on st.station_id = r.station_id
    where r.campaign_id = a.campaign_id
      and not exists (select 1 from public.attempt_rewards x where x.attempt_id = a.id and x.reward_id = r.id)
      and case r.rule
            when 'station_complete'  then st.total > 0 and st.answered = st.total
            when 'station_perfect'   then st.total > 0 and st.correct = st.total
            when 'campaign_complete' then a.status = 'completed'
            when 'score_at_least'    then a.status = 'completed' and a.score >= r.threshold
            else false
          end
  ), ins as (
    insert into public.attempt_rewards (attempt_id, reward_id)
    select a.id, due.id from due
    returning reward_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'title', r.title, 'description', r.description, 'icon', r.icon)
                            order by r.sort_order), '[]'::jsonb)
  into v
  from ins join public.rewards r on r.id = ins.reward_id;
  return v;
end $$;

-- ---------- staff linking: invite -> profile when the Auth user exists ----------
create or replace function private.link_staff_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.email is not null then
      insert into public.admin_profiles (user_id, email, full_name, role)
      select new.id, lower(new.email), i.full_name, i.role
      from public.staff_invites i
      where i.email = lower(new.email)
      on conflict (user_id) do nothing;
      update public.staff_invites set claimed_at = coalesce(claimed_at, now()) where email = lower(new.email);
    end if;
  exception when others then
    -- never block sign-in/user creation because of this helper
    raise warning 'link_staff_user failed: %', sqlerrm;
  end;
  return new;
end $$;

drop trigger if exists on_auth_user_link_staff on auth.users;
create trigger on_auth_user_link_staff
  after insert or update of email on auth.users
  for each row execute function private.link_staff_user();

-- ---------- audit trigger for campaigns ----------
create or replace function private.audit_campaign_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare changed jsonb;
begin
  if tg_op = 'INSERT' then
    perform private.audit('campaign_created', 'campaign', new.id::text, jsonb_build_object('slug', new.slug, 'title', new.title));
    return new;
  elsif tg_op = 'DELETE' then
    perform private.audit('campaign_deleted', 'campaign', old.id::text, jsonb_build_object('slug', old.slug, 'title', old.title));
    return old;
  end if;
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
    into changed
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o on o.key = n.key
   where n.value is distinct from o.value and n.key not in ('updated_at', 'content_version');
  if changed <> '{}'::jsonb then
    perform private.audit(
      case when changed ? 'status' or changed ? 'registration_open' then 'campaign_state_changed' else 'campaign_updated' end,
      'campaign', new.id::text, jsonb_build_object('slug', new.slug, 'changes', changed));
  end if;
  return new;
end $$;

drop trigger if exists audit_campaign_change on public.campaigns;
create trigger audit_campaign_change
  after insert or update or delete on public.campaigns
  for each row execute function private.audit_campaign_change();
