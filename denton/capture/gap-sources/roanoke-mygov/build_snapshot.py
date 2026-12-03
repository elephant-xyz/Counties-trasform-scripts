"""Build the county-permit-adapter bulk snapshot for one MyGov tenant from harvested artifacts.

  python3 -I build_snapshot.py <slug|all>

Writes harvest/snapshot/<jurisdiction>/
  linked-permits.jsonl    one normalized permit per line, bound to parcel_identifier (DCAD pID)
  unlinked-permits.jsonl  valid-unlinked permits, each with reason no_dcad_match |
                          ambiguous_dcad_match | non_denton_address
  summary.json            jurisdictionKey, snapshotSha256, completedAt, counts, coverage, capability row

Rules: link only by exact normalized situs address to one pID (or, Little Elm, by the report's
Property ID when it is in the roll and does not disagree with the address link); never by guess.
Dates are kept as separate fields with evidence states; 0000-00-00 and impossible dates are
invalid_quarantined with the raw value; no date is synthesized. Staff/owner personal data is
not carried; contractor names/roles (report) are source-name attribution only, no licence.
"""
import collections
import datetime as dt
import hashlib
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

ADAPTER = "mygov"
REPORT_DROP = re.compile(r"(?i)email|phone|contractor contact")


def iso_now():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def steps_of(detail):
    out = []
    for a in (detail or {}).get("audits") or []:
        if "step_id" not in a:
            continue
        out.append({"step_id": a.get("step_id"), "title": a.get("title"), "type": a.get("type"),
                    "result": a.get("status"), "completed_flag": a.get("flag_completed"),
                    "date_completed": C.date_field(a.get("date_completed"), "audit.date_completed"),
                    "date_ready": C.date_field(a.get("date_ready"), "audit.date_ready"),
                    "date_due": C.date_field(a.get("date_due"), "audit.date_due")})
    return out


def print_permit_issue(steps):
    """Issue evidence from the 'Print Permit' workflow step only (completed, dated)."""
    cands = [s for s in steps if re.search(r"(?i)print\s+permit", s["title"] or "") and s["completed_flag"] == 1]
    vals = sorted({s["date_completed"]["value"] for s in cands if s["date_completed"]["state"] == "confirmed_present"})
    if not cands:
        return {"value": None, "state": "unknown", "label": "audit[Print Permit].date_completed",
                "why": "no_completed_print_permit_step"}
    if not vals:
        f = dict(cands[0]["date_completed"])
        f["label"] = "audit[Print Permit].date_completed"
        return f
    if len(vals) > 1:
        return {"value": None, "state": "conflicting", "label": "audit[Print Permit].date_completed",
                "observed": vals}
    return {"value": vals[0], "state": "confirmed_present", "label": "audit[Print Permit].date_completed",
            "raw": next(s["date_completed"]["raw"] for s in cands if s["date_completed"]["value"] == vals[0]),
            "step_result": next(s["result"] for s in cands if s["date_completed"]["value"] == vals[0])}


def load_reports(tdir):
    """Latest file per report id; rows keyed by exact Permit Number."""
    rdir = os.path.join(tdir, "reports")
    metas = []
    if os.path.isdir(rdir):
        for fn in os.listdir(rdir):
            if fn.endswith(".meta.json"):
                m = C.read_json(os.path.join(rdir, fn))
                if m and m.get("file", "").endswith(".xlsx"):
                    metas.append(m)
    latest = {}
    for m in metas:
        if m["id"] not in latest or m["fetched_at"] > latest[m["id"]]["fetched_at"]:
            latest[m["id"]] = m
    rows = collections.defaultdict(list)
    used = []
    for m in sorted(latest.values(), key=lambda m: m["id"]):
        path = os.path.join(rdir, m["file"])
        raw = open(path, "rb").read()
        if C.sha256_bytes(raw) != m["sha256"]:
            raise RuntimeError(f"report sha mismatch {path}")
        n = 0
        for i, r in enumerate(C.read_xlsx(path)):
            num = (r.get("Permit Number") or "").strip()
            if not num:
                continue
            n += 1
            rows[num].append({"report_id": m["id"], "report_name": m["name"], "row": i + 2,
                              "generated": m.get("generated"), "sha256": m["sha256"], "fetched_at": m["fetched_at"],
                              "fields": {k: v for k, v in r.items() if not REPORT_DROP.search(k)}})
        used.append({k: m.get(k) for k in ("id", "name", "generated", "file", "sha256", "fetched_at", "bytes")} | {"rows": n})
    return rows, used


def parse_contacts(s):
    """'Person Company (Role), ...' -> [{'text': 'Person Company', 'role': 'Role'}] (attribution only)."""
    out = []
    for m in re.finditer(r"\s*([^,()]+?)\s*\(([^)]*)\)\s*(?:,|$)", s or ""):
        out.append({"source_text": m.group(1).strip(), "role": m.group(2).strip()})
    return out


def num(v):
    try:
        return float(str(v).replace(",", "")) if v not in (None, "") else None
    except ValueError:
        return None


def report_block(obs):
    """Merge report observations for one permit number (newest generated first)."""
    obs = sorted(obs, key=lambda o: -o["fetched_at"])
    f = {}
    for o in obs:  # newest first; a field missing from one report is taken from the next
        for k, v in o["fields"].items():
            if v not in (None, "") and k not in f:
                f[k] = v

    def merged_date(col):
        ds = [C.date_field(o["fields"].get(col), f"report.{col}", "mdy") for o in obs if o["fields"].get(col)]
        vals = sorted({d["value"] for d in ds if d["state"] == "confirmed_present"})
        if not ds:
            return {"value": None, "state": "unknown", "label": f"report.{col}"}
        if len(vals) > 1:
            return {"value": None, "state": "conflicting", "observed": vals, "label": f"report.{col}"}
        return next((d for d in ds if d["state"] == "confirmed_present"), ds[0])
    issue = merged_date("Permit Issued Date")
    started_report = merged_date("Date Started")
    pid_raw = (f.get("Property ID") or "").strip()
    contractor_name = (f.get("Contractor Name") or "").strip()
    return {
        "observations": [{k: o[k] for k in ("report_id", "report_name", "row", "generated", "sha256", "fetched_at")}
                         for o in obs],
        "template_name": f.get("Template name"), "description": f.get("Permit Description"),
        "project_address_raw": f.get("Project Address"), "status": f.get("Status (Project)"),
        "issue_date": issue,
        "date_started_report": started_report,
        "permit_title": f.get("Permit Title"), "legal_description": f.get("Legal Description"),
        "fees_charged": {"raw": f.get("Project Fees Charged"), "value": num(f.get("Project Fees Charged")),
                         "state": "confirmed_present" if num(f.get("Project Fees Charged")) is not None else "unknown"},
        "valuation": {"raw": f.get("Project Valuation"), "value": num(f.get("Project Valuation")),
                      "state": "confirmed_present" if num(f.get("Project Valuation")) is not None else "unknown"},
        "project_square_feet": num(f.get("Project Square Feet")),
        "total_square_footage": num(f.get("Total Square Footage")),
        "property_id_raw": pid_raw or None,
        "subdivision": f.get("Subdivision"), "place_name": f.get("Place name"),
        "contractor_attribution": {
            "state": "confirmed_present" if (contractor_name or f.get("Credential Contacts")) else "unknown",
            "contractor_name_source_text": contractor_name or None,
            "credential_contacts": parse_contacts(f.get("Credential Contacts")),
            "license": {"state": "unavailable", "note": "report names no licence; none inferred"},
        },
    }


def build(slug, dcad=None, root=C.HERE):
    cfg = C.TENANTS[slug]
    tdir = os.path.join(root, slug)
    dcad = dcad or C.Dcad()
    state = C.read_json(os.path.join(tdir, "state.json"), {}) or {}
    rep_rows, rep_used = (load_reports(tdir) if cfg["reports"] else ({}, []))
    linked, unlinked = [], []
    seen_codes = set()
    qcount = collections.Counter()
    starts = []
    sdir = os.path.join(tdir, "status")
    for fn in sorted(os.listdir(sdir), key=lambda x: int(x.split(".")[0]) if x.split(".")[0].isdigit() else 0):
        st = C.read_json(os.path.join(sdir, fn))
        if not st or not st.get("permits"):
            continue
        loc_id, address = st["location_id"], st["address"]
        addr_link = dcad.link(address, cfg["city_unit"])  # recomputed so roll/normalization changes apply
        prec = C.read_json(os.path.join(tdir, "raw", "projects", f"{loc_id}.json"), {})
        rows = {str(p.get("id")): p for p in ((prec.get("body") or {}).get("projects") or [])}
        for p in st["permits"]:
            pid = str(p["project_id"])
            drec = C.read_json(os.path.join(tdir, "raw", "details", f"{pid}.json"), {}) or {}
            d = drec.get("body") or {}
            lr = rows.get(pid, {})
            code = d.get("code_id") or lr.get("code_id")
            seen_codes.add(code)
            steps = steps_of(d)
            dates = {
                "started": C.date_field(lr.get("item_date_started", d.get("item_date_started")), "item_date_started", "epoch"),
                "archived": C.date_field(lr.get("item_date_archived", d.get("item_date_archived")), "item_date_archived", "epoch"),
                "created": C.date_field(d.get("date_created"), "detail.date_created"),
                "completed": C.date_field(d.get("date_completed", lr.get("date_completed")), "date_completed"),
                "status_changed": C.date_field(d.get("date_status"), "detail.date_status"),
                "issued_print_permit_step": print_permit_issue(steps),
            }
            rep = report_block(rep_rows[code]) if code in rep_rows else None
            if rep:
                dates["issued_report"] = rep["issue_date"]
            for k, v in dates.items():
                if v.get("state") == "invalid_quarantined":
                    qcount[k] += 1
            if dates["started"]["state"] == "confirmed_present":
                starts.append(dates["started"]["value"][:10])
            link = dict(addr_link)
            if rep and rep["property_id_raw"]:
                link = report_link(rep["property_id_raw"], addr_link, dcad)
            rec = {
                "countyFips": C.COUNTY_FIPS, "jurisdictionKey": cfg["jurisdiction"], "adapterKey": ADAPTER,
                "source_system": f"mygov:{slug}", "source_record_key": pid, "permit_number": code,
                "parcel_identifier": str(link["parcel_identifier"]) if link.get("parcel_identifier") else None,
                "link": link,
                "location": {"location_id": loc_id, "address": address},
                "permit_type": d.get("title") or lr.get("title"),
                "status_index": {"status": lr.get("status"), "status_type": lr.get("status_type"),
                                 "observed_at": prec.get("fetched_at")},
                "status_detail": {"status": d.get("status"), "archived_flag": d.get("flag_archived"),
                                  "observed_at": drec.get("fetched_at")},
                "description": d.get("description") if d.get("description") is not None else lr.get("description"),
                "dates": dates,
                "workflow_steps": steps,
                "documents": [{"name": x.get("name"), "type": x.get("type")} for x in (d.get("documents") or [])],
                "valuation": rep["valuation"] if rep else {"state": "unavailable"},
                "contractor": rep["contractor_attribution"] if rep else {"state": "unavailable",
                                                                         "license": {"state": "unavailable"}},
                "parcel_id_in_source": {"state": "confirmed_present", "raw": rep["property_id_raw"]} if rep and rep["property_id_raw"]
                else {"state": "unavailable"},
                "report": rep,
                "evidence": {
                    "projects": {"file": f"{slug}/raw/projects/{loc_id}.json", "response_sha256": prec.get("response_sha256"),
                                 "stored_sha256": prec.get("stored_sha256"), "fetched_at": prec.get("fetched_at")},
                    "detail": {"file": f"{slug}/raw/details/{pid}.json", "response_sha256": drec.get("response_sha256"),
                               "stored_sha256": drec.get("stored_sha256"), "fetched_at": drec.get("fetched_at")}
                    if drec else None,
                },
            }
            (linked if rec["parcel_identifier"] else unlinked).append(rec)
    # report-only permits (not reached by the address enumeration)
    report_only = 0
    for code, obs in sorted(rep_rows.items()):
        if code in seen_codes:
            continue
        rep = report_block(obs)
        link = report_link(rep["property_id_raw"], None, dcad) if rep["property_id_raw"] else \
            {"parcel_identifier": None, "reason": "no_dcad_match", "detail": "report_row_without_property_id"}
        if rep["issue_date"].get("state") == "invalid_quarantined":
            qcount["issued_report"] += 1
        rec = {"countyFips": C.COUNTY_FIPS, "jurisdictionKey": cfg["jurisdiction"], "adapterKey": ADAPTER,
               "source_system": f"mygov:{slug}:report", "source_record_key": f"report:{code}", "permit_number": code,
               "parcel_identifier": str(link["parcel_identifier"]) if link.get("parcel_identifier") else None,
               "link": link, "location": None, "permit_type": rep["template_name"],
               "status_index": {"status": rep["status"], "source": "report"}, "description": rep["description"],
               "dates": {"issued_report": rep["issue_date"]}, "workflow_steps": [], "documents": [],
               "valuation": rep["valuation"], "contractor": rep["contractor_attribution"],
               "parcel_id_in_source": {"state": "confirmed_present", "raw": rep["property_id_raw"]}
               if rep["property_id_raw"] else {"state": "unknown"},
               "report": rep, "evidence": {"report": rep["observations"]}}
        report_only += 1
        (linked if rec["parcel_identifier"] else unlinked).append(rec)

    out = os.path.join(root, "snapshot", cfg["jurisdiction"])
    os.makedirs(out, exist_ok=True)
    linked.sort(key=lambda r: (r["parcel_identifier"], r["source_record_key"]))
    unlinked.sort(key=lambda r: r["source_record_key"])
    lb = b"".join(json.dumps(r, sort_keys=True, ensure_ascii=False).encode() + b"\n" for r in linked)
    ub = b"".join(json.dumps(r, sort_keys=True, ensure_ascii=False).encode() + b"\n" for r in unlinked)
    for name, b in (("linked-permits.jsonl", lb), ("unlinked-permits.jsonl", ub)):
        tmp = os.path.join(out, name + ".tmp")
        open(tmp, "wb").write(b)
        os.replace(tmp, os.path.join(out, name))
    reasons = collections.Counter(r["link"]["reason"] for r in unlinked)
    methods = collections.Counter(r["link"].get("method") for r in linked)
    no_zip = sum(1 for r in linked if not C.group_zip_exists(r["parcel_identifier"]))
    starts.sort()
    complete = bool(state.get("completed_at"))
    summary = {
        "jurisdictionKey": cfg["jurisdiction"], "routeKey": slug, "adapterKey": ADAPTER,
        "countyKey": C.COUNTY_KEY, "countyFips": C.COUNTY_FIPS, "cityTaxingUnit": cfg["city_unit"],
        "snapshotSha256": hashlib.sha256(lb).hexdigest(),
        "unlinkedSha256": hashlib.sha256(ub).hexdigest(),
        "completedAt": dt.datetime.fromtimestamp(state["completed_at"], dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        if complete else None,
        "harvestComplete": complete and bool(state.get("complete")),
        "builtAt": iso_now(),
        "counts": {"total": len(linked) + len(unlinked), "linked": len(linked), "unlinked": len(unlinked),
                   "unlinked_by_reason": dict(reasons), "linked_by_method": dict(methods),
                   "linked_without_group_zip": no_zip, "report_only_records": report_only,
                   "dates_invalid_quarantined": dict(qcount),
                   "locations_with_status": len(os.listdir(sdir)),
                   "harvest_failures": state.get("failures_session")},
        "coverage": {"profile_start": cfg["coverage_start"], "profile_end": cfg["coverage_end"],
                     "observed_started_min": starts[0] if starts else None,
                     "observed_started_max": starts[-1] if starts else None},
        "reports": rep_used,
        "dcadRoll": dcad.fingerprint, "normalization": C.NORMALIZATION_VERSION,
        "capability": capability(slug, starts, bool(rep_used)),
    }
    C.write_json(os.path.join(out, "summary.json"), summary, indent=1)
    return summary


def report_link(pid_raw, addr_link, dcad):
    """Report Property ID == DCAD pID: exact link when in the roll. If the address link names a
    different pID, the record stays unlinked (ambiguous) rather than choosing one."""
    if not str(pid_raw).isdigit() or int(pid_raw) <= 0 or int(pid_raw) not in dcad.pids:
        if addr_link and addr_link.get("parcel_identifier"):
            return {**addr_link, "report_property_id": pid_raw, "report_property_id_state": "not_in_roll"}
        return {"parcel_identifier": None, "reason": "no_dcad_match", "detail": "report_property_id_not_in_roll",
                "report_property_id": pid_raw, "address_link": addr_link}
    pid = int(pid_raw)
    if addr_link and addr_link.get("parcel_identifier") and addr_link["parcel_identifier"] != pid:
        return {"parcel_identifier": None, "reason": "ambiguous_dcad_match", "detail": "report_pid_conflicts_with_address",
                "candidates": sorted({pid, addr_link["parcel_identifier"]}), "report_property_id": pid_raw,
                "address_link": addr_link}
    return {"parcel_identifier": pid, "method": "report_property_id", "report_property_id": pid_raw,
            "address_link": addr_link}


def capability(slug, starts, has_report):
    cfg = C.TENANTS[slug]
    row = {"county": C.COUNTY_FIPS, "jurisdiction": cfg["jurisdiction"], "source": f"mygov:{slug}:lookup",
           "period": {"start": cfg["coverage_start"], "end": cfg["coverage_end"] or "now",
                      "observed": [starts[0], starts[-1]] if starts else None},
           "bulk": "no (address-search enumeration)", "status": "confirmed_present (index + detail)",
           "issue_date": "Print Permit step only", "inspections": "workflow steps",
           "parcel_identifier": "unavailable", "valuation": "unavailable", "contractor": "unavailable",
           "license": "unavailable", "link": "exact situs address", "safe_concurrency": 2,
           "rate": ">=1.1 s/request/worker, <=2 in flight host-wide"}
    rows = [row]
    if has_report:
        rows.append({"county": C.COUNTY_FIPS, "jurisdiction": cfg["jurisdiction"], "source": f"mygov:{slug}:report",
                     "period": "report window (see reports[])", "bulk": "static xlsx",
                     "issue_date": "confirmed_present", "parcel_identifier": "Property ID = DCAD pID",
                     "valuation": "present", "contractor": "name and role (attribution only)",
                     "license": "unavailable", "link": "report pID (exact), conflicts left unlinked"})
    return rows


if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else "all"
    dc = C.Dcad()
    for s in (C.ORDER if arg == "all" else [arg]):
        if os.path.isdir(os.path.join(C.HERE, s, "status")):
            sm = build(s, dcad=dc)
            print(json.dumps({k: sm[k] for k in ("jurisdictionKey", "snapshotSha256", "completedAt", "counts", "coverage")}, indent=1))
