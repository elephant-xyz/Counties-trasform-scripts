#!/usr/bin/env python3
"""Denton batch 4 (2026-12-01/02): build linked-only snapshots for
  pilot-point-mgo        MGO Connect jurisdiction 497 (Pilot Point, DCAD C14), every project 2019-04..2026-12
  celina-mgo             MGO Connect jurisdiction 544 (Celina, DCAD C49), every project 2025-12..2026-12
  plano-etrakit-pre2014  Plano eTRAKiT APPLIED-date searches (DCAD C29), harvested days only (see summary coverage)
  trophy-club-energov    Trophy Club EnerGov Self Service (DCAD C28), if raw/trophy-club-permits.jsonl exists
Usage: python3 -I build_snapshots.py [source ...]

Access: MGO Connect and Plano eTRAKiT were searched with the user's own registered account (city-wide search, no fee,
no CAPTCHA); Trophy Club EnerGov is anonymous.

Link rules (never guessed):
  MGO-PARCEL-NUM v1 parcelNumber is a DCAD pID in the issuer taxing unit with a situs of the same house number.
  MGO-PARCEL v1   the MGO row's parcelNumber is a DCAD pID in the nightly roll 2026-11-30 AND that pID's situs address
                  normalizes (etrakit-norm-v1) to the row's address.
  ADDR-ONE-PID v1 exact normalized address -> exactly one pID whose cityTaxingUnitCode is the issuer (nightly 2026-11-30).
                  Several pIDs -> candidate (not linked). No match -> not written (out of county / not in roll).
Rows are written linked-only into the merge (coverage kind bulk, linked_only): DCAD rows for these issuers stay as the
secondary copy unless the merge matches them by permit number.
"""
import collections, csv, datetime, glob, hashlib, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
GS = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(GS, "relink"))
import roll_index as R  # noqa: E402
PP = R.PP
NOW = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
CAPTURE_MAX = "2026-12-02"


def sha(b):
    return hashlib.sha256(b).hexdigest()


def sha_file(p):
    return sha(open(p, "rb").read())


def dq(value, raw, label):
    if not value:
        return {"evidence_state": "confirmed_empty", "raw": raw or None, "value": None, "source_label": label}
    v = value[:10]
    try:
        d = datetime.date.fromisoformat(v)
    except ValueError:
        return {"evidence_state": "invalid_quarantined", "raw": raw, "value": None, "source_label": label}
    if d.year < 1950 or v > CAPTURE_MAX:
        return {"evidence_state": "invalid_quarantined", "raw": raw, "value": None, "source_label": label}
    return {"evidence_state": "confirmed_present", "raw": raw, "value": v, "source_label": label}


def mdy(s):
    s = (s or "").strip()
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    return "%s-%02d-%02d" % (m.group(3), int(m.group(1)), int(m.group(2))) if m else None


_SITUS = None


def situs_of(idx):
    global _SITUS
    if _SITUS is None:
        _SITUS = {}
        for unit, m in idx["addr"].items():
            for k, ps in m.items():
                for p in ps:
                    _SITUS.setdefault(p, set()).add(k)
    return _SITUS


def link(idx, unit, address, parcel=None, zip5=None):
    """-> (state, pid, rule, candidates, addressKey)"""
    k = R.norm(address) if address else None
    if parcel:
        p = re.sub(r"\D", "", str(parcel))
        p = str(int(p)) if p else ""
        if p and k and k in situs_of(idx).get(p, ()):
            return "linked", p, "MGO-PARCEL v1", [p], k
    st, pid, c, k2 = R.resolve(idx, unit, address, zip5)
    if st != "linked" and parcel and p and k and idx["unit"].get(p) == unit \
            and any(x.split()[0] == k.split()[0] for x in situs_of(idx).get(p, ())):
        # MGO-PARCEL-NUM v1: the printed parcelNumber is a DCAD pID inside the issuing city's taxing unit and one of its
        # situs addresses has the same house number (street spelled differently, e.g. HWY 377 / US 377)
        return "linked", p, "MGO-PARCEL-NUM v1", [p], k
    return st, pid, (R.RULE if st == "linked" else None), c, k2


def write(name, issuer, rows, meta, n):
    out = os.path.join(PP, "snapshots", name)
    os.makedirs(out, exist_ok=True)
    h = hashlib.sha256()
    fh = {s: open(os.path.join(out, f), "w") for s, f in (("linked", "linked-permits.jsonl"), ("candidate", "candidates.jsonl"),
                                                         ("unlinked", "unlinked-permits.jsonl"))}
    yrs = collections.Counter()
    for r in rows:
        s = json.dumps(r, sort_keys=True) + "\n"
        h.update(s.encode())
        fh[r["link_state"]].write(s)
        if r["link_state"] == "linked":
            d = r["application_date"]["value"] or r["issued_date"]["value"] or "none"
            yrs[d[:4]] += 1
    for x in fh.values():
        x.close()
    summ = {"jurisdictionKey": name, "countyKey": "tx-denton", "fips": "48121", "kit": "soofi-xyz team kit v0.203.0",
            "dcadIssuerCode": issuer, "completedAt": NOW, "snapshotSha256": h.hexdigest(), "counts": dict(n),
            "writtenRows": len(rows), "linkedByYear": dict(sorted(yrs.items())), "linkRules": __doc__, **meta}
    json.dump(summ, open(os.path.join(out, "summary.json"), "w"), indent=1)
    print(name, json.dumps({"counts": dict(n), "linkedByYear": summ["linkedByYear"]}))


def mgo(name, fname, issuer, jkey, jid):
    idx = R.load()
    f = os.path.join(GS, "mgo-connect", "raw", fname)
    d = json.load(open(f)); fsha = sha_file(f)
    n = collections.Counter(); rows = []; seen = set()
    for i, a in enumerate(d["rows"]):
        n["read"] += 1
        if a["projectID"] in seen:
            n["duplicate_project_id"] += 1; continue
        seen.add(a["projectID"])
        pn = (a.get("projectNumber") or "").strip()
        if not pn:
            n["no_permit_number"] += 1; continue
        st, pid, rule, c, k = link(idx, issuer, a.get("projectAddress"), a.get("parcelNumber"), (a.get("projectZip") or "")[:5] or None)
        if st not in ("linked", "multiple_pids", "zip_differs"):
            n["not_written(" + st + ")"] += 1; continue
        created = (a.get("dateCreated") or "")
        rec = {"jurisdictionKey": jkey, "countyFips": "48121", "dcadIssuerCode": issuer,
               "source_system": "mgo-connect:jurisdiction=%s" % jid,
               "source_url": "https://api.mgoconnect.org/api/v3/cp/project/search-projects",
               "source_page": "https://www.mgoconnect.org/cp/search",
               "source_fetched_at": d.get("fetched_at"), "source_file": "gap-sources/mgo-connect/raw/" + fname,
               "source_file_sha256": fsha, "source_row_key": "projectID=%s" % a["projectID"], "source_record_key": "mgo:%s" % a["projectID"],
               "source_row_sha256": sha(json.dumps(a, sort_keys=True).encode()), "source_row": a,
               "permit_number_raw": pn, "permit_number_normalized": pn.upper(), "permit_number_normalization_version": "MERGE-PN v1",
               "permit_type": a.get("workType"), "permit_subtype": a.get("designationType") or None,
               "description": (a.get("projectDescription") or "").strip() or (a.get("projectName") or "").strip() or None,
               "status": {"value": a.get("projectStatus"), "evidence_state": "confirmed_present" if a.get("projectStatus") else "confirmed_empty"},
               "application_date": dq(created[:10], created, "MGO dateCreated (project created)"),
               "issued_date": {"evidence_state": "unavailable", "value": None, "raw": None},
               "final_date": {"evidence_state": "unavailable", "value": None, "raw": None},
               "address_raw": a.get("projectAddress"), "unit_raw": a.get("projectAptSpaceLot") or None,
               "mgo_parcel_raw": a.get("parcelNumber"), "subdivision_raw": a.get("subdivision") or None, "lot_raw": a.get("lot"),
               "contractor_evidence_state": "unavailable", "contractor_license_evidence_state": "unavailable",
               "addr_one_pid": {"rule": rule or R.RULE, "state": st, "addressKey": k, "candidatePids": c}}
        if st == "linked":
            rec.update(parcel_identifier=pid, link_rule_version=rule, link_state="linked"); n["linked:" + rule] += 1
        else:
            rec.update(parcel_identifier=None, link_state="candidate", unlinked_reason="address_" + st, candidate_pids=c); n["candidate"] += 1
        rows.append(rec)
    ds = [r["source_row"]["dateCreated"][:10] for r in rows]
    write(name, issuer, rows, {"sourceSystem": "MGO Connect (api.mgoconnect.org v3 search-projects), jurisdiction %s" % jid,
                                "access": "user's registered MGO Connect account (city-wide project search); CSRF session; no fee",
                                "portalTotalRows": d.get("totalRows"), "harvestedRows": d.get("count"),
                                "coverage": {"created_first": min(ds) if ds else None, "created_last": max(ds) if ds else None,
                                             "note": "every project the jurisdiction search returns (CREATEDATEAFTER 1900-01-01); dates are project-created dates"}}, n)


def plano():
    idx = R.load()
    files = sorted(glob.glob(os.path.join(GS, "plano-etrakit", "raw", "chunks", "plano-applied-*.csv")))
    n = collections.Counter(); rows = {}; days_ok = set(); days_err = set(); seen_rec = {}
    for f in files:
        fsha = sha_file(f); rel = os.path.relpath(f, GS)
        with open(f, newline="", encoding="utf-8", errors="replace") as fh:
            rd = csv.reader(fh); hdr = next(rd)
            for ln, x in enumerate(rd, 2):
                if len(x) == 1 and x[0].startswith("ERROR "):
                    days_err.add(x[0][6:]); continue
                if len(x) < 9:
                    n["short_row"] += 1; continue
                q, pn, addr, ptype, desc, status, applied, contractor, recid = [v.strip() for v in x[:9]]
                n["read"] += 1
                qd = mdy(q.split(" ", 1)[1]) if q.startswith("EQUALS ") else None
                ad = mdy(applied)
                if q.startswith("EQUALS "):
                    days_ok.add(q)
                    if qd != ad:
                        n["dropped_query_date_mismatch(two-tab mixup)"] += 1; continue
                if not pn:
                    n["no_permit_number"] += 1; continue
                key = recid or pn
                if key in seen_rec:
                    n["duplicate_recordid"] += 1; continue
                seen_rec[key] = 1
                st, pid, c, k = R.resolve(idx, "C29", addr)
                if st not in ("linked", "multiple_pids"):
                    n["not_written(" + st + ")"] += 1; continue
                rec = {"jurisdictionKey": "plano", "countyFips": "48121", "dcadIssuerCode": "C29",
                       "source_system": "plano-etrakit:Search/permit.aspx (APPLIED date EQUALS, export)",
                       "source_url": "https://trakit.plano.gov/etrakit_prod/Search/permit.aspx",
                       "source_file": "gap-sources/" + rel, "source_file_sha256": fsha, "source_row_key": "%s:line=%d" % (os.path.basename(f), ln),
                       "source_record_key": "etrakit:" + key, "source_row": dict(zip(hdr, x)),
                       "permit_number_raw": pn, "permit_number_normalized": pn.upper(), "permit_number_normalization_version": "MERGE-PN v1",
                       "permit_type": ptype or None, "permit_subtype": None,
                       "description": None if (not desc or set(desc) <= set(". ")) else desc,
                       "status": {"value": status or None, "evidence_state": "confirmed_present" if status else "confirmed_empty"},
                       "application_date": dq(ad, applied, "APPLICATION APPLIED DATE"),
                       "issued_date": {"evidence_state": "unavailable", "value": None, "raw": None},
                       "final_date": {"evidence_state": "unavailable", "value": None, "raw": None},
                       "address_raw": addr, "contractor_name_raw": contractor or None,
                       "contractor_evidence_state": "confirmed_present" if contractor else "confirmed_empty",
                       "contractor_role_raw": "CONTRACTOR (eTRAKiT search column)", "contractor_license_evidence_state": "unavailable",
                       "addr_one_pid": {"rule": R.RULE, "state": st, "addressKey": k, "candidatePids": c}}
                if st == "linked":
                    rec.update(parcel_identifier=pid, link_rule_version=R.RULE, link_state="linked"); n["linked:" + R.RULE] += 1
                else:
                    rec.update(parcel_identifier=None, link_state="candidate", unlinked_reason="address_" + st, candidate_pids=c); n["candidate"] += 1
                rows[key] = rec
    days_err -= days_ok
    ok = sorted(mdy(d.split(" ", 1)[1]) for d in days_ok)
    write("plano-etrakit-pre2014", "C29", list(rows.values()),
          {"sourceSystem": "Plano eTRAKiT permit search (APPLIED date = day, export CSV)",
           "access": "user's registered eTRAKiT account (city-wide permit search); no fee, no CAPTCHA",
           "coverage": {"applied_first_searched": ok[0] if ok else None, "applied_last_searched": ok[-1] if ok else None,
                        "days_searched": len(ok), "days_failed_server_error": sorted(days_err),
                        "note": "PARTIAL: harvest stopped when the session ended; days after applied_last_searched through 2013-12-31 "
                                "are not harvested yet (remaining). Rows before 1987-04 come from one AT MOST 12/31/1986 search. "
                                "The 12/16-12/31/2013 chunk was taken while two tabs shared one session; rows whose search day differs "
                                "from their applied date are dropped."},
           "inputFiles": [os.path.relpath(f, GS) for f in files]}, n)


def trophy():
    idx = R.load()
    f = os.path.join(GS, "trophy-club-energov", "raw", "trophy-club-permits.jsonl")
    if not os.path.exists(f):
        print("trophy-club-energov: no raw file; skipped"); return
    fsha = sha_file(f); n = collections.Counter(); rows = []; seen = set()

    def g(a, *ks):
        for k in ks:
            v = a.get(k)
            if v not in (None, ""):
                return v
        return None
    for ln, line in enumerate(open(f), 1):
        a = json.loads(line); n["read"] += 1
        pn = (g(a, "CaseNumber", "PermitNumber", "caseNumber", "permitNumber") or "").strip()
        cid = g(a, "CaseId", "caseId", "PermitId", "permitId", "Id", "id") or pn
        if not pn:
            n["no_permit_number"] += 1; continue
        if cid in seen:
            n["duplicate_case"] += 1; continue
        seen.add(cid)
        ad = a.get("Address") if isinstance(a.get("Address"), dict) else {}
        addr1 = " ".join(" ".join(str(ad.get(k) or "") for k in ("AddressLine1", "AddressLine2")).split()) or None
        addr = a.get("AddressDisplay") or addr1
        par = g(a, "MainParcel", "mainParcel", "ParcelNumber", "parcelNumber")
        st, pid, rule, c, k = link(idx, "C28", addr1, None)
        if st not in ("linked", "multiple_pids"):
            n["not_written(" + st + ")"] += 1; continue

        def dd(*ks):
            v = g(a, *ks)
            return dq((v or "")[:10] if v else None, v, ks[0])
        rec = {"jurisdictionKey": "trophy-club", "countyFips": "48121", "dcadIssuerCode": "C28",
               "source_system": "energov-selfservice:TrophyClubTXProd", "source_url": a.get("_source_url") or "https://energovweb.trophyclub.org/energovprod/selfservice#/search",
               "source_fetched_at": a.get("_fetched_at"), "source_file": "gap-sources/trophy-club-energov/raw/trophy-club-permits.jsonl",
               "source_file_sha256": fsha, "source_row_key": "line=%d" % ln, "source_record_key": "energov:%s" % cid, "source_row": a,
               "permit_number_raw": pn, "permit_number_normalized": pn.upper(), "permit_number_normalization_version": "MERGE-PN v1",
               "permit_type": g(a, "CaseType", "PermitType", "caseType", "permitType"),
               "permit_subtype": g(a, "CaseWorkclass", "WorkClassName", "caseWorkclass", "workClassName"),
               "description": g(a, "Description", "description"),
               "status": {"value": g(a, "CaseStatus", "Status", "caseStatus", "status"), "evidence_state": "confirmed_present"},
               "application_date": dd("ApplyDate", "applyDate", "ApplicationDate", "applicationDate"),
               "issued_date": dd("IssueDate", "issueDate", "IssuedDate", "issuedDate"),
               "final_date": dd("FinalDate", "finalDate", "FinalizeDate", "CompleteDate", "completeDate"),
               "address_raw": addr, "energov_parcel_raw": par,
               "contractor_evidence_state": "unavailable", "contractor_license_evidence_state": "unavailable",
               "addr_one_pid": {"rule": R.RULE, "state": st, "addressKey": k, "candidatePids": c}}
        if st == "linked":
            rec.update(parcel_identifier=pid, link_rule_version=rule, link_state="linked"); n["linked:" + rule] += 1
        else:
            rec.update(parcel_identifier=None, link_state="candidate", unlinked_reason="address_" + st, candidate_pids=c); n["candidate"] += 1
        rows.append(rec)
    rc = os.path.join(GS, "trophy-club-energov", "RUN_COMPLETE.json")
    write("trophy-club-energov", "C28", rows, {"sourceSystem": "Tyler EnerGov Self Service, tenant TrophyClubTXProd (anonymous permit search)",
                                               "access": "anonymous public", "harvest": json.load(open(rc)) if os.path.exists(rc) else None}, n)


if __name__ == "__main__":
    want = set(sys.argv[1:]) or {"pilot-point-mgo", "celina-mgo", "plano-etrakit-pre2014", "trophy-club-energov"}
    if "pilot-point-mgo" in want:
        mgo("pilot-point-mgo", "mgo-pilot-point-497-all.json", "C14", "pilot-point", 497)
    if "celina-mgo" in want:
        mgo("celina-mgo", "mgo-celina-544-all.json", "C49", "celina", 544)
    if "plano-etrakit-pre2014" in want:
        plano()
    if "trophy-club-energov" in want:
        trophy()
