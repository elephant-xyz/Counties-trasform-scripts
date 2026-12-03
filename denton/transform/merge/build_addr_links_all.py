#!/usr/bin/env python3
"""ADDR-ONE-PID v1 across every permit snapshot in coverage.json (2026-11-30). Stdlib only; run with python3 -I.

Same rule as build_addr_links.py (eTRAKiT Frisco / Flower Mound), applied to the rows each other snapshot could
not link: a permit is linked when its exact normalized site address (etrakit_lib.norm_address: number + street,
units dropped) resolves to exactly ONE pID in the DCAD nightly roll for the issuing jurisdiction
(cityTaxingUnitCode = issuer; G01 = properties with no city taxing unit), and, when the source prints a ZIP, the
pID's situs ZIP is the same. Kit: "resolve the address to one official county parcel; never guess."

Never touched: rows whose source showed a parcel id (in any format other than the city's TEMP placeholder),
rows whose source/DCAD evidence points at a different or out-of-group parcel, rows outside the county, and
rows a snapshot already links (including bulk candidates that merge.py's built-in ADDR-ONE-PID already takes).
When DCAD gives the permit number on several pIDs, the address pID must be one of them.

Also reported (NOT written to the wired file): ADDR-ONE-PID-NOSFX, the same match when the source address has
no street suffix and number + street name is unique in the jurisdiction roll ignoring suffix. Written to
work/addr-links-<source>.nosfx.jsonl for review only; merge.py does not read it.

Output per source: work/addr-links-<source>.jsonl, one line per linked row:
  bulk/energov/mygov/ckan: {"sourceRecordKey", "permitNumber", "reasonKey", "pID", ...}  (key = the raw row's
                           source_record_key / permit number / unlinked reason, as merge.py's reader reads them)
  etrakit:                 {"permitNumber", "recordIds", "pID", ...}         (same as build_addr_links.py)
Usage: build_addr_links_all.py [--sources a,b] [--roll <nightly csv>] [--summary <json>]
Frisco and Flower Mound are skipped (build_addr_links.py owns those files).
"""
import argparse, collections, csv, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "etrakit", "harvest"))
import etrakit_lib as L  # noqa: E402

JOB = os.path.abspath(os.path.join(HERE, "..", ".."))
ROLLS = [os.path.join(JOB, "downloads", "dcad", "nightly-20261130", "nightly_appraisals.csv"),
         os.path.join(JOB, "downloads", "dcad", "nightly", "nightly_appraisals.csv")]
SKIP = {"etrakit-frisco", "etrakit-flower-mound"}  # owned by build_addr_links.py
RULE = "ADDR-ONE-PID v1 (exact site address -> one DCAD %s pID in nightly roll %s)"
RULE_NS = "ADDR-ONE-PID-NOSFX v1 (review only: suffix-less site address -> one DCAD %s pID ignoring suffix)"

# reasons (prefix match) under which a row had no usable parcel id; everything else is never touched
ALLOW = ("site_apn_blank", "site_apn_temp", "site_apn_not_pid:TEMP", "site_apn_not_pid:",  # ckan: checked below
         "address_only_candidate", "no_dcad_situs_match", "situs_address_match_only_",
         "dallas_base_number_collision", "dcad_permit_number_on_multiple_pids", "permit_number_not_in_dcad",
         "no_dcad_c48_situs_match", "no_prop_id_and_no_dcad_permit_match", "no_parcel_on_detail",
         "address_only_no_parcel_id", "no_dcad_match", "ambiguous_dcad_match", "address_not_in_dcad_",
         "address_ambiguous_multiple_pids")
SUFFIXES = set(getattr(L, "SUFFIX", {}).values()) | set(getattr(L, "SUFFIX", {}).keys())


def clean_addr(a):
    """site part of a printed address: text before the first ',' or ';' (drops city/state/ZIP and 'Bldg' notes)"""
    if not a:
        return None
    return re.split(r"[,;]", str(a))[0].strip() or None


def zip_of(*vals):
    for v in vals:
        m = re.search(r"\b(\d{5})(?:-\d{4})?\s*$", str(v or "").strip())
        if m:
            return m.group(1)
    return None


def load_roll(path):
    idx = collections.defaultdict(lambda: collections.defaultdict(set))
    ns = collections.defaultdict(lambda: collections.defaultdict(set))
    pzip = {}
    with open(path, newline="", encoding="cp1252", errors="replace") as f:
        for r in csv.DictReader(f):
            p = (r.get("pid") or "").strip()
            if not p.isdigit():
                continue
            pid = str(int(p))
            city = (r.get("cityTaxingUnitCode") or "").strip() or "G01"
            pzip[pid] = (r.get("situsZip") or "").strip()[:5]
            a = r.get("situs_street_address") or " ".join(
                x for x in (r.get(k, "").strip() for k in ("situsStreetNumb", "situsStreetPrefix", "situsStreetName", "situsStreetSuff")) if x)
            k = L.norm_address(a)
            if k:
                idx[city][k].add(pid)
                t = k.split()
                if len(t) > 2 and t[-1] in SUFFIXES:
                    t = t[:-1]
                ns[city][" ".join(t)].add(pid)
    return idx, ns, pzip


def rows_for(src, spec, path):
    """yield (row_key_fields, reason, address, zip, parcel_shown, dcad_pids, is_candidate, candidate_pids, zip_agrees)"""
    kind = spec["kind"]
    if kind == "bulk":
        for fn, cand in (("candidates.jsonl", True), ("unlinked-permits.jsonl", False)):
            p = os.path.join(path, fn)
            for line in (open(p) if os.path.exists(p) else []):
                r = json.loads(line)
                apn = str(r.get("site_apn_raw") or "").strip().upper()
                shown = any(str(r.get(f) or "").strip() for f in ("prop_id_raw", "site_parcel_raw", "r_number_raw")) or \
                    (apn and not apn.startswith("TEMP"))
                yield ({"sourceRecordKey": r.get("source_record_key"), "permitNumber": r.get("permit_number_raw"), "reasonKey": r.get("unlinked_reason") or ""},
                       r.get("unlinked_reason") or "", r.get("address_raw"),
                       zip_of(r.get("zip_raw"), r.get("site_city_state_zip"), r.get("address_raw")), shown,
                       r.get("dcad_candidate_pids") or r.get("dcad_g01mp_pids"), cand, r.get("candidate_pids"),
                       r.get("candidate_zip_agrees"), "temp" if apn.startswith("TEMP") else None)
    elif kind == "energov":
        p = os.path.join(path, "unlinked-permits.jsonl")
        for line in (open(p) if os.path.exists(p) else []):
            r = json.loads(line)
            s = r.get("source") or {}
            shown = bool(str(r.get("parcel_raw") or "").strip() or r.get("parcel_list_raw"))
            yield ({"sourceRecordKey": s.get("caseId"), "permitNumber": r.get("permit_number"), "reasonKey": r.get("unlinked_reason") or ""}, r.get("unlinked_reason") or "",
                   clean_addr(r.get("address_raw")), zip_of(r.get("address_raw")), shown, None, False, None, None, None)
    elif kind == "mygov":
        p = os.path.join(path, "unlinked-permits.jsonl")
        for line in (open(p) if os.path.exists(p) else []):
            r = json.loads(line)
            lk = r.get("link") or {}
            pis = r.get("parcel_id_in_source") or {}
            shown = bool(pis.get("value")) if isinstance(pis, dict) else bool(pis)
            full = (r.get("location") or {}).get("address")
            yield ({"sourceRecordKey": r.get("source_record_key") or r.get("permit_number"), "permitNumber": r.get("permit_number"),
                    "reasonKey": r.get("unlinked_reason") or lk.get("reason") or ""},
                   r.get("unlinked_reason") or lk.get("reason") or "", clean_addr(full), zip_of(full), shown, None, False, None, None, None)
    elif kind == "etrakit":
        for fn in ("linked-permits.jsonl", "unlinked-permits.jsonl"):
            p = os.path.join(path, fn)
            for line in (open(p) if os.path.exists(p) else []):
                r = json.loads(line)
                if r.get("linkStatus") == "linked":
                    continue
                yield ({"permitNumber": r.get("permitNumber"), "recordIds": r.get("recordIds")}, r.get("unlinkedReason") or "",
                       r.get("siteAddress") or r.get("listSiteAddress"), zip_of(r.get("siteCityStateZip")), False,
                       None, False, None, None, None)
    elif kind == "ckan-yearly-internal":
        for line in open(path):
            x = json.loads(line)
            if x.get("linked_pid"):
                continue
            r = x["row"]; no = r["PERMIT_NO"].strip()
            apn = str(x.get("site_apn") or "").strip().upper()
            shown = bool(apn) and not apn.startswith("TEMP")
            yield ({"sourceRecordKey": no, "permitNumber": no, "reasonKey": ""}, "site_apn_not_pid:" + apn[:16], r.get("SITE_ADDR"),
                   None, shown, None, False, None, None, "temp" if apn.startswith("TEMP") else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--coverage", default=os.path.join(HERE, "coverage.json"))
    ap.add_argument("--sources", default="city-of-denton-etrakit,city-of-denton-history,ckan-yearly")  # 2026-11-30: other jurisdictions are relinked by gap-sources/relink (overlay snapshots)
    ap.add_argument("--roll", default=next((p for p in ROLLS if os.path.exists(p)), ROLLS[-1]))
    ap.add_argument("--group", default=os.path.join(JOB, "publish", "county-v052", "group"))
    ap.add_argument("--targets", default=os.path.join(HERE, "..", "gap-buildings", "targets.jsonl"))
    ap.add_argument("--summary", default=os.path.join(HERE, "work", "addr-links-all-summary.json"))
    a = ap.parse_args()
    cov = json.load(open(a.coverage))
    want = set(x for x in a.sources.split(",") if x)
    idx, ns, pzip = load_roll(a.roll)
    group = {n[:-4] for n in os.listdir(a.group) if n.endswith(".zip")} if os.path.isdir(a.group) else None
    targets = {}
    for line in open(a.targets):
        t = json.loads(line); targets[t["pid"]] = t.get("city")
    out_all = {"roll": a.roll, "group": a.group if group is not None else None, "sources": {}}
    all_pids, all_pids_ns = set(), set()
    for src, spec in sorted(cov["sources"].items()):
        if src in SKIP or (want and src not in want) or spec["kind"] in ("bulk-unlinked-crosscheck", "cityview"):
            continue
        path = os.path.normpath(os.path.join(HERE, spec["path"]))
        if not os.path.exists(path):
            out_all["sources"][src] = {"state": "missing"}; continue
        issuer = "G01" if spec["issuer"].startswith("G01") else spec["issuer"]
        I, N = idx.get(issuer, {}), ns.get(issuer, {})
        n = collections.Counter()
        tmp = os.path.join(HERE, "work", f"addr-links-{src}.jsonl.tmp")
        tmpn = os.path.join(HERE, "work", f"addr-links-{src}.nosfx.jsonl.tmp")
        pids, pids_ns = set(), set()
        with open(tmp, "w") as w, open(tmpn, "w") as wn:
            for key, why, addr, z, shown, dpids, cand, cpids, zagree, apnstate in rows_for(src, spec, path):
                if cand and len(cpids or []) == 1 and zagree is not False:
                    n["skip_candidate_linked_by_merge"] += 1; continue
                if not why.startswith(ALLOW):
                    n["skip_reason_not_eligible"] += 1; continue
                if shown:
                    n["skip_source_shows_parcel_id"] += 1; continue
                if cand and zagree is False:
                    n["skip_candidate_zip_disagrees"] += 1; continue
                n["eligible"] += 1
                k = L.norm_address(clean_addr(addr)) if addr else None
                if not k:
                    n["no_address"] += 1; continue
                hit = I.get(k)
                rule = RULE % (issuer, os.path.basename(os.path.dirname(a.roll)))
                writer, bucket = w, pids
                if not hit:
                    t = k.split()
                    if len(t) >= 2 and t[-1] not in SUFFIXES and N.get(k):
                        hit, rule, writer, bucket = N[k], RULE_NS % issuer, wn, pids_ns
                    else:
                        n["not_in_roll"] += 1; continue
                if len(hit) > 1:
                    n["multiple_pids" if writer is w else "nosfx_multiple_pids"] += 1; continue
                pid = next(iter(hit))
                if z and pzip.get(pid) and z != pzip[pid]:
                    n["zip_differs"] += 1; continue
                if dpids and pid not in {str(x) for x in dpids}:
                    n["dcad_number_pids_exclude_address_pid"] += 1; continue
                if group is not None and pid not in group:
                    n["pid_not_in_group" if writer is w else "nosfx_pid_not_in_group"] += 1; continue
                n["linked" if writer is w else "nosfx_review_only"] += 1
                if apnstate == "temp" and writer is w:
                    n["linked_source_apn_temp"] += 1
                bucket.add(pid)
                writer.write(json.dumps({**key, "pID": pid, "addressKey": k, "sourceAddress": addr, "sourceZip": z,
                                         "unlinkedReason": why, "sourceApnState": apnstate or "none",
                                         "candidateRow": cand, "rule": rule}) + "\n")
        os.replace(tmp, os.path.join(HERE, "work", f"addr-links-{src}.jsonl"))
        os.replace(tmpn, os.path.join(HERE, "work", f"addr-links-{src}.nosfx.jsonl"))
        tg = {p for p in pids if p in targets}
        tgn = {p for p in pids_ns if p in targets} - tg
        all_pids |= pids; all_pids_ns |= pids_ns
        out_all["sources"][src] = {"issuer": issuer, **n, "linkedPids": len(pids), "targetPids": len(tg),
                                   "targetPidsDenton": sum(1 for p in tg if targets[p] == "DENTON"),
                                   "nosfxReviewTargetPids": len(tgn)}
        print(src, json.dumps(out_all["sources"][src]), file=sys.stderr)
    tg = {p for p in all_pids if p in targets}
    tgn = {p for p in all_pids_ns if p in targets} - tg
    out_all["totals"] = {"linkedPids": len(all_pids), "targetPids": len(tg),
                         "targetPidsDenton": sum(1 for p in tg if targets[p] == "DENTON"),
                         "nosfxReviewOnlyTargetPids": len(tgn),
                         "nosfxReviewOnlyTargetPidsDenton": sum(1 for p in tgn if targets[p] == "DENTON")}
    json.dump(out_all, open(a.summary, "w"), indent=1)
    print(json.dumps(out_all["totals"]))


if __name__ == "__main__":
    main()
