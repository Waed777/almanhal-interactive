"""LOCAL END-TO-END TESTS (Playwright + Chrome) against the local build, the local
Supabase stand-in and a fresh local Postgres with all migrations applied.
Produces .local/e2e/results.json and screenshots. Usage: python3 -I e2e.py"""
import json, os, re, secrets, subprocess, sys, time, uuid, traceback
from playwright.sync_api import sync_playwright, expect

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT = os.path.join(ROOT, ".local/e2e")
os.makedirs(OUT, exist_ok=True)
PORT = 8787
BASE = f"http://127.0.0.1:{PORT}"
PSQL = ["psql", "-h", "/tmp", "-p", "5433", "-U", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1"]
CONTENT = json.load(open(os.path.join(ROOT, "content/campaigns/rihlat-aldad.json")))["content"]
RESULTS = []


def sql(q, db="ami"):
    p = subprocess.run(PSQL + ["-d", db, "-tA", "-c", q], capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError(p.stderr)
    return p.stdout.strip()


def record(name, ok, detail=""):
    RESULTS.append({"test": name, "pass": bool(ok), "detail": str(detail)[:300]})
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail and not ok else ""), flush=True)


def check(name, fn):
    try:
        d = fn()
        record(name, True, d or "")
    except Exception as e:  # noqa
        record(name, False, f"{type(e).__name__}: {e}")


# ---------------------------------------------------------------- setup
subprocess.run(PSQL + ["-d", "postgres", "-c", "drop database if exists ami", "-c", "create database ami"], check=True, capture_output=True)
subprocess.run(PSQL + ["-d", "ami", "-f", os.path.join(ROOT, "scripts/local/supabase_stub.sql")], check=True, capture_output=True)
for f in sorted(os.listdir(os.path.join(ROOT, "supabase/migrations"))):
    subprocess.run(PSQL + ["-d", "ami", "-f", os.path.join(ROOT, "supabase/migrations", f)], check=True, capture_output=True)

users = {}
for email, role in [("admin@local.test", "admin"), ("teacher@local.test", "teacher"), ("outsider@local.test", None)]:
    uid = str(uuid.uuid4())
    users[email] = {"id": uid, "password": secrets.token_urlsafe(12)}
    sql(f"insert into auth.users (id, email, aud, role) values ('{uid}', '{email}', 'authenticated', 'authenticated')")
    if role:
        sql(f"insert into public.admin_profiles (user_id, email, full_name, role) values ('{uid}', '{email}', '{'مسؤولة الاختبار' if role == 'admin' else 'معلمة الاختبار'}', '{role}')")
users_file = os.path.join(OUT, "users.json")
json.dump(users, open(users_file, "w"))

server = subprocess.Popen([sys.executable, "-I", os.path.join(ROOT, "scripts/local/api_server.py"), os.path.join(ROOT, ".local/dist"), str(PORT), users_file],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
time.sleep(1.2)

IPHONE = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True,
          "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"}
ANDROID = {"viewport": {"width": 412, "height": 915}, "device_scale_factor": 2.6, "is_mobile": True, "has_touch": True,
           "user_agent": "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"}
DESKTOP = {"viewport": {"width": 1280, "height": 800}}

console_errors = []


EXPECTED_HTTP_ERRORS = ("fonts.googleapis.com", "fonts.gstatic.com")


def watch(page, label, allow=()):
    def on_console(m):
        # "Failed to load resource" lines are checked through on_response (which knows the URL)
        if m.type == "error" and "Failed to load resource" not in m.text:
            console_errors.append(f"{label}: {m.text}")
    def on_response(r):
        if r.status >= 400 and not any(x in r.url for x in EXPECTED_HTTP_ERRORS + tuple(allow)):
            console_errors.append(f"{label}: HTTP {r.status} {r.url}")
    page.on("console", on_console)
    page.on("response", on_response)
    page.on("pageerror", lambda e: console_errors.append(f"{label} pageerror: {e}"))


def shot(page, name, full=False):
    page.screenshot(path=os.path.join(OUT, f"{name}.png"), full_page=full)


def no_overflow(page):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1] + 1, f"horizontal overflow {w}"
    return f"{w}"


def find_challenge(prompt):
    for st in CONTENT["stations"]:
        for ch in st["challenges"]:
            if ch["prompt"] == prompt:
                return st, ch
    raise AssertionError(f"unknown prompt {prompt}")


def answer_current(page, wrong=False, use_hint=False, partial_match=False):
    prompt = page.locator("article h2").first.inner_text().strip()
    st, ch = find_challenge(prompt)
    p, k = ch["payload"], ch["answer_key"]
    btn = lambda name: page.get_by_role("button", name=name, exact=True)
    if use_hint and ch.get("hint"):
        page.get_by_role("button", name="تلميح").click()
        expect(page.get_by_text(ch["hint"])).to_be_visible()
    kind = ch["kind"]
    if kind == "true_false":
        btn(("خطأ" if k["correct"] else "صواب") if wrong else ("صواب" if k["correct"] else "خطأ")).click()
    elif kind in ("choice", "complete"):
        target = next(o for o in p["options"] if (o["id"] != k["correct"] if wrong else o["id"] == k["correct"]))
        btn(target["text"]).click()
    elif kind == "order":
        texts = {t["id"]: t["text"] for t in p["tokens"]}
        for tid in k["accepted"][0]:
            btn(texts[tid]).click()
    elif kind == "spot_error":
        btn(next(t["text"] for t in p["tokens"] if t["id"] == k["error"])).click()
    elif kind == "match":
        L = {x["id"]: x["text"] for x in p["left"]}
        R = {x["id"]: x["text"] for x in p["right"]}
        pairs = dict(k["pairs"])
        if partial_match:
            a, b = list(pairs)[:2]
            pairs[a], pairs[b] = pairs[b], pairs[a]
        for l, r in pairs.items():
            btn(L[l]).click()
            btn(R[r]).click()
    page.get_by_role("button", name="تحقّقي من إجابتي").click()
    expect(page.locator("[role=status]").filter(has_text=re.compile("نقطة|لا نقاط"))).to_be_visible(timeout=15000)
    return st, ch


def advance(page):
    for name in ["التحدي التالي", "إنهاء المحطة"]:
        b = page.get_by_role("button", name=re.compile(name))
        if b.count():
            b.first.click()
            break
    page.wait_for_timeout(150)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--disable-gpu"])

    # ============ 1. student journey on an iPhone-sized screen =============
    ctx = browser.new_context(**IPHONE, locale="ar-SA", accept_downloads=True)
    page = ctx.new_page()
    watch(page, "iphone")

    def t_home():
        page.goto(BASE + "/")
        expect(page.get_by_role("heading", name="اليوم العالمي للغة العربية", level=1).first).to_be_visible()
        expect(page.get_by_role("heading", name="رحلة الضاد")).to_be_visible()
        expect(page.get_by_text("لغتي هويتي… وحروفي كنوزي").first).to_be_visible()
        foot = page.locator("footer")
        expect(foot.get_by_text("متوسطة وثانوية المنهل", exact=True)).to_be_visible()
        expect(foot).to_contain_text("مديرة القسم: أ. نورة الصويلح")
        expect(foot).to_contain_text("رائدة النشاط: أ. شهانة زميع")
        assert page.title() == "اليوم العالمي للغة العربية | Al Manhal Interactive", page.title()
        for old in ("شيهانة", "المنهل الأهلية"):
            assert old not in page.content(), old
        expect(page.get_by_text("15 تحديًا").first).to_be_visible()
        expect(page.get_by_text("300 نقطة").first).to_be_visible()
        expect(page.get_by_alt_text("شعار مدارس المنهل — النشاط الطلابي")).to_be_visible()
        assert "عبدالله" not in page.content() and "المحيسن" not in page.content()
        shot(page, "01-home-iphone", True)
        return no_overflow(page)
    check("Home page lists the active initiative (iPhone 390px)", t_home)

    def t_campaign():
        page.get_by_role("link", name=re.compile("ادخلي المبادرة")).click()
        page.wait_for_url(BASE + "/c/rihlat-aldad")
        expect(page.get_by_text("النشاط الطلابي · رائدة النشاط: أ. شهانة زميع").first).to_be_visible()
        expect(page.get_by_role("heading", name="اليوم العالمي للغة العربية")).to_be_visible()
        expect(page.get_by_text("ضمن رحلة الضاد").first).to_be_visible()
        expect(page.locator("footer")).to_contain_text("مديرة القسم: أ. نورة الصويلح")
        expect(page.get_by_role("heading", name="خطوات المشاركة")).to_be_visible()
        expect(page.get_by_text("شهادة إلكترونية").first).to_be_visible()
        page.wait_for_timeout(600)
        page.mouse.wheel(0, 600)
        page.wait_for_timeout(200)
        cta = page.get_by_role("link", name=re.compile("ابدئي المشاركة"))
        geo = cta.evaluate("el => { const bar = el.closest('.fixed').getBoundingClientRect(); const b = el.getBoundingClientRect(); return {barBottom: bar.bottom, vh: innerHeight, h: b.height}; }")
        assert abs(geo["barBottom"] - geo["vh"]) <= 1, f"bar not pinned to the bottom: {geo}"
        assert geo["h"] >= 48, f"CTA too short to tap: {geo}"
        shot(page, "02-campaign-iphone", True)
        return no_overflow(page)
    check("Initiative page shows official identity, features and steps", t_campaign)

    def t_validation():
        page.get_by_role("link", name=re.compile("ابدئي المشاركة")).click()
        page.wait_for_url(re.compile("/register"))
        page.get_by_role("button", name="ابدئي الرحلة").click()
        expect(page.get_by_text("اكتبي اسمك الكامل.")).to_be_visible()
        expect(page.get_by_text("اختاري صفك.")).to_be_visible()
        page.get_by_label("الاسم الكامل", exact=True).fill("نورة 22")
        expect(page.get_by_text("استخدمي الحروف فقط")).to_be_visible()
        page.get_by_label("الاسم الكامل", exact=True).fill("نورة")
        expect(page.get_by_text("اكتبي اسمين على الأقل")).to_be_visible()
        shot(page, "03-register-validation-iphone")
    check("Registration form validates name and grade before sending", t_validation)

    state = {}

    def t_register():
        page.get_by_label("الاسم الكامل", exact=True).fill("نورة أحمد العتيبي")
        page.get_by_label("الصف", exact=True).select_option("M2")
        page.get_by_role("button", name="ابدئي الرحلة").click()
        expect(page.get_by_role("heading", name=re.compile("أهلًا بكِ يا نورة"))).to_be_visible()
        code = page.locator("p.select-all").inner_text().strip()
        assert re.fullmatch(r"[A-Z2-9]{4}-[A-Z2-9]{4}", code), code
        state["code"] = code
        n = sql("select count(*) from students s join attempts a on a.student_id = s.id where s.full_name = 'نورة أحمد العتيبي' and s.grade_code = 'M2'")
        assert n == "1", n
        ls = page.evaluate("() => Object.keys(localStorage)")
        assert ls == ["ami.attempt.rihlat-aldad"], ls
        stored = page.evaluate("() => localStorage.getItem('ami.attempt.rihlat-aldad')")
        assert "score" not in stored and "answers" not in stored
        shot(page, "04-registered-iphone")
        return f"code {code}; saved in Supabase; browser keeps only the token"
    check("Registration saves the student in the database and returns a continue code", t_register)

    def t_station1():
        page.get_by_role("button", name="انطلقي إلى المحطة الأولى").click()
        expect(page.get_by_role("heading", name="بوابة الحروف")).to_be_visible()
        shot(page, "05-station-intro-iphone")
        page.get_by_role("button", name="لنبدأ الرحلة").click()
        answer_current(page, wrong=True, use_hint=True)          # 1.1 wrong on purpose
        expect(page.get_by_text("الإجابة الصحيحة:")).to_be_visible()
        expect(page.get_by_text("لا نقاط هذه المرة")).to_be_visible()
        shot(page, "06-feedback-wrong-iphone")
        advance(page)
        answer_current(page)
        expect(page.get_by_text("+15 نقطة")).to_be_visible()
        shot(page, "07-feedback-correct-iphone")
        advance(page)
        answer_current(page)
        advance(page)
        expect(page.get_by_role("heading", name=re.compile("أتممتِ محطة «بوابة الحروف»"))).to_be_visible()
        expect(page.get_by_text("وسام حارسة الحروف")).to_be_visible()
        shot(page, "08-station-done-badge-iphone")
        score = sql("select score from attempts order by started_at desc limit 1")
        assert score == "30", score
        return "score after station 1 = 30 (server)"
    check("Instant correction, hints, encouragement, points and station badge", t_station1)

    def t_reload_resume():
        page.get_by_role("button", name="المحطة التالية").click()
        page.get_by_role("button", name="ابدئي المحطة").click()
        answer_current(page, partial_match=True)                 # 2.1 match 2/4 -> 7
        expect(page.get_by_text(re.compile("2 من 4 أزواج"))).to_be_visible()
        advance(page)
        page.close()
        p2 = ctx.new_page()
        watch(p2, "iphone-reopen")
        p2.goto(BASE + "/c/rihlat-aldad")
        expect(p2.get_by_role("link", name=re.compile("تابعي رحلتك يا نورة"))).to_be_visible()
        p2.get_by_role("link", name=re.compile("تابعي رحلتك")).click()
        expect(p2.locator("header").get_by_text("37")).to_be_visible()
        expect(p2.locator("article h2")).to_have_text(CONTENT["stations"][1]["challenges"][1]["prompt"])
        state["page"] = p2
        return "closed tab, reopened: score 37 and position restored from Supabase"
    check("Results survive closing and reopening the page", t_reload_resume)
    page = state.get("page", page)

    def t_offline():
        ctx.set_offline(True)
        page.wait_for_timeout(200)
        expect(page.get_by_text(re.compile("لا يوجد اتصال بالإنترنت"))).to_be_visible()
        _, ch = find_challenge(page.locator("article h2").first.inner_text().strip())
        page.get_by_role("button", name=next(o["text"] for o in ch["payload"]["options"] if o["id"] == ch["answer_key"]["correct"]), exact=True).click()
        page.get_by_role("button", name="تحقّقي من إجابتي").click()
        expect(page.get_by_text("تعذّر الاتصال بالخادم")).to_be_visible(timeout=30000)
        shot(page, "09-offline-iphone")
        ctx.set_offline(False)
        expect(page.locator("[role=status]").filter(has_text="+15 نقطة")).to_be_visible(timeout=20000)
        n = sql("select count(*) from answers")
        assert n == "5", n
        return "answer kept while offline and re-sent automatically when back online"
    check("Connection loss during an answer is handled and recovered", t_offline)

    def t_finish():
        advance(page)
        while True:
            if page.get_by_role("button", name="اعرضي نتيجتي وشهادتي").count():
                page.get_by_role("button", name="اعرضي نتيجتي وشهادتي").click()
                break
            if page.get_by_role("button", name="المحطة التالية").count():
                page.get_by_role("button", name="المحطة التالية").click()
                continue
            if page.get_by_role("button", name="ابدئي المحطة").count():
                page.get_by_role("button", name="ابدئي المحطة").click()
                continue
            st, ch = answer_current(page)
            if st["position"] == 3 and ch["position"] == 1:
                shot(page, "10-order-challenge-iphone")
            if st["position"] == 4 and ch["position"] == 1:
                shot(page, "11-spot-error-iphone")
            advance(page)
        page.wait_for_url(re.compile("/result"))
        expect(page.get_by_text("من 300 نقطة")).to_be_visible()
        expect(page.locator("section").get_by_text("282", exact=True)).to_be_visible()
        img = page.get_by_alt_text(re.compile("شهادة إتمام رحلة الضاد"))
        expect(img).to_be_visible(timeout=15000)
        nat = img.evaluate("i => [i.naturalWidth, i.naturalHeight]")
        assert nat == [1600, 1131], nat
        img.screenshot(path=os.path.join(OUT, "12b-certificate.png"))
        expect(page.locator("header").first).to_be_visible()
        shot(page, "12-result-iphone", True)
        db = sql("select score || '/' || status || '/' || (certificate_code is not null) from attempts where answered_count = 15")
        assert db == "282/completed/true", db
        badges = sql("select count(*) from attempt_rewards")
        assert badges == "7", badges
        return "UI 282/300 = DB 282 (300 − 10 wrong − 8 partial match); 7 badges; 1600×1131 certificate"
    check("Full journey completes with server-computed score, badges and certificate", t_finish)

    def t_cert_download():
        with page.expect_download() as d:
            page.get_by_role("button", name="حفظ الشهادة صورةً").click()
        path = d.value.path()
        head = open(path, "rb").read(8)
        assert head.startswith(b"\x89PNG"), head
        return f"downloaded {d.value.suggested_filename}"
    check("Certificate can be saved as a PNG image", t_cert_download)

    def t_resume_code():
        c2 = browser.new_context(**ANDROID, locale="ar-SA")
        p = c2.new_page()
        watch(p, "android")
        p.goto(BASE + "/c/rihlat-aldad/register?resume=1")
        p.get_by_label("رمز المتابعة").fill(state["code"].lower().replace("-", ""))
        p.get_by_role("button", name="متابعة رحلتي").click()
        p.wait_for_url(re.compile("/result"))
        expect(p.get_by_text("من 300 نقطة")).to_be_visible()
        shot(p, "13-result-android-resume", True)
        no_overflow(p)
        c2.close()
        return "another device (Android 412px) restored the finished journey with the continue code"
    check("Continue code restores results on a second device", t_resume_code)

    def t_duplicate():
        c3 = browser.new_context(**ANDROID, locale="ar-SA")
        p = c3.new_page()
        p.goto(BASE + "/c/rihlat-aldad/register")
        p.get_by_label("الاسم الكامل", exact=True).fill("نوره احمد العتيبى")
        p.get_by_label("الصف", exact=True).select_option("M2")
        p.get_by_role("button", name="ابدئي الرحلة").click()
        expect(p.get_by_text("هذا الاسم مسجّل مسبقًا")).to_be_visible()
        shot(p, "14-duplicate-android")
        c3.close()
    check("Duplicate registration (spelling variant) is refused by the server", t_duplicate)

    def t_tamper():
        c = browser.new_context(**IPHONE)
        p = c.new_page()
        p.goto(BASE + "/c/rihlat-aldad/register")
        p.get_by_label("الاسم الكامل", exact=True).fill("ريم خالد الشهري")
        p.get_by_label("الصف", exact=True).select_option("S1")
        p.get_by_role("button", name="ابدئي الرحلة").click()
        expect(p.get_by_role("heading", name=re.compile("أهلًا بكِ"))).to_be_visible()
        first = sql("select c.id from challenges c join stations s on s.id = c.station_id join campaigns k on k.id = c.campaign_id where k.slug = 'rihlat-aldad' and s.position = 1 and c.position = 1")
        r = p.evaluate("""async (first) => {
          const tok = JSON.parse(localStorage.getItem('ami.attempt.rihlat-aldad')).token;
          const h = {apikey: 'local-test-publishable-key', 'Content-Type': 'application/json'};
          const post = (fn, body) => fetch('/rest/v1/rpc/' + fn, {method:'POST', headers:h, body: JSON.stringify(body)});
          const a = await post('submit_answer', {p_token: tok, p_challenge_id: first, p_response: {value: false, points: 999, score: 300, is_correct: true}}).then(r=>r.json());
          const b = await post('admin_list_attempts', {}).then(r=>r.status);
          const c = await post('get_attempt', {p_token: 'x'.repeat(43)}).then(r=>r.json());
          const d = await post('admin_overview', {}).then(r=>r.status);
          return {a: {ok: a.ok, is_correct: a.is_correct, points: a.points_awarded, score: a.score}, b, c: c.error, d};
        }""", first)
        assert r["a"] == {"ok": True, "is_correct": False, "points": 0, "score": 0}, r
        assert r["b"] == 403 and r["d"] == 403 and r["c"] == "invalid_token", r
        db = sql("select a.score from attempts a join students s on s.id = a.student_id where s.full_name = 'ريم خالد الشهري'")
        assert db == "0", db
        c.close()
        return json.dumps(r, ensure_ascii=False)
    check("Browser tampering: fake points ignored, admin API refused, forged token refused", t_tamper)

    def t_deeplinks():
        c4 = browser.new_context(**DESKTOP)
        p = c4.new_page()
        for path_, needle in [("/c/rihlat-aldad", "خطوات المشاركة"), ("/c/rihlat-aldad/register", "الاسم الكامل"), ("/c/no-such-thing", "لم نجد هذه المبادرة"), ("/some/unknown/page", "الصفحة غير موجودة")]:
            resp = p.goto(BASE + path_)
            assert resp.status == 200, (path_, resp.status)
            expect(p.get_by_text(needle).first).to_be_visible()
        hdr = p.goto(BASE + "/c/rihlat-aldad").headers
        assert "content-security-policy" in hdr and "frame-ancestors 'none'" in hdr["content-security-policy"], hdr
        shot(p, "15-campaign-desktop", True)
        c4.close()
        return "direct links served by SPA fallback (200) with security headers from netlify.toml"
    check("Direct links for each initiative work (no 404) and carry security headers", t_deeplinks)

    def t_db_down():
        c5 = browser.new_context(**IPHONE)
        p = c5.new_page()
        p.route("**/rest/v1/rpc/**", lambda route: route.abort())
        p.goto(BASE + "/")
        expect(p.get_by_text("تعذّر الاتصال بالخادم")).to_be_visible(timeout=30000)
        shot(p, "16-db-unreachable-iphone")
        p.unroute("**/rest/v1/rpc/**")
        p.get_by_role("button", name="إعادة المحاولة").click()
        expect(p.get_by_role("heading", name="رحلة الضاد")).to_be_visible()
        p.route("**/rest/v1/rpc/**", lambda route: route.fulfill(status=503, body="{}"))
        p.goto(BASE + "/c/rihlat-aldad")
        expect(p.get_by_text("حدث خطأ في الخادم")).to_be_visible(timeout=30000)
        c5.close()
        return "network failure and HTTP 503 both show a clear message with retry"
    check("Database/API failure states", t_db_down)

    def t_sizes():
        res = []
        for w, h in [(320, 640), (375, 667), (768, 1024), (1440, 900)]:
            c = browser.new_context(viewport={"width": w, "height": h})
            p = c.new_page()
            for path_ in ["/", "/c/rihlat-aldad", "/c/rihlat-aldad/register", "/admin"]:
                p.goto(BASE + path_)
                p.wait_for_load_state("networkidle")
                no_overflow(p)
            shot(p, f"17-admin-login-{w}")
            c.close()
            res.append(f"{w}px ok")
        return ", ".join(res)
    check("No horizontal overflow at 320 / 375 / 768 / 1440 px", t_sizes)
    ctx.close()

    # ============ 2. admin dashboard =============
    def login(p, email, pw_):
        p.goto(BASE + "/admin")
        p.get_by_label("البريد الإلكتروني").fill(email)
        p.get_by_label("كلمة المرور").fill(pw_)
        p.get_by_role("button", name="دخول").click()

    def t_guard():
        c = browser.new_context(**DESKTOP)
        p = c.new_page()
        calls = []
        p.on("request", lambda r: calls.append(r.url) if "/rpc/admin_" in r.url else None)
        p.goto(BASE + "/admin/attempts")
        expect(p.get_by_role("heading", name="دخول لوحة الإدارة")).to_be_visible()
        assert p.url.endswith("/admin/login"), p.url
        assert not calls, calls
        login(p, "admin@local.test", "wrong-password")
        expect(p.get_by_text("البريد الإلكتروني أو كلمة المرور غير صحيحة")).to_be_visible()
        c.close()
        return "visitor sees only the login form; no admin data requested"
    check("Admin dashboard is not shown to visitors", t_guard)

    def t_outsider():
        c = browser.new_context(**DESKTOP)
        p = c.new_page()
        login(p, "outsider@local.test", users["outsider@local.test"]["password"])
        expect(p.get_by_text("هذا الحساب لا يملك صلاحية الدخول إلى لوحة الإدارة")).to_be_visible()
        assert p.evaluate("() => localStorage.getItem('ami.staff.session')") is None
        shot(p, "18-admin-forbidden")
        c.close()
        return "server refused a valid non-staff account; session removed"
    check("A signed-in non-staff user cannot enter the dashboard", t_outsider)

    def t_teacher():
        c = browser.new_context(**DESKTOP, accept_downloads=True)
        p = c.new_page()
        watch(p, "teacher")
        login(p, "teacher@local.test", users["teacher@local.test"]["password"])
        expect(p.get_by_role("heading", name="نظرة عامة")).to_be_visible()
        expect(p.get_by_text("إجمالي المشاركات")).to_be_visible()
        assert p.get_by_role("link", name="الفريق", exact=True).count() == 0
        shot(p, "19-admin-overview-teacher", True)
        p.get_by_role("link", name="المشاركات", exact=True).click()
        p.get_by_placeholder("بحث بالاسم أو رمز الشهادة").fill("نوره")
        expect(p.get_by_role("cell", name="نورة أحمد العتيبي")).to_be_visible()
        p.get_by_label("الصف", exact=True).select_option("S1")
        expect(p.get_by_text("لا توجد مشاركات مطابقة")).to_be_visible()
        p.get_by_label("الصف", exact=True).select_option("M2")
        expect(p.get_by_role("cell", name="نورة أحمد العتيبي")).to_be_visible()
        shot(p, "20-admin-attempts", True)
        with p.expect_download() as d:
            p.get_by_role("button", name="تصدير CSV").click()
        text = open(d.value.path(), encoding="utf-8").read()
        assert text.startswith("\ufeff") and "نورة أحمد العتيبي" in text and "282" in text, text[:200]
        p.get_by_role("cell", name="نورة أحمد العتيبي").click()
        expect(p.get_by_text("المحطة 2: بستان المعاني")).to_be_visible()
        expect(p.get_by_text("إجابتها:").first).to_be_visible()
        shot(p, "21-admin-attempt-detail", True)
        p.get_by_role("link", name="المبادرات", exact=True).click()
        assert p.get_by_role("button", name="إيقاف التسجيل").count() == 0
        c.close()
        return "overview, search (spelling-insensitive), grade filter, detail with answers, CSV with Arabic BOM"
    check("Teacher: statistics, table, search, filters, details, CSV export", t_teacher)

    def t_admin():
        c = browser.new_context(**DESKTOP, accept_downloads=True)
        p = c.new_page()
        watch(p, "admin", allow=("/rpc/admin_import_content",))
        login(p, "admin@local.test", users["admin@local.test"]["password"])
        expect(p.get_by_role("heading", name="نظرة عامة")).to_be_visible()
        p.get_by_role("link", name="المبادرات", exact=True).click()
        p.get_by_role("button", name="إيقاف التسجيل").click()
        expect(p.get_by_text("التسجيل متوقف")).to_be_visible()
        pub = browser.new_context(**IPHONE).new_page()
        pub.goto(BASE + "/c/rihlat-aldad/register")
        expect(pub.get_by_text("التسجيل في هذه المبادرة متوقف حاليًا")).to_be_visible()
        p.get_by_role("button", name="تفعيل التسجيل").click()
        expect(p.get_by_text("التسجيل مفتوح")).to_be_visible()
        pub.reload()
        expect(pub.get_by_label("الاسم الكامل", exact=True)).to_be_visible()
        with p.expect_download() as d:
            p.get_by_role("link", name="تعديل").first.click()
            p.get_by_role("button", name="تصدير المحتوى JSON").click()
        exported = open(d.value.path(), encoding="utf-8").read()
        assert '"answer_key"' in exported
        expect(p.get_by_text("أُقفل تعديل المحتوى")).to_be_visible()
        p.get_by_role("link", name="المبادرات", exact=True).first.click()
        p.get_by_role("link", name="مبادرة جديدة").click()
        p.get_by_label("عنوان المبادرة").fill("أسبوع العلوم STEM")
        p.get_by_label("الرابط المختصر (إنجليزي)").fill("stem-week")
        p.get_by_role("button", name="حفظ").click()
        expect(p.get_by_text("تم حفظ المبادرة.")).to_be_visible()
        p.get_by_label("الوصف").fill("مبادرة تجريبية للتحقق من إعادة استخدام المنصة.")
        p.get_by_role("button", name="حفظ").click()
        expect(p.get_by_text("تم حفظ المبادرة.")).to_be_visible()
        p.locator("textarea[dir=ltr]").fill(exported)
        p.get_by_role("button", name="تحقق واستيراد").click()
        expect(p.get_by_text(re.compile("تم استيراد المحتوى: 5 محطات، 15 تحديًا، 300 نقطة"))).to_be_visible()
        p.locator("textarea[dir=ltr]").fill('{"stations":[{"title":"ab","challenges":[{"kind":"choice","prompt":"سؤال؟","points":5,"payload":{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]},"answer_key":{"correct":"z"}}]}]}')
        p.get_by_role("button", name="تحقق واستيراد").click()
        expect(p.get_by_text(re.compile("answer_key.correct must be an option id"))).to_be_visible()
        shot(p, "22-admin-campaign-edit", True)
        p.get_by_role("link", name="السجل", exact=True).click()
        for a in ["تصدير النتائج", "استيراد محتوى", "تغيير حالة/تسجيل مبادرة", "إنشاء مبادرة"]:
            expect(p.get_by_text(a).first).to_be_visible()
        shot(p, "23-admin-audit")
        p.get_by_role("link", name="الفريق", exact=True).click()
        p.get_by_placeholder("email@example.com").fill("new.teacher@local.test")
        p.get_by_role("button", name="إضافة").click()
        expect(p.get_by_text("حُفظت الدعوة")).to_be_visible()
        shot(p, "24-admin-team")
        p.get_by_role("button", name="خروج").click()
        expect(p.get_by_role("heading", name="دخول لوحة الإدارة")).to_be_visible()
        c.close()
        return "pause/resume registration (verified on public page), create + edit initiative, export/import content, invalid content rejected, audit log, team invite, sign-out"
    check("Admin: initiatives, registration switch, content import, audit, team", t_admin)

    def t_admin_mobile():
        c = browser.new_context(**IPHONE)
        p = c.new_page()
        login(p, "admin@local.test", users["admin@local.test"]["password"])
        expect(p.get_by_role("heading", name="نظرة عامة")).to_be_visible()
        no_overflow(p)
        shot(p, "25-admin-overview-iphone", True)
        p.get_by_role("link", name="المشاركات", exact=True).click()
        expect(p.get_by_text("نورة أحمد العتيبي").first).to_be_visible()
        no_overflow(p)
        shot(p, "26-admin-attempts-iphone", True)
        c.close()
    check("Admin dashboard usable on a phone", t_admin_mobile)

    record("No JavaScript errors in the browser console", not console_errors, "; ".join(console_errors[:5]))
    browser.close()

server.terminate()
json.dump(RESULTS, open(os.path.join(OUT, "results.json"), "w"), ensure_ascii=False, indent=1)
passed = sum(r["pass"] for r in RESULTS)
print(f"\n{passed}/{len(RESULTS)} passed")
