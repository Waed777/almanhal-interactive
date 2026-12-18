-- =====================================================================
-- Al Manhal Interactive — database test suite
-- Runs every check inside a sub-transaction that is rolled back at the
-- end, so it is safe to run on the production project: no test student,
-- attempt, staff user or log entry is left behind.
-- Output: one row per test (test, pass, detail).
-- =====================================================================
create temp table if not exists test_results (seq serial, test text, pass boolean, detail text);
truncate test_results;

do $tests$
declare
  r jsonb := '[]'::jsonb;
  v jsonb; v2 jsonb; v3 jsonb;
  ok boolean; n int; n2 int; txt text;
  c_id uuid; c2_id uuid;
  tok text; tok2 text; code text;
  ch record;
  resp jsonb;
  teacher uuid := gen_random_uuid();
  admin_u uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  anon_claims text := '{"role":"anon"}';
  hdr text := '{"x-forwarded-for":"203.0.113.10, 10.0.0.1"}';
  first_ch uuid; s2_ch uuid;
  attempt_id uuid;
begin
  begin  -- everything below is rolled back
    select id into c_id from public.campaigns where slug = 'rihlat-aldad';
    -- isolate the suite from real traffic in the same rate-limit window
    delete from private.rate_limits;

    -- ================= anonymous visitor =========================================
    set local role anon;
    perform set_config('request.jwt.claims', anon_claims, true);
    perform set_config('request.headers', hdr, true);

    -- table access must be denied outright
    foreach txt in array array['students','attempts','answers','challenges','campaigns','stations','rewards','attempt_rewards','admin_profiles','staff_invites','audit_log'] loop
      begin
        execute format('select count(*) from public.%I', txt);
        ok := false;
      exception when insufficient_privilege then ok := true;
      end;
      r := r || jsonb_build_array(jsonb_build_object('test', 'anon cannot read ' || txt, 'pass', ok, 'detail', ''));
    end loop;
    begin
      update public.attempts set score = 300;
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'anon cannot update attempts (score tampering)', 'pass', ok, 'detail', ''));
    begin
      insert into public.answers (attempt_id, challenge_id, response, is_correct, points_awarded)
      values (gen_random_uuid(), gen_random_uuid(), '{}', true, 999);
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'anon cannot insert answers directly', 'pass', ok, 'detail', ''));

    select count(*) into n from public.grade_levels;
    r := r || jsonb_build_array(jsonb_build_object('test', 'anon can read grade list', 'pass', n = 6, 'detail', n::text));

    v := public.list_campaigns();
    r := r || jsonb_build_array(jsonb_build_object('test', 'list_campaigns shows رحلة الضاد with 5/15/300',
      'pass', exists (select 1 from jsonb_array_elements(v -> 'campaigns') e
                      where e ->> 'slug' = 'rihlat-aldad' and (e -> 'stats' ->> 'stations')::int = 5
                        and (e -> 'stats' ->> 'challenges')::int = 15 and (e -> 'stats' ->> 'total_points')::int = 300),
      'detail', ''));
    v := public.get_campaign('no-such-campaign');
    r := r || jsonb_build_array(jsonb_build_object('test', 'unknown campaign link returns campaign_not_found', 'pass', v ->> 'error' = 'campaign_not_found', 'detail', v::text));

    begin
      v := public.admin_overview(null);
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'anon cannot call admin functions', 'pass', ok, 'detail', ''));

    -- ----- registration validation -----
    v := public.register_student('rihlat-aldad', 'نو', 'M1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'too-short name rejected', 'pass', v ->> 'error' = 'invalid_name', 'detail', v::text));
    v := public.register_student('rihlat-aldad', 'نورة', 'M1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'single-word name rejected', 'pass', v ->> 'error' = 'invalid_name', 'detail', v::text));
    v := public.register_student('rihlat-aldad', 'نورة 123', 'M1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'name with digits rejected', 'pass', v ->> 'error' = 'invalid_name', 'detail', v::text));
    v := public.register_student('rihlat-aldad', '<script>alert(1)</script> x', 'M1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'HTML/script in name rejected', 'pass', v ->> 'error' = 'invalid_name', 'detail', v::text));
    v := public.register_student('rihlat-aldad', 'نورة أحمد العتيبي', 'X9');
    r := r || jsonb_build_array(jsonb_build_object('test', 'unknown grade rejected', 'pass', v ->> 'error' = 'invalid_grade', 'detail', v::text));
    v := public.register_student('rihlat-aldad', 'نورة أحمد العتيبي', 'M1', 'http://spam');
    r := r || jsonb_build_array(jsonb_build_object('test', 'honeypot field blocks bots', 'pass', v ->> 'error' = 'invalid_request', 'detail', v::text));

    -- ----- valid registration -----
    v := public.register_student('rihlat-aldad', '  نورة   أحمد العتيبي ', 'M1');
    tok := v ->> 'token';
    code := v ->> 'resume_code';
    r := r || jsonb_build_array(jsonb_build_object('test', 'valid registration returns token + continue code',
      'pass', (v ->> 'ok')::boolean and char_length(tok) >= 40 and code ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}$' and v ->> 'student_name' = 'نورة أحمد العتيبي',
      'detail', jsonb_build_object('name', v ->> 'student_name', 'code_format', code ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}$')::text));

    v := public.register_student('rihlat-aldad', 'نوره احمد العتيبى', 'M1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'duplicate (spelling variant) blocked by single-participation rule',
      'pass', v ->> 'error' = 'already_registered', 'detail', v::text));
    v := public.register_student('rihlat-aldad', 'نورة أحمد العتيبي', 'M2');
    r := r || jsonb_build_array(jsonb_build_object('test', 'same name in another grade is a different student',
      'pass', (v ->> 'ok')::boolean, 'detail', coalesce(v ->> 'error', 'ok')));

    -- ----- journey state -----
    v := public.get_attempt(tok);
    r := r || jsonb_build_array(jsonb_build_object('test', 'get_attempt returns 5 stations, only station 1 unlocked',
      'pass', (v ->> 'ok')::boolean and jsonb_array_length(v -> 'stations') = 5
              and (v -> 'stations' -> 0 ->> 'unlocked')::boolean and not (v -> 'stations' -> 1 ->> 'unlocked')::boolean,
      'detail', ''));
    r := r || jsonb_build_array(jsonb_build_object('test', 'answer keys and explanations are not sent to students',
      'pass', position('answer_key' in v::text) = 0
              and not exists (select 1 from jsonb_array_elements(v -> 'stations') s, jsonb_array_elements(s -> 'challenges') c
                              where c ? 'explanation' or c -> 'answer' <> 'null'::jsonb),
      'detail', ''));
    v := public.get_attempt('not-a-real-token-xxxxxxxxxxxxxxxxxxxxxxxxxx');
    r := r || jsonb_build_array(jsonb_build_object('test', 'forged token rejected', 'pass', v ->> 'error' = 'invalid_token', 'detail', v::text));

    reset role;
    select ch2.id into first_ch from public.challenges ch2 join public.stations st on st.id = ch2.station_id
     where ch2.campaign_id = c_id and st.position = 1 and ch2.position = 1;
    select ch2.id into s2_ch from public.challenges ch2 join public.stations st on st.id = ch2.station_id
     where ch2.campaign_id = c_id and st.position = 2 and ch2.position = 2;
    set local role anon;

    v := public.submit_answer(tok, s2_ch, '{"choice":"a"}');
    r := r || jsonb_build_array(jsonb_build_object('test', 'station 2 locked until station 1 is finished', 'pass', v ->> 'error' = 'station_locked', 'detail', v::text));
    v := public.submit_answer(tok, first_ch, '{"choice":"a"}');
    r := r || jsonb_build_array(jsonb_build_object('test', 'malformed answer rejected', 'pass', v ->> 'error' = 'invalid_response', 'detail', v::text));
    v := public.submit_answer(tok, first_ch, '{"value": false}');
    r := r || jsonb_build_array(jsonb_build_object('test', 'wrong answer scores 0 with instant feedback',
      'pass', (v ->> 'ok')::boolean and not (v ->> 'is_correct')::boolean and (v ->> 'points_awarded')::int = 0
              and v -> 'reveal' ->> 'correct' = 'true' and v ->> 'explanation' is not null,
      'detail', ''));
    v := public.submit_answer(tok, first_ch, '{"value": true}');
    r := r || jsonb_build_array(jsonb_build_object('test', 'second try on the same challenge cannot change the result',
      'pass', (v ->> 'duplicate')::boolean and not (v ->> 'is_correct')::boolean and (v ->> 'score')::int = 0,
      'detail', v::text));

    -- answer everything else: correct, except a 2/4 match in station 2 and a tampering attempt
    reset role;
    for ch in
      select c.id, c.kind, c.answer_key, c.points, st.position as sp, c.position as cp
      from public.challenges c join public.stations st on st.id = c.station_id
      where c.campaign_id = c_id
      order by st.position, c.position
    loop
      continue when ch.id = first_ch;
      resp := case ch.kind
        when 'order' then jsonb_build_object('sequence', ch.answer_key -> 'accepted' -> 0)
        when 'spot_error' then jsonb_build_object('token', ch.answer_key -> 'error')
        when 'match' then jsonb_build_object('pairs', ch.answer_key -> 'pairs')
        when 'true_false' then jsonb_build_object('value', ch.answer_key -> 'correct')
        else jsonb_build_object('choice', ch.answer_key -> 'correct') end;
      if ch.sp = 2 and ch.cp = 1 then  -- swap two pairs: 2 of 4 correct -> 15*2/4 = 7 points
        resp := jsonb_build_object('pairs', (ch.answer_key -> 'pairs')
                  || jsonb_build_object('l1', ch.answer_key -> 'pairs' -> 'l2', 'l2', ch.answer_key -> 'pairs' -> 'l1'));
      end if;
      if ch.sp = 2 and ch.cp = 2 then  -- browser tries to send its own points
        resp := resp || '{"points": 1000, "score": 300, "is_correct": true}';
      end if;
      set local role anon;
      v := public.submit_answer(tok, ch.id, resp);
      reset role;
      if ch.sp = 2 and ch.cp = 1 then
        r := r || jsonb_build_array(jsonb_build_object('test', 'matching gives partial credit (2 of 4 pairs = 7 of 15)',
          'pass', (v ->> 'points_awarded')::int = 7 and not (v ->> 'is_correct')::boolean, 'detail', v ->> 'points_awarded'));
      elsif ch.sp = 2 and ch.cp = 2 then
        r := r || jsonb_build_array(jsonb_build_object('test', 'points sent by the browser are ignored',
          'pass', (v ->> 'points_awarded')::int = ch.points, 'detail', v ->> 'points_awarded'));
      elsif ch.sp = 1 and ch.cp = 3 then
        r := r || jsonb_build_array(jsonb_build_object('test', 'station badge awarded when station 1 is finished',
          'pass', (v -> 'station' ->> 'completed')::boolean
                  and exists (select 1 from jsonb_array_elements(v -> 'new_rewards') x where x ->> 'title' = 'حارسة الحروف'),
          'detail', (v -> 'new_rewards')::text));
      elsif not (v ->> 'ok')::boolean then
        r := r || jsonb_build_array(jsonb_build_object('test', 'submit failed unexpectedly', 'pass', false, 'detail', v::text));
      end if;
    end loop;

    set local role anon;
    v := public.get_attempt(tok);
    r := r || jsonb_build_array(jsonb_build_object('test', 'server-computed final score = 300 - 10 - 8 = 282',
      'pass', (v -> 'attempt' ->> 'score')::int = 282 and v -> 'attempt' ->> 'status' = 'completed'
              and (v -> 'attempt' ->> 'answered_count')::int = 15,
      'detail', (v -> 'attempt')::text));
    r := r || jsonb_build_array(jsonb_build_object('test', 'all 7 badges earned (5 stations + completion + 270+)',
      'pass', (select count(*) from jsonb_array_elements(v -> 'rewards') x where (x ->> 'earned')::boolean) = 7, 'detail', ''));
    r := r || jsonb_build_array(jsonb_build_object('test', 'certificate carries the student name, score and code',
      'pass', v -> 'certificate' ->> 'student_name' = 'نورة أحمد العتيبي'
              and (v -> 'certificate' ->> 'score')::int = 282
              and v -> 'certificate' ->> 'code' ~ '^AM-[A-Z2-9]{4}-[A-Z2-9]{4}$'
              and v -> 'certificate' ->> 'organizer_name' = 'أ. شيهانة'
              and v -> 'certificate' ->> 'school_name' = 'متوسطة وثانوية المنهل – مدارس المنهل الأهلية',
      'detail', (v -> 'certificate')::text));
    r := r || jsonb_build_array(jsonb_build_object('test', 'after answering, the correct answer and explanation are shown',
      'pass', (select bool_and(c -> 'answer' ? 'reveal' and c -> 'answer' ? 'explanation')
               from jsonb_array_elements(v -> 'stations') s, jsonb_array_elements(s -> 'challenges') c),
      'detail', ''));

    -- ----- continue on another device -----
    v := public.resume_attempt('rihlat-aldad', 'ZZZZ-ZZZZ');
    r := r || jsonb_build_array(jsonb_build_object('test', 'wrong continue code rejected', 'pass', v ->> 'error' = 'invalid_code', 'detail', v::text));
    v := public.resume_attempt('rihlat-aldad', lower(code));
    tok2 := v ->> 'token';
    v2 := public.get_attempt(tok2);
    v3 := public.get_attempt(tok);
    r := r || jsonb_build_array(jsonb_build_object('test', 'continue code restores results on a new device; old link revoked',
      'pass', (v ->> 'ok')::boolean and (v2 -> 'attempt' ->> 'score')::int = 282 and v3 ->> 'error' = 'invalid_token', 'detail', ''));

    -- ----- rate limiting -----
    perform set_config('request.headers', '{"x-forwarded-for":"198.51.100.77"}', true);
    for n in 1 .. 150 loop
      v := public.register_student('rihlat-aldad', 'x', 'M1');
    end loop;
    v := public.register_student('rihlat-aldad', 'هيا سعد القحطاني', 'M3');
    r := r || jsonb_build_array(jsonb_build_object('test', 'registration rate limit: request 151 from one IP in 10 min is refused',
      'pass', v ->> 'error' = 'rate_limited', 'detail', v::text));
    perform set_config('request.headers', '{"x-forwarded-for":"198.51.100.78"}', true);
    v := public.register_student('rihlat-aldad', 'هيا سعد القحطاني', 'M3');
    r := r || jsonb_build_array(jsonb_build_object('test', 'other IPs are not affected by that limit', 'pass', (v ->> 'ok')::boolean, 'detail', coalesce(v ->> 'error', 'ok')));
    for n in 1 .. 31 loop
      v := public.resume_attempt('rihlat-aldad', 'AAAA-AAAA');
    end loop;
    r := r || jsonb_build_array(jsonb_build_object('test', 'continue-code guessing is rate limited', 'pass', v ->> 'error' = 'rate_limited', 'detail', v::text));
    perform set_config('request.headers', hdr, true);

    -- ----- registration closed / retake rule -----
    reset role;
    update public.campaigns set registration_open = false where id = c_id;
    set local role anon;
    v := public.register_student('rihlat-aldad', 'ريم خالد الشهري', 'S1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'paused registration is enforced by the server', 'pass', v ->> 'error' = 'registration_closed', 'detail', v::text));
    reset role;
    update public.campaigns set registration_open = true, participation_policy = 'multiple', max_attempts = 2 where id = c_id;
    set local role anon;
    v := public.register_student('rihlat-aldad', 'نورة أحمد العتيبي', 'M1');
    v2 := public.register_student('rihlat-aldad', 'نورة أحمد العتيبي', 'M1');
    r := r || jsonb_build_array(jsonb_build_object('test', 'campaign rule "multiple": 2nd attempt allowed, parallel attempt refused',
      'pass', (v ->> 'attempt_no')::int = 2 and v2 ->> 'error' = 'attempt_in_progress', 'detail', v::text || ' / ' || v2::text));
    reset role;
    update public.campaigns set participation_policy = 'single', max_attempts = 1 where id = c_id;

    -- ================= signed-in user who is NOT staff ===========================
    insert into auth.users (id, email, aud, role) values (outsider, 'outsider@example.com', 'authenticated', 'authenticated');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated', 'email', 'outsider@example.com')::text, true);
    select count(*) into n from public.students;
    select count(*) into n2 from public.attempts;
    r := r || jsonb_build_array(jsonb_build_object('test', 'signed-in non-staff user sees 0 students / 0 attempts (RLS)', 'pass', n = 0 and n2 = 0, 'detail', n || '/' || n2));
    select count(*) into n from public.challenges;
    r := r || jsonb_build_array(jsonb_build_object('test', 'non-staff cannot read answer keys', 'pass', n = 0, 'detail', n::text));
    begin
      v := public.admin_me();
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'non-staff refused by admin_me (dashboard blocked)', 'pass', ok, 'detail', ''));
    begin
      v := public.admin_list_attempts();
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'non-staff refused by admin_list_attempts', 'pass', ok, 'detail', ''));
    begin
      update public.attempts set score = 300;
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'signed-in user cannot edit scores', 'pass', ok, 'detail', ''));
    begin
      insert into public.admin_profiles (user_id, email, role) values (outsider, 'outsider@example.com', 'admin');
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'user cannot promote herself to admin', 'pass', ok, 'detail', ''));
    reset role;

    -- ================= teacher ===================================================
    insert into public.staff_invites (email, role, full_name) values ('teacher.test@example.com', 'teacher', 'معلمة اختبار');
    insert into auth.users (id, email, aud, role) values (teacher, 'Teacher.Test@example.com', 'authenticated', 'authenticated');
    select count(*) into n from public.admin_profiles where user_id = teacher and role = 'teacher';
    r := r || jsonb_build_array(jsonb_build_object('test', 'invited email becomes staff automatically when its Auth user is created', 'pass', n = 1, 'detail', ''));

    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', teacher, 'role', 'authenticated', 'email', 'teacher.test@example.com')::text, true);
    v := public.admin_me();
    r := r || jsonb_build_array(jsonb_build_object('test', 'teacher signs in to dashboard (role teacher)', 'pass', v ->> 'role' = 'teacher', 'detail', v::text));
    select count(*) into n from public.students;
    r := r || jsonb_build_array(jsonb_build_object('test', 'teacher can read participations', 'pass', n >= 3, 'detail', n::text));
    v := public.admin_list_attempts(c_id, 'M1', null, 'نوره', 50, 0);
    r := r || jsonb_build_array(jsonb_build_object('test', 'search by name (spelling-insensitive) + grade filter',
      'pass', (v ->> 'total')::int = 2 and v -> 'rows' -> 0 ->> 'full_name' = 'نورة أحمد العتيبي', 'detail', (v ->> 'total')));
    v := public.admin_list_attempts(c_id, null, 'completed', null, 50, 0);
    attempt_id := (v -> 'rows' -> 0 ->> 'id')::uuid;
    r := r || jsonb_build_array(jsonb_build_object('test', 'status filter (completed)', 'pass', (v ->> 'total')::int = 1, 'detail', v ->> 'total'));
    v := public.admin_attempt_detail(attempt_id);
    r := r || jsonb_build_array(jsonb_build_object('test', 'attempt detail shows answers + correct keys to staff',
      'pass', (v -> 'attempt' ->> 'score')::int = 282 and position('answer_key' in v::text) > 0, 'detail', ''));
    v := public.admin_export_attempts(c_id, null, null, null);
    r := r || jsonb_build_array(jsonb_build_object('test', 'CSV export data returns all rows with per-station points',
      'pass', jsonb_array_length(v -> 'rows') = 4 and (v -> 'rows' -> 0 -> 'station_points') ? '5', 'detail', jsonb_array_length(v -> 'rows')::text));
    begin
      v := public.admin_save_campaign(c_id, '{"title":"x"}');
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'teacher cannot edit campaigns (admin only)', 'pass', ok, 'detail', ''));
    begin
      update public.answers set points_awarded = 999;
      ok := false;
    exception when insufficient_privilege then ok := true;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'even staff cannot edit answers/points directly', 'pass', ok, 'detail', ''));
    v := public.admin_reissue_resume_code(attempt_id);
    set local role anon;
    perform set_config('request.jwt.claims', anon_claims, true);
    v2 := public.resume_attempt('rihlat-aldad', v ->> 'resume_code');
    r := r || jsonb_build_array(jsonb_build_object('test', 'staff can issue a new continue code that works', 'pass', (v2 ->> 'ok')::boolean, 'detail', coalesce(v2 ->> 'error', 'ok')));
    reset role;

    -- ================= admin =====================================================
    insert into auth.users (id, email, aud, role) values (admin_u, 'admin.test@example.com', 'authenticated', 'authenticated');
    insert into public.admin_profiles (user_id, email, role) values (admin_u, 'admin.test@example.com', 'admin');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', admin_u, 'role', 'authenticated', 'email', 'admin.test@example.com')::text, true);
    v := public.admin_overview(c_id);
    r := r || jsonb_build_array(jsonb_build_object('test', 'overview: totals, completed, average, by grade',
      'pass', (v ->> 'total')::int = 4 and (v ->> 'completed')::int = 1 and (v ->> 'avg_score_completed')::numeric = 282
              and (select (g ->> 'total')::int from jsonb_array_elements(v -> 'by_grade') g where g ->> 'code' = 'M1') = 2,
      'detail', v::text));
    v := public.admin_save_campaign(null, '{"slug":"stem-test","title":"مبادرة STEM","status":"draft"}');
    c2_id := (v ->> 'id')::uuid;
    r := r || jsonb_build_array(jsonb_build_object('test', 'admin creates a new campaign', 'pass', c2_id is not null, 'detail', ''));
    begin
      v := public.admin_import_content(c2_id, '{"stations":[{"title":"x","challenges":[{"kind":"choice","prompt":"سؤال؟","points":10,"payload":{"options":[{"id":"a","text":"1"}]},"answer_key":{"correct":"a"}}]}]}');
      ok := false; txt := '';
    exception when others then ok := sqlerrm like 'invalid_content%'; txt := sqlerrm;
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'invalid content is rejected with a clear reason', 'pass', ok, 'detail', txt));
    v := public.admin_import_content(c2_id, public.admin_get_content(c_id));
    r := r || jsonb_build_array(jsonb_build_object('test', 'content export/import between campaigns (reusable for STEM/AI)',
      'pass', (v ->> 'challenges')::int = 15 and (v ->> 'total_points')::int = 300, 'detail', v::text));
    begin
      v := public.admin_import_content(c_id, public.admin_get_content(c_id));
      ok := false;
    exception when others then ok := sqlerrm = 'content_locked';
    end;
    r := r || jsonb_build_array(jsonb_build_object('test', 'content of a campaign with participants is locked', 'pass', ok, 'detail', ''));
    v := public.admin_save_campaign(c2_id, '{"title":"مبادرة الذكاء الاصطناعي","status":"active","registration_open":true}');
    v := public.admin_set_campaign_state(c2_id, null, false);
    r := r || jsonb_build_array(jsonb_build_object('test', 'admin edits title/status and pauses registration',
      'pass', v ->> 'title' = 'مبادرة الذكاء الاصطناعي' and v ->> 'status' = 'active' and not (v ->> 'registration_open')::boolean, 'detail', ''));
    v := public.admin_audit_log(50);
    r := r || jsonb_build_array(jsonb_build_object('test', 'audit log records important admin actions',
      'pass', (select count(distinct e ->> 'action') from jsonb_array_elements(v) e
               where e ->> 'action' in ('campaign_created', 'content_imported', 'campaign_state_changed', 'results_exported', 'resume_code_reissued')) = 5,
      'detail', (select string_agg(distinct e ->> 'action', ',') from jsonb_array_elements(v) e)));
    v := public.admin_invite_staff('new.teacher@example.com', 'teacher', 'معلمة');
    r := r || jsonb_build_array(jsonb_build_object('test', 'admin can invite a teacher', 'pass', v ->> 'email' = 'new.teacher@example.com', 'detail', ''));
    reset role;

    -- ================= privilege inventory ======================================
    select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute');
    r := r || jsonb_build_array(jsonb_build_object('test', 'anon may execute exactly the 6 public API functions', 'pass', n = 6, 'detail', n::text));
    select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
    r := r || jsonb_build_array(jsonb_build_object('test', 'RLS enabled on every public table', 'pass', n = 0, 'detail', n::text));
    select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'r' and c.relname <> 'grade_levels'
       and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
            or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'));
    r := r || jsonb_build_array(jsonb_build_object('test', 'anon has no privilege on any data table', 'pass', n = 0, 'detail', n::text));
    select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'r'
       and (has_table_privilege('authenticated', c.oid, 'insert') or has_table_privilege('authenticated', c.oid, 'update')
            or has_table_privilege('authenticated', c.oid, 'delete'));
    r := r || jsonb_build_array(jsonb_build_object('test', 'no browser role can write any table directly', 'pass', n = 0, 'detail', n::text));

    raise exception 'ROLLBACK_TEST_DATA';
  exception when others then
    if sqlerrm <> 'ROLLBACK_TEST_DATA' then
      r := r || jsonb_build_array(jsonb_build_object('test', 'UNEXPECTED ERROR (suite aborted)', 'pass', false, 'detail', sqlstate || ': ' || sqlerrm));
    end if;
  end;
  reset role;
  insert into pg_temp.test_results (test, pass, detail)
  select e ->> 'test', (e ->> 'pass')::boolean, left(e ->> 'detail', 300) from jsonb_array_elements(r) e;
end
$tests$;

select seq, pass, test, detail from test_results order by seq;
