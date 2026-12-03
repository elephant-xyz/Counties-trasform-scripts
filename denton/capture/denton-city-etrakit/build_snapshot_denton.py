"""Build the kit bulk snapshot for the City of Denton eTRAKiT harvest (DCAD issuer C05).

usage: python3 -I build_snapshot_denton.py [--at HH:MM]   (--at: wait until that Pacific time, then build)
Reads work/ (list index, record status, extracted details) read-only; safe while the harvester runs.
Writes permit-portals/snapshots/city-of-denton-etrakit/{linked-permits,candidates,unlinked-permits}.jsonl + summary.json.

Dedupe: exact PERMIT_NO, whitespace removed, upper (DEN-DEDUPE v1) against the city-of-denton-history snapshot
(linked + unlinked + candidates) and the CKAN yearly rows (runs/permits-2026-11/permits-internal.jsonl).

Link DEN-ETRAKIT-APN v1: the detail page's "Assessor PIN" (else the list SITE_APN). `<digits>` (no leading
zero) -> pID; `R<digits>` -> digits only if that form is proven on the DCAD C05 exact-number overlap
(agreement >= 95% where the pID is in the group). A link needs the pID in the full-run group and, when DCAD C05
carries the same permit number, DCAD's pID set must contain it. Otherwise: exact normalized situs address vs the
DCAD C05 situs roll -> candidate when exactly one pID (never a link); several pIDs -> unlinked (ambiguous).
"""
import collections
import datetime
import json
import os
import re
import sys
import time

HERE = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit"
sys.path.insert(0, os.path.join(HERE, "lib"))
sys.path.insert(0, HERE)
sys.path.insert(0, "~/oracle-jobs/tx-denton/permit-portals/snapshots/scripts")
import etrakit_lib as L  # noqa: E402
import snapcommon as C  # noqa: E402
import harvest_denton as H  # noqa: E402

JUR = "city-of-denton-etrakit"
RULE = "DEN-ETRAKIT-APN v1"
NIGHTLY = "~/oracle-jobs/tx-denton/downloads/dcad/nightly/nightly_appraisals.csv"
# 2026-11-30 rebuild: prefer the 2026-11-30 nightly roll and, because runs/full-2026-11/group was removed, the
# County v0.5.2 group (the group the production merge uses). DENTON_GROUP_DIR overrides; the choice is recorded.
_N2 = "~/oracle-jobs/tx-denton/downloads/dcad/nightly-20261130/nightly_appraisals.csv"
if os.path.exists(_N2):
    NIGHTLY = _N2
_G2 = "~/oracle-jobs/tx-denton/publish/county-v052/group"
if os.environ.get("DENTON_GROUP_DIR"):
    C.GROUP_DIR = os.environ["DENTON_GROUP_DIR"]
elif not os.path.isdir(C.GROUP_DIR) and os.path.isdir(_G2):
    C.GROUP_DIR = _G2
SCOPE_NOTE = "PERMIT_NO 9000-0000..9912-9999 and 0001-0000..1607-9999 (1995..2016-07 numbering), MISC1*, and 1808..1810 (2018-09 gap)"
norm = H.norm


def apn_form(a):
    a = (a or "").strip().upper()
    if not a:
        return "blank", None
    if a.startswith("TEMP"):
        return "temp", None
    m = re.fullmatch(r"R(\d+)", a)
    if m:
        return ("r_digits", m.group(1)) if not m.group(1).startswith("0") else ("leading_zero", None)
    if re.fullmatch(r"\d+", a):
        return ("digits", a) if not a.startswith("0") else ("leading_zero", None)
    return "other", None


def situs_index():
    """normalized situs (lib.norm_address) -> set(pID) for DCAD properties taxed by C05 (City of Denton)."""
    import csv
    idx = collections.defaultdict(set)
    with open(NIGHTLY, newline="", encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            if "C05" not in (r.get("taxingUnits") or "").split(","):
                continue
            a = " ".join(x for x in [(r.get("situsStreetNumb") or "").strip(), (r.get("situsStreetPrefix") or "").strip(),
                                     (r.get("situsStreetName") or "").strip(), (r.get("situsStreetSuff") or "").strip()] if x)
            k = L.norm_address(a)
            if k:
                idx[k].add(str(r["pid"]).strip())
    return idx


def date_obj(raw, label, pn, observed_on, detail_seen):
    d = L.check_date(raw, label, pn, observed_on, detail_seen, "detail")
    out = {"source_label": label, "raw": raw, "value": d["value"], "evidence_state": d["state"]}
    if d.get("reason"):
        out["quarantine_reason"] = d["reason"]
    return out


def pending_date(label):
    return {"source_label": label, "raw": None, "value": None, "evidence_state": "unknown",
            "note": "detail page not fetched yet (list rows carry no dates)"}


def build():
    t0 = time.time()
    idx = {}
    with open(H.INDEX) as f:
        for line in f:
            e = json.loads(line)
            idx[e["key"]] = e
    existing = H.existing_numbers()
    group = C.group_pids()
    c05 = C.dcad_permit_index({"C05"})["C05"]
    c05n = collections.defaultdict(set)
    for pn, pids in c05.items():
        c05n[norm(pn)] |= pids
    situs = situs_index()

    # per-record source view
    recs = {}
    states = collections.Counter()
    for k, e in idx.items():
        st = L.read_json(H.rec_path(k)) or {}
        ex = L.read_json(H.ext_path(k)) if st.get("state") == "done" else None
        states[st.get("state", "not_requested")] += 1
        recs[k] = (e, st, ex)

    # APN rule proof on the exact-number overlap with DCAD C05
    proof = collections.defaultdict(collections.Counter)
    for k, (e, st, ex) in recs.items():
        if k not in c05n:
            continue
        raw = ex["sourceParcelIdRaw"] if ex else e["listRow"].get("SITE_APN")
        f, v = apn_form(raw)
        if not v:
            proof[f]["n/a"] += 1
            continue
        proof[f][("same" if v in c05n[k] else "differs") + ("_pid_in_group" if v in group else "_pid_not_in_group")] += 1
    accepted = {}
    for f in ("digits", "r_digits"):
        P = proof[f]
        sg, dg = P["same_pid_in_group"], P["differs_pid_in_group"]
        tot = sum(P.values())
        accepted[f] = {"overlap_rows": tot, "in_group_rows": sg + dg,
                       "raw_agreement": round((sg + P["same_pid_not_in_group"]) / tot, 4) if tot else None,
                       "agreement_when_pid_in_group": round(sg / (sg + dg), 4) if sg + dg else None,
                       "criterion": "agreement_when_pid_in_group >= 0.95 on >= 100 in-group rows",
                       "accepted": (sg + dg) >= 100 and sg / (sg + dg) >= 0.95}
    # injectivity: one normalized pID must not come from two raw APNs with different digits
    raw_by_pid = collections.defaultdict(set)
    for k, (e, st, ex) in recs.items():
        raw = ex["sourceParcelIdRaw"] if ex else e["listRow"].get("SITE_APN")
        f, v = apn_form(raw)
        if v:
            raw_by_pid[v].add(raw.strip().upper())
    inj = sum(1 for v, s in raw_by_pid.items() if len({re.sub(r"^R", "", x) for x in s}) > 1)

    cursors = {r["id"]: L.read_json(os.path.join(H.CUR_DIR, r["id"] + ".json")) for r in H.RANGES}
    snap = C.Snapshot(JUR, {
        "routeKey": "denton-etrakit-permit-no-at-least-cursor", "adapterKey": "centralsquare-etrakit",
        "dcadIssuerCode": "C05", "sourceSystem": "denton-etrakit", "sourceUrl": H.PORTAL["url"],
        "groupDir": C.GROUP_DIR, "situsRoll": NIGHTLY,
        "scope": SCOPE_NOTE,
        "dedupe": "DEN-DEDUPE v1 (exact PERMIT_NO, whitespace removed, upper)",
        "dedupeAgainst": {"city-of-denton-history": H.HIST_SNAP, "ckanYearly": {"file": H.INTERNAL, "sha256": C.sha256_file(H.INTERNAL)}},
        "linkRule": RULE,
        "apnRuleProof": {"by_form_on_dcad_c05_exact_number_overlap": {k: dict(v) for k, v in sorted(proof.items())},
                         "forms": accepted, "injectivity_violations": inj,
                         "r_prefix_rule": "leading R stripped only when the r_digits form is accepted above"},
        "candidateRule": "exact lib.norm_address(situs) vs DCAD nightly roll properties with C05 in taxingUnits; one pID -> candidate; several -> unlinked ambiguous",
        "harvest": {"cursorRanges": {k: ({kk: v.get(kk) for kk in ("cursor", "done", "rows", "doneReason")} | {"pages": len(v["pages"])}) if v else None
                                     for k, v in cursors.items()},
                    "detailStates": dict(states)},
    })
    excluded = 0
    by_method = collections.Counter()
    in_gap = 0
    for k in sorted(recs):
        e, st, ex = recs[k]
        if k in existing:
            excluded += 1
            continue
        lr = e["listRow"]
        pn = e["permitNumber"]
        if ex:
            f = ex["fields"]
            obs = st["observedAt"]
            od = datetime.date.fromisoformat(obs[:10])
            dates = {lab: date_obj(f.get(lab), lab, pn, od, lab in f) for lab in L.DATE_LABELS}
            apn_raw = ex["sourceParcelIdRaw"]
            rec = {"source_system": "denton-etrakit", "source_url": st["url"],
                   "source_dataset_id": "dntn.csqrcloud.com/community-etrakit/Search/permit.aspx?activityNo",
                   "source_file": os.path.join(HERE, st["storedPath"]), "source_file_sha256": st["storedSha256"],
                   "source_response_sha256": st["responseSha256"], "source_fetched_at": obs,
                   "source_row_key": "activityNo=" + pn, "source_record_key": ex.get("pageActivityNo") or pn,
                   "permit_type": C.text_field(f.get("Type")), "permit_subtype": C.text_field(f.get("Subtype")),
                   "status": {"value": C.text_field(f.get("Status")), "as_of": obs, "as_of_basis": "detail page fetch time",
                              "evidence_state": "confirmed_present" if f.get("Status") else "confirmed_empty"},
                   "application_date": dates["Applied Date"], "approved_date": dates["Approved Date"],
                   "issued_date": dates["Issued Date"], "final_date": dates["Finaled Date"],
                   "expiration_date": dates["Expiration Date"],
                   "description": C.text_field(f.get("Short Description")), "notes": C.text_field(f.get("Notes")),
                   "address_raw": C.text_field(ex.get("siteAddress")) or C.text_field(lr.get("Site Address")),
                   "site_city_state_zip": C.text_field(f.get("City/State/Zip")),
                   "subdivision": C.text_field(f.get("Subdivision")), "block": C.text_field(f.get("Block")),
                   "lot": C.text_field(f.get("Lot")), "tract": C.text_field(f.get("Tract")),
                   "site_apn_raw": apn_raw, "site_apn_list_raw": lr.get("SITE_APN"),
                   "contacts": [{"role": x["role"], "name_raw": x["nameRaw"], "attribution": "source_name_only"} for x in ex["contacts"]],
                   "inspection_rows": ex.get("inspectionRows"), "detail_fetched": True}
            cn = next((x["nameRaw"] for x in ex["contacts"] if x["role"].upper() == "CONTRACTOR"), None) or C.text_field(lr.get("CONTRACTOR"))
        else:
            pg = e["sources"][0]
            apn_raw = lr.get("SITE_APN")
            rec = {"source_system": "denton-etrakit", "source_url": H.PORTAL["url"],
                   "source_dataset_id": "dntn.csqrcloud.com/community-etrakit/Search/permit.aspx PERMIT_NO list",
                   "source_file": os.path.join(HERE, pg["path"]), "source_file_sha256": pg["sha256"],
                   "source_fetched_at": None, "source_row_key": "%s:%s" % (pg.get("cursor") or pg.get("prefix"), pn),
                   "source_record_key": pn,
                   "permit_type": C.text_field(lr.get("Permit Type")), "permit_subtype": None,
                   "status": {"value": None, "evidence_state": "unknown", "note": "list rows carry no status"},
                   "application_date": pending_date("Applied Date"), "approved_date": pending_date("Approved Date"),
                   "issued_date": pending_date("Issued Date"), "final_date": pending_date("Finaled Date"),
                   "expiration_date": pending_date("Expiration Date"),
                   "description": None, "address_raw": C.text_field(lr.get("Site Address")),
                   "site_apn_raw": apn_raw, "site_apn_list_raw": apn_raw, "detail_fetched": False,
                   "detail_state": st.get("state", "not_requested")}
            cn = C.text_field(lr.get("CONTRACTOR"))
        rec.update({"permit_number_raw": pn, "permit_number_normalized": k,
                    "permit_number_normalization": "remove whitespace, upper (DEN-DEDUPE v1)",
                    "source_record_ids": e.get("recordIds"), "source_list_pages": e.get("sources"),
                    "valuation": {"raw": None, "value": None, "evidence_state": "unavailable",
                                  "note": "eTRAKiT anonymous detail shows no valuation"},
                    **C.contractor(cn), "in_dcad_c05": k in c05n, "link_rule_version": RULE})
        if k.startswith("18"):
            iv = rec["issued_date"].get("value")
            if iv and "2018-09-10" <= iv <= "2018-09-30":
                in_gap += 1
        f_, v = apn_form(apn_raw)
        list_f, list_v = apn_form(lr.get("SITE_APN"))
        addr_k = L.norm_address(rec["address_raw"])
        reason = None
        if f_ in ("digits", "r_digits") and accepted[f_]["accepted"]:
            if ex and list_v and list_v != v:
                reason = "site_apn_list_detail_conflict"
            elif k in c05n and v not in c05n[k]:
                rec["dcad_candidate_pids"] = sorted(c05n[k])
                reason = "site_apn_differs_from_dcad_permit_pid"
            elif v not in group:
                reason = "site_apn_pid_not_in_group"
            else:
                rec.update(parcel_identifier=v, parcel_identifier_kind="dcad_pid",
                           link_rule="site_apn_%s_to_pid" % f_ + ("+dcad_c05_permit_agrees" if k in c05n else ""))
                by_method[rec["link_rule"]] += 1
                snap.write(rec, "linked")
                continue
        elif f_ in ("digits", "r_digits"):
            reason = "site_apn_form_%s_not_proven" % f_
        else:
            reason = {"blank": "site_apn_blank", "temp": "site_apn_temp", "other": "site_apn_unsupported_format",
                      "leading_zero": "site_apn_leading_zero"}[f_]
        pids = situs.get(addr_k) if addr_k else None
        if pids and len(pids) == 1:
            rec["candidate_pids"] = sorted(pids)
            rec["candidate_basis"] = "exact_normalized_situs_address_dcad_c05"
            rec["candidate_pid_in_group"] = next(iter(pids)) in group
            rec["address_normalized"] = addr_k
            by_method["address_candidate"] += 1
            snap.write(rec, "candidate", reason + "; address_candidate_only")
        elif pids:
            rec["ambiguous_address_pids"] = sorted(pids)[:20]
            rec["address_normalized"] = addr_k
            snap.write(rec, "unlinked", reason + "; address_ambiguous_%d_pids" % len(pids))
        else:
            snap.write(rec, "unlinked", reason + ("; address_not_in_dcad_c05_situs" if addr_k else "; address_unparseable"))
    cap = {"permit_number": "confirmed_present", "permit_type": "confirmed_present", "permit_subtype": "confirmed_present (detail)",
           "status": "confirmed_present (live at detail fetch)", "application_date": "confirmed_present (detail)",
           "approved_date": "confirmed_present (detail)", "issued_date": "confirmed_present (detail)",
           "final_date": "confirmed_present (detail)", "expiration_date": "confirmed_present (detail)",
           "description": "confirmed_present (detail)", "address": "confirmed_present", "valuation": "unavailable",
           "contractor_name": "confirmed_present (list CONTRACTOR / detail CONTRACTOR contact; name only)",
           "contractor_license": "unavailable", "parcel_identifier": "confirmed_present (Assessor PIN = SITE_APN; %s)" % RULE,
           "list_only_records": "dates/status unknown until the detail page is fetched"}
    detail_done = sum(1 for e, st, ex in recs.values() if ex)
    summ = snap.finish({"counts_extra": {"distinct_list_records": len(recs), "excluded_already_in_history_or_yearly": excluded,
                                         "details_fetched": detail_done, "detail_states": dict(states),
                                         "link_or_candidate_by_method": dict(by_method),
                                         "issued_2018_09_10_to_30": in_gap},
                        "capability": cap,
                        "knownGaps": ["records without a fetched detail page have no dates/status (evidence_state unknown)",
                                      "eTRAKiT has no valuation and no contractor licence for anonymous users",
                                      "DCAD C05 numbers in other formats (FO15-, 12-1000..., BCOM-) are not in eTRAKiT"],
                        "buildSeconds": round(time.time() - t0, 1)})
    return summ


def main():
    a = sys.argv[1:]
    if "--at" in a:
        hh, mm = map(int, a[a.index("--at") + 1].split(":"))
        now = L.now_pt()
        target = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
        if target <= now:
            target += datetime.timedelta(days=1)
        time.sleep((target - now).total_seconds())
    build()


if __name__ == "__main__":
    main()
