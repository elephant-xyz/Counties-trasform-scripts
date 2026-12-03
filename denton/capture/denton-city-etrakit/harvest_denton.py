"""City of Denton (DCAD issuer C05) eTRAKiT harvester: 2007-01 -> 2016-07 and the 2018-09 gap.

Portal: https://dntn.csqrcloud.com/community-etrakit/Search/permit.aspx (anonymous, CentralSquare eTRAKiT).
Code reused from permit-portals/etrakit/harvest (copied into lib/; the running harvesters are untouched).

usage (always `python3 -I`):
  python3 -I harvest_denton.py pilot                 # concurrency 1, ~200 requests, writes work/pilot_report.json
  python3 -I harvest_denton.py run [--concurrency 2] [--max-hours 48]

List route: PERMIT_NO "AT LEAST <cursor>" returns the first 50 numbers >= cursor in ascending order (the 50-row
cap is applied after the sort; proven in probes). Each page = one search + one CSV export; the next cursor is the
page's last permit number (one-row overlap checks continuity). Ranges are disjoint, one cursor per worker.
MISC1* numbers (2010 series) use BEGINS WITH prefix windows split while at the cap.
Detail route: GET ?activityNo=<PERMIT_NO>. Order: numbers that appear in DCAD C05 first, then the 2018-08..10
numbers that the CKAN history snapshot lacks, then the rest (complaint types last).
Resumable: finished pages / records are skipped. Stops on any bot challenge, 403 or 429, or >10% failed attempts
over the last 200 requests (STOPPED.txt). Progress: work/run.log.
"""
import gzip
import json
import os
import queue
import re
import sys
import threading
import time
import traceback

HERE = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit"
sys.path.insert(0, os.path.join(HERE, "lib"))
import etrakit_lib as L  # noqa: E402

PORTAL = L.PORTALS["denton"]
CAP = 50
BY = "Permit_Main.PERMIT_NO"
RANGES = [  # [start, end) in the portal's string order
    {"id": "r1_0701_1201", "start": "0701-0000", "end": "1201-0000", "scope": "2007-01..2011-12"},
    {"id": "r2_1201_1608", "start": "1201-0000", "end": "1608-0000", "scope": "2012-01..2016-07"},
    {"id": "r3_1808_1811", "start": "1808-0000", "end": "1811-0000", "scope": "2018-08..2018-10 (2018-09 gap)"},
    # added 2026-11-30: the 1995-2006 YYMM-NNNN series (probed: 9506-0001 is the first number >= 9001-0000)
    {"id": "r4_9000_9901", "start": "9000-0000", "end": "9901-0000", "scope": "1995..1998 (sparse before 1998)"},
    {"id": "r5_9901_9913", "start": "9901-0000", "end": "9913-0000", "scope": "1999"},
] + [{"id": "r%d_%02d01_%02d01" % (6 + y, y, y + 1), "start": "%02d01-0000" % y, "end": "%02d01-0000" % (y + 1),
      "scope": "20%02d" % y} for y in range(0, 7)]
TARGETS = "~/oracle-jobs/tx-denton/permit-portals/gap-buildings/targets.jsonl"
PREFIX_ROOTS = ["MISC1"]
HIST_SNAP = "~/oracle-jobs/tx-denton/permit-portals/snapshots/city-of-denton-history"
INTERNAL = "~/oracle-jobs/tx-denton/runs/permits-2026-11/permits-internal.jsonl"
LOW_PRIORITY_TYPES = re.compile(r"COMPLAINT|CODE COMPLIANCE|CH_", re.I)

W = os.path.join(HERE, "work")
CUR_DIR = os.path.join(W, "status", "cursors")
PAGE_DIR = os.path.join(W, "raw", "list-pages")
WIN_DIR = os.path.join(W, "status", "windows")
REC_DIR = os.path.join(W, "status", "records")
EXT_DIR = os.path.join(W, "extracted")
DET_DIR = os.path.join(W, "raw", "details")
INDEX = os.path.join(W, "records", "list-index.jsonl")
for d in (CUR_DIR, PAGE_DIR, WIN_DIR, REC_DIR, EXT_DIR, DET_DIR, os.path.dirname(INDEX)):
    os.makedirs(d, exist_ok=True)

norm = lambda s: re.sub(r"\s+", "", str(s or "")).upper()  # noqa: E731  (DEN-DEDUPE v1 key)


def rel(p):
    return os.path.relpath(p, HERE)


def rec_path(key):
    return os.path.join(REC_DIR, L.shard_of(key), L.safe_key(key) + ".json")


def ext_path(key):
    return os.path.join(EXT_DIR, L.shard_of(key), L.safe_key(key) + ".json")


def det_path(key):
    return os.path.join(DET_DIR, L.shard_of(key), L.safe_key(key) + ".html.gz")


# ----------------------------------------------------------------- list: cursor pagination
def page_ok(recs, cursor, grid, pages):
    n = len(recs)
    if not n:
        return False, "empty export after a non-empty grid"
    if pages:
        if not ((pages - 1) * 10 < n <= pages * 10):
            return False, "csv rows %d do not fit grid pages %d" % (n, pages)
    elif n != len(grid):
        return False, "csv rows %d != grid rows %d" % (n, len(grid))
    pns = [norm(L.row_permit(r)) for r in recs]
    if grid and norm(L.row_permit(grid[0])) != pns[0]:
        return False, "csv first row %s != grid first row %s (stale export?)" % (pns[0], L.row_permit(grid[0]))
    below = sum(1 for p in pns if p < norm(cursor))
    if below > n * 0.2:
        return False, "%d/%d rows sort below the cursor" % (below, n)
    return True, ("%d rows sort below the cursor in Python order" % below) if below else None


def run_cursor(c, ctx, rng, max_pages=None):
    path = os.path.join(CUR_DIR, rng["id"] + ".json")
    st = L.read_json(path) or {"range": rng, "cursor": rng["start"], "pages": [], "done": False, "rows": 0}
    limit = len(st["pages"]) + max_pages if max_pages else None
    while not st["done"] and not ctx.stop.is_set() and (limit is None or len(st["pages"]) < limit):
        cur = st["cursor"]
        err = None
        for attempt in range(4):
            try:
                grid, pages = c.search(BY, "AT LEAST", cur)
                if not grid:
                    recs, raw, kind = [], b"", "empty"
                elif not pages:  # one grid page holds every row (<= 10): no export needed
                    raw = c.page.encode()
                    recs, kind = grid, "grid_html"
                else:
                    raw = c.export_csv()
                    recs = L.parse_csv(raw)
                    ok, note = page_ok(recs, cur, grid, pages)
                    if not ok:
                        raise L.SessionReset("page check failed at %s: %s" % (cur, note))
                    kind = "csv"
                err = None
                break
            except L.SessionReset as e:
                err = str(e)
                c.reset(err)
            except (L.Transient, L.Permanent) as e:
                err = str(e)
                if ctx.stop.wait(60):
                    raise L.StopRun()
        if err:
            st["lastError"] = err
            L.write_json(path, st)
            ctx.log("cursor %s failed at %s: %s (will resume here next run)" % (rng["id"], cur, err))
            return st
        n = len(recs)
        page = {"cursor": cur, "kind": kind, "rows": n, "observedAt": L.iso_pt()}
        if n:
            ext = ".csv" if kind == "csv" else ".html"
            p = os.path.join(PAGE_DIR, rng["id"], "%05d_%s%s" % (len(st["pages"]), L.safe_key(cur), ext))
            L.write_bytes(p, raw)
            pns = [L.row_permit(r) for r in recs]
            page.update(path=rel(p), sha256=L.sha256_bytes(raw), bytes=len(raw), first=pns[0], last=pns[-1])
            if kind == "grid_html":
                page["rowsJson"] = recs  # parsed grid rows (the HTML is kept for provenance)
        st["pages"].append(page)
        st["rows"] += n
        last = norm(page.get("last"))
        if n < CAP or not last or last >= norm(rng["end"]):
            st["done"] = True
            st["doneReason"] = "page with %d rows < cap" % n if n < CAP else "passed range end"
        elif last == norm(cur):
            # 50 rows share one number: step just past it (string order) and flag it
            st.setdefault("warnings", []).append("50 rows share %s; cursor stepped past it" % cur)
            st["cursor"] = page["last"] + "!"
        else:
            st["cursor"] = page["last"]
        L.write_json(path, st)
        c.resets = 0
    return st


# ----------------------------------------------------------------- list: prefix windows (MISC1)
def run_prefix(c, ctx, q, prefix):
    path = os.path.join(WIN_DIR, L.safe_key(prefix) + ".json")
    st = L.read_json(path)
    if st and st.get("state") in ("terminal", "empty", "split"):
        for ch in st.get("children", []):
            q.put(ch)
        return st
    err = None
    for _ in range(4):
        try:
            grid, pages = c.search(BY, "BEGINS WITH", prefix)
            base = {"prefix": prefix, "observedAt": L.iso_pt(), "gridPages": pages}
            if not grid:
                st = dict(base, state="empty", rows=0)
            elif pages and pages * 10 >= CAP:
                kids = [prefix + ch for ch in "0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
                st = dict(base, state="split", children=kids)
                for k in kids:
                    q.put(k)
            else:
                if pages:
                    raw = c.export_csv()
                    recs = L.parse_csv(raw)
                    ok, note = page_ok(recs, prefix, grid, pages)
                    if not ok:
                        raise L.SessionReset("prefix %s: %s" % (prefix, note))
                    ext = ".csv"
                else:
                    raw, recs, ext = c.page.encode(), grid, ".html"
                p = os.path.join(PAGE_DIR, "prefix", L.safe_key(prefix) + ext)
                L.write_bytes(p, raw)
                st = dict(base, state="terminal", rows=len(recs), path=rel(p), sha256=L.sha256_bytes(raw),
                          kind="csv" if ext == ".csv" else "grid_html")
                if ext == ".html":
                    st["rowsJson"] = recs
            L.write_json(path, st)
            return st
        except L.SessionReset as e:
            err = str(e)
            c.reset(err)
        except (L.Transient, L.Permanent) as e:
            err = str(e)
            break
    st = {"prefix": prefix, "state": "failed", "error": err, "observedAt": L.iso_pt()}
    L.write_json(path, st)
    return st


def page_rows(entry):
    if entry.get("rowsJson") is not None:
        return entry["rowsJson"]
    if not entry.get("path"):
        return []
    with open(os.path.join(HERE, entry["path"]), "rb") as f:
        return L.parse_csv(f.read())


def build_index():
    """Dedupe list rows by DEN-DEDUPE v1 key; keep only rows inside each range's [start, end)."""
    idx = {}

    def add(r, src, rng_id):
        pn = L.row_permit(r)
        if not pn:
            return
        k = norm(pn)
        e = idx.get(k)
        if e is None:
            e = idx[k] = {"key": k, "permitNumber": pn.strip(), "listRow": {kk: v for kk, v in r.items()
                                                                          if kk != "Owner Name"},
                          "recordIds": [], "sources": [], "range": rng_id}
        rid = (r.get("RECORDID") or "").strip()
        if rid and rid not in e["recordIds"]:
            e["recordIds"].append(rid)
        if src not in e["sources"] and len(e["sources"]) < 3:
            e["sources"].append(src)

    for rng in RANGES:
        st = L.read_json(os.path.join(CUR_DIR, rng["id"] + ".json"))
        if not st:
            continue
        lo, hi = norm(rng["start"]), norm(rng["end"])
        for pg in st["pages"]:
            if not pg.get("rows"):
                continue
            for r in page_rows(pg):
                k = norm(L.row_permit(r))
                if lo <= k < hi:
                    add(r, {"path": pg["path"], "sha256": pg["sha256"], "cursor": pg["cursor"]}, rng["id"])
    for fn in sorted(os.listdir(WIN_DIR)):
        st = L.read_json(os.path.join(WIN_DIR, fn))
        if st and st.get("state") == "terminal":
            for r in page_rows(st):
                add(r, {"path": st["path"], "sha256": st["sha256"], "prefix": st["prefix"]}, "prefix_" + PREFIX_ROOTS[0])
    tmp = INDEX + ".tmp"
    with open(tmp, "w") as f:
        for k in sorted(idx):
            idx[k]["collision"] = len(idx[k]["recordIds"]) > 1
            f.write(json.dumps(idx[k], sort_keys=True) + "\n")
    os.replace(tmp, INDEX)
    return idx


# ----------------------------------------------------------------- details
def process_record(c, ctx, item, nf_is_error=True):
    key, pn = item["key"], item["permitNumber"]
    path = rec_path(key)
    st = L.read_json(path)
    if st and st.get("state") in ("done", "not_found"):
        return st
    err = None
    for _ in range(4):
        try:
            url, raw, text = c.detail(pn)
            parsed = L.parse_detail(text, pn)
            if parsed is None:
                if nf_is_error:
                    ctx.penalize()
                st = {"key": key, "permitNumber": pn, "state": "not_found", "url": url,
                      "responseSha256": L.sha256_bytes(raw), "observedAt": L.iso_pt()}
                L.write_json(path, st)
                return st
            if not parsed["requested_matches_page"]:
                raise L.SessionReset("detail page shows %s, requested %s" % (parsed["page_activity_no"], pn))
            red = L.redact_detail(text).encode()
            rp = det_path(key)
            L.write_bytes(rp, gzip.compress(red, mtime=0))
            f = parsed["fields"]
            ext = {"key": key, "permitNumber": pn, "pageActivityNo": parsed["page_activity_no"],
                   "fields": f, "siteAddress": parsed["site_address"], "parcelLabel": parsed["parcel_label"],
                   "sourceParcelIdRaw": parsed["source_parcel_id"], "contacts": parsed["contacts"],
                   "contactsTabPresent": parsed["contacts_tab_present"],
                   "inspectionRows": parsed["inspection_rows"]}
            L.write_json(ext_path(key), ext)
            st = {"key": key, "permitNumber": pn, "state": "done", "url": url, "observedAt": L.iso_pt(),
                  "responseSha256": L.sha256_bytes(raw), "storedSha256": L.sha256_bytes(red),
                  "storedPath": rel(rp), "storedNote": "redacted copy: ASP.NET state blanked, owner/applicant "
                  "rows and contact phone/e-mail/address removed", "extractedPath": rel(ext_path(key))}
            L.write_json(path, st)
            c.resets = 0
            return st
        except L.SessionReset as e:
            err = str(e)
            c.reset(err)
        except (L.Transient, L.Permanent) as e:
            err = str(e)
            break
    st = {"key": key, "permitNumber": pn, "state": "failed", "error": err, "observedAt": L.iso_pt()}
    L.write_json(path, st)
    ctx.log("detail %s failed: %s" % (pn, err))
    return st


def dcad_c05_numbers():
    out = set()
    with open(L.DCAD_PERMITS) as f:
        for line in f:
            if '"C05"' not in line:
                continue
            d = json.loads(line)
            if d.get("issuer") == "C05" and (d.get("permitNumber") or "").strip():
                out.add(norm(d["permitNumber"]))
    return out


def existing_numbers():
    s = set()
    for fn in ("linked-permits.jsonl", "unlinked-permits.jsonl", "candidates.jsonl"):
        p = os.path.join(HIST_SNAP, fn)
        if os.path.exists(p):
            for line in open(p):
                s.add(json.loads(line)["permit_number_normalized"])
    for line in open(INTERNAL):
        s.add(norm(json.loads(line)["permit_no"]))
    return s


def detail_plan(idx):
    dc, ex = dcad_c05_numbers(), existing_numbers()
    tiers = {0: [], 1: [], 2: [], 3: []}
    skipped_dupes = 0
    for k, e in idx.items():
        if k in ex:
            skipped_dupes += 1
            continue
        t = (0 if k in dc else 1 if e["range"].startswith("r3") else
             3 if LOW_PRIORITY_TYPES.search(e["listRow"].get("Permit Type") or "") else 2)
        tiers[t].append({"key": k, "permitNumber": e["permitNumber"], "tier": t})
    for t in tiers:
        tiers[t].sort(key=lambda it: it["key"])
    return tiers, skipped_dupes


def target_hits(idx):
    """list keys whose list SITE_APN (digits / R<digits>) is a gap-target pID, or whose exact normalized list
    address equals a DENTON gap target's situs (priority only; linking is decided by the snapshot builder)."""
    pids, addrs = set(), set()
    if os.path.exists(TARGETS):
        for line in open(TARGETS):
            t = json.loads(line)
            pids.add(t["pid"])
            if t.get("city") == "DENTON":
                k = L.norm_address(" ".join(x for x in (t.get("num"), t.get("prefix"), t.get("street"), t.get("suffix")) if x))
                if k:
                    addrs.add(k)
    out = set()
    for k, e in idx.items():
        apn = re.sub(r"^R", "", (e["listRow"].get("SITE_APN") or "").strip().upper())
        if (apn.isdigit() and apn in pids) or L.norm_address(e["listRow"].get("Site Address")) in addrs:
            out.add(k)
    return out


# ----------------------------------------------------------------- pool / progress
class Prog:
    def __init__(self):
        self.phase, self.total, self.done, self.t0, self.n0 = "init", 0, 0, time.time(), 0
        self.lock = threading.Lock()

    def start(self, phase, total):
        with self.lock:
            self.phase, self.total, self.done, self.t0 = phase, total, 0, time.time()

    def tick(self):
        with self.lock:
            self.done += 1


def progress_fn(ctx, P, conc):
    def f():
        el = time.time() - P.t0
        eta = "n/a"
        if P.done and P.total:
            eta = L.fmt_pt(time.time() + (P.total - P.done) * el / P.done)
        rec = list(ctx.recent)
        return ("phase=%s done=%d/%d requests=%d failed_attempts=%d (last %d: %.1f%%) conc=%d phase_ETA=%s"
                % (P.phase, P.done, P.total, ctx.requests, ctx.failed_attempts, len(rec),
                   100.0 * sum(rec) / max(len(rec), 1), conc, eta))
    return f


def pool(ctx, n, items, handle):
    q = queue.Queue()
    for it in items:
        q.put(it)

    def worker(wid):
        c = L.Client(PORTAL, ctx, wid)
        while not ctx.stop.is_set():
            try:
                it = q.get(timeout=1)
            except queue.Empty:
                if q.unfinished_tasks == 0:
                    return
                continue
            try:
                handle(c, it, q)
            except L.StopRun:
                pass
            except Exception:
                ctx.log("worker %d error on %r:\n%s" % (wid, str(it)[:80], traceback.format_exc()))
            finally:
                q.task_done()
    ts = [threading.Thread(target=worker, args=(i,), daemon=True) for i in range(n)]
    for t in ts:
        t.start()
    while not ctx.stop.is_set() and q.unfinished_tasks > 0:
        time.sleep(2)
    for t in ts:
        t.join(timeout=300)
    if ctx.stop.is_set():
        raise L.StopRun()


def lock():
    path = os.path.join(W, "run.lock")
    old = L.read_json(path)
    if old:
        try:
            os.kill(old["pid"], 0)
            sys.exit("another harvester (pid %d) is running" % old["pid"])
        except (ProcessLookupError, PermissionError, KeyError, TypeError):
            pass
    L.write_json(path, {"pid": os.getpid(), "startedAt": L.iso_pt()})
    return path


def kinds_summary(ctx):
    return {k: {"n": v["n"], "fail": v["fail"], "meanSeconds": round(v["secs"] / max(v["n"], 1), 3),
                "meanOkSeconds": round(v["okSecs"] / max(v["n"] - v["fail"], 1), 3)} for k, v in ctx.kinds.items()}


# ----------------------------------------------------------------- commands
def cmd_run(conc, max_hours):
    lk = lock()
    sp = os.path.join(W, "STOPPED.txt")
    if os.path.exists(sp):
        os.replace(sp, sp + ".%d" % int(time.time()))
    ctx = L.RunContext(W)
    P = Prog()
    ctx.progress = progress_fn(ctx, P, conc)
    ctx.log("=== Denton eTRAKiT run start pid=%d concurrency=%d ===" % (os.getpid(), conc))
    try:
        # list: one cursor range per worker, then the prefix windows
        P.start("list-cursors", len(RANGES))
        pool(ctx, conc, list(RANGES), lambda c, r, q: (run_cursor(c, ctx, r), P.tick()))
        P.start("list-prefix", 1)
        pool(ctx, 1, list(PREFIX_ROOTS), lambda c, p, q: (run_prefix(c, ctx, q, p), P.tick()))
        bad = [r["id"] for r in RANGES if not (L.read_json(os.path.join(CUR_DIR, r["id"] + ".json")) or {}).get("done")]
        idx = build_index()
        tiers, dupes = detail_plan(idx)
        todo = [it for t in sorted(tiers) for it in tiers[t]
                if (L.read_json(rec_path(it["key"])) or {}).get("state") not in ("done", "not_found")]
        hits = target_hits(idx)
        todo.sort(key=lambda it: (it["key"] not in hits, it["tier"]))  # gap-target hits first (stable within tier)
        n_hit = sum(1 for it in todo if it["key"] in hits)
        dk = ctx.kinds.get("detail_get")
        pil = (L.read_json(os.path.join(W, "pilot_report.json")) or {}).get("summary", {})
        secs = (pil.get("secondsPerDetailCycle") or 3.3)
        est_h = len(todo) * secs / conc / 3600
        plan = {"builtAt": L.iso_pt(), "distinctListRecords": len(idx), "unfinishedRanges": bad,
                "skippedAlreadyInHistoryOrYearly": dupes,
                "tiers": {str(t): len(v) for t, v in tiers.items()},
                "tierMeaning": {"0": "number in DCAD C05", "1": "2018-08..10 not in history", "2": "other 1995-2016-07",
                                "3": "complaint / code-compliance / CH_ types"},
                "pendingDetails": len(todo), "pendingTargetHitsFirst": n_hit, "secondsPerDetailCycle": secs, "concurrency": conc,
                "estimateHours": round(est_h, 2), "expectedFinishPT": L.fmt_pt(time.time() + est_h * 3600)}
        L.write_json(os.path.join(W, "detail-plan.json"), plan)
        ctx.log("list done: %s" % json.dumps(plan))
        if est_h > max_hours:
            first = [it for it in todo if it["tier"] == 0]
            ctx.log("estimate %.1f h > %.0f h: fetching only the DCAD-number slice (%d)" % (est_h, max_hours, len(first)))
            todo = first
        P.start("detail", len(todo))
        pool(ctx, conc, todo, lambda c, it, q: (process_record(c, ctx, it), P.tick()))
        L.write_json(os.path.join(W, "RUN_COMPLETE.json"), {"completedAt": L.iso_pt(), "requests": ctx.requests,
                                                           "failedAttempts": ctx.failed_attempts, "kinds": kinds_summary(ctx)})
        ctx.log("=== run complete ===")
        try:
            sys.path.insert(0, HERE)
            import build_snapshot_denton
            s = build_snapshot_denton.build()
            ctx.log("final snapshot built: %s" % json.dumps({k: s["counts"].get(k) for k in ("linked", "candidates", "unlinked")}))
        except Exception:
            ctx.log("final snapshot build failed:\n%s" % traceback.format_exc())
    except L.StopRun:
        ctx.log("run stopped: %s" % ctx.stop_reason)
    finally:
        ctx.log(progress_fn(ctx, P, conc)() + " kinds=" + json.dumps(kinds_summary(ctx)))
        try:
            os.remove(lk)
        except OSError:
            pass


def cmd_pilot():
    """Concurrency 1, ~200 requests: 40 cursor pages of range r1 (resumable into the real run), the BEGINS WITH
    cross-check of one month, and 60 details (DCAD numbers first)."""
    lk = lock()
    ctx = L.RunContext(W, log_name="pilot.log", log_every=50)
    t0 = time.time()
    rep = {"startedAt": L.iso_pt()}
    c = L.Client(PORTAL, ctx, 0)
    try:
        rng = dict(RANGES[0])
        path = os.path.join(CUR_DIR, rng["id"] + ".json")
        # 40 pages of the real r1 range (kept; the run resumes from the cursor)
        st = run_cursor(c, ctx, rng, max_pages=40)
        rep["cursorPages"] = len(st["pages"])
        rep["cursorRows"] = st["rows"]
        rep["cursorLast"] = st["pages"][-1].get("last")
        # cross-check January 2007 with BEGINS WITH 3-digit windows
        jan = set()
        for pg in st["pages"]:
            for r in page_rows(pg):
                k = norm(L.row_permit(r))
                if k.startswith("0701-"):
                    jan.add(k)
        bw = set()
        for h in range(0, 10):
            g, pages = c.search(BY, "BEGINS WITH", "0701-0%d" % h)
            if not g:
                break
            if pages and pages * 10 >= CAP:
                for t in range(10):
                    g2, p2 = c.search(BY, "BEGINS WITH", "0701-0%d%d" % (h, t))
                    if not g2:
                        continue
                    rows = L.parse_csv(c.export_csv()) if p2 else g2
                    bw |= {norm(L.row_permit(r)) for r in rows}
            else:
                rows = L.parse_csv(c.export_csv()) if pages else g
                bw |= {norm(L.row_permit(r)) for r in rows}
        rep["crossCheck0701"] = {"cursor": len(jan), "beginsWith": len(bw), "onlyCursor": sorted(jan - bw)[:20],
                                 "onlyBeginsWith": sorted(bw - jan)[:20], "complete": jan == bw}
        idx = build_index()
        dc = dcad_c05_numbers()
        keys = sorted(idx)
        items = [k for k in keys if k in dc][:40] + [k for k in keys if k not in dc][:20]
        t1 = time.time()
        res = []
        for k in items:
            s = process_record(c, ctx, {"key": k, "permitNumber": idx[k]["permitNumber"]})
            ex = L.read_json(ext_path(k)) or {}
            res.append({"key": k, "state": s["state"], "inDcad": k in dc, "apn": ex.get("sourceParcelIdRaw"),
                        "issued": (ex.get("fields") or {}).get("Issued Date"),
                        "listApn": idx[k]["listRow"].get("SITE_APN")})
        dt = time.time() - t1
        rep["details"] = res
        n_det = ctx.kinds.get("detail_get", {}).get("n", 0)
        rep["summary"] = {"requests": ctx.requests, "failedAttempts": ctx.failed_attempts,
                          "elapsedSeconds": round(time.time() - t0, 1), "kinds": kinds_summary(ctx),
                          "detailsDone": sum(1 for x in res if x["state"] == "done"), "detailsTried": len(res),
                          "secondsPerDetailCycle": round(dt / max(n_det, 1), 3),
                          "listRowsPerCursorPage": round(st["rows"] / max(len(st["pages"]), 1), 1)}
    except L.StopRun:
        rep["stopped"] = ctx.stop_reason
    finally:
        rep["finishedAt"] = L.iso_pt()
        L.write_json(os.path.join(W, "pilot_report.json"), rep)
        try:
            os.remove(lk)
        except OSError:
            pass
    print(json.dumps({k: rep.get(k) for k in ("summary", "crossCheck0701", "cursorPages", "cursorRows", "cursorLast", "stopped")}, indent=1))


def main():
    a = sys.argv[1:]
    if not a or a[0] not in ("pilot", "run"):
        sys.exit(__doc__)
    if a[0] == "pilot":
        cmd_pilot()
    else:
        conc = int(a[a.index("--concurrency") + 1]) if "--concurrency" in a else 2
        mh = float(a[a.index("--max-hours") + 1]) if "--max-hours" in a else 48.0
        cmd_run(max(1, min(conc, 3)), mh)


if __name__ == "__main__":
    main()
