"""CentralSquare eTRAKiT permit harvester for Denton County, TX (48121): Frisco (C32), Flower Mound (C07).

usage (always `python3 -I`):
  python3 -I harvest.py <frisco|flower-mound> pilot          # concurrency 1: one prefix / one week + 20 details
  python3 -I harvest.py <frisco|flower-mound> run [--concurrency 2] [--max-detail-hours 48]

Frisco run:       prefix windows (series discovery + split while at the 1000 cap) -> dedupe ->
                  detail candidates (exact normalized address in DCAD C32 situs, or a D<pID> in the list row)
                  -> details -> link on exact D<pID> only -> snapshot.
Flower Mound run: APPLIED and ISSUED day windows 1998-01-01..today + 12/30/1899 placeholder windows
                  (cap 100, a day at the cap is flagged) -> dedupe -> count.json with the detail estimate ->
                  details only when the estimate is <= --max-detail-hours -> link on exact R<pID> -> snapshot.
Resumable: finished windows and records are skipped. Logs to <city>/run.log.
"""
import gzip
import json
import re
import os
import queue
import sys
import threading
import time
import traceback
from datetime import date, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import etrakit_lib as L  # noqa: E402

DETAIL_SECONDS_FM = 1.45  # per detail request incl. the gap (benchmark)
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
DIGITS = "0123456789"


# ----------------------------------------------------------------- windows
def prefix_window(p):
    return {"id": "prefix_" + p, "kind": "prefix", "by": "Permit_Main.PERMIT_NO", "oper": "BEGINS WITH",
            "value": p}


def day_window(field, d):
    by = {"applied": "Permit_Main.APPLIED", "issued": "Permit_Main.ISSUED"}[field]
    return {"id": "%s_%s" % (field, d.isoformat()), "kind": "day", "field": field, "by": by,
            "oper": "EQUALS", "value": d.strftime("%m/%d/%Y"), "date": d.isoformat()}


def child_prefixes(p):
    last = p[-1]
    if last.isalpha():
        alph = LETTERS + DIGITS + "-"
    elif last.isdigit():
        alph = DIGITS + "-"
    else:
        alph = DIGITS
    return [p + c for c in alph]


def fm_windows(today):
    out = []
    d = date(1998, 1, 1)
    while d <= today:
        out.append(day_window("applied", d))
        out.append(day_window("issued", d))
        d += timedelta(days=1)
    for field in ("applied", "issued"):
        w = day_window(field, date(1899, 12, 30))
        w["id"] = "%s_placeholder_1899-12-30" % field
        w["placeholder"] = True
        out.append(w)
    return out


DONE_WIN = ("terminal", "empty", "capped_day", "split")


def validate_export(spec, recs, grid, pages):
    """Guards against the stale-export trap and partial exports. Returns (ok, note)."""
    n = len(recs)
    if pages:
        if not ((pages - 1) * L.PAGE_SIZE < n <= pages * L.PAGE_SIZE):
            return False, "csv rows %d do not fit grid pages %d" % (n, pages)
    elif n != len(grid):
        return False, "csv rows %d != grid rows %d" % (n, len(grid))
    if not n:
        return False, "empty export after a non-empty grid"
    if spec["kind"] == "prefix":
        bad = sum(1 for r in recs if not (L.row_permit(r) or "").upper().startswith(spec["value"].upper()))
    elif spec.get("placeholder"):
        bad = 0
    else:
        col = "Application" if spec["field"] == "applied" else "Issued"
        want = date.fromisoformat(spec["date"])
        bad = 0
        for r in recs:
            m = L.DATE_RE.fullmatch((r.get(col) or "").strip())
            try:
                ok = m and date(int(m.group(3)), int(m.group(1)), int(m.group(2))) == want
            except ValueError:
                ok = False
            bad += 0 if ok else 1
    if bad > n * 0.5:
        return False, "%d/%d export rows do not match the window" % (bad, n)
    return True, ("%d rows outside the window value" % bad) if bad else None


def process_window(c, ctx, P, portal, spec, q=None):
    path = P.win(spec["id"])
    st = L.read_json(path)
    if st and st.get("state") in DONE_WIN:
        if st["state"] == "split" and q is not None:
            for ch in st["children"]:
                q.put(prefix_window(ch))
        return st
    cap = portal["cap"]
    last_err = None
    for _ in range(4):
        try:
            grid, pages = c.search(spec["by"], spec["oper"], spec["value"])
            base = {"window": spec, "observedAt": L.iso_pt(), "gridPages": pages, "gridRowsPage1": len(grid)}
            if not grid:
                st = dict(base, state="empty", rows=0)
                L.write_json(path, st)
                c.resets = 0
                return st
            if spec["kind"] == "prefix" and pages and pages * L.PAGE_SIZE >= cap:
                kids = child_prefixes(spec["value"])
                st = dict(base, state="split", reason="grid at the %d cap (%d pages)" % (cap, pages),
                          children=kids)
                L.write_json(path, st)
                if q is not None:
                    for ch in kids:
                        q.put(prefix_window(ch))
                c.resets = 0
                return st
            raw = c.export_csv()
            recs = L.parse_csv(raw)
            ok, note = validate_export(spec, recs, grid, pages)
            if not ok:
                raise L.SessionReset("export check failed for %s: %s" % (spec["id"], note))
            cpath = P.csv(spec["id"])
            L.write_bytes(cpath, raw)
            n = len(recs)
            if n < cap:
                state = "terminal"
            elif spec["kind"] == "day":
                state = "capped_day"  # one day cannot be split further: flagged, possibly incomplete
            else:
                state = "split"
            st = dict(base, state=state, rows=n, csvPath=P.rel(cpath), csvSha256=L.sha256_bytes(raw),
                      csvBytes=len(raw), note=note)
            if state == "split":
                st["children"] = child_prefixes(spec["value"])
                if q is not None:
                    for ch in st["children"]:
                        q.put(prefix_window(ch))
            L.write_json(path, st)
            c.resets = 0
            return st
        except L.SessionReset as e:
            last_err = str(e)
            c.reset(last_err)
        except (L.Transient, L.Permanent) as e:
            last_err = str(e)
            break
    st = {"window": spec, "state": "failed", "error": last_err, "observedAt": L.iso_pt()}
    L.write_json(path, st)
    ctx.log("window %s failed: %s" % (spec["id"], last_err))
    return st


# ----------------------------------------------------------------- details
def process_record(c, ctx, P, portal, item, observed_on, nf_is_error=True):
    key, pn = item["key"], item["permitNumber"]
    path = P.rec(key)
    st = L.read_json(path)
    if st and st.get("state") == "done":
        return st
    last_err = None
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
                c.resets = 0
                return st
            if not parsed["requested_matches_page"]:
                raise L.SessionReset("detail page shows %s, requested %s" % (parsed["page_activity_no"], pn))
            red = L.redact_detail(text).encode()
            rpath = P.raw_detail(key)
            L.write_bytes(rpath, gzip.compress(red, mtime=0))
            f = parsed["fields"]
            pid, basis, quarantined = L.link_record(P.city, f.get("Property Type"), parsed["source_parcel_id"])
            dates = {lab: L.check_date(f.get(lab), lab, pn, observed_on, lab in f, "detail")
                     for lab in L.DATE_LABELS}
            ext = {
                "key": key, "permitNumber": pn, "pageActivityNo": parsed["page_activity_no"],
                "type": f.get("Type"), "subtype": f.get("Subtype"), "shortDescription": f.get("Short Description"),
                "status": f.get("Status"), "notes": f.get("Notes"), "dates": dates,
                "siteAddress": parsed["site_address"], "siteCityStateZip": f.get("City/State/Zip"),
                "propertyType": f.get("Property Type"), "parcelLabel": parsed["parcel_label"],
                "sourceParcelIdRaw": parsed["source_parcel_id"],
                "subdivision": f.get("Subdivision"), "tract": f.get("Tract"), "block": f.get("Block"),
                "lot": f.get("Lot"), "lotSizeSf": f.get("Lot Size (SF)"),
                "contacts": parsed["contacts"], "contactsTabPresent": parsed["contacts_tab_present"],
                "inspectionRows": parsed["inspection_rows"],
                "link": {"parcel_identifier": pid, "basis" if pid else "reason": basis,
                         "quarantinedParcelIdRaw": quarantined,
                         "parcelIdState": ("confirmed_present" if pid else "invalid_quarantined" if quarantined
                                           else "confirmed_empty" if basis.endswith("_missing") else "confirmed_present")},
            }
            L.write_json(P.ext(key), ext)
            st = {"key": key, "permitNumber": pn, "state": "done", "url": url, "observedAt": L.iso_pt(),
                  "responseSha256": L.sha256_bytes(raw), "storedSha256": L.sha256_bytes(red),
                  "storedPath": P.rel(rpath), "storedNote": "redacted copy: ASP.NET state blanked, "
                  "owner/applicant rows and contact phone/e-mail/address removed",
                  "extractedPath": P.rel(P.ext(key)),
                  "linkStatus": "linked" if pid else "unlinked", "parcel_identifier": pid,
                  "linkBasisOrReason": basis}
            L.write_json(path, st)
            c.resets = 0
            return st
        except L.SessionReset as e:
            last_err = str(e)
            c.reset(last_err)
        except (L.Transient, L.Permanent) as e:
            last_err = str(e)
            break
    st = {"key": key, "permitNumber": pn, "state": "failed", "error": last_err, "observedAt": L.iso_pt()}
    L.write_json(path, st)
    ctx.log("detail %s failed: %s" % (pn, last_err))
    return st


# ----------------------------------------------------------------- pool
class Phase:
    def __init__(self, name, total=None):
        self.name = name
        self.total = total
        self.done = 0
        self.failed = 0
        self.skipped = 0
        self.started = time.time()
        self.lock = threading.Lock()
        self.qsize = lambda: 0

    def tick(self, ok, skipped=False):
        with self.lock:
            self.done += 1
            self.failed += 0 if ok else 1
            self.skipped += 1 if skipped else 0


def progress_fn(ctx, ph_ref, workers):
    def f():
        ph = ph_ref[0]
        if ph is None:
            return "idle"
        el = time.time() - ph.started
        worked = ph.done - ph.skipped
        total = ph.total if ph.total is not None else ph.done + ph.qsize()
        rem = max(total - ph.done, 0)
        eta = "n/a"
        if worked > 0 and el > 0:
            eta_ts = time.time() + rem * el / worked
            eta = L.fmt_pt(eta_ts)
        recent = list(ctx.recent)
        return ("phase=%s done=%d/%s%s failures=%d requests=%d failed_attempts=%d (last %d: %.1f%%) "
                "workers=%d ETA=%s" % (ph.name, ph.done, total, "" if ph.total is not None else " (tree still growing)",
                                       ph.failed, ctx.requests, ctx.failed_attempts, len(recent),
                                       100.0 * sum(recent) / max(len(recent), 1), workers, eta))
    return f


def run_pool(ctx, portal, n, q, handle, ph, ph_ref):
    ph_ref[0] = ph
    ph.qsize = q.qsize

    def worker(wid):
        c = L.Client(portal, ctx, wid)
        while not ctx.stop.is_set():
            try:
                item = q.get(timeout=1)
            except queue.Empty:
                if q.unfinished_tasks == 0:
                    return
                continue
            try:
                ok, skipped = handle(c, item)
                ph.tick(ok, skipped)
            except L.StopRun:
                pass
            except Exception:
                ctx.log("worker %d unexpected error on %s:\n%s" % (wid, item.get("id") or item.get("key"),
                                                                   traceback.format_exc()))
                ph.tick(False)
            finally:
                q.task_done()

    ts = [threading.Thread(target=worker, args=(i,), daemon=True) for i in range(n)]
    for t in ts:
        t.start()
    while not ctx.stop.is_set() and q.unfinished_tasks > 0:
        time.sleep(2)
    for t in ts:
        t.join(timeout=120 if not ctx.stop.is_set() else 300)
    ctx.log(progress_fn(ctx, ph_ref, n)() + " [phase end]")
    if ctx.stop.is_set():
        raise L.StopRun()


def list_phase(ctx, P, portal, n, specs, ph_ref, name):
    q = queue.Queue()
    for s in specs:
        q.put(s)
    ph = Phase(name, total=len(specs) if P.city == "flower-mound" else None)

    def handle(c, spec):
        pre = L.read_json(P.win(spec["id"]))
        skipped = bool(pre and pre.get("state") in DONE_WIN)
        st = process_window(c, ctx, P, portal, spec, q if spec["kind"] == "prefix" else None)
        return st["state"] != "failed", skipped
    run_pool(ctx, portal, n, q, handle, ph, ph_ref)


def detail_phase(ctx, P, portal, n, items, ph_ref, observed_on, name="detail"):
    q = queue.Queue()
    for it in items:
        q.put(it)
    ph = Phase(name, total=len(items))

    def handle(c, it):
        st = process_record(c, ctx, P, portal, it, observed_on)
        return st["state"] == "done", False
    run_pool(ctx, portal, n, q, handle, ph, ph_ref)


def pending_details(P, keys, index):
    out = []
    for k in keys:
        st = L.read_json(P.rec(k))
        if st and st.get("state") == "done":
            continue
        out.append({"key": k, "permitNumber": index[k]["permitNumber"]})
    return out


def lock(P):
    path = os.path.join(P.dir, "run.lock")
    old = L.read_json(path)
    if old:
        try:
            os.kill(old["pid"], 0)
            sys.exit("another harvester (pid %d) is running for %s" % (old["pid"], P.city))
        except (ProcessLookupError, PermissionError, KeyError, TypeError):
            pass
    L.write_json(path, {"pid": os.getpid(), "startedAt": L.iso_pt()})
    return path


# ----------------------------------------------------------------- commands
def cmd_run(city, conc, max_detail_hours):
    portal = L.PORTALS[city]
    P = L.Paths(city)
    lk = lock(P)
    stopped = os.path.join(P.dir, "STOPPED.txt")
    if os.path.exists(stopped):
        os.replace(stopped, stopped + ".%d" % int(time.time()))
    ctx = L.RunContext(P.dir)
    ph_ref = [None]
    ctx.progress = progress_fn(ctx, ph_ref, conc)
    today = L.now_pt().date()
    ctx.log("=== %s run start pid=%d concurrency=%d ===" % (city, os.getpid(), conc))
    try:
        # ---- list
        if city == "frisco":
            roots = [prefix_window(ch) for ch in LETTERS + DIGITS]
            for attempt in (1, 2):
                list_phase(ctx, P, portal, conc, roots, ph_ref, "list-prefix-pass%d" % attempt)
                idx, summ = L.build_list_index(P)
                ctx.log("list index: %s" % json.dumps({k: summ[k] for k in ("distinctRecords", "windowsByState", "collisions")}))
                if not summ["failedWindows"]:
                    break
            series = {}
            for k in idx:
                m = re.match(r"[A-Z]+", k)
                s = m.group(0) if m else "(numeric)"
                series[s] = series.get(s, 0) + 1
            L.write_json(os.path.join(P.dir, "records", "series-prefixes.json"),
                         {"builtAt": L.iso_pt(), "series": dict(sorted(series.items()))})
        else:
            specs = fm_windows(today)
            for attempt in (1, 2):
                list_phase(ctx, P, portal, conc, specs, ph_ref, "list-days-pass%d" % attempt)
                idx, summ = L.build_list_index(P)
                ctx.log("list index: %s" % json.dumps({k: summ[k] for k in ("distinctRecords", "windowsByState", "collisions")}))
                if not summ["failedWindows"]:
                    break
                specs = [s for s in specs if (L.read_json(P.win(s["id"])) or {}).get("state") == "failed"]

        # ---- detail selection
        if city == "frisco":
            situs = L.dcad_situs_set(portal["issuer"])
            dnums = L.dcad_permit_set(portal["issuer"])
            cand, why = [], {"address_in_dcad_c32_situs": 0, "list_row_D_apn": 0, "permit_number_in_dcad_c32": 0,
                             "addr_one_pid_link": 0}
            # 2026-11-30: list-only permits linked by ADDR-ONE-PID v1 (merge/work/addr-links-etrakit-frisco.jsonl)
            alinks = set()
            _alp = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "merge", "work", "addr-links-etrakit-frisco.jsonl")
            if os.path.exists(_alp):
                for _ln in open(_alp):
                    if _ln.strip():
                        alinks.add(json.loads(_ln)["permitNumber"])
            for k, e in idx.items():
                a = L.norm_address(L.row_address(e["listRow"]))
                d_apn = any(re.fullmatch(r"D\d+", (v or "").strip()) for v in e["listRow"].values())
                if a and a in situs:
                    cand.append(k)
                    why["address_in_dcad_c32_situs"] += 1
                elif d_apn:
                    cand.append(k)
                    why["list_row_D_apn"] += 1
                elif L.norm_permit(k) in dnums:
                    cand.append(k)
                    why["permit_number_in_dcad_c32"] += 1
                elif k in alinks or e.get("permitNumber") in alinks:
                    cand.append(k)
                    why["addr_one_pid_link"] += 1
            cand.sort()
            L.write_json(P.candidates, {"builtAt": L.iso_pt(), "dcadSitusAddresses": len(situs),
                                        "distinctListRecords": len(idx), "candidates": len(cand),
                                        "byReason": why, "keys": cand,
                                        "note": "selection only, never the link"})
            todo = pending_details(P, cand, idx)
            todo.sort(key=lambda it: L.norm_permit(it["key"]) not in dnums)  # DCAD-number matches first
            secs = detail_avg(ctx, default=3.7)
            est_h = len(todo) * secs / conc / 3600
            ctx.log("frisco detail candidates=%d pending=%d est=%.1f h at concurrency %d (%.2f s/request incl. gap) "
                    "expected finish %s" % (len(cand), len(todo), est_h, conc, secs,
                                            L.fmt_pt(time.time() + est_h * 3600)))
            L.write_json(P.count, {"builtAt": L.iso_pt(), "distinctListRecords": len(idx),
                                   "detailCandidates": len(cand), "pendingDetails": len(todo),
                                   "estimateHours": round(est_h, 2), "concurrency": conc})
            if est_h > max_detail_hours:
                # 48 h rule: fetch the DCAD-permit-number matches first, then stop for the user's call
                first = [it for it in todo if L.norm_permit(it["key"]) in dnums]
                rest = len(todo) - len(first)
                ctx.log("frisco: estimate %.1f h > %d h; running %d DCAD-number matches first (%.1f h), %d wait for the user"
                        % (est_h, max_detail_hours, len(first), len(first) * secs / conc / 3600, rest))
                detail_phase(ctx, P, portal, conc, first, ph_ref, today)
                left = pending_details(P, cand, idx)
                L.write_bytes(os.path.join(P.dir, "DETAIL_DECISION_NEEDED.txt"),
                              ("Frisco: DCAD-number matches done; %d address-only candidates remain, about %.1f h at "
                               "concurrency %d. Run: python3 -I harvest.py frisco run --concurrency %d --max-detail-hours %d\n"
                               % (len(left), len(left) * secs / conc / 3600, conc, conc,
                                  int(len(left) * secs / conc / 3600) + 1)).encode())
                import build_snapshot
                build_snapshot.build(city)
                ctx.log("snapshot built; waiting for the user's detail decision")
                return
            detail_phase(ctx, P, portal, conc, todo, ph_ref, today)
        else:
            todo = pending_details(P, sorted(idx), idx)
            pil = (L.read_json(os.path.join(P.dir, "pilot", "pilot_report.json")) or {}).get("summary", {})
            dk = pil.get("kinds", {}).get("detail_get", {})
            meas = (dk.get("meanOkSeconds") + L.MIN_GAP + 0.07) if dk.get("meanOkSeconds") else None
            # gate on the slower of the benchmark and the pilot's measured rate (48 h rule)
            est_h = len(todo) * max(DETAIL_SECONDS_FM, meas or 0) / conc / 3600
            decision = "start_detail_pass" if est_h <= max_detail_hours else "ask_user"
            cnt = {"builtAt": L.iso_pt(), "distinctRecords": len(idx), "pendingDetails": len(todo),
                   "pilotMeasuredSecondsPerDetail": round(meas, 3) if meas else None,
                   "pilotMeasuredEstimateHours": round(len(todo) * meas / conc / 3600, 2) if meas else None,
                   "secondsPerDetailRequest": DETAIL_SECONDS_FM, "concurrency": conc,
                   "estimateHours": round(est_h, 2), "thresholdHours": max_detail_hours, "decision": decision,
                   "listSummary": summ}
            L.write_json(P.count, cnt)
            ctx.log("flower-mound distinct records=%d pending details=%d estimate=%.1f h -> %s"
                    % (len(idx), len(todo), est_h, decision))
            if decision == "ask_user":
                L.write_bytes(os.path.join(P.dir, "DETAIL_DECISION_NEEDED.txt"),
                              ("Detail estimate %.1f h > %d h for %d records; detail pass NOT started. "
                               "Run: python3 -I harvest.py flower-mound run --max-detail-hours %d\n"
                               % (est_h, max_detail_hours, len(todo), int(est_h) + 1)).encode())
                import build_snapshot
                build_snapshot.build(city)
                ctx.log("snapshot built (list only); waiting for the user's detail decision")
                return
            ctx.log("detail pass starting, expected finish %s" % L.fmt_pt(time.time() + est_h * 3600))
            detail_phase(ctx, P, portal, conc, todo, ph_ref, today)

        L.write_json(P.complete, {"completedAt": L.iso_pt(), "requests": ctx.requests,
                                  "failedAttempts": ctx.failed_attempts, "kinds": ctx.kinds})
        import build_snapshot
        s = build_snapshot.build(city)
        ctx.log("=== run complete; snapshot %s ===" % json.dumps(s.get("counts", {}).get("linkStatus")))
    except L.StopRun:
        ctx.log("run stopped: %s" % ctx.stop_reason)
    finally:
        try:
            os.remove(lk)
        except OSError:
            pass


def detail_avg(ctx, default):
    k = ctx.kinds.get("detail_get")
    if k and k["n"] >= 10:
        return k["okSecs"] / max(k["n"] - k["fail"], 1) + L.MIN_GAP + 0.07
    return default


def dcad_sample_numbers(issuer):
    s = json.load(open(L.DCAD_SAMPLES))[issuer]["sample"]
    out = []
    for r in s:
        for pn in L.split_amp(r["permitNumber"]):
            out.append((pn, r))
    return out


def cmd_pilot(city, week0=date(2026, 11, 16)):
    portal = L.PORTALS[city]
    P = L.Paths(city)
    lk = lock(P)
    os.makedirs(os.path.join(P.dir, "pilot"), exist_ok=True)
    ctx = L.RunContext(P.dir, log_every=50)
    ph_ref = [None]
    ctx.progress = progress_fn(ctx, ph_ref, 1)
    today = L.now_pt().date()
    ctx.log("=== %s PILOT start pid=%d concurrency=1 ===" % (city, os.getpid()))
    t0 = time.time()
    c = L.Client(portal, ctx, 0)
    report = {"city": city, "startedAt": L.iso_pt(), "windows": [], "details": []}
    try:
        if city == "frisco":
            specs = [prefix_window("B24-048")]
        else:
            specs = [day_window(f, week0 + timedelta(days=i)) for i in range(7) for f in ("applied", "issued")]
        list_keys = {}
        for s in specs:
            st = process_window(c, ctx, P, portal, s, None)
            report["windows"].append({k: st.get(k) for k in ("state", "rows", "gridPages", "csvSha256", "error")} | {"id": s["id"]})
            if st.get("csvPath"):
                for r in L.parse_csv(open(os.path.join(L.HARVEST_DIR, st["csvPath"]), "rb").read()):
                    pn = L.row_permit(r)
                    if pn:
                        list_keys[L.norm_permit(pn)] = pn
        # DCAD coverage check for the pilot window
        dc = {"dcad_in_window": 0, "found_in_list": 0, "missing": []}
        wk0, wk1 = week0, week0 + timedelta(days=6)
        with open(L.DCAD_PERMITS) as f:
            for line in f:
                if '"issuer": "%s"' % portal["issuer"] not in line:
                    continue
                r = json.loads(line)
                if r.get("issuer") != portal["issuer"]:
                    continue
                for pn in L.split_amp(r.get("permitNumber") or ""):
                    k = L.norm_permit(pn)
                    if city == "frisco":
                        inwin = k.startswith("B24-048")
                    else:
                        try:
                            d = date.fromisoformat((r.get("issueDate") or "")[:10])
                            inwin = wk0 <= d <= wk1
                        except ValueError:
                            inwin = False
                    if inwin:
                        dc["dcad_in_window"] += 1
                        if k in list_keys:
                            dc["found_in_list"] += 1
                        else:
                            dc["missing"].append(pn)
        report["dcadWindowCoverage"] = dc
        # 20 details: DCAD samples first, then fill from the window
        items, seen = [], set()
        for pn, s in dcad_sample_numbers(portal["issuer"]):
            k = L.norm_permit(pn)
            if k not in seen and len(items) < 20:
                seen.add(k)
                items.append(({"key": k, "permitNumber": pn, "alt": k}, s))
        for k, pn in sorted(list_keys.items()):
            if len(items) >= 20:
                break
            if k not in seen:
                seen.add(k)
                items.append(({"key": k, "permitNumber": pn}, None))
        for it, s in items:
            st = process_record(c, ctx, P, portal, it, today, nf_is_error=False)
            if st["state"] != "done" and it.get("alt") and it["alt"] != it["permitNumber"]:
                # portal spelling differs from DCAD's (UMB-13-01284 on DCAD, UMB13-01284 on the portal)
                st = process_record(c, ctx, P, portal, {"key": it["key"], "permitNumber": it["alt"]}, today,
                                    nf_is_error=False)
            ex = L.read_json(P.ext(it["key"])) or {}
            row = {"permitNumber": it["permitNumber"], "state": st["state"],
                   "sourceParcelIdRaw": ex.get("sourceParcelIdRaw"), "propertyType": ex.get("propertyType"),
                   "linkedPid": st.get("parcel_identifier"), "linkBasisOrReason": st.get("linkBasisOrReason"),
                   "issued": (ex.get("dates") or {}).get("Issued Date", {}).get("value"),
                   "issuedState": (ex.get("dates") or {}).get("Issued Date", {}).get("state"),
                   "contacts": [x["role"] for x in ex.get("contacts", [])]}
            if s:
                row.update(dcadPid=str(s["pID"]), dcadIssueDate=s.get("issueDate"),
                           pidMatchesDcad=(st.get("parcel_identifier") == str(s["pID"])) if st.get("parcel_identifier") else None)
            report["details"].append(row)
        d = report["details"]
        sam = [x for x in d if "dcadPid" in x]
        report["summary"] = {
            "windows": len(report["windows"]), "listRows": sum((w.get("rows") or 0) for w in report["windows"]),
            "distinctListRecords": len(list_keys),
            "details": len(d), "detailsDone": sum(1 for x in d if x["state"] == "done"),
            "dcadSamples": len(sam), "samplesFound": sum(1 for x in sam if x["state"] == "done"),
            "samplesLinked": sum(1 for x in sam if x.get("linkedPid")),
            "samplesLinkedMatchingDcadPid": sum(1 for x in sam if x.get("pidMatchesDcad") is True),
            "samplesLinkedWrongPid": sum(1 for x in sam if x.get("pidMatchesDcad") is False),
            "requests": ctx.requests, "failedAttempts": ctx.failed_attempts,
            "elapsedSeconds": round(time.time() - t0, 1),
            "kinds": {k: {"n": v["n"], "fail": v["fail"], "meanSeconds": round(v["secs"] / max(v["n"], 1), 3),
                          "meanOkSeconds": round(v["okSecs"] / max(v["n"] - v["fail"], 1), 3)}
                      for k, v in ctx.kinds.items()},
        }
    except L.StopRun:
        report["stopped"] = ctx.stop_reason
    finally:
        report["finishedAt"] = L.iso_pt()
        L.write_json(os.path.join(P.dir, "pilot", "pilot_report.json"), report)
        ctx.log("=== PILOT done: %s ===" % json.dumps(report.get("summary")))
        try:
            os.remove(lk)
        except OSError:
            pass
    print(json.dumps(report.get("summary"), indent=1))


def main():
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in L.PORTALS or a[1] not in ("pilot", "run"):
        sys.exit(__doc__)
    city, cmd = a[0], a[1]
    conc = int(a[a.index("--concurrency") + 1]) if "--concurrency" in a else 2
    mdh = float(a[a.index("--max-detail-hours") + 1]) if "--max-detail-hours" in a else 48.0
    if cmd == "pilot":
        wk = date.fromisoformat(a[a.index("--week") + 1]) if "--week" in a else date(2026, 11, 16)
        cmd_pilot(city, wk)
    else:
        cmd_run(city, max(1, min(conc, 4)), mdh)


if __name__ == "__main__":
    main()
