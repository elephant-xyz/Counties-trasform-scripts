"""The Colony (DCAD C03) eTRAKiT list-only harvest + address linking + snapshot.

usage (always `python3 -I`):
  python3 -I harvest_colony.py pilot                    # concurrency 1: months 0611, 1107, 1401 + checks
  python3 -I harvest_colony.py run [--concurrency 2]
  python3 -I harvest_colony.py snapshot                 # rebuild snapshot/the-colony from what is harvested

Windows (BEGINS WITH on the permit number, cap 300, grid page size 10, CSV export only when the grid has rows):
  - letter roots A..Z split by adding a character while at the cap (covers B0208-B0507, E04, S03, MISC02, oddballs);
  - YYMM-00 .. YYMM-09 and YYMM-1 for every month 0510..2612 (split by adding a digit while at the cap);
  - supplements: BEGINS WITH YYMM and YY, exported even when capped, to catch odd numbers such as `2504`
    or `250` that sort before `YYMM-NNNN` (state capped_supplement when at the cap).
No detail pass (detail pages are empty anonymously). Dates are never derived from the permit number.
Link: exact normalized address -> exactly one DCAD C03 pID (nightly roll, cityTaxingUnitCode C03, plus situs on
DCAD C03 permit rows), and that pID must have a situs zip in the nightly roll; else unlinked with a reason.
An exact DCAD permit-number match is recorded as evidence only.
"""
import csv
import hashlib
import json
import os
import queue
import sys
import time
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import etrakit_lib as L  # noqa: E402
import harvest as H  # noqa: E402  (pool, phase, lock, child_prefixes only)

CITY = "the-colony"
PORTAL = L.PORTALS[CITY]
PS = PORTAL["page_size"]
CAP = PORTAL["cap"]
NIGHTLY = os.path.join(os.path.dirname(L.PERMIT_PORTALS_DIR), "downloads", "dcad", "nightly",
                       "nightly_appraisals.csv")
GROUP_DIR = os.path.join(os.path.dirname(L.PERMIT_PORTALS_DIR), "runs", "full-2026-11", "group")
DONE = ("terminal", "empty", "split", "capped_supplement")


def pw(p, kind="prefix"):
    return {"id": ("supp_" if kind == "supplement" else "prefix_") + p, "kind": kind,
            "by": "Permit_Main.PERMIT_NO", "oper": "BEGINS WITH", "value": p}


def months(a="0510", b="2612"):
    y, m = int(a[:2]), int(a[2:])
    out = []
    while "%02d%02d" % (y, m) <= b:
        out.append("%02d%02d" % (y, m))
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def month_windows(mm):
    return [pw("%s-0%d" % (mm, i)) for i in range(10)] + [pw(mm + "-1"), pw(mm, "supplement")]


def all_windows():
    w = [pw(c) for c in H.LETTERS]
    for mm in months():
        w += month_windows(mm)
    w += [pw("%02d" % y, "supplement") for y in range(5, 27)]
    return w


def validate(spec, recs, grid, pages):
    n = len(recs)
    if pages:
        if not ((pages - 1) * PS < n <= pages * PS):
            return False, "csv rows %d do not fit grid pages %d" % (n, pages)
    elif n != len(grid):
        return False, "csv rows %d != grid rows %d" % (n, len(grid))
    if not n:
        return False, "empty export after a non-empty grid"
    bad = sum(1 for r in recs if not (L.row_permit(r) or "").upper().startswith(spec["value"].upper()))
    if bad > n * 0.5:
        return False, "%d/%d export rows do not match the prefix" % (bad, n)
    return True, ("%d rows outside the prefix" % bad) if bad else None


def process_window(c, ctx, P, spec, q):
    path = P.win(spec["id"])
    st = L.read_json(path)
    if st and st.get("state") in DONE:
        if st["state"] == "split" and q is not None:
            for ch in st["children"]:
                q.put(pw(ch))
        return st
    last = None
    for _ in range(4):
        try:
            grid, pages = c.search(spec["by"], spec["oper"], spec["value"])
            base = {"window": spec, "observedAt": L.iso_pt(), "gridPages": pages, "gridRowsPage1": len(grid)}
            if not grid:
                st = dict(base, state="empty", rows=0)
                L.write_json(path, st)
                c.resets = 0
                return st
            if spec["kind"] == "prefix" and pages and pages * PS >= CAP:
                kids = H.child_prefixes(spec["value"])
                st = dict(base, state="split", reason="grid at the %d cap (%d pages)" % (CAP, pages), children=kids)
                L.write_json(path, st)
                if q is not None:
                    for ch in kids:
                        q.put(pw(ch))
                c.resets = 0
                return st
            raw = c.export_csv()
            recs = L.parse_csv(raw)
            ok, note = validate(spec, recs, grid, pages)
            if not ok:
                raise L.SessionReset("export check failed for %s: %s" % (spec["id"], note))
            cpath = P.csv(spec["id"])
            L.write_bytes(cpath, raw)
            n = len(recs)
            if n < CAP:
                state = "terminal"
            elif spec["kind"] == "supplement":
                state = "capped_supplement"  # first 300 ascending only; the full range is covered elsewhere
            else:
                state = "split"
            st = dict(base, state=state, rows=n, csvPath=P.rel(cpath), csvSha256=L.sha256_bytes(raw),
                      csvBytes=len(raw), note=note)
            if state == "split":
                st["children"] = H.child_prefixes(spec["value"])
                if q is not None:
                    for ch in st["children"]:
                        q.put(pw(ch))
            L.write_json(path, st)
            c.resets = 0
            return st
        except L.SessionReset as e:
            last = str(e)
            c.reset(last)
        except (L.Transient, L.Permanent) as e:
            last = str(e)
            break
    st = {"window": spec, "state": "failed", "error": last, "observedAt": L.iso_pt()}
    L.write_json(path, st)
    ctx.log("window %s failed: %s" % (spec["id"], last))
    return st


def list_phase(ctx, P, n, specs, ph_ref, name):
    q = queue.Queue()
    for s in specs:
        q.put(s)
    ph = H.Phase(name, total=None)

    def handle(c, spec):
        pre = L.read_json(P.win(spec["id"]))
        skipped = bool(pre and pre.get("state") in DONE)
        st = process_window(c, ctx, P, spec, q)
        return st["state"] != "failed", skipped
    H.run_pool(ctx, PORTAL, n, q, handle, ph, ph_ref)


# ----------------------------------------------------------------- DCAD C03 address map
def dcad_maps():
    addr, pid_zip, by_num = {}, {}, {}
    src = Counter()
    with open(NIGHTLY, newline="", encoding="cp1252", errors="replace") as f:
        for r in csv.DictReader(f):
            if (r.get("cityTaxingUnitCode") or "").strip() != "C03":
                continue
            pid = str(int(r["pid"])) if (r.get("pid") or "").strip().isdigit() else None
            if not pid:
                continue
            z = (r.get("situsZip") or "").strip()
            if z:
                pid_zip[pid] = z
            else:
                pid_zip.setdefault(pid, "")
            a = r.get("situs_street_address") or " ".join(
                x for x in (r.get(k, "").strip() for k in ("situsStreetNumb", "situsStreetPrefix",
                                                           "situsStreetName", "situsStreetSuff")) if x)
            k = L.norm_address(a)
            if k:
                addr.setdefault(k, set()).add(pid)
                src["nightly_address_keys"] += 1
    with open(L.DCAD_PERMITS) as f:
        for line in f:
            if '"issuer": "C03"' not in line:
                continue
            r = json.loads(line)
            if r.get("issuer") != "C03" or r.get("pID") is None:
                continue
            pid = str(r["pID"])
            parts = [(r.get(k) or "").strip() for k in ("situsStreetNum", "situsPrefix", "situsStreet",
                                                        "situsStreetSuffix")]
            k = L.norm_address(" ".join(p for p in parts if p))
            if k:
                addr.setdefault(k, set()).add(pid)
                src["permit_address_keys"] += 1
            for pn in L.split_amp(r.get("permitNumber") or ""):
                by_num.setdefault(L.norm_permit(pn), []).append(
                    {"pID": pid, "issueDateRaw": r.get("issueDate"), "permitType": r.get("permitType")})
    return addr, pid_zip, by_num, src


def link(e, addr, pid_zip):
    a = L.row_address(e["listRow"])
    if not a:
        return None, "address_missing", None
    k = L.norm_address(a)
    if not k:
        return None, "address_unparseable", None
    pids = addr.get(k)
    if not pids:
        return None, "address_not_in_dcad_c03", {"addressKey": k}
    if len(pids) > 1:
        return None, "address_ambiguous_multiple_pids", {"addressKey": k, "candidatePids": sorted(pids)}
    pid = next(iter(pids))
    gz = os.path.join(GROUP_DIR, pid + ".zip")
    if not os.path.isfile(gz):
        return None, "pid_not_in_group", {"addressKey": k, "candidatePid": pid}
    return pid, "exact_normalized_address_single_dcad_c03_pid", {"addressKey": k, "groupZip": os.path.relpath(gz, L.HARVEST_DIR)}


def build_snapshot(P, complete=None):
    idx, lsum = L.build_list_index(P)
    addr, pid_zip, by_num, src = dcad_maps()
    os.makedirs(P.snapshot, exist_ok=True)
    reasons, pn_ev = Counter(), Counter()
    files = {"linked": os.path.join(P.snapshot, "linked-permits.jsonl"),
             "unlinked": os.path.join(P.snapshot, "unlinked-permits.jsonl")}
    hs = {k: hashlib.sha256() for k in files}
    fh = {k: open(v + ".tmp", "w") for k, v in files.items()}
    for key in sorted(idx):
        e = idx[key]
        pid, basis, ev = link(e, addr, pid_zip)
        m = by_num.get(key) or []
        if m:
            pn_ev["dcad_permit_number_match"] += 1
            if pid:
                pn_ev["match_agrees_with_address_link" if any(x["pID"] == pid for x in m)
                      else "match_disagrees_with_address_link"] += 1
        rec = {
            "jurisdictionKey": PORTAL["jurisdictionKey"], "countyFips": L.COUNTY_FIPS, "dcadIssuer": "C03",
            "adapterKey": L.ADAPTER_KEY, "permitNumber": e["permitNumber"], "permitNumberNormalized": key,
            "normalizationVersion": L.NORMALIZATION_VERSION, "recordIds": e["recordIds"],
            "permitNumberCollision": e.get("collision", False), "listSiteAddress": L.row_address(e["listRow"]),
            "detailState": "unavailable_anonymous", "dates": {},
            "dateEvidence": "unavailable (list has no dates; anonymous detail is empty; never derived from the number)",
            "contractors": [], "contractorEvidence": "unavailable",
            "parcel_identifier": pid, "linkStatus": "linked" if pid else "unlinked",
            "linkEvidence": ev, "dcadPermitNumberMatch": m or None,
            "evidence": {"listWindows": e["windows"], "listCsv": e["csvRefs"]},
        }
        if pid:
            rec["linkBasis"] = basis
        else:
            rec["unlinkedReason"] = basis
            reasons[basis] += 1
        line = json.dumps(rec, sort_keys=True, separators=(",", ":")) + "\n"
        k = "linked" if pid else "unlinked"
        hs[k].update(line.encode())
        fh[k].write(line)
    for k, f in fh.items():
        f.close()
        os.replace(files[k] + ".tmp", files[k])
    n_link = len(idx) - sum(reasons.values())
    summary = {
        "jurisdictionKey": PORTAL["jurisdictionKey"], "routeKey": PORTAL["jurisdictionKey"],
        "adapterKey": L.ADAPTER_KEY, "jurisdictionName": PORTAL["name"], "countyFips": L.COUNTY_FIPS,
        "dcadIssuer": "C03", "sourceUrl": PORTAL["url"],
        "snapshotSha256": hs["linked"].hexdigest(), "snapshotFile": "linked-permits.jsonl",
        "unlinkedSha256": hs["unlinked"].hexdigest(), "unlinkedFile": "unlinked-permits.jsonl",
        "completedAt": complete["completedAt"] if complete else None, "complete": bool(complete),
        "builtAt": L.iso_pt(),
        "counts": {"records": len(idx), "linked": n_link, "unlinked": sum(reasons.values()),
                   "unlinkedByReason": dict(sorted(reasons.items())), "dcadPermitNumberEvidence": dict(pn_ev)},
        "dcadReference": {"nightlyRoll": os.path.relpath(NIGHTLY, L.HARVEST_DIR), "c03Pids": len(pid_zip),
                          "c03PidsWithZip": sum(1 for z in pid_zip.values() if z), "addressKeys": len(addr),
                          "sources": dict(src)},
        "coverage": {"windowsByState": lsum.get("windowsByState"), "cappedWindows": lsum.get("cappedWindows"),
                     "failedWindows": lsum.get("failedWindows"), "permitNumberCollisions": lsum.get("collisions")},
        "linkRule": ("exact normalized situs address (units dropped) mapping to exactly one DCAD C03 pID whose "
                     "runs/full-2026-11/group/<pID>.zip exists; DCAD permit-number matches are evidence only"),
        "notes": ["list only: no dates, no contractors (anonymous detail pages are empty)",
                  "ambiguous addresses (several pIDs, e.g. condos) stay unlinked"],
    }
    L.write_json(os.path.join(P.snapshot, "summary.json"), summary)
    return summary


# ----------------------------------------------------------------- commands
def cmd_pilot():
    P = L.Paths(CITY)
    lk = H.lock(P)
    os.makedirs(os.path.join(P.dir, "pilot"), exist_ok=True)
    ctx = L.RunContext(P.dir, log_every=50)
    ph_ref = [None]
    ctx.progress = H.progress_fn(ctx, ph_ref, 1)
    ctx.log("=== the-colony PILOT start pid=%d concurrency=1 ===" % os.getpid())
    t0 = time.time()
    rep = {"startedAt": L.iso_pt(), "windows": []}
    try:
        c = L.Client(PORTAL, ctx, 0)
        pm = ["0611", "1107", "1401"]
        q = queue.Queue()
        for mm in pm:
            for s in month_windows(mm):
                q.put(s)
        while not q.empty():
            s = q.get()
            st = process_window(c, ctx, P, s, q)
            rep["windows"].append({"id": s["id"], "state": st["state"], "rows": st.get("rows"),
                                   "gridPages": st.get("gridPages"), "error": st.get("error")})
        idx, _ = L.build_list_index(P)
        addr, pid_zip, by_num, _ = dcad_maps()
        # coverage: DCAD C03 permit numbers in the pilot months
        dc = {"dcad_in_months": 0, "found": 0, "missing": []}
        for k, v in by_num.items():
            if k[:4] in pm and len(k) > 4 and k[4] == "-":
                dc["dcad_in_months"] += 1
                if k in idx:
                    dc["found"] += 1
                else:
                    dc["missing"].append(k)
        rep["dcadMonthCoverage"] = dc
        samples = json.load(open(L.DCAD_SAMPLES))["C03"]["sample"]
        sres = []
        for s in samples:
            k = L.norm_permit(s["permitNumber"])
            if k[:4] not in pm:
                continue
            e = idx.get(k)
            row = {"permitNumber": s["permitNumber"], "dcadPid": str(s["pID"]), "inList": bool(e)}
            if e:
                pid, basis, ev = link(e, addr, pid_zip)
                row.update(listAddress=L.row_address(e["listRow"]), linkedPid=pid, basisOrReason=basis,
                           matchesDcadPid=(pid == str(s["pID"])) if pid else None)
            sres.append(row)
        rep["samples"] = sres
        # link outcome over all pilot rows
        oc = Counter()
        agree = Counter()
        for k, e in idx.items():
            pid, basis, _ = link(e, addr, pid_zip)
            oc[basis] += 1
            if pid and by_num.get(k):
                agree["agree" if any(x["pID"] == pid for x in by_num[k]) else "disagree"] += 1
        rep["linkOutcomes"] = dict(oc)
        rep["permitNumberEvidenceVsAddressLink"] = dict(agree)
        rep["summary"] = {"windows": len(rep["windows"]), "distinctRecords": len(idx),
                          "states": dict(Counter(w["state"] for w in rep["windows"])),
                          "requests": ctx.requests, "failedAttempts": ctx.failed_attempts,
                          "elapsedSeconds": round(time.time() - t0, 1),
                          "kinds": {k: {"n": v["n"], "fail": v["fail"],
                                        "meanOkSeconds": round(v["okSecs"] / max(v["n"] - v["fail"], 1), 3)}
                                    for k, v in ctx.kinds.items()}}
    except L.StopRun:
        rep["stopped"] = ctx.stop_reason
    finally:
        rep["finishedAt"] = L.iso_pt()
        L.write_json(os.path.join(P.dir, "pilot", "pilot_report.json"), rep)
        ctx.log("=== PILOT done: %s ===" % json.dumps(rep.get("summary")))
        try:
            os.remove(lk)
        except OSError:
            pass
    print(json.dumps({k: rep.get(k) for k in ("summary", "dcadMonthCoverage", "samples", "linkOutcomes",
                                              "permitNumberEvidenceVsAddressLink")}, indent=1))


def cmd_run(conc):
    P = L.Paths(CITY)
    lk = H.lock(P)
    sp = os.path.join(P.dir, "STOPPED.txt")
    if os.path.exists(sp):
        os.replace(sp, sp + ".%d" % int(time.time()))
    ctx = L.RunContext(P.dir)
    ph_ref = [None]
    ctx.progress = H.progress_fn(ctx, ph_ref, conc)
    ctx.log("=== the-colony run start pid=%d concurrency=%d (list only) ===" % (os.getpid(), conc))
    try:
        specs = all_windows()
        for attempt in (1, 2):
            list_phase(ctx, P, conc, specs, ph_ref, "list-prefix-pass%d" % attempt)
            failed = [s for s in specs if (L.read_json(P.win(s["id"])) or {}).get("state") == "failed"]
            # failed children of split nodes are re-queued from their parents on the next pass
            anyfail = any((L.read_json(os.path.join(P.win_status, f)) or {}).get("state") == "failed"
                          for f in os.listdir(P.win_status) if f.endswith(".json"))
            if not anyfail:
                break
            ctx.log("retrying failed windows (pass %d)" % (attempt + 1))
        comp = {"completedAt": L.iso_pt(), "requests": ctx.requests, "failedAttempts": ctx.failed_attempts,
                "kinds": ctx.kinds}
        L.write_json(P.complete, comp)
        s = build_snapshot(P, comp)
        ctx.log("=== run complete; snapshot counts %s ===" % json.dumps(s["counts"]))
    except L.StopRun:
        ctx.log("run stopped: %s" % ctx.stop_reason)
    finally:
        try:
            os.remove(lk)
        except OSError:
            pass


def gate(every=1800, give_up_h=12.0):
    """One anonymous bootstrap every `every` s until the F5 bot check is gone. Never runs challenge code."""
    P = L.Paths(CITY)
    ctx = L.RunContext(P.dir)
    t_end = time.time() + give_up_h * 3600
    while True:
        c = L.Client(PORTAL, ctx, 0)
        st, raw, hdrs, err, secs = c._once("GET", c.url, None, "bootstrap_gate")
        t = raw.decode("utf-8", "replace")
        clean = st == 200 and not err and "__VIEWSTATE" in t and not L.CHALLENGE_RE.search(t)
        ctx.log("gate: status=%s bytes=%d %s" % (st, len(raw), "clean" if clean else "bot check / not an eTRAKiT page"))
        if clean:
            return True
        if time.time() + every > t_end:
            ctx.trip("F5 bot check persisted for %.0f h of hourly-ish gate probes; nothing harvested past the gate"
                     % give_up_h)
            return False
        ctx.log("gate: next probe at %s" % L.fmt_pt(time.time() + every))
        time.sleep(every)


def cmd_auto(conc):
    P = L.Paths(CITY)
    if not gate():
        return
    time.sleep(5)
    cmd_pilot()
    rep = L.read_json(os.path.join(P.dir, "pilot", "pilot_report.json")) or {}
    sm = rep.get("summary") or {}
    if rep.get("stopped") or sm.get("failedAttempts", 1) > 0 or sm.get("states", {}).get("failed"):
        L.RunContext(P.dir).log("pilot not clean (%s); staying at concurrency 1 for the full run"
                                % json.dumps({"stopped": rep.get("stopped"), "failedAttempts": sm.get("failedAttempts")}))
        conc = 1
    cmd_run(conc)


def main():
    a = sys.argv[1:]
    if a and a[0] == "auto":
        conc = int(a[a.index("--concurrency") + 1]) if "--concurrency" in a else 2
        return cmd_auto(max(1, min(conc, 2)))
    if not a or a[0] not in ("pilot", "run", "snapshot"):
        sys.exit(__doc__)
    if a[0] == "pilot":
        cmd_pilot()
    elif a[0] == "run":
        conc = int(a[a.index("--concurrency") + 1]) if "--concurrency" in a else 2
        cmd_run(max(1, min(conc, 2)))
    else:
        P = L.Paths(CITY)
        print(json.dumps(build_snapshot(P, L.read_json(P.complete)), indent=1))


if __name__ == "__main__":
    main()
