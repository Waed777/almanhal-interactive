"""LOCAL TESTING ONLY — a tiny stand-in for Supabase (PostgREST RPC + GoTrue token
endpoints) in front of the local Postgres that has the real migrations applied, plus a
static file server that mimics netlify.toml (SPA redirect + security headers).

It switches to role anon/authenticated and sets request.jwt.claims / request.headers
exactly like Supabase does, so RLS, grants and the SQL functions behave as in production.

Usage: python3 -I api_server.py <dist_dir> <port> <users.json>
users.json: {"email": {"id": "...", "password": "..."}} (generated per test run, never committed)
"""
import base64, hashlib, hmac, json, os, re, secrets, subprocess, sys, time, tomllib
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

DIST, PORT, USERS_FILE = sys.argv[1], int(sys.argv[2]), sys.argv[3]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
API_KEY = "local-test-publishable-key"
SECRET = secrets.token_bytes(32)
PSQL = ["psql", "-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "ami", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"]
USERS = json.load(open(USERS_FILE))
REFRESH = {}

with open(os.path.join(ROOT, "netlify.toml"), "rb") as fh:
    NETLIFY = tomllib.load(fh)
HEADERS = {}
for h in NETLIFY.get("headers", []):
    if h["for"] == "/*":
        HEADERS.update(h["values"])

ARGTYPES = {}


def b64(d: bytes) -> str:
    return base64.urlsafe_b64encode(d).rstrip(b"=").decode()


def make_jwt(claims: dict) -> str:
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps(claims).encode())
    sig = b64(hmac.new(SECRET, f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{head}.{body}.{sig}"


def read_jwt(tok: str):
    try:
        head, body, sig = tok.split(".")
        good = b64(hmac.new(SECRET, f"{head}.{body}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(good, sig):
            return None
        claims = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        return claims if claims.get("exp", 0) > time.time() else None
    except Exception:
        return None


def dollar(s: str) -> str:
    tag = "q" + secrets.token_hex(6)
    return f"${tag}${s}${tag}$"


def run_sql(script: str):
    p = subprocess.run(PSQL + ["-v", "VERBOSITY=verbose"], input="\\set VERBOSITY verbose\n" + script, capture_output=True, text=True)
    return p.returncode, p.stdout, p.stderr


def arg_types(fn: str):
    if fn not in ARGTYPES:
        code, out, _ = run_sql(
            "select coalesce(json_agg(json_build_object('n', n, 't', t)), '[]') from ("
            " select unnest(proargnames) n, unnest(string_to_array(oidvectortypes(proargtypes), ', ')) t"
            f" from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and proname = {dollar(fn)}) x;"
        )
        ARGTYPES[fn] = {r["n"]: r["t"] for r in json.loads(out.strip() or "[]")} if code == 0 else None
    return ARGTYPES[fn]


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send(self, status, body=b"", ctype="application/json", extra=None):
        if isinstance(body, (dict, list)) or body is None:
            body = json.dumps(body).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    # ---------------- static (Netlify mimic) ----------------
    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/rest/") or path.startswith("/auth/"):
            return self.send(405, {"message": "method not allowed"})
        f = os.path.normpath(os.path.join(DIST, path.lstrip("/")))
        if not f.startswith(os.path.abspath(DIST)) or not os.path.isfile(f):
            f = os.path.join(DIST, "index.html")  # [[redirects]] /* -> /index.html 200
        ctype = {
            ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
            ".svg": "image/svg+xml", ".json": "application/json",
        }.get(os.path.splitext(f)[1], "application/octet-stream")
        self.send(200, open(f, "rb").read(), ctype, HEADERS)

    # ---------------- API ----------------
    def do_POST(self):
        u = urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        if self.headers.get("apikey") != API_KEY:
            return self.send(401, {"message": "Invalid API key"})
        if u.path == "/auth/v1/token":
            return self.token(parse_qs(u.query).get("grant_type", [""])[0], raw)
        if u.path == "/auth/v1/logout":
            return self.send(204, b"")
        m = re.fullmatch(r"/rest/v1/rpc/([a-z_]+)", u.path)
        if not m:
            return self.send(404, {"message": "not found"})
        return self.rpc(m.group(1), raw)

    def token(self, grant, raw):
        data = json.loads(raw or b"{}")
        if grant == "password":
            user = USERS.get((data.get("email") or "").lower())
            if not user or not hmac.compare_digest(user["password"], data.get("password") or ""):
                return self.send(400, {"code": 400, "error_code": "invalid_credentials", "msg": "Invalid login credentials"})
            email = data["email"].lower()
        elif grant == "refresh_token":
            email = REFRESH.pop(data.get("refresh_token") or "", None)
            if not email:
                return self.send(400, {"code": 400, "error_code": "refresh_token_not_found", "msg": "Invalid Refresh Token"})
            user = USERS[email]
        else:
            return self.send(400, {"msg": "unsupported grant"})
        now = int(time.time())
        ttl = int(os.environ.get("LOCAL_JWT_TTL", "3600"))
        access = make_jwt({"sub": user["id"], "email": email, "role": "authenticated", "aud": "authenticated", "exp": now + ttl})
        rt = secrets.token_urlsafe(24)
        REFRESH[rt] = email
        return self.send(200, {"access_token": access, "refresh_token": rt, "expires_in": ttl, "expires_at": now + ttl,
                               "token_type": "bearer", "user": {"id": user["id"], "email": email}})

    def rpc(self, fn, raw):
        auth = self.headers.get("Authorization", "")
        role, claims = "anon", {"role": "anon"}
        if auth.startswith("Bearer "):
            c = read_jwt(auth[7:])
            if not c:
                return self.send(401, {"code": "PGRST301", "message": "JWT expired"})
            role, claims = "authenticated", c
        types = arg_types(fn)
        if types is None or (not types and fn not in ("list_campaigns", "admin_me", "admin_list_campaigns", "admin_list_staff")):
            if types is None:
                return self.send(404, {"code": "PGRST202", "message": f"Could not find the function public.{fn}"})
        try:
            args = json.loads(raw or b"{}")
        except Exception:
            return self.send(400, {"message": "bad json"})
        parts = []
        for k, v in args.items():
            if k not in types:
                return self.send(404, {"code": "PGRST202", "message": f"Could not find the function public.{fn} with argument {k}"})
            t = types[k]
            if v is None:
                parts.append(f"{k} => null::{t}")
            elif t == "jsonb":
                parts.append(f"{k} => {dollar(json.dumps(v))}::jsonb")
            else:
                parts.append(f"{k} => {dollar(v if isinstance(v, str) else json.dumps(v))}::{t}")
        fwd = self.headers.get("X-Forwarded-For") or self.client_address[0]
        req_headers = {"x-forwarded-for": fwd, "user-agent": self.headers.get("User-Agent", "")}
        script = (
            "begin;\n"
            f"set local role {role};\n"
            f"select set_config('request.jwt.claims', {dollar(json.dumps(claims))}, true) \\g /dev/null\n"
            f"select set_config('request.headers', {dollar(json.dumps(req_headers))}, true) \\g /dev/null\n"
            f"select to_jsonb(public.{fn}({', '.join(parts)}));\n"
            "commit;\n"
        )
        code, out, err = run_sql(script)
        if code != 0:
            m = re.search(r"ERROR:\s+([0-9A-Z]{5}):\s+(.*)", err)
            sqlstate, msg = (m.group(1), m.group(2).strip()) if m else ("XX000", err.strip())
            status = 403 if sqlstate == "42501" else 404 if sqlstate == "P0002" else 409 if sqlstate == "23505" else 400
            return self.send(status, {"code": sqlstate, "message": msg, "details": None, "hint": None})
        lines = [l for l in out.splitlines() if l.strip()]
        return self.send(200, lines[-1] if lines else "null")


if __name__ == "__main__":
    print(f"local api+static on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
