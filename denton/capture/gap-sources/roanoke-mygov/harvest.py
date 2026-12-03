"""Resumable MyGov permit harvester for Denton County (48121). Stdlib only; run with python3 -I.

All tenants share public.mygov.us, so one process-wide limiter allows at most 2 requests in
flight on the host, and every worker waits >= 1.1 s between its own requests. Tenants run one
after another (one tenant-scoped PHPSESSID session at a time).

Layout per tenant (harvest/<slug>/):
  index/<sha1(query)>.json      street search results (resume: skip existing)
  raw/projects/<location>.json  project list (redacted body + sha256 of the bytes received)
  raw/details/<project>.json    project details (same wrapper)
  status/<location>.json        per-location status: every permit linked or unlinked with reason
  reports/                      Little Elm public permit reports (+ .meta.json with sha256/fetch time)
  state.json, run.log, failures.jsonl

Usage:
  python3 -I harvest.py pilot <slug> [--streets 3]          # concurrency 1, 3 streets
  python3 -I harvest.py run [--tenants a,b,...] [--workers 2]
"""
import argparse
import collections
import datetime as dt
import hashlib
import http.cookiejar
import json
import os
import queue
import random
import re
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import zoneinfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fetchlib as FL  # noqa: E402  (shared cross-process per-host lock)

BASE = "https://public.mygov.us"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
CAP = 100
MAX_SPLIT_DEPTH = 3
MIN_INTERVAL = 1.1
REBOOTSTRAP_S = 900
PT = zoneinfo.ZoneInfo("America/Los_Angeles")
HOST_SLOTS = threading.BoundedSemaphore(2)  # global: never more than 2 in flight on the host
STOP = threading.Event()


def pt(ts=None):
    return dt.datetime.fromtimestamp(ts or time.time(), PT).strftime("%Y-%m-%d %H:%M %Z")


class Blocked(Exception):
    pass


class ErrorWindow:
    """Stops the whole run if errors exceed 10% over the last 200 requests."""

    def __init__(self, root, n=200, limit=0.10):
        self.root, self.n, self.limit = root, n, limit
        self.w = collections.deque(maxlen=n)
        self.lock = threading.Lock()
        self.total = 0
        self.errors = 0

    def add(self, ok, what=""):
        with self.lock:
            self.w.append(0 if ok else 1)
            self.total += 1
            self.errors += 0 if ok else 1
            if len(self.w) >= self.n and sum(self.w) > self.limit * self.n and not STOP.is_set():
                STOP.set()
                msg = (f"STOPPED {pt()} : {sum(self.w)} errors in the last {self.n} requests "
                       f"(> {int(self.limit * 100)}%). Last: {what}\n")
                with open(os.path.join(self.root, "STOPPED.txt"), "a") as f:
                    f.write(msg)


class Session:
    """One tenant-scoped session shared by the tenant's workers."""

    def __init__(self, slug, errs, log):
        self.slug, self.errs, self.log = slug, errs, log
        self.cj = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))
        self.boot_lock = threading.RLock()
        self.booted = 0.0
        self.requests = 0
        self.rlock = threading.Lock()

    def ensure(self, worker, force=False):
        with self.boot_lock:
            if force or time.time() - self.booted > REBOOTSTRAP_S:
                self.cj.clear()
                self.raw(worker, f"/{self.slug}/lookup", None, expect_json=False)
                self.booted = time.time()

    def raw(self, worker, path, data, expect_json=True, attempts=5):
        """One logical request with retry/backoff. Returns bytes. Raises after exhausting retries."""
        url = BASE + path
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        hdr = {"User-Agent": UA, "Accept": "application/json, text/javascript, */*; q=0.01" if expect_json else "*/*"}
        if data is not None:
            hdr["X-Requested-With"] = "XMLHttpRequest"
            hdr["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        last = None
        for a in range(attempts):
            if STOP.is_set():
                raise Blocked("run stopped")
            worker.wait()
            HOST_SLOTS.acquire()
            _fl = FL._wait("public.mygov.us")
            status, raw, err = None, b"", None
            try:
                with self.opener.open(urllib.request.Request(url, body, hdr), timeout=45) as r:
                    raw = r.read()
                    status = r.status
            except urllib.error.HTTPError as e:
                status, err = e.code, f"HTTP {e.code}"
            except Exception as e:  # timeouts, resets
                err = type(e).__name__
            finally:
                worker.last = time.time()
                FL._release(_fl)
                HOST_SLOTS.release()
                with self.rlock:
                    self.requests += 1
            challenge = bool(raw) and expect_json and re.search(
                rb"(?i)captcha|cf-chl|just a moment|access denied|attention required", raw[:4000]) is not None
            if err is None and not challenge:
                if expect_json:
                    try:
                        json.loads(raw or b"null")
                    except ValueError:
                        err = "non_json"
            if err is None and not challenge:
                self.errs.add(True)
                return raw
            what = f"{path} {err or 'challenge'}"
            self.errs.add(False, what)
            last = what
            if status in (403, 429) or challenge:
                wait = min(600, 60 * (2 ** a))
                self.log(f"WARN backoff {wait}s after {what}")
                self.sleep(wait)
            elif err == "non_json":
                self.log(f"WARN non-JSON from {path}; re-bootstrapping session")
                self.sleep(5 * (a + 1))
                if a < attempts - 1:
                    try:
                        self.ensure(worker, force=True)
                    except Exception:
                        pass
            else:
                self.sleep(min(120, 3 * (2 ** a)) + random.random())
        raise RuntimeError(f"failed after {attempts} attempts: {last}")

    @staticmethod
    def sleep(s):
        end = time.time() + s
        while time.time() < end and not STOP.is_set():
            time.sleep(min(1.0, end - time.time()))


class Worker:
    def __init__(self, name):
        self.name, self.last = name, 0.0

    def wait(self):
        d = time.time() - self.last
        if d < MIN_INTERVAL:
            time.sleep(MIN_INTERVAL - d)


def qkey(q):
    return hashlib.sha1(q.encode()).hexdigest()


class Tenant:
    def __init__(self, slug, root, dcad, workers, errs):
        self.cfg = C.TENANTS[slug]
        self.slug, self.root, self.dcad, self.nworkers, self.errs = slug, root, dcad, workers, errs
        self.dir = os.path.join(root, slug)
        for d in ("index", "raw/projects", "raw/details", "status"):
            os.makedirs(os.path.join(self.dir, d), exist_ok=True)
        self.loglock = threading.Lock()
        self.sess = Session(slug, errs, self.log)
        self.state = C.read_json(os.path.join(self.dir, "state.json"), {}) or {}
        self.counts = collections.Counter()
        self.flock = threading.Lock()

    # ---------------------------------------------------------- logging/state
    def log(self, msg):
        line = f"{pt()} [{self.slug}] {msg}"
        with self.loglock:
            with open(os.path.join(self.dir, "run.log"), "a") as f:
                f.write(line + "\n")
        print(line, flush=True)

    def fail(self, kind, key, err):
        with self.flock:
            self.counts["failures"] += 1
            with open(os.path.join(self.dir, "failures.jsonl"), "a") as f:
                f.write(json.dumps({"at": time.time(), "kind": kind, "key": key, "error": str(err)[:300]}) + "\n")

    def save_state(self, **kw):
        self.state.update(kw)
        self.state.update({"slug": self.slug, "updated_at": time.time(), "updated_at_pt": pt(),
                           "requests_session": self.sess.requests, "failures_session": self.counts["failures"],
                           "host_requests_total": self.errs.total, "host_errors_total": self.errs.errors})
        C.write_json(os.path.join(self.dir, "state.json"), self.state, indent=1)

    # ---------------------------------------------------------- requests
    def post_json(self, w, path, data):
        self.sess.ensure(w)
        raw = self.sess.raw(w, path, data)
        return raw, json.loads(raw or b"null")

    def wrap(self, path, data, raw, parsed):
        clean, dropped = C.redact(parsed)
        return {"endpoint": BASE + path, "params": data, "fetched_at": time.time(), "fetched_at_pt": pt(),
                "response_sha256": C.sha256_bytes(raw), "response_bytes": len(raw),
                "stored_sha256": C.sha256_bytes(C.canon(clean)), "redacted_keys": dict(dropped), "body": clean}

    # ---------------------------------------------------------- phase 1: index
    def streets(self):
        names = self.dcad.street_names_by_unit.get(self.cfg["city_unit"], {})
        out = sorted({C.search_street(n) for n in names})
        return [s for s in out if len(s) > 2], [s for s in out if len(s) <= 2]

    def search(self, w, q):
        path = os.path.join(self.dir, "index", qkey(q) + ".json")
        rec = C.read_json(path)
        if rec is not None:
            return rec
        self.sess.ensure(w)
        raw = self.sess.raw(w, f"/{self.slug}/getLookupResults", {"address_search": q})
        hits = json.loads(raw or b"[]") or []
        rec = {"query": q, "fetched_at": time.time(), "response_sha256": C.sha256_bytes(raw),
               "count": len(hits), "capped": len(hits) >= CAP,
               "hits": [{"location_id": h.get("location_id"), "address": h.get("address")} for h in hits]}
        C.write_json(path, rec)
        return rec

    def index_street(self, w, street):
        """Substring search. A capped query is split by house-number ending: 'd STREET' for d in 0..9,
        then 'dd STREET' (prepending a digit) up to MAX_SPLIT_DEPTH digits."""
        todo = [""]
        while todo and not STOP.is_set():
            ending = todo.pop(0)
            q = f"{ending} {street}".strip()
            rec = self.search(w, q)
            if rec["capped"]:
                if len(ending) < MAX_SPLIT_DEPTH:
                    todo += [d + ending for d in "0123456789"]
                else:
                    with self.flock:
                        with open(os.path.join(self.dir, "capped_unresolved.jsonl"), "a") as f:
                            f.write(json.dumps({"query": q}) + "\n")

    def locations(self):
        locs = {}
        for fn in os.listdir(os.path.join(self.dir, "index")):
            if not fn.endswith(".json"):
                continue
            rec = C.read_json(os.path.join(self.dir, "index", fn), {})
            for h in rec.get("hits", []):
                if h.get("location_id") is not None:
                    locs.setdefault(int(h["location_id"]), h.get("address"))
        return locs

    # ---------------------------------------------------------- phase 2: projects + details
    def do_location(self, w, loc_id, address):
        st_path = os.path.join(self.dir, "status", f"{loc_id}.json")
        if os.path.exists(st_path):
            return "skip"
        p_path = os.path.join(self.dir, "raw", "projects", f"{loc_id}.json")
        prec = C.read_json(p_path)
        if prec is None:
            data = {"location_id": loc_id, "module": "pi"}
            raw, parsed = self.post_json(w, "/oac/home/getLocationModuleProjects", data)
            prec = self.wrap("/oac/home/getLocationModuleProjects", data, raw, parsed)
            C.write_json(p_path, prec)
        projects = ((prec.get("body") or {}) if isinstance(prec.get("body"), dict) else {}).get("projects") or []
        permits = []
        for p in projects:
            if STOP.is_set():
                return "stopped"
            pid = p.get("id")
            d_path = os.path.join(self.dir, "raw", "details", f"{pid}.json")
            if not os.path.exists(d_path):
                data = {"id": pid, "module": "pi", "location_id": loc_id}
                raw, parsed = self.post_json(w, "/oac/home/getModuleProjectDetails", data)
                C.write_json(d_path, self.wrap("/oac/home/getModuleProjectDetails", data, raw, parsed))
                with self.flock:
                    self.counts["details"] += 1
            permits.append({"project_id": pid, "code_id": p.get("code_id"), "detail": True})
        link = self.dcad.link(address, self.cfg["city_unit"])
        if link.get("parcel_identifier"):
            link["group_zip_exists"] = C.group_zip_exists(link["parcel_identifier"])
        C.write_json(st_path, {"location_id": loc_id, "address": address, "completed_at": time.time(),
                               "permit_count": len(permits),
                               "status": ("linked" if link.get("parcel_identifier") else "unlinked") if permits else "no_permits",
                               "link": link, "permits": permits})
        with self.flock:
            self.counts["permits"] += len(permits)
        return "done"

    # ---------------------------------------------------------- reports (Little Elm)
    def reports(self):
        w = Worker("reports")
        rdir = os.path.join(self.dir, "reports")
        os.makedirs(rdir, exist_ok=True)
        self.sess.ensure(w, force=True)
        page = self.sess.raw(w, f"/{self.slug}/templates?module=reports", None, expect_json=False).decode("utf-8", "replace")
        open(os.path.join(rdir, f"templates-{int(time.time())}.html"), "w").write(page)
        names = re.findall(r'data-name="([^"]+)"\s+data-module="reports"', page)
        gens = re.findall(r"Last generated on ([^<]+)<", page)
        dls = re.findall(r"downloadReport\?moduleName=(\w+)&(?:amp;)?id=(\d+)", page)
        listed = [{"name": n, "generated": g.strip(), "module": m, "id": int(i)} for n, g, (m, i) in zip(names, gens, dls)]
        C.write_json(os.path.join(rdir, "templates.json"), {"fetched_at": time.time(), "reports": listed}, indent=1)
        pick = [r for r in listed if r["module"] == "pi" and (
            r["id"] == 15 or re.search(r"(?i)issued", r["name"]) or re.search(r"(?i)(year|month|annual|ytd)", r["name"]))]
        self.log(f"reports listed={len(listed)} selected={[(r['id'], r['name']) for r in pick]}")
        got = []
        for r in pick:
            done = [m for m in os.listdir(rdir) if m.startswith(f"report-{r['id']}-") and m.endswith(".meta.json")
                    and (C.read_json(os.path.join(rdir, m), {}) or {}).get("generated") == r["generated"]]
            if done:
                got.append(done[0])
                continue
            raw = self.sess.raw(w, f"/{self.slug}/downloadReport?moduleName=pi&id={r['id']}", None, expect_json=False)
            ext = "xlsx" if raw[:2] == b"PK" else ("pdf" if raw[:4] == b"%PDF" else "bin")
            ts = int(time.time())
            fn = f"report-{r['id']}-{ts}.{ext}"
            open(os.path.join(rdir, fn), "wb").write(raw)
            meta = {**r, "file": fn, "sha256": C.sha256_bytes(raw), "bytes": len(raw), "fetched_at": ts,
                    "fetched_at_pt": pt(ts), "url": f"{BASE}/{self.slug}/downloadReport?moduleName=pi&id={r['id']}"}
            C.write_json(os.path.join(rdir, fn + ".meta.json"), meta, indent=1)
            got.append(fn)
        return got

    # ---------------------------------------------------------- driver
    def run_pool(self, items, fn, phase, total):
        q = queue.Queue()
        for it in items:
            q.put(it)
        done = [0]
        lock = threading.Lock()
        t0 = time.time()

        def work(name):
            w = Worker(name)
            while not STOP.is_set():
                try:
                    it = q.get_nowait()
                except queue.Empty:
                    return
                try:
                    fn(w, it)
                except Blocked:
                    return
                except Exception as e:
                    self.fail(phase, repr(it)[:120], e)
                    self.log(f"FAIL {phase} {repr(it)[:80]}: {e}")
                with lock:
                    done[0] += 1

        ths = [threading.Thread(target=work, args=(f"w{i}",), daemon=True) for i in range(self.nworkers)]
        for t in ths:
            t.start()
        last = 0
        while any(t.is_alive() for t in ths):
            time.sleep(1)
            if time.time() - last >= 60:
                last = time.time()
                self.progress(phase, done[0], total, t0)
        self.progress(phase, done[0], total, t0)
        return done[0]

    def progress(self, phase, done, total, t0):
        el = time.time() - t0
        rate = done / el if el > 0 and done else 0
        eta = pt(time.time() + (total - done) / rate) if rate else "n/a"
        self.log(f"phase={phase} done={done} total={total} failures={self.counts['failures']} "
                 f"requests={self.sess.requests} host_err={self.errs.errors}/{self.errs.total} "
                 f"permits={self.counts['permits']} details_new={self.counts['details']} ETA={eta}")
        self.save_state(phase=phase, phase_done=done, phase_total=total, phase_eta_pt=eta)

    def run(self, streets=None):
        self.log(f"start workers={self.nworkers} streets={'all' if streets is None else len(streets)}")
        self.save_state(started_at=self.state.get("started_at") or time.time(), completed_at=None)
        all_streets, short = self.streets()
        if short:
            self.log(f"skipping street names of <=2 chars (search needs >2): {short}")
        todo = all_streets if streets is None else streets
        self.run_pool(todo, self.index_street, "index", len(todo))
        if STOP.is_set():
            return False
        locs = self.locations()
        if streets is not None:  # pilot: only the locations these streets returned
            keep = set()
            for s in streets:
                for fn in os.listdir(os.path.join(self.dir, "index")):
                    rec = C.read_json(os.path.join(self.dir, "index", fn), {})
                    q = rec.get("query", "")
                    if q == s or q.endswith(" " + s):
                        keep |= {int(h["location_id"]) for h in rec.get("hits", []) if h.get("location_id") is not None}
            locs = {k: v for k, v in locs.items() if k in keep}
        pending = [(k, v) for k, v in sorted(locs.items())
                   if not os.path.exists(os.path.join(self.dir, "status", f"{k}.json"))]
        self.log(f"locations total={len(locs)} pending={len(pending)}")
        self.save_state(locations_total=len(locs))
        self.run_pool(pending, lambda w, it: self.do_location(w, *it), "locations", len(pending))
        if STOP.is_set():
            return False
        if self.cfg["reports"]:
            try:
                self.reports()
            except Exception as e:
                self.fail("reports", "templates", e)
                self.log(f"FAIL reports: {e}")
        ok = self.counts["failures"] == 0
        if streets is None:
            self.save_state(completed_at=time.time(), completed_at_pt=pt(), complete=ok)
        self.log(f"end ok={ok} failures={self.counts['failures']} requests={self.sess.requests}")
        return True


def pick_pilot_streets(dcad, slug, n):
    """Deterministic: streets in the city that carry DCAD permits from this issuer, 10-80 parcels each."""
    cfg = C.TENANTS[slug]
    pids = set()
    for l in open(C.DCAD_ISSUERS):
        r = json.loads(l)
        if r["issuer"] == cfg["city_unit"]:
            pids.add(r["pID"])
    by_street = collections.Counter()
    for pid in pids:
        u = dcad.pids.get(pid)
        if u and u[0] == cfg["city_unit"] and u[2]:
            by_street[C.search_street(u[2])] += 1
    parcels = collections.Counter()
    for name, k in dcad.street_names_by_unit.get(cfg["city_unit"], {}).items():
        parcels[C.search_street(name)] += k
    cands = sorted(s for s in by_street if len(s) > 2 and 10 <= parcels[s] <= 80) or \
        sorted(s for s in by_street if len(s) > 2) or sorted(s for s in parcels if len(s) > 2)
    random.Random(48121).shuffle(cands)
    return cands[:n]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["pilot", "run"])
    ap.add_argument("slug", nargs="?")
    ap.add_argument("--streets", type=int, default=3)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--tenants", default=",".join(C.ORDER))
    ap.add_argument("--snapshot", action="store_true", help="build the snapshot after each tenant")
    a = ap.parse_args()
    root = C.HERE
    if os.path.exists(os.path.join(root, "STOPPED.txt")):
        print("STOPPED.txt exists; inspect and remove it before rerunning", file=sys.stderr)
        sys.exit(2)
    errs = ErrorWindow(root)
    t = time.time()
    dcad = C.Dcad()
    print(f"{pt()} DCAD roll indexed in {time.time() - t:.0f}s", flush=True)
    if a.mode == "pilot":
        streets = pick_pilot_streets(dcad, a.slug, a.streets)
        ten = Tenant(a.slug, root, dcad, 1, errs)
        ten.log(f"PILOT streets={streets}")
        t0 = time.time()
        ten.run(streets=streets)
        C.write_json(os.path.join(ten.dir, "pilot.json"),
                     {"streets": streets, "wall_s": round(time.time() - t0, 1), "requests": ten.sess.requests,
                      "failures": ten.counts["failures"], "permits": ten.counts["permits"],
                      "host_errors": errs.errors, "at": pt()}, indent=1)
        sys.exit(0 if not STOP.is_set() else 3)
    for slug in a.tenants.split(","):
        if STOP.is_set():
            break
        ten = Tenant(slug, root, dcad, max(1, min(4, a.workers)), errs)
        try:
            ten.run()
        except Exception:
            ten.log("CRASH " + traceback.format_exc().replace("\n", " | "))
            ten.fail("tenant", slug, "crash")
            continue
        if a.snapshot and not STOP.is_set():
            try:
                import build_snapshot
                build_snapshot.build(slug, dcad=dcad)
                ten.log("snapshot built")
            except Exception:
                ten.log("SNAPSHOT FAIL " + traceback.format_exc().replace("\n", " | "))
    print(f"{pt()} run finished stop={STOP.is_set()}", flush=True)
    sys.exit(3 if STOP.is_set() else 0)


if __name__ == "__main__":
    main()
