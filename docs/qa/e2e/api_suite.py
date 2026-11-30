#!/usr/bin/env python3
"""Independent QA API suite for the mentoring platform (card 13).

Black box: talks HTTP to the SPA origin (Vite proxy) exactly like the browser,
never imports or runs the developers' tests. Python 3.9+, standard library only.

  QA_BASE=http://localhost:15173 \
  QA_RESET_CMD='docker compose -p qamp -f docker-compose.qa.yml exec -T backend sh -c "php artisan migrate:fresh --force && php artisan cache:clear"' \
  QA_THROTTLE_RESET_CMD='docker compose ... exec -T backend php artisan cache:clear' \
  python3 docs/qa/e2e/api_suite.py

QA_RESET_CMD (optional) wipes the database and the throttle cache. It runs before
every phase so the 10-registrations-per-hour limit and the login lockout do not
leak between cases. Without it the suite still runs but later phases may be
throttled and report failures.

Evidence: docs/qa/evidence/<run-id>/results.json, results.md, requests.log
(every request and response, passwords redacted). Exit code 1 if any case fails.
"""
import http.cookiejar
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

BASE = os.environ.get("QA_BASE", "http://localhost:15173").rstrip("/")
RESET = os.environ.get("QA_RESET_CMD", "")
THROTTLE_RESET = os.environ.get("QA_THROTTLE_RESET_CMD", "")
RUN_ID = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "evidence", RUN_ID)
os.makedirs(OUT, exist_ok=True)
LOG = open(os.path.join(OUT, "requests.log"), "w")
RESULTS = []
PW = "secret-pass-1"


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def reset(label):
    LOG.write("\n##### RESET before %s\n" % label)
    if RESET:
        r = subprocess.run(RESET, shell=True, capture_output=True, text=True)
        LOG.write("reset exit=%s\n" % r.returncode)
        time.sleep(1)


def reset_throttle(label):
    LOG.write("\n##### THROTTLE CACHE RESET before %s\n" % label)
    if THROTTLE_RESET:
        subprocess.run(THROTTLE_RESET, shell=True, capture_output=True, text=True)
        time.sleep(1)


class Client:
    """A browser-like client: cookie jar + XSRF header + SPA Origin."""

    def __init__(self, name):
        self.name = name
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def cookie(self, key):
        for c in self.jar:
            if c.name == key:
                return urllib.parse.unquote(c.value)
        return None

    def csrf(self):
        self.req("GET", "/sanctum/csrf-cookie")

    def req(self, method, path, body=None, origin=True, xsrf=True, raw_cookie=None):
        headers = {"Accept": "application/json"}
        if origin:
            headers["Origin"] = BASE
            headers["Referer"] = BASE + "/"
        if xsrf and self.cookie("XSRF-TOKEN"):
            headers["X-XSRF-TOKEN"] = self.cookie("XSRF-TOKEN")
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if raw_cookie:
            headers["Cookie"] = raw_cookie
        rq = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
        try:
            resp = self.op.open(rq, timeout=30)
            status, hdrs, text = resp.status, resp.headers, resp.read().decode()
        except urllib.error.HTTPError as e:
            status, hdrs, text = e.code, e.headers, e.read().decode()
        try:
            js = json.loads(text) if text else None
        except ValueError:
            js = None
        shown = json.dumps(body) if body is not None else ""
        shown = shown.replace(PW, "***")
        LOG.write("[%s] %s %s %s\n  -> %s %s\n" % (self.name, method, path, shown, status, text[:600].replace("\n", " ")))
        return status, hdrs, js

    def register(self, name, email, role, tz, password=PW, extra=None):
        self.csrf()
        b = {"name": name, "email": email, "password": password, "password_confirmation": password, "role": role, "timezone": tz}
        b.update(extra or {})
        return self.req("POST", "/api/register", b)

    def login(self, email, password=PW):
        self.csrf()
        return self.req("POST", "/api/login", {"email": email, "password": password})


def case(cid, title, area, status, expected, fn):
    """Run fn() -> (ok, actual). Record result with evidence text."""
    t0 = time.time()
    try:
        ok, actual = fn()
    except Exception as e:  # noqa: BLE001
        ok, actual = False, "exception: %r" % e
    RESULTS.append({"id": cid, "title": title, "area": area, "card_status": status,
                    "expected": expected, "actual": str(actual)[:500], "result": "PASS" if ok else "FAIL",
                    "ms": int((time.time() - t0) * 1000)})
    LOG.write("=== %s %s -> %s | %s\n" % (cid, title, "PASS" if ok else "FAIL", str(actual)[:300]))
    print("%-10s %-4s %s" % (cid, "PASS" if ok else "FAIL", title))


def blocked(cid, title, area, card, expected):
    RESULTS.append({"id": cid, "title": title, "area": area, "card_status": "WAITING " + card,
                    "expected": expected, "actual": "not executable on current main", "result": "BLOCKED", "ms": 0})


def S(r):  # status of a response tuple
    return r[0]


def first_dst_transition(tzname, days=330):
    """UTC instant of the next DST change of tzname within `days` (None if none)."""
    z = ZoneInfo(tzname)
    start = datetime.now(timezone.utc) + timedelta(days=3)
    prev = start.astimezone(z).utcoffset()
    t = start
    for _ in range(days * 24):
        t += timedelta(hours=1)
        cur = t.astimezone(z).utcoffset()
        if cur != prev:
            return t.replace(minute=0, second=0, microsecond=0)
    return None


def main():
    now = datetime.now(timezone.utc)
    day = (now + timedelta(days=14)).replace(hour=0, minute=0, second=0, microsecond=0)

    # ------------------------------------------------------------------ PHASE 1: accounts
    reset("phase 1 accounts")
    ana, bia, guest = Client("ana"), Client("bia"), Client("guest")
    guest.csrf()
    r = ana.register("Ana Mentor", "Ana@Example.com", "mentor", "Europe/Lisbon")
    case("AUTH-01", "Register mentor returns 201 and signs in; email stored lowercase", "auth", "NOW",
         "201, data.email=ana@example.com, no password in body", lambda: (
             S(r) == 201 and r[2]["data"]["email"] == "ana@example.com" and "password" not in json.dumps(r[2]), "%s %s" % (S(r), r[2])))
    r = bia.register("Bia Mentee", "bia@example.com", "mentee", "America/Sao_Paulo")
    case("AUTH-02", "Register mentee returns 201", "auth", "NOW", "201 role=mentee", lambda: (S(r) == 201 and r[2]["data"]["role"] == "mentee", S(r)))
    r = ana.req("GET", "/api/user")
    case("AUTH-03", "Session restored by GET /api/user after register", "auth", "NOW", "200 same user", lambda: (S(r) == 200 and r[2]["data"]["name"] == "Ana Mentor", S(r)))

    def dup():
        c = Client("dup")
        x = c.register("X", "ANA@example.com", "mentee", "UTC")
        return S(x) == 422 and "email" in x[2]["errors"], "%s %s" % (S(x), x[2])
    case("AUTH-04", "Duplicate email is rejected case-insensitively", "auth", "NOW", "422 on email", dup)

    for cid, title, kw, field in [
        ("AUTH-05", "Invalid role rejected", dict(role="admin", tz="UTC"), "role"),
        ("AUTH-06", "Invalid time zone rejected", dict(role="mentee", tz="Mars/Base"), "timezone"),
    ]:
        def f(kw=kw, field=field):
            c = Client("v")
            x = c.register("X", "v%d@example.com" % int(time.time() * 1000 % 100000), kw["role"], kw["tz"])
            return S(x) == 422 and field in x[2]["errors"], "%s %s" % (S(x), x[2])
        case(cid, title, "auth", "NOW", "422 on " + field, f)

    def pw(email, password, label):
        def f():
            c = Client("pw")
            x = c.register("X", email, "mentee", "UTC", password=password)
            return S(x) == 422 and "password" in x[2]["errors"], "%s %s" % (S(x), label)
        return f
    case("AUTH-07", "Password shorter than 8 rejected", "auth", "NOW", "422 on password", pw("p1@example.com", "short", "short"))
    case("AUTH-08", "Password over 72 bytes rejected (80 ASCII chars)", "auth", "NOW", "422", pw("p2@example.com", "a" * 80, "80 bytes"))
    case("AUTH-09", "Password over 72 BYTES rejected even if under 72 chars (40 x 'é' = 80 bytes)", "auth", "NOW", "422", pw("p3@example.com", "é" * 40, "80 bytes in 40 chars"))
    case("AUTH-10", "Password mismatch rejected", "auth", "NOW", "422", lambda: (
        lambda x: (S(x) == 422 and "password" in x[2]["errors"], S(x)))(
        (lambda c: (c.csrf(), c.req("POST", "/api/register", {"name": "X", "email": "p4@example.com", "password": PW, "password_confirmation": "different-1", "role": "mentee", "timezone": "UTC"}))[1])(Client("pm"))))

    def mass():
        c = Client("mass")
        x = c.register("Mass", "mass@example.com", "mentee", "UTC", extra={"id": 999, "is_admin": True, "email_verified_at": "2020-01-01"})
        return S(x) == 201 and x[2]["data"]["id"] != 999 and "is_admin" not in x[2]["data"], "%s %s" % (S(x), x[2])
    case("SEC-01", "Mass assignment: extra id/is_admin ignored on register", "security", "NOW", "201, id != 999", mass)

    reset_throttle("SEC-02 (register limit is 10/h/IP)")

    def xss_name():
        c = Client("xss")
        x = c.register("<script>alert(1)</script>", "xss@example.com", "mentee", "UTC")
        return S(x) in (201, 422), "%s name echoed as plain JSON string (SPA must escape): %s" % (S(x), x[2])
    case("SEC-02", "HTML in name is accepted/rejected without server error (escaping is the SPA's job, see UI-05)", "security", "NOW", "201 or 422, never 500", xss_name)

    r = ana.req("GET", "/api/user")
    case("AUTH-11", "GET /api/user as guest -> 401 with JSON", "auth", "NOW", "401 Unauthenticated.", lambda: (lambda x: (S(x) == 401 and x[2]["message"] == "Unauthenticated.", S(x)))(guest.req("GET", "/api/user")))

    def role_change():
        res = []
        for v in ("mentor", None, ""):
            res.append(S(bia.req("PATCH", "/api/user", {"role": v})))
        me = bia.req("GET", "/api/user")
        return res == [422, 422, 422] and me[2]["data"]["role"] == "mentee", "%s role=%s" % (res, me[2]["data"]["role"])
    case("AUTH-12", "Role cannot be changed (value, null, empty all 422) - privilege escalation guard", "auth", "NOW", "422 x3, role unchanged", role_change)

    def patch_tz():
        a = bia.req("PATCH", "/api/user", {"timezone": "Asia/Calcutta"})
        b = bia.req("PATCH", "/api/user", {"timezone": "America/Sao_Paulo", "name": "Bia M."})
        bad = bia.req("PATCH", "/api/user", {"timezone": "Nowhere/City"})
        return S(a) == 200 and a[2]["data"]["timezone"] == "Asia/Calcutta" and S(b) == 200 and S(bad) == 422, "%s %s %s" % (S(a), S(b), S(bad))
    case("AUTH-13", "PATCH /api/user changes name and timezone (legacy alias accepted, invalid rejected)", "auth", "NOW", "200,200,422", patch_tz)

    def email_ignored():
        x = bia.req("PATCH", "/api/user", {"email": "hacker@example.com"})
        me = bia.req("GET", "/api/user")
        return me[2]["data"]["email"] == "bia@example.com", "PATCH %s, email now %s" % (S(x), me[2]["data"]["email"])
    case("AUTH-14", "Email cannot be changed through PATCH /api/user (not in v1)", "auth", "NOW", "email unchanged", email_ignored)

    def csrf_missing():
        c = Client("nocsrf")
        x = c.req("POST", "/api/login", {"email": "bia@example.com", "password": PW}, xsrf=False)
        return S(x) == 419, S(x)
    case("SEC-03", "POST without CSRF token -> 419", "security", "NOW", "419", csrf_missing)

    def not_spa_origin():
        c = Client("evil")
        c.csrf()
        x = c.req("POST", "/api/login", {"email": "bia@example.com", "password": PW}, origin=False)
        return S(x) in (400, 419), "%s %s" % (S(x), x[2])
    case("SEC-04", "Login without SPA Origin/Referer is refused (400 per docs, 419 also acceptable)", "security", "NOW", "400/419, no session", not_spa_origin)

    def login_ok_and_generic():
        c = Client("l1")
        ok = c.login("BIA@example.com")
        wrong_pw = Client("l2").login("bia@example.com", "nope-nope-1")
        no_user = Client("l3").login("nobody@example.com", "nope-nope-1")
        same = wrong_pw[2]["message"] == no_user[2]["message"] and S(wrong_pw) == S(no_user) == 422
        return S(ok) == 200 and same, "ok=%s wrong=%s unknown=%s same_msg=%s" % (S(ok), S(wrong_pw), S(no_user), same)
    case("AUTH-15", "Login works (email case-insensitive); wrong password and unknown email give identical 422 (no user enumeration)", "auth", "NOW", "200 + identical 422s", login_ok_and_generic)

    def sqli_login():
        x = Client("sqli").login("' OR 1=1 --", "x")
        y = Client("sqli2").login("bia@example.com' --", "x")
        return S(x) == 422 and S(y) == 422, "%s %s" % (S(x), S(y))
    case("SEC-05", "SQL-injection strings in login email -> 422, never 200/500", "security", "NOW", "422,422", sqli_login)

    def logout_invalidates():
        c = Client("lo")
        c.login("bia@example.com")
        stolen = "; ".join("%s=%s" % (k.name, k.value) for k in c.jar)
        lo = c.req("POST", "/api/logout")
        after = c.req("GET", "/api/user")
        replay = Client("replay").req("GET", "/api/user", raw_cookie=stolen)
        return S(lo) == 204 and S(after) == 401 and S(replay) == 401, "logout=%s after=%s replayed-cookie=%s" % (S(lo), S(after), S(replay))
    case("AUTH-16", "Logout -> 204; session unusable afterwards, also when the old cookie is replayed", "auth", "NOW", "204, 401, 401", logout_invalidates)
    case("AUTH-17", "Logout as guest -> 401", "auth", "NOW", "401", lambda: (lambda x: (S(x) == 401, S(x)))(guest.req("POST", "/api/logout")))

    # ------------------------------------------------------------------ PHASE 2: profiles
    reset("phase 2 profiles")
    ana, bia, carl, guest = Client("ana"), Client("bia"), Client("carl"), Client("guest")
    ana.register("Ana Mentor", "ana@example.com", "mentor", "Europe/Lisbon")
    bia.register("Bia Mentee", "bia@example.com", "mentee", "America/Sao_Paulo")
    carl.register("Carl Mentor", "carl@example.com", "mentor", "Asia/Tokyo")
    guest.csrf()
    anaid = ana.req("GET", "/api/user")[2]["data"]["id"]
    biaid = bia.req("GET", "/api/user")[2]["data"]["id"]
    carlid = carl.req("GET", "/api/user")[2]["data"]["id"]

    r = ana.req("GET", "/api/profile")
    case("PRF-01", "Own profile exists from registration with missing_fields", "profile", "NOW", "200, all empty, missing_fields has 6 keys for mentor",
         lambda: (S(r) == 200 and len(r[2]["data"]["missing_fields"]) == 6 and r[2]["data"]["currency"] == "EUR", r[2]["data"]["missing_fields"]))
    full = {"bio": "Backend dev", "skills": ["Laravel", "PHP"], "experience_level": "senior", "hourly_price_cents": 4500,
            "avatar_url": "https://example.com/a.png", "links": [{"label": "GH", "url": "https://github.com/ana"}]}
    r = ana.req("PATCH", "/api/profile", full)
    case("PRF-02", "PATCH full profile; skills lowercased in order; missing_fields empty", "profile", "NOW", "200",
         lambda: (S(r) == 200 and r[2]["data"]["skills"] == ["laravel", "php"] and r[2]["data"]["missing_fields"] == [], S(r)))
    r = ana.req("PATCH", "/api/profile", {"bio": "New bio"})
    case("PRF-03", "PATCH is partial (other fields kept)", "profile", "NOW", "price still 4500", lambda: (S(r) == 200 and r[2]["data"]["hourly_price_cents"] == 4500 and r[2]["data"]["skills"] == ["laravel", "php"], S(r)))
    r = ana.req("PUT", "/api/profile", {"bio": "Only bio"})
    case("PRF-04", "PUT replaces: omitted fields cleared", "profile", "NOW", "price null, skills []", lambda: (S(r) == 200 and r[2]["data"]["hourly_price_cents"] is None and r[2]["data"]["skills"] == [], S(r)))
    ana.req("PATCH", "/api/profile", full)

    def price_types():
        out = {}
        for label, v in [("string", "4500"), ("bool", True), ("float", 45.5), ("float-int", 4500.0), ("negative", -1), ("too big", 1000001)]:
            out[label] = S(ana.req("PATCH", "/api/profile", {"hourly_price_cents": v}))
        ok = all(s == 422 for s in out.values())
        edge = [S(ana.req("PATCH", "/api/profile", {"hourly_price_cents": v})) for v in (0, 1000000)]
        ana.req("PATCH", "/api/profile", {"hourly_price_cents": 4500})
        return ok and edge == [200, 200], "%s boundaries(0,1000000)=%s" % (out, edge)
    case("PRF-05", "Price must be a JSON integer 0..1,000,000 (string/bool/float/negative/over-max -> 422; boundaries OK)", "profile", "NOW", "all 422; 0 and 1000000 accepted", price_types)
    case("PRF-06", "Mentee cannot set hourly price (422); null is ignored", "profile", "NOW", "422 / 200", lambda: (
        lambda a, b: (S(a) == 422 and S(b) == 200, "%s %s" % (S(a), S(b))))(bia.req("PATCH", "/api/profile", {"hourly_price_cents": 100}), bia.req("PATCH", "/api/profile", {"hourly_price_cents": None})))

    def bad_values():
        cases = {
            "avatar http": {"avatar_url": "http://x.com/a.png"},
            "avatar js": {"avatar_url": "javascript:alert(1)"},
            "link js": {"links": [{"label": "x", "url": "javascript:alert(1)"}]},
            "link data": {"links": [{"label": "x", "url": "data:text/html,<script>1</script>"}]},
            "6 links": {"links": [{"label": "x", "url": "https://a.com/%d" % i} for i in range(6)]},
            "link extra key": {"links": [{"label": "x", "url": "https://a.com", "evil": 1}]},
            "dup skills": {"skills": ["php", "PHP"]},
            "21 skills": {"skills": ["s%d" % i for i in range(21)]},
            "skill 51 chars": {"skills": ["x" * 51]},
            "skills object": {"skills": {"a": "b"}},
            "bad level": {"experience_level": "guru"},
            "bio 2001": {"bio": "x" * 2001},
        }
        res = {k: S(ana.req("PATCH", "/api/profile", v)) for k, v in cases.items()}
        return all(s == 422 for s in res.values()), {k: s for k, s in res.items() if s != 422} or "all 422"
    case("PRF-07", "Profile validation: https-only URLs, javascript:/data: rejected, size limits, duplicates, bad enum", "profile", "NOW", "all 422", bad_values)

    def bio_edge():
        x = ana.req("PATCH", "/api/profile", {"bio": "x" * 2000})
        y = ana.req("PATCH", "/api/profile", {"bio": "<img src=x onerror=alert(1)> 'quote\" é中"})
        ok = S(x) == 200 and S(y) == 200 and "<img" in y[2]["data"]["bio"]
        ana.req("PATCH", "/api/profile", {"bio": "Backend dev"})
        return ok, "2000 chars ok=%s; markup stored verbatim (SPA must escape; see UI-05)" % S(x)
    case("PRF-08", "Bio boundary 2000 ok; HTML/unicode stored verbatim", "profile", "NOW", "200,200", bio_edge)

    r = guest.req("GET", "/api/users/%d/profile" % anaid)
    case("PRF-09", "Public mentor profile visible to guests; no email, no missing_fields", "profile", "NOW", "200",
         lambda: (S(r) == 200 and "email" not in r[2]["data"] and "missing_fields" not in r[2]["data"] and "upcoming_slots" in r[2]["data"], S(r)))

    def mentee_hidden():
        a = guest.req("GET", "/api/users/%d/profile" % biaid)
        b = guest.req("GET", "/api/users/99999/profile")
        c = ana.req("GET", "/api/users/%d/profile" % biaid)
        return S(a) == 404 and S(b) == 404 and a[2] == b[2] and S(c) == 200 and "email" not in c[2]["data"], "guest->mentee %s, unknown %s, same body=%s, signed-in %s" % (S(a), S(b), a[2] == b[2], S(c))
    case("PRF-10", "Mentee profile: guests get 404 identical to unknown id (no probing); signed-in users see it", "profile", "NOW", "404/404 same body/200", mentee_hidden)
    case("PRF-11", "Non-numeric profile id -> 404, not 500", "profile", "NOW", "404", lambda: (lambda x: (S(x) == 404, S(x)))(guest.req("GET", "/api/users/abc/profile")))
    case("PRF-12", "Guest on /api/profile -> 401", "profile", "NOW", "401", lambda: (lambda x: (S(x) == 401, S(x)))(guest.req("GET", "/api/profile")))

    # ------------------------------------------------------------------ PHASE 3: slots + search
    reset("phase 3 slots")
    ana, bia, carl, dee, guest = Client("ana"), Client("bia"), Client("carl"), Client("dee"), Client("guest")
    ana.register("Ana Mentor", "ana@example.com", "mentor", "Europe/Lisbon")
    bia.register("Bia Mentee", "bia@example.com", "mentee", "America/Sao_Paulo")
    carl.register("Carl Mentor", "carl@example.com", "mentor", "Asia/Tokyo")
    dee.register("Dee Mentor", "dee@example.com", "mentor", "UTC")
    guest.csrf()
    anaid = ana.req("GET", "/api/user")[2]["data"]["id"]
    ana.req("PATCH", "/api/profile", {"skills": ["Laravel", "PHP"], "hourly_price_cents": 4500, "bio": "Backend dev"})
    carl.req("PATCH", "/api/profile", {"skills": ["Vue", "PHP"], "hourly_price_cents": 2000, "bio": "x" * 250})

    d8 = day + timedelta(hours=13)  # 13:00Z two weeks out
    def slot(c, s, e, **k):
        return c.req("POST", "/api/me/slots", {"starts_at": s, "ends_at": e})
    brz = timezone(timedelta(hours=-3))
    r1 = slot(ana, d8.astimezone(brz).isoformat(), (d8 + timedelta(minutes=90)).astimezone(brz).isoformat())
    case("SLT-01", "Create slot sent with a -03:00 offset is stored as the same instant in UTC", "slots", "NOW", "201, starts_at == %s" % iso(d8),
         lambda: (S(r1) == 201 and r1[2]["data"]["starts_at"] == iso(d8) and r1[2]["data"]["duration_minutes"] == 90, r1[2]))
    inst = r1[2]["data"]["starts_at"]
    sid1 = r1[2]["data"]["id"]
    s1_start = datetime.strptime(inst, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    s1_end = s1_start + timedelta(minutes=90)
    case("SLT-02", "Overlapping slot (same mentor) rejected, message names conflicting slot", "slots", "NOW", "422 on starts_at", lambda: (
        lambda x: (S(x) == 422 and "starts_at" in x[2]["errors"] and str(sid1) in x[2]["message"], x[2]["message"] if x[2] else S(x)))(
        slot(ana, iso(s1_start + timedelta(minutes=30)), iso(s1_end + timedelta(minutes=30)))))
    case("SLT-03", "Adjacent slots allowed (end is exclusive)", "slots", "NOW", "201", lambda: (lambda x: (S(x) == 201, S(x)))(slot(ana, iso(s1_end), iso(s1_end + timedelta(hours=1)))))
    case("SLT-04", "Same instant in a different offset still overlaps", "slots", "NOW", "422", lambda: (
        lambda x: (S(x) == 422, S(x)))(slot(ana, s1_start.astimezone(timezone(timedelta(hours=9))).isoformat(), s1_end.astimezone(timezone(timedelta(hours=9))).isoformat())))
    case("SLT-05", "Another mentor may take the same time (overlap is per mentor)", "slots", "NOW", "201", lambda: (lambda x: (S(x) == 201, S(x)))(slot(dee, iso(s1_start), iso(s1_end))))

    def invalid_slots():
        f = (day + timedelta(days=3)).replace(hour=10)
        cases = {
            "no offset": (f.strftime("%Y-%m-%dT%H:%M:%S"), f.strftime("%Y-%m-%dT%H:%M:%S")),
            "seconds": (iso(f + timedelta(seconds=30)), iso(f + timedelta(hours=1))),
            "past": (iso(now - timedelta(days=1)), iso(now - timedelta(days=1) + timedelta(hours=1))),
            "now+1min is in the past of next minute?": None,
            "366 days": (iso(now + timedelta(days=366)), iso(now + timedelta(days=366, hours=1))),
            "14 min": (iso(f), iso(f + timedelta(minutes=14))),
            "12h01": (iso(f), iso(f + timedelta(hours=12, minutes=1))),
            "end<start": (iso(f + timedelta(hours=2)), iso(f + timedelta(hours=1))),
            "end==start": (iso(f), iso(f)),
            "garbage": ("tomorrow", "later"),
        }
        res = {}
        for k, v in cases.items():
            if v:
                res[k] = S(slot(ana, v[0], v[1]))
        return all(s == 422 for s in res.values()), res
    case("SLT-06", "Slot validation: no offset, seconds, past, >365d, <15min, >12h, end<=start, garbage", "slots", "NOW", "all 422", invalid_slots)

    def slot_bounds():
        f = (day + timedelta(days=5)).replace(hour=10)
        a = slot(ana, iso(f), iso(f + timedelta(minutes=15)))
        b = slot(ana, iso(f + timedelta(hours=1)), iso(f + timedelta(hours=13)))
        far = (now + timedelta(days=364)).replace(second=0, microsecond=0)
        c = slot(ana, iso(far), iso(far + timedelta(hours=1)))
        return (S(a), S(b), S(c)) == (201, 201, 201), (S(a), S(b), S(c))
    case("SLT-07", "Boundaries accepted: exactly 15 min, exactly 12 h, 364 days ahead", "slots", "NOW", "201 x3", slot_bounds)

    # DST / midnight edge cases (Lisbon)
    tr = first_dst_transition("Europe/Lisbon")
    if tr:
        a = slot(ana, iso(tr - timedelta(minutes=30)), iso(tr + timedelta(minutes=60)))
        case("DST-01", "Slot spanning the next Lisbon DST change (%s) is stored by instant; duration is real elapsed time" % iso(tr), "timezone", "NOW",
             "201, duration_minutes=90", lambda: (S(a) == 201 and a[2]["data"]["duration_minutes"] == 90, a[2]))
        z = ZoneInfo("Europe/Lisbon")
        wall = (tr + timedelta(days=1, hours=3)).astimezone(z).replace(hour=0, minute=0)
        b = slot(ana, wall.isoformat(), (wall + timedelta(hours=1)).isoformat())
        case("DST-02", "Local-midnight slot in Lisbon after the change: UTC value is the local midnight converted with the new offset", "timezone", "NOW",
             "starts_at == local midnight converted to UTC", lambda: (S(b) == 201 and b[2]["data"]["starts_at"] == iso(wall), b[2]))
    mid = slot(ana, iso(day + timedelta(days=9, hours=23, minutes=30)), iso(day + timedelta(days=10, minutes=30)))
    case("DST-03", "Slot crossing UTC midnight keeps both days correct", "timezone", "NOW", "201, ends next day", lambda: (S(mid) == 201 and mid[2]["data"]["ends_at"][:10] != mid[2]["data"]["starts_at"][:10], mid[2]))

    def utc_everywhere():
        lst = guest.req("GET", "/api/mentors/%d/slots" % anaid)
        bad = [s for s in lst[2]["data"] if not (s["starts_at"].endswith("Z") and s["ends_at"].endswith("Z"))]
        return S(lst) == 200 and not bad and len(lst[2]["data"]) > 3, "%d slots, non-UTC=%s" % (len(lst[2]["data"]), bad)
    case("DST-04", "API returns every instant in UTC ('Z') regardless of mentor zone or offset sent", "timezone", "NOW", "all Z", utc_everywhere)

    def patch_move():
        f = (day + timedelta(days=20)).replace(hour=10)
        n = slot(ana, iso(f), iso(f + timedelta(hours=1)))
        sid = n[2]["data"]["id"]
        a = ana.req("PATCH", "/api/me/slots/%d" % sid, {"ends_at": iso(f + timedelta(hours=2))})
        b = ana.req("PATCH", "/api/me/slots/%d" % sid, {"status": "booked", "starts_at": iso(f), "ends_at": iso(f + timedelta(hours=2))})
        c = ana.req("PATCH", "/api/me/slots/%d" % sid, {})
        d = ana.req("PATCH", "/api/me/slots/%d" % sid, {"starts_at": iso(s1_start), "ends_at": iso(s1_end)})
        return S(a) == 200 and a[2]["data"]["duration_minutes"] == 120 and S(b) == 422 and S(c) == 422 and S(d) == 422, "resize=%s status-set=%s empty=%s move-onto-other=%s" % (S(a), S(b), S(c), S(d))
    case("SLT-08", "PATCH resizes; cannot set status; empty body and move-onto-another-slot rejected", "slots", "NOW", "200,422,422,422", patch_move)

    def ownership():
        a = carl.req("PATCH", "/api/me/slots/%d" % sid1, {"ends_at": iso(s1_end + timedelta(minutes=15))})
        b = carl.req("DELETE", "/api/me/slots/%d" % sid1)
        c = carl.req("DELETE", "/api/me/slots/999999")
        d = bia.req("DELETE", "/api/me/slots/%d" % sid1)
        e = guest.req("DELETE", "/api/me/slots/%d" % sid1)
        still = guest.req("GET", "/api/mentors/%d/slots" % anaid)
        present = any(s["id"] == sid1 for s in still[2]["data"])
        return (S(a), S(b), S(c), S(d), S(e)) == (403, 403, 404, 403, 401) and present, (S(a), S(b), S(c), S(d), S(e), "slot still present=%s" % present)
    case("PERM-01", "Slot ownership (IDOR): other mentor 403, unknown 404, mentee 403, guest 401; slot untouched", "permissions", "NOW", "403,403,404,403,401", ownership)

    def roles():
        r = [S(bia.req("GET", "/api/me/slots")), S(bia.req("POST", "/api/me/slots", {"starts_at": iso(day + timedelta(days=40)), "ends_at": iso(day + timedelta(days=40, hours=1))})),
             S(guest.req("GET", "/api/me/slots")), S(guest.req("POST", "/api/me/slots", {}))]
        return r == [403, 403, 401, 401], r
    case("PERM-02", "Mentor-only endpoints: mentee 403, guest 401", "permissions", "NOW", "403,403,401,401", roles)

    def mine():
        a = ana.req("GET", "/api/me/slots?per_page=100")
        ids = [s["id"] for s in a[2]["data"]]
        c = carl.req("GET", "/api/me/slots?per_page=100")
        return S(a) == 200 and sid1 in ids and all(s["mentor_id"] == anaid for s in a[2]["data"]) and S(c) == 200 and sid1 not in [s["id"] for s in c[2]["data"]], "%d own slots, no leakage" % len(ids)
    case("SLT-09", "GET /api/me/slots lists only the caller's slots", "slots", "NOW", "no leakage between mentors", mine)

    def window():
        a = ana.req("GET", "/api/me/slots?from=%s&to=%s" % (urllib.parse.quote(iso(s1_start)), urllib.parse.quote(iso(s1_end))))
        b = ana.req("GET", "/api/me/slots?from=%s&to=%s" % (urllib.parse.quote(iso(s1_start + timedelta(minutes=1))), urllib.parse.quote(iso(s1_end))))
        bad = [S(ana.req("GET", "/api/me/slots?per_page=%s" % v)) for v in (0, 101)]
        return [s["id"] for s in a[2]["data"]] == [sid1] and sid1 not in [s["id"] for s in b[2]["data"]] and bad == [422, 422], "from inclusive, per_page bounds %s" % bad
    case("SLT-10", "Window filter: 'from' inclusive, 'to' exclusive; per_page 1..100", "slots", "NOW", "ok", window)

    case("PUB-01", "Public slot list: open + future only, earliest first, guest allowed", "slots", "NOW", "200 sorted asc", lambda: (
        lambda x: (S(x) == 200 and [s["starts_at"] for s in x[2]["data"]] == sorted(s["starts_at"] for s in x[2]["data"]), S(x)))(guest.req("GET", "/api/mentors/%d/slots" % anaid)))
    case("PUB-02", "Public slot list for a mentee id / unknown id / non-numeric -> 404", "slots", "NOW", "404 x3", lambda: (
        lambda r: (r == [404, 404, 404], r))([S(guest.req("GET", "/api/mentors/%s/slots" % i)) for i in (bia.req("GET", "/api/user")[2]["data"]["id"], 99999, "abc")]))
    pr = guest.req("GET", "/api/users/%d/profile" % anaid)
    case("PUB-03", "Profile upcoming_slots max 10", "slots", "NOW", "<=10 entries", lambda: (S(pr) == 200 and len(pr[2]["data"]["upcoming_slots"]) <= 10, len(pr[2]["data"]["upcoming_slots"])))

    def pagelinks():
        x = guest.req("GET", "/api/mentors/%d/slots?per_page=1" % anaid)
        nxt = x[2]["links"]["next"]
        host = urllib.parse.urlparse(nxt).netloc if nxt else None
        return host == urllib.parse.urlparse(BASE).netloc, "links.next=%s expected host %s" % (nxt, urllib.parse.urlparse(BASE).netloc)
    case("BUG-01", "Pagination links use the public host (BUG-01: they expose the internal 'backend:8000' behind the Vite proxy)", "slots", "NOW", "links.next host == request host", pagelinks)

    # search
    def srch(q):
        return guest.req("GET", "/api/mentors" + (("?" + q) if q else ""))
    def names(x):
        return [m["name"] for m in x[2]["data"]]
    d9t = day + timedelta(days=1)  # Carl: slot at 09:00 JST local => 00:00Z
    jst = timezone(timedelta(hours=9))
    cs = slot(carl, (d9t.astimezone(jst).replace(hour=9, minute=0)).isoformat(), (d9t.astimezone(jst).replace(hour=10, minute=0)).isoformat())
    carl_start = cs[2]["data"]["starts_at"]
    x = srch("")
    case("SRC-01", "Search lists bookable mentors only (price set + open future slot); Dee (no price) hidden", "search", "NOW", "Ana, Carl; not Dee",
         lambda: (S(x) == 200 and set(names(x)) == {"Ana Mentor", "Carl Mentor"} and x[2]["available_mentors_total"] == 2, names(x)))
    case("SRC-02", "Skill filter: AND semantics, case-insensitive", "search", "NOW", "php=2, PHP,vue=Carl, laravel,vue=none", lambda: (
        len(names(srch("skill=php"))) == 2 and names(srch("skill=PHP,vue")) == ["Carl Mentor"] and names(srch("skill=laravel,vue")) == [], "ok"))
    case("SRC-03", "Price filters inclusive on both ends; min>max -> 422", "search", "NOW", "ok", lambda: (
        names(srch("max_price_cents=2000")) == ["Carl Mentor"] and names(srch("min_price_cents=2000&max_price_cents=2000")) == ["Carl Mentor"] and names(srch("min_price_cents=4500")) == ["Ana Mentor"] and S(srch("min_price_cents=5000&max_price_cents=1000")) == 422, "ok"))
    case("SRC-04", "Bad query values -> 422 (non-int/negative/float price, >5 skills, per_page 0/51, no-offset date, window >366d, to<from)", "search", "NOW", "all 422", lambda: (
        lambda r: (all(v == 422 for v in r.values()), r))({q: S(srch(q)) for q in [
            "max_price_cents=abc", "min_price_cents=-1", "max_price_cents=2000.5", "skill=a,b,c,d,e,f", "per_page=0", "per_page=51",
            "from=2026-12-09T00:00:00&to=2026-12-10T00:00:00", "from=%s&to=%s" % (urllib.parse.quote(iso(now + timedelta(days=1))), urllib.parse.quote(iso(now + timedelta(days=600)))),
            "from=%s&to=%s" % (urllib.parse.quote(iso(now + timedelta(days=5))), urllib.parse.quote(iso(now + timedelta(days=4))))]}))
    ds = (d9t.astimezone(jst).replace(hour=0, minute=0, second=0)); de = ds + timedelta(days=1)
    def tokyo_day():
        q = "from=%s&to=%s" % (urllib.parse.quote(ds.isoformat()), urllib.parse.quote(de.isoformat()))
        x = srch(q)
        return names(x) == ["Carl Mentor"] and x[2]["filters"]["from"] == iso(ds), "%s filters.from=%s" % (names(x), x[2]["filters"]["from"] if S(x) == 200 else None)
    case("SRC-05", "Searching 'a day' with the Tokyo local-midnight offset finds a slot that is on the previous UTC date", "search", "NOW", "Carl found; from echoed in UTC", tokyo_day)
    def window_edges():
        s = datetime.strptime(carl_start, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        inc = names(srch("from=%s&to=%s" % (urllib.parse.quote(iso(s)), urllib.parse.quote(iso(s + timedelta(minutes=1))))))
        exc = names(srch("from=%s&to=%s" % (urllib.parse.quote(iso(s - timedelta(hours=1))), urllib.parse.quote(iso(s)))))
        return inc == ["Carl Mentor"] and exc == [], "from-inclusive=%s to-exclusive=%s" % (inc, exc)
    case("SRC-06", "Window edges: slot starting exactly at 'from' included; exactly at 'to' excluded", "search", "NOW", "ok", window_edges)
    x = srch("from=2020-01-01T00:00:00Z")
    case("SRC-07", "'from' in the past is clamped to now (no past slots)", "search", "NOW", "filters.from >= now-60s", lambda: (S(x) == 200 and x[2]["filters"]["from"] >= iso(now - timedelta(seconds=60)), x[2]["filters"]["from"]))
    x = srch("skill=laravel,vue")
    case("SRC-08", "Empty state: filters echoed and available_mentors_total > 0 when nothing matches", "search", "NOW", "data=[] total=2", lambda: (x[2]["data"] == [] and x[2]["available_mentors_total"] == 2, x[2]["filters"]))
    x = srch("")
    case("SRC-09", "bio_excerpt capped at 200 chars + '...'; slots capped at 5; sorted by earliest slot", "search", "NOW", "ok", lambda: (
        max(len(m["bio_excerpt"] or "") for m in x[2]["data"]) <= 203 and all(len(m["slots"]) <= 5 for m in x[2]["data"]) and [m["next_slot_at"] for m in x[2]["data"]] == sorted(m["next_slot_at"] for m in x[2]["data"]), "ok"))
    case("SRC-10", "Search never exposes email", "search", "NOW", "no 'email' key", lambda: ("email" not in json.dumps(x[2]), "ok"))
    case("SRC-11", "Injection / LIKE wildcards in skill are literal ('%', '_', quote)", "search", "NOW", "empty data, no 500", lambda: (
        all(S(srch("skill=" + urllib.parse.quote(v))) == 200 and srch("skill=" + urllib.parse.quote(v))[2]["data"] == [] for v in ("%", "_", "' OR 1=1--")), "ok"))
    dee.req("PATCH", "/api/profile", {"hourly_price_cents": 0})
    ds2 = slot(dee, iso(day + timedelta(days=30, hours=9)), iso(day + timedelta(days=30, hours=10)))
    x = srch("")
    case("SRC-12", "DECISION NEEDED: mentor with price 0 becomes listed (free mentor). Documented behaviour: 'price set' includes 0", "search", "NOW", "Dee listed; confirm with PM that free is intended", lambda: ("Dee Mentor" in names(x), names(x)))

    # ------------------------------------------------------------------ PHASE 4: throttling
    reset("phase 4 throttling")
    t1 = Client("thr1")
    t1.register("T", "t1@example.com", "mentee", "UTC")
    def lockout():
        c = Client("lock")
        codes, retry = [], None
        for _ in range(7):
            x = c.login("t1@example.com", "bad-bad-bad")
            codes.append(S(x))
            if S(x) == 429:
                retry = x[1].get("Retry-After")
        right = c.login("t1@example.com", PW)
        other = Client("other").login("nobody@example.com", "x")
        return codes[:5] == [422] * 5 and codes[5] == 429 and S(right) == 429 and retry and int(retry) <= 60 and S(other) == 422, "%s correct-pw-while-locked=%s Retry-After=%s other-email=%s msg=%s" % (codes, S(right), retry, S(other), right[2])
    case("THR-01", "Login lockout: 5 failures per email/IP -> 429 with Retry-After <= 60; correct password also blocked; other emails unaffected", "throttle", "NOW", "422 x5 then 429", lockout)
    reset("phase 4b")
    Client("seed").register("T", "t2@example.com", "mentee", "UTC")
    def ip_limit():
        c = Client("ip")
        codes = [S(c.login("spray%d@example.com" % i, "bad")) for i in range(24)]
        first429 = codes.index(429) + 1 if 429 in codes else None
        return first429 is not None and 20 <= first429 <= 22, "first 429 at request #%s (docs: 20/min/IP)" % first429
    case("THR-02", "Login 20/min per IP across different emails (password spraying)", "throttle", "NOW", "429 from request #21", ip_limit)
    reset("phase 4c")
    def reg_limit():
        c = Client("reg")
        codes = [S(c.register("R", "reg%d@example.com" % i, "mentee", "UTC")) for i in range(12)]
        first429 = codes.index(429) + 1 if 429 in codes else None
        return codes[:10] == [201] * 10 and first429 == 11, "codes=%s" % codes
    case("THR-03", "Register 10 per IP per hour", "throttle", "NOW", "201 x10 then 429", reg_limit)
    reset("phase 4d")
    def pub_limit():
        c = Client("pub")
        codes = [S(c.req("GET", "/api/mentors")) for _ in range(63)]
        n200 = codes.count(200)
        return n200 == 60 and codes.count(429) == 3, "200s=%d 429s=%d" % (n200, codes.count(429))
    case("THR-04", "Public read endpoints (/api/mentors, profile, slots): 60/min per IP -> 429", "throttle", "NOW", "60 x 200 then 429", pub_limit)
    def msg():
        x = Client("m").req("GET", "/api/mentors")
        for _ in range(65):
            x = Client("m").req("GET", "/api/mentors")
        return S(x) == 429 and "Retry-After" in x[1] and "Too many attempts" in x[2]["message"], "%s %s %s" % (S(x), x[1].get("Retry-After"), x[2])
    case("THR-05", "429 body is the friendly JSON message and carries Retry-After", "throttle", "NOW", "ok", msg)
    reset("final cleanup")

    # ------------------------------------------------------------------ waiting on cards
    for cid, title, card, exp in [
        ("BKG-01", "Mentee books an open slot -> slot becomes booked, appears in both agendas", "06", "201; slot.status=booked"),
        ("BKG-02", "Double booking: two mentees book the same slot concurrently -> exactly one 201, other 409", "06", "1x201, 1x409, DB has one booking"),
        ("BKG-03", "Same mentee books two overlapping slots from different mentors", "06", "per card 06/21 rule"),
        ("BKG-04", "Mentor cannot book; mentee cannot create slots; guest cannot book", "06", "403/403/401"),
        ("BKG-05", "Book a slot that already started / was deleted / is unknown", "06", "409/404/404"),
        ("BKG-06", "Cancel booking by mentee and by mentor frees the slot; third party gets 403; cancelling twice is idempotent or 409", "06/21", "per card 21 rule"),
        ("BKG-07", "Booked slot cannot be moved/deleted (409) - needs a booking to exist", "06", "409"),
        ("UI-AGENDA", "Agenda calendar: slots shown in the mentor's zone across DST and midnight", "10", "UI"),
        ("UI-SEARCH", "Search + booking screens", "11", "UI"),
        ("UI-SESSIONS", "My sessions list and cancel", "12", "UI"),
    ]:
        blocked(cid, title, "booking/ui", "card " + card, exp)

    # ------------------------------------------------------------------ write results
    counts = {k: sum(1 for r in RESULTS if r["result"] == k) for k in ("PASS", "FAIL", "BLOCKED")}
    with open(os.path.join(OUT, "results.json"), "w") as f:
        json.dump({"run_id": RUN_ID, "base": BASE, "counts": counts, "results": RESULTS}, f, indent=2)
    with open(os.path.join(OUT, "results.md"), "w") as f:
        f.write("# API suite run %s\n\nBase: `%s`  PASS %d, FAIL %d, BLOCKED %d\n\n| ID | Area | Result | Case | Actual |\n|---|---|---|---|---|\n" % (RUN_ID, BASE, counts["PASS"], counts["FAIL"], counts["BLOCKED"]))
        for r in RESULTS:
            f.write("| %s | %s | %s | %s | %s |\n" % (r["id"], r["area"], r["result"], r["title"].replace("|", "/"), r["actual"].replace("|", "/").replace("\n", " ")[:160]))
    print("\nPASS %d  FAIL %d  BLOCKED %d  -> %s" % (counts["PASS"], counts["FAIL"], counts["BLOCKED"], OUT))
    return 1 if counts["FAIL"] else 0


if __name__ == "__main__":
    sys.exit(main())
