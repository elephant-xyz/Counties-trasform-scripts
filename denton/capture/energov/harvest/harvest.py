#!/usr/bin/env python3
"""Resumable EnerGov Civic Access harvester for Denton County, TX (48121).

  python3 -I harvest.py pilot <jur> [YYYY-MM]   # one month + 20 details, checked against DCAD
  python3 -I harvest.py run <jur> [<jur> ...]   # full run, tenants one after another

Layout per tenant (<root> = harvest/<jur>, or harvest/pilot/<jur> for a pilot):
  raw/list/<from>_<to>.json    raw search pages for one ApplyDate window
  raw/<CaseId>.json            raw detail + contacts (non-contractor personal data dropped) + inspections
  extracted/<CaseId>.json      normalized + linked record
  status/<CaseId>.json         per-permit outcome (linked / unlinked+reason / failed)
  selection.jsonl              Denton County filter outcome per selected row
  state.json                   resume state;  run.log  progress;  STOPPED.txt on fail-closed stop
"""
import concurrent.futures
import datetime as dt
import importlib.util
import json
import os
import sys
import threading
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("egcommon", os.path.join(HERE, "egcommon.py"))
eg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(eg)


class Run:
    def __init__(self, jur, root):
        self.jur = jur
        self.cfg = eg.TENANTS[jur]
        self.root = root
        for d in ("raw/list", "extracted", "status"):
            os.makedirs(os.path.join(root, d), exist_ok=True)
        self.state_path = os.path.join(root, "state.json")
        self.state = json.load(open(self.state_path)) if os.path.exists(self.state_path) else {
            "jurisdiction": jur, "windows": {}, "phase": "enumerate", "createdAt": eg.utcnow()}
        self.loglock = threading.Lock()
        self.client = eg.Client(jur, log=self.log)

    def log(self, msg):
        line = f"{eg.ptnow()} [{self.jur}] {msg}"
        with self.loglock:
            with open(os.path.join(self.root, "run.log"), "a") as f:
                f.write(line + "\n")

    def save(self):
        self.state["updatedAt"] = eg.utcnow()
        eg.write_json(self.state_path, self.state)

    def stop(self, why):
        with open(os.path.join(self.root, "STOPPED.txt"), "w") as f:
            f.write(f"{eg.ptnow()} {self.jur} stopped (fail closed): {why}\n"
                    f"requests={self.client.requests} errors={self.client.errors}\n"
                    "Resume after review with the same command; done windows/details are skipped.\n")
        self.state["phase_stopped"] = why
        self.save()
        self.log(f"STOPPED: {why}")

    # ---- enumeration -------------------------------------------------------------------
    @staticmethod
    def fmt(d, end=False):
        return d.strftime("%Y-%m-%dT23:59:59" if end else "%Y-%m-%dT00:00:00")

    def months(self, a, b):
        cur = a
        while cur <= b:
            nxt = (cur.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
            yield cur, min(nxt - dt.timedelta(days=1), b)
            cur = nxt

    def window_plan(self, first, last):
        """Prefix window (everything before firstDate), monthly windows, suffix (future)."""
        plan = [(dt.date(1900, 1, 1), first - dt.timedelta(days=1))]
        plan += list(self.months(first, last))
        plan.append((last + dt.timedelta(days=1), dt.date(2099, 12, 31)))
        return plan

    def list_window(self, a, b, depth=0):
        """Returns list of (key, total). Halves above CAP; fail closed on drift/mismatch."""
        key = f"{a}_{b}"
        if key in self.state["windows"]:
            return [(key, self.state["windows"][key]["total"])]
        ps = self.cfg["pageSize"]
        rows, total, pages, meta = self.client.search(self.fmt(a), self.fmt(b, True), 1, ps)
        if total is None:
            raise eg.Stop(f"window {key}: no TotalFound")
        if total > eg.CAP and a < b:
            mid = a + (b - a) / 2
            return self.list_window(a, mid, depth + 1) + self.list_window(mid + dt.timedelta(days=1), b, depth + 1)
        if total > eg.PAGING_LIMIT:
            raise eg.Stop(f"window {key} has {total} hits on one day (> paging limit)")
        for attempt in (1, 2):
            allrows, metas = list(rows), [meta]
            drift = False
            for pn in range(2, (pages or 1) + 1):
                r, t2, _, m2 = self.client.search(self.fmt(a), self.fmt(b, True), pn, ps)
                metas.append(m2)
                if t2 != total:
                    drift = True
                    break
                allrows += r
            ids = {}
            for r in allrows:
                if r["CaseId"] in ids and ids[r["CaseId"]] != r.get("CaseNumber"):
                    raise eg.Stop(f"CaseId {r['CaseId']} has two numbers {ids[r['CaseId']]!r}/{r.get('CaseNumber')!r}")
                ids[r["CaseId"]] = r.get("CaseNumber")
            if not drift and len(ids) == total == len(allrows):
                break
            self.log(f"window {key} attempt {attempt}: drift={drift} unique={len(ids)} rows={len(allrows)} total={total}; retrying")
            if attempt == 2:
                raise eg.Stop(f"window {key} total drift / reconciliation mismatch unique={len(ids)} rows={len(allrows)} total={total}")
            rows, total, pages, meta = self.client.search(self.fmt(a), self.fmt(b, True), 1, ps)
        fn = os.path.join(self.root, "raw", "list", f"{key}.json")
        eg.write_json(fn, {"jurisdiction": self.jur, "from": str(a), "to": str(b), "total": total,
                           "requests": metas, "rows": allrows})
        self.state["windows"][key] = {"total": total, "file": f"raw/list/{key}.json", "at": eg.utcnow()}
        self.save()
        return [(key, total)]

    def enumerate(self, first, last, final_check=True):
        names = self.client.tenant_check()
        self.state["tenantNames"] = names
        if "unfilteredTotalStart" not in self.state:
            _, t, _, _ = self.client.search(None, None, 1, 10)
            self.state["unfilteredTotalStart"] = t
            self.save()
        plan = self.window_plan(first, last) if final_check else list(self.months(first, last))
        t0 = time.time()
        for i, (a, b) in enumerate(plan):
            res = self.list_window(a, b)
            if i % 12 == 0 or i == len(plan) - 1:
                el = time.time() - t0
                eta = t0 + el / (i + 1) * len(plan)
                self.log(f"phase=enumerate windows done={i + 1} total={len(plan)} rows_so_far={self.sum_rows()} "
                         f"failures={self.client.errors} eta_enumerate={eg.ptnow(eta)}")
        if final_check:
            self.reconcile(first, last)

    def sum_rows(self):
        return sum(w["total"] for w in self.state["windows"].values())

    def all_rows(self):
        for key in sorted(self.state["windows"]):
            with open(os.path.join(self.root, self.state["windows"][key]["file"])) as f:
                for r in json.load(f)["rows"]:
                    yield r

    def reconcile(self, first, last):
        for attempt in (1, 2):
            _, total_now, _, _ = self.client.search(None, None, 1, 10)
            ids = {}
            n = 0
            for r in self.all_rows():
                n += 1
                if r["CaseId"] in ids and ids[r["CaseId"]] != r.get("CaseNumber"):
                    raise eg.Stop(f"CaseId {r['CaseId']} has two numbers across windows")
                ids[r["CaseId"]] = r.get("CaseNumber")
            s = self.sum_rows()
            self.state["reconcile"] = {"unfilteredTotalStart": self.state["unfilteredTotalStart"],
                                       "unfilteredTotalEnd": total_now, "sumOfWindows": s,
                                       "rowsRead": n, "uniqueCaseIds": len(ids), "at": eg.utcnow(), "attempt": attempt}
            self.save()
            if s == n == len(ids) == total_now:
                self.log(f"reconciled: sum of windows {s} == unique CaseIds == unfiltered total {total_now}")
                return
            self.log(f"reconcile mismatch attempt {attempt}: sum={s} rows={n} unique={len(ids)} total={total_now}; "
                     "re-listing the last two months and the future window")
            # new permits arrive during a long run: redo the newest windows once
            today = dt.date.today()
            cutoff = (today.replace(day=1) - dt.timedelta(days=1)).replace(day=1)
            for key in list(self.state["windows"]):
                a = dt.date.fromisoformat(key.split("_")[0])
                if a >= cutoff:
                    del self.state["windows"][key]
            self.save()
            for a, b in self.window_plan(first, last):
                if a >= cutoff:
                    self.list_window(a, b)
        raise eg.Stop(f"sum of windows {self.sum_rows()} != unfiltered total / unique CaseIds after re-list")

    # ---- selection + details -------------------------------------------------------------
    def select(self, dcad):
        sel, excl = [], {}
        for r in self.all_rows():
            ok, why = eg.select_row(self.cfg, r, dcad)
            if ok:
                sel.append({"CaseId": r["CaseId"], "CaseNumber": r.get("CaseNumber"), "reason": why,
                            "MainParcel": r.get("MainParcel"), "address_key": eg.portal_addr_key(r.get("Address"))})
            else:
                excl[why] = excl.get(why, 0) + 1
        with open(os.path.join(self.root, "selection.jsonl"), "w") as f:
            for s in sel:
                f.write(json.dumps(s) + "\n")
        self.state["selection"] = {"selected": len(sel), "excluded_by_reason": excl,
                                   "selected_by_reason": _count(s["reason"] for s in sel)}
        self.save()
        self.log(f"selection: {len(sel)} selected, excluded {excl}")
        return sel

    def rows_by_id(self):
        return {r["CaseId"]: r for r in self.all_rows()}

    def fetch_one(self, row, selrec, dcad, group):
        cid = row["CaseId"]
        st_path = os.path.join(self.root, "status", f"{cid}.json")
        if os.path.exists(st_path):
            st = json.load(open(st_path))
            if st.get("state") in ("linked", "unlinked", "detail_unavailable"):
                return st["state"]
        payload, meta = self.client.detail(cid)
        res = (payload or {}).get("Result")
        raw = {"list": row, "selection": selrec, "detail": {"payload": payload, "meta": meta}}
        if not payload.get("Success", True) or not res:
            raw_path = os.path.join(self.root, "raw", f"{cid}.json")
            eg.write_json(raw_path, raw)
            eg.write_json(st_path, {"caseId": cid, "permitNumber": row.get("CaseNumber"), "state": "detail_unavailable",
                                    "reason": f"detail Success={payload.get('Success')} {payload.get('ErrorMessage')!r}",
                                    "at": eg.utcnow()})
            return "detail_unavailable"
        if (res.get("PermitNumber") or "") != (row.get("CaseNumber") or "") or \
                (res.get("PermitId") or "").lower() != cid.lower():
            raise eg.Stop(f"detail identity mismatch CaseId={cid} list={row.get('CaseNumber')!r} detail={res.get('PermitNumber')!r}")
        if self.cfg["contactsPublic"]:
            pages, metas, rows = self.client.contacts(cid)
            okc = all(p.get("Success") for p in pages)
            raw["contacts"] = {"state": "ok" if okc else "contacts_success_false", "rows": eg.redact_contacts(rows),
                               "meta": metas, "note": "non-contractor contact personal data dropped before write"}
        if self.cfg["inspectionsPublic"]:
            pages, metas, rows = self.client.inspections(cid)
            if pages and pages[0].get("StatusCode") == 204 and not pages[0].get("Success"):
                state = "no_content_204"
            elif all(p.get("Success") for p in pages):
                state = "ok"
            else:
                state = "inspections_success_false"
            for r in rows:
                r.pop("Contacts", None)
                r.pop("PrimaryInspectorEmail", None)
            raw["inspections"] = {"state": state, "rows": rows, "meta": metas}
        eg.write_json(os.path.join(self.root, "raw", f"{cid}.json"), raw)
        rec = eg.normalize(self.jur, raw)
        rec = eg.link(self.jur, rec, dcad, group)
        eg.write_json(os.path.join(self.root, "extracted", f"{cid}.json"), rec)
        state = "linked" if rec["parcel_identifier"] else "unlinked"
        eg.write_json(st_path, {"caseId": cid, "permitNumber": rec["permit_number"], "state": state,
                                "reason": rec["unlinked_reason"], "parcel_identifier": rec["parcel_identifier"],
                                "dcad_crosscheck": rec["dcad_crosscheck"].get("state"), "at": eg.utcnow()})
        return state

    def details(self, sel, dcad, group, workers=1, limit=None):
        byid = self.rows_by_id()
        todo = [s for s in sel if not _done(os.path.join(self.root, "status", f"{s['CaseId']}.json"))]
        if limit is not None:
            todo = todo[:limit]
        total = len(sel) if limit is None else len(todo)
        done0 = len(sel) - len(todo) if limit is None else 0
        self.state["phase"] = "detail"
        self.save()
        counts = {"done": done0, "failed": 0}
        t0 = time.time()
        lock = threading.Lock()
        self.log(f"phase=detail start todo={len(todo)} total={total} workers={workers}")

        def work(s):
            try:
                st = self.fetch_one(byid[s["CaseId"]], s, dcad, group)
            except eg.Stop:
                raise
            except Exception as e:
                eg.write_json(os.path.join(self.root, "status", f"{s['CaseId']}.json"),
                              {"caseId": s["CaseId"], "permitNumber": s["CaseNumber"], "state": "failed",
                               "reason": f"{type(e).__name__}: {e}", "at": eg.utcnow()})
                st = "failed"
            with lock:
                counts["done"] += 1
                if st == "failed":
                    counts["failed"] += 1
                n = counts["done"] - done0
                if n % 50 == 0 or counts["done"] == total:
                    rate = (time.time() - t0) / max(n, 1)
                    eta = time.time() + rate * (total - counts["done"])
                    self.log(f"phase=detail done={counts['done']} total={total} failures={counts['failed']} "
                             f"http_errors={self.client.errors} requests={self.client.requests} eta={eg.ptnow(eta)}")
            return st

        if workers <= 1:
            for s in todo:
                work(s)
        else:
            with concurrent.futures.ThreadPoolExecutor(workers) as ex:
                futs = [ex.submit(work, s) for s in todo]
                for f in concurrent.futures.as_completed(futs):
                    f.result()  # re-raises Stop
        return counts


def _count(it):
    out = {}
    for x in it:
        out[x] = out.get(x, 0) + 1
    return out


def _done(path):
    if not os.path.exists(path):
        return False
    try:
        return json.load(open(path)).get("state") in ("linked", "unlinked", "detail_unavailable")
    except ValueError:
        return False


def pilot_month(cfg, dcad):
    """Month with the most DCAD-issued permits for the tenant's issuers, on/after the
    portal era (2023 for tylerhost tenants; 2025-04 for Corinth)."""
    floor = {"denton-county": "2023-06", "corinth": "2025-04", "prosper": "2023-03",
             "southlake": "2023-01", "coppell": "2015-01"}
    c = {}
    for hits in dcad.by_number.values():
        for h in hits:
            m = (h["issueDate"] or "")[:7]
            if m and m >= floor[[k for k, v in eg.TENANTS.items() if v is cfg][0]] and m <= "2026-10":
                c[m] = c.get(m, 0) + 1
    return max(c, key=lambda m: c[m]) if c else None


def pilot(jur, month=None):
    cfg = eg.TENANTS[jur]
    root = os.path.join(HERE, "pilot", jur)
    r = Run(jur, root)
    dcad = eg.Dcad(cfg["issuers"])
    group = eg.group_pids()
    month = month or pilot_month(cfg, dcad)
    a = dt.date.fromisoformat(month + "-01")
    b = (a.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)
    r.log(f"pilot month {month}")
    rep = {"jurisdiction": jur, "month": month, "startedAt": eg.utcnow()}
    try:
        r.enumerate(a, b, final_check=False)
        rep["tenantNames"] = r.state["tenantNames"]
        rep["unfilteredTotal"] = r.state["unfilteredTotalStart"]
        rep["monthRows"] = r.sum_rows()
        rep["windows"] = r.state["windows"]
        sel = r.select(dcad)
        rep["selection"] = r.state["selection"]
        # prefer selected rows whose number is in DCAD so the pilot checks against DCAD
        in_dcad = [s for s in sel if (s["CaseNumber"] or "").upper() in dcad.by_number]
        rest = [s for s in sel if s not in in_dcad]
        pick = (in_dcad + rest)[:20]
        probe = []
        if len(pick) < 20:
            # address-filtered tenant: add DCAD-number rows as a pilot-only probe (not part of the selection)
            selected = {s["CaseId"] for s in pick}
            for row in r.all_rows():
                if len(pick) + len(probe) >= 20:
                    break
                if row["CaseId"] not in selected and (row.get("CaseNumber") or "").upper() in dcad.by_number:
                    probe.append({"CaseId": row["CaseId"], "CaseNumber": row["CaseNumber"], "reason": "pilot_dcad_number_probe",
                                  "MainParcel": row.get("MainParcel"), "address_key": eg.portal_addr_key(row.get("Address"))})
        rep["monthRowsWithDcadNumber"] = sum(1 for row in r.all_rows() if (row.get("CaseNumber") or "").upper() in dcad.by_number)
        r.details(pick + probe, dcad, group, workers=1)
        out = []
        for s in pick + probe:
            st = json.load(open(os.path.join(root, "status", f"{s['CaseId']}.json")))
            ex_path = os.path.join(root, "extracted", f"{s['CaseId']}.json")
            ex = json.load(open(ex_path)) if os.path.exists(ex_path) else {}
            out.append({"number": s["CaseNumber"], "selection": s["reason"], "state": st["state"], "reason": st.get("reason"),
                        "parcel_raw": ex.get("parcel_raw"), "pid": ex.get("parcel_identifier"),
                        "dcad": (ex.get("dcad_crosscheck") or {}).get("state"),
                        "dcad_pids": (ex.get("dcad_crosscheck") or {}).get("dcad_pids"),
                        "dcad_issue": (ex.get("dcad_crosscheck") or {}).get("dcad_issue_dates"),
                        "issued": (ex.get("issued_date") or {}).get("value"),
                        "issued_state": (ex.get("issued_date") or {}).get("evidence_state"),
                        "contractors": [c.get("contractor_name_raw") for c in ex.get("contractors") or []],
                        "contractor_state": ex.get("contractor_evidence_state"),
                        "roles": ex.get("contact_roles_seen"), "inspections": len(ex.get("inspections") or []),
                        "inspections_state": ex.get("inspections_evidence_state")})
        rep["details"] = out
        rep["requests"] = r.client.requests
        rep["httpErrors"] = r.client.errors
        rep["clean"] = r.client.errors == 0 and all(o["state"] != "failed" for o in out)
    except eg.Stop as e:
        r.stop(str(e))
        rep["stopped"] = str(e)
        rep["clean"] = False
    rep["finishedAt"] = eg.utcnow()
    eg.write_json(os.path.join(root, "pilot-report.json"), rep)
    print(json.dumps(rep, indent=1, default=str)[:20000])


def run(jur):
    cfg = eg.TENANTS[jur]
    root = os.path.join(HERE, jur)
    r = Run(jur, root)
    if os.path.exists(os.path.join(root, "STOPPED.txt")):
        os.replace(os.path.join(root, "STOPPED.txt"), os.path.join(root, f"STOPPED-{int(time.time())}.txt"))
    pilot_rep = os.path.join(HERE, "pilot", jur, "pilot-report.json")
    clean = os.path.exists(pilot_rep) and json.load(open(pilot_rep)).get("clean")
    workers = cfg["workers"] if clean else 1
    r.log(f"run start pid={os.getpid()} workers={workers} (pilot clean={clean})")
    try:
        first = dt.date.fromisoformat(cfg["firstDate"])
        today = dt.date.today()
        last = (today.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)
        if r.state.get("phase") == "enumerate" or "reconcile" not in r.state:
            r.enumerate(first, last)
        dcad = eg.Dcad(cfg["issuers"])
        group = eg.group_pids()
        sel = r.select(dcad)
        counts = r.details(sel, dcad, group, workers=workers)
        r.state["phase"] = "done"
        r.state["detailCounts"] = counts
        r.state["requests"] = r.client.requests
        r.state["httpErrors"] = r.client.errors
        r.state["completedAt"] = eg.utcnow()
        r.save()
        r.log(f"harvest done {counts}; building snapshot")
        import subprocess
        p = subprocess.run([sys.executable, "-I", os.path.join(HERE, "build_snapshot.py"), jur],
                           capture_output=True, text=True)
        r.log(f"build_snapshot exit={p.returncode} {p.stdout[-800:]} {p.stderr[-800:]}")
        return None
    except eg.Stop as e:
        r.stop(str(e))
        return str(e)
    except Exception as e:
        r.stop(f"unexpected {type(e).__name__}: {e}\n{traceback.format_exc()}")
        return f"unexpected {type(e).__name__}: {e}"


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "pilot":
        pilot(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    elif cmd == "run":
        for j in sys.argv[2:]:
            why = run(j)
            if why and ("blocked" in why or "error rate" in why):
                print(f"{j} stopped ({why}); chain halted to protect the shared host", file=sys.stderr)
                sys.exit(2)
            if why:
                print(f"{j} stopped ({why}); continuing with the next tenant", file=sys.stderr)
    else:
        sys.exit(__doc__)
