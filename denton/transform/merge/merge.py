#!/usr/bin/env python3
"""Denton County, TX (48121): merge every permit source into one per-pID permit list.

Kit: soofi-xyz team kit v0.203.0 (permit-evidence-preflight, county-permit-adapter bulk layout).
Stdlib only. Run with python3 -I.

Inputs
  coverage.json                       source-of-record table (this folder)
  work/issuer-attribution-rows.jsonl  ISSUER-ATTR v1 per-row attribution (attribute_rows.py)
  every source snapshot named in coverage.json (read only; an incomplete or missing one = pending)
  DCAD certified permits jsonl, the property group dir (<pID>.zip)

Rules (named and versioned; every output record carries the rule names it used)
  MERGE-PN v1     permit-number key: upper-case, all whitespace removed (both sides)
  source rules    each snapshot's own normalized number is also a key (FW-PN v1, DAL-PN v1 [lossy,
                  recorded by the snapshot], LEW-PN v1, DCO-PN-G01MP v1, DEN-DEDUPE v1, energov-denton-v1,
                  mygov-situs-v2, etrakit-norm-v1)
  MYGOV-IMD v1    Double Oak imported records: "IMD:<n>" in the description is the legacy (DCAD) number
  DCAD-side keys  DCO-PN-G01MP v1 (G01MP YYYY-NNNN -> YYYYNNNN when YYYY = issue year),
                  MYGOV-PN v1 (C13/C49 "<code>-YY-N" -> "YY-NNNNNN"), CV-PN v1 (C02 "YY-000N" -> "PRYY-N"),
                  ETK-FM v1 (C07 "ABC-YY-N" -> "ABCYY-N")
  MERGE-DEDUPE v2 dedupe across sources only, by exact key within (jurisdiction group, series);
                  a DCAD row that matches a primary on the SAME pID is replaced (kept as cross-check);
                  a match on a DIFFERENT pID is parcel-conflicting: the primary stays on its own exact-linked
                  parcel with parcel_evidence_state "conflicting" and the DCAD pID as evidence; the DCAD copy
                  is not written
  DCAD-NUM-LINK v1 a record its source left unlinked is linked when its exact number (MERGE-PN v1 or the
                  source rule) is a DCAD permit number on exactly ONE pID in the same jurisdiction group/series,
                  that pID has a group zip, the number is not already linked in a primary, and the source did
                  not see a DIFFERENT parcel (reason containing "differ"/"conflict", or a digits SITE_APN)
  SERIES-RULE v1  per-source regex on permit type/subtype sets the series (EnerGov Denton County OSSF -> "ossf")
  ADDR-ONE-PID v1 bulk candidates.jsonl: exact situs address -> exactly one DCAD pID (ZIP agrees if compared) = linked
                  (2026-11-30, all sources) plus work/addr-links-<source>.jsonl from build_addr_links_all.py: rows a
                  source left unlinked with no parcel id of its own; a missing or unreadable file = no extra links
  DCAD-FILL v1    (2026-11-30, user: miss nothing) a DCAD row on its own exact pID that a minable portal lacks, or
                  has only unlinked, or that is undated in mixed coverage, is written as a DCAD secondary record
                  (dcad_secondary_basis says why) instead of held; possible duplicate of a portal record whose
                  number differs in form - flagged, never merged
  DATE-Q v1       a date is used only when its evidence state is confirmed_present and it is a real
                  calendar date, year >= 1900, not after 2026-11-30 (last capture day); otherwise it is
                  invalid_quarantined (raw kept) and never placed in a date field
  issue-date compare: primary issued vs DCAD issueDate, like-for-like only; a difference is recorded as
                  conflicting cross-check evidence; the primary keeps its own values (never merged)

Outputs (in <out-dir>)
  merged-by-pid.jsonl   one line per pID with a group zip: {"pID", "permits": [...]}
  merge-summary.json    counts by jurisdiction x source x evidence state, field evidence states, coverage matrix
  conflicts.jsonl       parcel and date conflicts with both observations
  held-dcad.jsonl       DCAD rows not written (pending / unmatched in minable source / conflict / undated)

Usage: python3 -I merge.py --out <dir> [--dcad <jsonl>] [--group <dir>]
"""
import argparse, itertools, collections, datetime, hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
JOB = os.path.abspath(os.path.join(HERE, "..", ".."))
MERGE_VERSION = "denton-permit-merge v0.2.0"
CAPTURE_MAX = "2026-12-01"
DCAD_URL = "https://dentoncad.net/data/_uploaded/files/datafiles/2026/CertifiedDataJSON/2026%20CERTIFIED%20DATA%20-%20JSON.zip"
NO_PERMIT = {"NBP", "NBPE", "NBPM", "NO BP"}  # same exclusions as transform v0.3.0
MYGOV_BASE = "https://public.mygov.us"


# ------------------------------------------------------------------ helpers
def pn_key(s):
    """MERGE-PN v1"""
    k = re.sub(r"\s+", "", str(s or "")).upper()
    return k or None


def dateq(value, state, raw=None, label=None, why=None):
    """DATE-Q v1 -> {value, state, raw, label[, quarantine_reason]}"""
    out = {"value": None, "state": state or "unknown", "raw": raw, "label": label}
    if why:
        out["quarantine_reason"] = why
    if state != "confirmed_present":
        return out
    v = str(value or "")[:10]
    try:
        d = datetime.date.fromisoformat(v)
    except ValueError:
        out.update(state="invalid_quarantined", quarantine_reason="DATE-Q v1: not a calendar date")
        return out
    if d.year < 1900:
        out.update(state="invalid_quarantined", quarantine_reason="DATE-Q v1: year before 1900")
    elif v > CAPTURE_MAX:
        out.update(state="invalid_quarantined", quarantine_reason="DATE-Q v1: after capture day")
    else:
        out["value"] = v
    return out


def snap_date(d):
    """date object as the bulk / energov / mygov / etrakit snapshots write it"""
    if not isinstance(d, dict):
        return dateq(None, "unknown")
    st = d.get("evidence_state") or d.get("state")
    return dateq(d.get("value"), st, d.get("raw"), d.get("source_label") or d.get("label"), d.get("quarantine_reason") or d.get("why"))


def gk(issuer, series):
    return ("G01" if issuer.startswith("G01") else issuer, series)


def read_json(p):
    with open(p) as f:
        return json.load(f)


def sha_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


# ------------------------------------------------------------------ source completeness
def source_state(spec):
    path = os.path.normpath(os.path.join(HERE, spec["path"]))
    chk = spec["complete_check"]
    if chk == "file_exists":
        return ("complete" if os.path.exists(path) else "missing"), path, None
    sp = os.path.join(path, "summary.json")
    if not os.path.exists(sp) or not os.path.exists(os.path.join(path, "linked-permits.jsonl")):
        return "missing", path, None
    s = read_json(sp)
    ok = {"completedAt": bool(s.get("completedAt")),
          "harvestPhase": s.get("harvestPhase") == "done" and bool(s.get("completedAt")),
          "harvestComplete": s.get("harvestComplete") is True,
          "complete": s.get("complete") is True}[chk]
    g = spec.get("harvest_gate")
    if ok and g:
        # HARVEST-GATE (2026-11-30): a snapshot rebuilt by a post-harvest job counts only once the harvester's state.json says
        # complete, the build log ends with its 'done' line, and the snapshot is newer than the harvest end (a pilot build is pending)
        st = read_json(os.path.normpath(os.path.join(HERE, g["state"]))) if os.path.exists(os.path.normpath(os.path.join(HERE, g["state"]))) else {}
        end = st.get("completed_at")
        bl = os.path.normpath(os.path.join(HERE, g["build_log"]))
        last = open(bl).read().strip().splitlines()[-1:] if os.path.exists(bl) else []
        try:
            built = datetime.datetime.strptime(s["completedAt"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc).timestamp()
        except (KeyError, TypeError, ValueError):
            built = 0
        ok = bool(st.get("complete") is True and end and built > end and last and last[0].startswith("done")
                  and os.path.getmtime(bl) >= end)
    return ("complete" if ok else "incomplete"), path, s


# ------------------------------------------------------------------ per-source readers -> M records
def base(src, spec, kind, rec_key, number, parcel, link_rule, request, keys):
    return {"source": src, "kind": kind, "issuer": spec["issuer"], "series": spec["series"],
            "source_record_key": rec_key, "permit_number": number, "pn_keys": keys,
            "parcel": None if parcel in (None, "None", "") else parcel,
            "link_rule": link_rule, "source_http_request": request, "cross_check": [], "role": "primary"}


DATE_PN_RX = re.compile(r"^\[?(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})\]?$|^(\d{4})-(\d{2})-(\d{2})$")


def date_shaped(v):
    """DATE-PN-NOKEY v1: a permit 'number' that is a calendar date (M/D/Y, M-D-Y, YYYY-MM-DD with a real month/day)"""
    m = DATE_PN_RX.match(str(v or "").strip())
    if not m:
        return False
    mo, d = (int(m.group(1)), int(m.group(2))) if m.group(1) else (int(m.group(5)), int(m.group(6)))
    return 1 <= mo <= 12 and 1 <= d <= 31


def keys_of(*pairs):
    out, seen = [], set()
    for rule, k in pairs:
        if date_shaped(k):
            continue  # DATE-PN-NOKEY v1: date-shaped numbers give no dedupe key (portal and DCAD side alike)
        k = pn_key(k)
        if k and k not in seen:
            seen.add(k); out.append([rule, k])
    return out


# ------------------------------------------------------------------ situs core (DCAD-SITUS-COLLISION v1)
_SUF = {"ST", "STREET", "DR", "DRIVE", "LN", "LANE", "RD", "ROAD", "CT", "COURT", "AVE", "AVENUE", "AV", "BLVD", "WAY", "PL", "PLACE", "TRL",
        "TRAIL", "CIR", "CIRCLE", "PKWY", "LOOP", "PATH", "RUN", "PASS", "XING", "CV", "TER", "HWY", "ROW", "GRV", "BND", "PT", "SQ", "WALK",
        "VW", "TRCE", "HTS", "GLN", "CRK", "RDG", "HOLW", "PARK", "CRES"}
_DIR = {"N", "S", "E", "W", "NE", "NW", "SE", "SW", "NORTH", "SOUTH", "EAST", "WEST"}


def street_core(a):
    """house number + street name, directions and trailing suffixes removed; None without a house number"""
    w = re.sub(r"[^A-Z0-9 ]", " ", str(a or "").upper()).split()
    if len(w) < 2 or not re.fullmatch(r"\d+[A-Z]?", w[0]):
        return None
    rest = [x for x in w[1:] if x not in _DIR]
    while len(rest) > 1 and rest[-1] in _SUF:
        rest = rest[:-1]
    return (w[0].lstrip("0") + " " + " ".join(rest)) if rest else None


def load_situs_core(path):
    import csv as _csv
    out = {}
    if not os.path.exists(path):
        print(f"situs roll {path} missing: DCAD-SITUS-COLLISION v1 not applied", file=sys.stderr)
        return out
    with open(path, newline="", encoding="cp1252", errors="replace") as f:
        for r in _csv.DictReader(f):
            p = (r.get("pid") or "").strip()
            if p.isdigit():
                a = " ".join(x for x in ((r.get("situsStreetNumb") or "").strip(), (r.get("situsStreetPrefix") or "").strip(),
                                         (r.get("situsStreetName") or "").strip(), (r.get("situsStreetSuff") or "").strip()) if x)
                c = street_core(a)
                if c:
                    out[str(int(p))] = c
    return out


# ------------------------------------------------------------------ relink overlays (2026-11-30)
# An overlay snapshot (coverage source with "overlay_of": <base source>) holds copies of base rows the base left
# unlinked, re-linked by ADDR-ONE-PID v1 (gap-sources/relink/relink.py), each with addr_one_pid.derivedFrom
# {file, line, lineSha256}. Only overlay LINKED rows are used; the base line they derive from is skipped everywhere
# (SUPERSEDED), so a permit is never counted twice. An overlay row whose base line no longer has the recorded sha256,
# or whose base line the base already links (incl. its addr-links file), is dropped and the base line kept.
PP = os.path.dirname(HERE)
SUPERSEDED = collections.defaultdict(set)   # abs base file -> {1-based line numbers replaced by an overlay row}
OVERLAY_OK = {}                             # overlay source -> {1-based line numbers of its linked-permits.jsonl to use}
OVERLAY_STATS = {}


def _rows(f):
    """parsed JSON lines of a source file, minus lines an overlay superseded"""
    if not os.path.exists(f):
        return
    sup = SUPERSEDED.get(os.path.abspath(f))
    with open(f) as fh:
        for i, line in enumerate(fh, 1):
            if sup and i in sup:
                continue
            yield json.loads(line)


def _base_linked_already(kind, base, r):
    if kind == "etrakit":
        return r.get("linkStatus") == "linked" or (r.get("permitNumber"), tuple(r.get("recordIds") or [])) in _etrakit_addr_links(base)
    if kind == "bulk":
        if r.get("link_rule") and r.get("parcel_identifier"):
            return True
        return _bulk_key(r) in _addr_links(base)
    if kind == "energov":
        return _energov_key(r) in _addr_links(base)
    if kind == "mygov":
        return _mygov_key(r) in _addr_links(base)
    return False


def build_overlays(cov):
    import hashlib as _h
    for src, spec in cov["sources"].items():
        base = spec.get("overlay_of")
        if not base:
            continue
        st = {"rows": 0, "used": 0, "dropped_base_line_changed": 0, "dropped_base_already_linked": 0,
              "dropped_no_derivation": 0, "dropped_duplicate_derivation": 0}
        OVERLAY_STATS[src] = st; OVERLAY_OK[src] = set()
        state, path, _ = source_state(spec)
        if state != "complete" or base not in cov["sources"]:
            st["skipped"] = state if state != "complete" else "base_not_in_coverage"; continue
        bkind = cov["sources"][base]["kind"]
        cache = {}
        seen = set()
        for i, line in enumerate(open(os.path.join(path, "linked-permits.jsonl")), 1):
            st["rows"] += 1
            r = json.loads(line)
            d = (r.get("addr_one_pid") or {}).get("derivedFrom") or {}
            if not d.get("file") or not d.get("line") or not r.get("parcel_identifier"):
                st["dropped_no_derivation"] += 1; continue
            bf = os.path.abspath(os.path.join(PP, d["file"]))
            if bf not in cache:
                cache[bf] = open(bf).read().split("\n") if os.path.exists(bf) else []
            bl = cache[bf][d["line"] - 1] if 0 < d["line"] <= len(cache[bf]) else None
            if bl is None or _h.sha256(bl.rstrip("\r").encode()).hexdigest() != d.get("lineSha256"):
                st["dropped_base_line_changed"] += 1; continue
            if (bf, d["line"]) in seen or d["line"] in SUPERSEDED.get(bf, ()):  # one base line -> at most one overlay row, across overlays
                st["dropped_duplicate_derivation"] += 1; continue
            if _base_linked_already(bkind, base, json.loads(bl)):
                st["dropped_base_already_linked"] += 1; continue
            seen.add((bf, d["line"]))
            SUPERSEDED[bf].add(d["line"]); OVERLAY_OK[src].add(i); st["used"] += 1
        print(f"overlay {src} -> {base}: {st}", file=sys.stderr)


def _ov_rule(r):
    a = r.get("addr_one_pid") or {}
    t = a.get("ruleText") or a.get("rule") or "ADDR-ONE-PID v1"
    if a.get("parcel_outside_issuer_city") or r.get("parcel_outside_issuer_city"):
        t += "; parcel_outside_issuer_city"
    if a.get("suffix_state"):
        t += "; suffix_state=%s (eTRAKiT %s, DCAD %s)" % (a["suffix_state"], a.get("etrakit_suffix") or "-", a.get("dcad_suffix") or "-")
    return t


def _overlay_rows(src, path):
    ok = OVERLAY_OK.get(src) or set()
    f = os.path.join(path, "linked-permits.jsonl")
    if not ok or not os.path.exists(f):
        return
    for i, line in enumerate(open(f), 1):
        if i in ok:
            yield json.loads(line)


def _addr_one_pid(path):
    # ADDR-ONE-PID v1 (2026-11-30): a candidates.jsonl row whose exact normalized situs address resolves to exactly
    # ONE DCAD pID in the issuer (kit: "resolve the address to one official county parcel; never guess"), and whose
    # ZIP agrees when the snapshot compared ZIPs, is linked to that pID. Two or more pIDs, or a ZIP disagreement, stay out.
    f = os.path.join(path, "candidates.jsonl")
    for r in _rows(f):
        pids = r.get("candidate_pids") or []
        if len(pids) != 1 or r.get("candidate_zip_agrees") is False:
            continue
        yield {**r, "parcel_identifier": str(pids[0]), "link_rule_version": "ADDR-ONE-PID v1 (" + (r.get("candidate_basis") or "exact situs address") + ")"}


def _addr_links(src):
    """ADDR-ONE-PID v1 links from build_addr_links_all.py, keyed (source record key, permit number, raw unlinked reason).
    Missing file or bad lines -> no links (the merge must never fail on this optional input)."""
    f = os.path.join(HERE, "work", f"addr-links-{src}.jsonl")
    out = {}
    try:
        fh = open(f) if os.path.exists(f) else []
        for line in fh:
            try:
                a = json.loads(line)
                if a.get("pID") and str(a["pID"]).isdigit():
                    out[(str(a.get("sourceRecordKey")), str(a.get("permitNumber")), str(a.get("reasonKey") or ""))] = a
            except (ValueError, TypeError, AttributeError):
                continue
    except OSError as e:
        print(f"addr-links {src}: unreadable ({e}); ignored", file=sys.stderr)
    return out


def _al_rows(path, files, AL, keyf):
    """rows of the source's own candidate/unlinked files that have an ADDR-ONE-PID link: (row, link)"""
    if not AL:
        return
    for fn in files:
        for r in _rows(os.path.join(path, fn)):
            al = AL.get(keyf(r))
            if al:
                yield r, al


def _bulk_key(r):
    return (str(r.get("source_record_key")), str(r.get("permit_number_raw")), str(r.get("unlinked_reason") or ""))


def read_bulk(src, spec, path, summary):
    U = spec.get("_unlinked")
    if spec.get("linked_only") and not spec.get("overlay_of"):
        # partial-period source (2026-11-30): only its own linked rows are used; no candidate/addr-link/DCAD-number linking
        if U:
            return
        rows, AL = _rows(os.path.join(path, "linked-permits.jsonl")), {}
    elif spec.get("overlay_of"):
        if U:
            return
        rows = ({**r, "link_rule_version": "%s (relink overlay %s)" % (_ov_rule(r), src)} for r in _overlay_rows(src, path))
        AL, U = {}, None
    else:
        AL = _addr_links(src)
        f = os.path.join(path, "unlinked-permits.jsonl" if U else "linked-permits.jsonl")
        rows = _rows(f)
    if not U and not spec.get("overlay_of") and not spec.get("linked_only"):
        rows = itertools.chain(rows, _addr_one_pid(path),
                               ({**r, "parcel_identifier": al["pID"], "link_rule_version": al.get("rule") or "ADDR-ONE-PID v1"}
                                for r, al in _al_rows(path, ("candidates.jsonl", "unlinked-permits.jsonl"), AL, _bulk_key)))
    for r in rows:
        if U:
            if AL and _bulk_key(r) in AL:
                continue  # linked by ADDR-ONE-PID in the primary pass
            r = {**r, "_why": r.get("unlinked_reason"), "parcel_identifier": None}
        elif not r.get("parcel_identifier"):
            continue
        rule = r.get("permit_number_normalization_version") or r.get("permit_number_normalization") or "snapshot"
        keys = keys_of(("MERGE-PN v1", r.get("permit_number_raw")), (rule, r.get("permit_number_normalized")),
                       ("DAL-PN v1", r.get("permit_number_dcad_form")), ("DCO-PN-G01MP v1", r.get("permit_number_g01mp_form")))
        m = base(src, spec, src if src == "city-of-denton-history" else "bulk", r.get("source_record_key"),
                 r.get("permit_number_raw"), r["parcel_identifier"] and str(r["parcel_identifier"]),
                 r.get("link_rule_version") or r.get("link_rule"),
                 {"method": "GET", "url": r.get("source_url")}, keys)
        m["source_system"] = r.get("source_system")
        if r.get("link_kind") or (r.get("addr_one_pid") or {}).get("link_kind"):
            m["link_kind"] = r.get("link_kind") or r["addr_one_pid"]["link_kind"]
        st = r.get("status") or {}
        if not isinstance(st, dict): st = {"value": st, "evidence_state": r.get("status_evidence_state")}  # gap snapshots: plain status text
        m["status"] = {"value": st.get("value"), "state": st.get("evidence_state") or "unknown"}
        m["dates"] = {"application": snap_date(r.get("application_date")), "issued": snap_date(r.get("issued_date")),
                      "final": snap_date(r.get("final_date"))}
        m["permit_type"], m["permit_subtype"], m["description"] = r.get("permit_type"), r.get("permit_subtype"), r.get("description")
        fee = r.get("fees_charged_raw")
        try:
            m["fee"] = float(str(fee).replace(",", "")) if fee not in (None, "") and float(str(fee).replace(",", "")) >= 0 else None
        except ValueError:
            m["fee"] = None
        m["contractors"] = ([{"name": r["contractor_name_raw"], "role": r.get("contractor_role_raw") or "contractor (source column)",
                              "attribution": "source_name_only"}]
                            if r.get("contractor_name_raw") and r.get("contractor_evidence_state") == "confirmed_present" else [])
        m["evidence"] = {"snapshot_sha256": summary.get("snapshotSha256"), "source_file_sha256": r.get("source_file_sha256"),
                         "source_row_key": r.get("source_row_key")}
        if spec.get("_unlinked"): m["source_unlinked_reason"] = r.get("_why")
        yield m


def read_ckan_yearly(src, spec, path, summary):
    AL = _addr_links(src)
    for line in open(path):
        x = json.loads(line)
        r = x["row"]; no = r["PERMIT_NO"].strip()
        al = AL.get((no, no, "")) if AL and not x.get("linked_pid") else None
        if spec.get("_unlinked"):
            if x.get("linked_pid") or al:
                continue
        elif al:
            x = {**x, "linked_pid": al["pID"], "match_method": al.get("rule") or "ADDR-ONE-PID v1"}
        elif not x.get("linked_pid"):
            UNLINKED_CKAN.append((no, "site_apn_not_pid:" + str(x.get("site_apn"))[:12])); yield None; continue
        m = base(src, spec, "ckan-yearly", no, no, x.get("linked_pid") and str(x["linked_pid"]), x.get("match_method"),
                 {"method": "GET", "url": x["source_url"]}, keys_of(("MERGE-PN v1", no)))
        m["source_system"] = "denton-ckan-yearly"
        m["status"] = {"value": r["STATUS"].strip() or None, "state": "stale"}  # report-time snapshot (findings)
        m["dates"] = {"issued": dateq(r["ISSUED_DATE"], "confirmed_present" if r["ISSUED_DATE"].strip() else "unknown",
                                      r["ISSUED_DATE"], "ISSUED_DATE")}
        m["permit_type"], m["permit_subtype"], m["description"] = r["PERMIT_CATEGORY"].strip(), r["PERMIT_SUBTYPE"].strip(), r.get("PERMIT_NAME")
        try:
            f = float(str(r["FEES_CHARGED"]).replace(",", "").strip()); m["fee"] = f if f >= 0 else None
        except ValueError:
            m["fee"] = None
        m["contractors"] = [{"name": x["contractor_name_raw"], "role": "CONTRACTOR_NAME", "attribution": "source_name_only"}] if x.get("contractor_name_raw") else []
        m["evidence"] = {"source_file_sha256": x.get("source_file_sha256")}
        if spec.get("_unlinked"):
            apn = str(x.get("site_apn") or "")
            m["source_unlinked_reason"] = ("site_apn_differs:" if re.fullmatch(r"R?\d+", apn) else "site_apn_not_pid:") + apn[:16]
        yield m


def _energov_key(r):
    return (str((r.get("source") or {}).get("caseId")), str(r.get("permit_number")), str(r.get("unlinked_reason") or ""))


def read_energov(src, spec, path, summary):
    U = spec.get("_unlinked")
    if spec.get("overlay_of"):
        if U:
            return
        AL = {}
        rows = ({**r, "unlinked_reason": None, "_al": {"rule": "%s (relink overlay %s)" % (_ov_rule(r), src)}} for r in _overlay_rows(src, path))
    else:
        AL = _addr_links(src)
        f = os.path.join(path, "unlinked-permits.jsonl" if U else "linked-permits.jsonl")
        rows = _rows(f)
    if not U and not spec.get("overlay_of"):
        rows = itertools.chain(rows, ({**r, "parcel_identifier": al["pID"], "unlinked_reason": None, "_al": al}
                                      for r, al in _al_rows(path, ("unlinked-permits.jsonl",), AL, _energov_key)))
    for r in rows:
        if U:
            if AL and _energov_key(r) in AL:
                continue
            r = {**r, "_why": r.get("unlinked_reason"), "parcel_identifier": None}
        elif not r.get("parcel_identifier") or r.get("unlinked_reason"):
            continue
        s = r.get("source") or {}
        m = base(src, spec, "energov", s.get("caseId"), r.get("permit_number"), r["parcel_identifier"] and str(r["parcel_identifier"]),
                 (r["_al"].get("rule") or "ADDR-ONE-PID v1") if r.get("_al") else (r.get("link") or {}).get("method"),
                 {"method": "POST", "url": s.get("detail_api"), "headers": {"content-type": "application/json"},
                  "json": {"EntityId": s.get("caseId"), "ModuleId": 1}},
                 keys_of(("MERGE-PN v1", r.get("permit_number"))))
        m["source_system"] = "energov:" + str(s.get("tenantName"))
        st = r.get("status") or {}
        m["status"] = {"value": st.get("value"), "state": st.get("evidence_state") or "unknown"}
        m["dates"] = {k: snap_date(r.get(k + "_date")) for k in ("application", "issued", "final", "completion")}
        m["permit_type"], m["permit_subtype"], m["description"] = r.get("permit_type"), r.get("permit_subtype"), r.get("description")
        m["fee"] = None
        m["contractors"] = [{"name": c.get("contractor_name_raw") or c.get("company_name_raw"), "role": c.get("role_raw"),
                             "attribution": "source_name_only"} for c in r.get("contractors") or []]
        m["evidence"] = {"snapshot_sha256": summary.get("snapshotSha256"), "detail_sha256": s.get("detail_sha256"),
                         "dcad_crosscheck_by_builder": (r.get("dcad_crosscheck") or {}).get("state")}
        if spec.get("_unlinked"): m["source_unlinked_reason"] = r.get("_why")
        yield m


IMD_RX = re.compile(r"IMD:\s*([A-Za-z0-9-]+)")


def _mygov_key(r):
    return (str(r.get("source_record_key") or r.get("permit_number")), str(r.get("permit_number")),
            str(r.get("unlinked_reason") or (r.get("link") or {}).get("reason") or ""))


def read_mygov(src, spec, path, summary):
    slug = spec.get("mygov_slug") or summary.get("routeKey")
    U = spec.get("_unlinked")
    if spec.get("overlay_of"):
        if U:
            return
        AL = {}
        rows = ({**r, "_al": {"rule": "%s (relink overlay %s)" % (_ov_rule(r), src)}} for r in _overlay_rows(src, path))
    else:
        AL = _addr_links(src)
        f = os.path.join(path, "unlinked-permits.jsonl" if U else "linked-permits.jsonl")
        rows = _rows(f)
    if not U and not spec.get("overlay_of"):
        rows = itertools.chain(rows, ({**r, "parcel_identifier": al["pID"], "_al": al}
                                      for r, al in _al_rows(path, ("unlinked-permits.jsonl",), AL, _mygov_key)))
    for r in rows:
        if U:
            if AL and _mygov_key(r) in AL:
                continue
            r = {**r, "_why": r.get("unlinked_reason") or (r.get("link") or {}).get("reason"), "parcel_identifier": None}
        elif not r.get("parcel_identifier"):
            continue
        desc = r.get("description"); desc = None if desc is None else str(desc)  # 15 Little Elm rows carry a number as the description
        imd = IMD_RX.search(desc or "")
        keys = keys_of(("MERGE-PN v1", r.get("permit_number")), ("MYGOV-IMD v1", imd.group(1) if imd else None))
        loc = (r.get("location") or {}).get("location_id")
        if r.get("source_record_key") and loc:
            req = {"method": "POST", "url": MYGOV_BASE + "/oac/home/getModuleProjectDetails",
                   "headers": {"content-type": "application/x-www-form-urlencoded"},
                   "body": f"id={r['source_record_key']}&module=pi&location_id={loc}"}
        else:
            rep = ((r.get("evidence") or {}).get("report") or [{}])[0]
            req = {"method": "GET", "url": f"{MYGOV_BASE}/{slug}/downloadReport?moduleName=pi&id={rep.get('report_id')}"}
        m = base(src, spec, "mygov", r.get("source_record_key") or r.get("permit_number"), r.get("permit_number"),
                 r["parcel_identifier"] and str(r["parcel_identifier"]),
                 (r["_al"].get("rule") or "ADDR-ONE-PID v1") if r.get("_al") else (r.get("link_rule") or (r.get("link") or {}).get("method")), req, keys)
        m["source_system"] = r.get("source_system") or "mygov:" + str(slug)
        sd = r.get("status_detail") or {}
        m["status"] = {"value": sd.get("status"), "state": "confirmed_present" if sd.get("status") else "unknown"}
        d = r.get("dates") or {}
        iss = d.get("issued_print_permit_step") if (d.get("issued_print_permit_step") or {}).get("state") == "confirmed_present" else d.get("issued_report") or d.get("issued_print_permit_step")
        m["dates"] = {"issued": snap_date(iss), "close": snap_date(d.get("completed"))}
        m["permit_type"], m["permit_subtype"], m["description"] = r.get("permit_type"), None, desc
        m["fee"] = None
        con = r.get("contractor") or {}
        m["contractors"] = [{"name": c.get("source_text"), "role": c.get("role"), "attribution": "source_name_only"}
                            for c in con.get("credential_contacts") or []]
        m["evidence"] = {"snapshot_sha256": summary.get("snapshotSha256"),
                         "detail_sha256": ((r.get("evidence") or {}).get("detail") or {}).get("response_sha256")}
        if spec.get("_unlinked"): m["source_unlinked_reason"] = r.get("_why")
        yield m


def _etrakit_addr_links(src):
    # ADDR-ONE-PID v1 links written by build_addr_links.py (work/addr-links-<source>.jsonl), keyed by permit number + record ids
    f = os.path.join(HERE, "work", f"addr-links-{src}.jsonl")
    out = {}
    for line in (open(f) if os.path.exists(f) else []):
        a = json.loads(line); out[(a["permitNumber"], tuple(a.get("recordIds") or []))] = a
    return out


def read_etrakit(src, spec, path, summary):
    if spec.get("overlay_of"):
        if spec.get("_unlinked"):
            return
        AL = {}
        rows = ({**r, "linkStatus": "linked", "_overlay_rule": "%s (relink overlay %s)" % (_ov_rule(r), src)} for r in _overlay_rows(src, path))
    else:
        AL = _etrakit_addr_links(src)
        rows = _rows(os.path.join(path, "linked-permits.jsonl"))
        uf = os.path.join(path, "unlinked-permits.jsonl")
        if AL and not spec.get("_unlinked") and os.path.exists(uf):  # none for Frisco / Flower Mound (no such file)
            rows = itertools.chain(rows, (r for r in _rows(uf)
                                          if r.get("linkStatus") != "linked" and (r.get("permitNumber"), tuple(r.get("recordIds") or [])) in AL))
    for r in rows:
        al = AL.get((r.get("permitNumber"), tuple(r.get("recordIds") or []))) if r.get("linkStatus") != "linked" else None
        if spec.get("_unlinked"):
            if r.get("linkStatus") == "linked" or al:
                continue
            r = {**r, "_why": r.get("unlinkedReason"), "parcel_identifier": None}
        elif al:
            r = {**r, "parcel_identifier": al["pID"]}
        elif r.get("linkStatus") != "linked" or not r.get("parcel_identifier"):
            continue
        det = (r.get("evidence") or {}).get("detail") or {}
        url = det.get("url") or summary.get("sourceUrl")  # list-only rows (no detail page): the portal search page that listed them
        m = base(src, spec, "etrakit", r.get("permitNumber"), r.get("permitNumber"), r["parcel_identifier"] and str(r["parcel_identifier"]),
                 al["rule"] if al else (r.get("_overlay_rule") or summary.get("linkRule")), {"method": "GET", "url": url},
                 keys_of(("MERGE-PN v1", r.get("permitNumber")), (r.get("normalizationVersion") or "etrakit-norm-v1", r.get("permitNumberNormalized"))))
        m["source_system"] = "etrakit:" + str(r.get("jurisdictionKey"))
        m["status"] = {"value": r.get("status"), "state": "confirmed_present" if r.get("status") and r.get("detailState") == "fetched" else "unknown"}
        d = r.get("dates") or {}
        m["dates"] = {"application": snap_date(d.get("applied")), "issued": snap_date(d.get("issued")), "final": snap_date(d.get("finaled"))}
        m["permit_type"], m["permit_subtype"], m["description"] = r.get("type"), r.get("subtype"), r.get("shortDescription")
        m["fee"] = None
        m["contractors"] = [{"name": c.get("nameRaw"), "role": c.get("role"), "attribution": "source_name_only"} for c in r.get("contractors") or []]
        m["evidence"] = {"snapshot_sha256": summary.get("snapshotSha256"), "detail_sha256": det.get("responseSha256")}
        if spec.get("_unlinked"): m["source_unlinked_reason"] = r.get("_why")
        yield m


def read_cityview(src, spec, path, summary):
    if spec.get("_unlinked"):
        return
    for line in open(os.path.join(path, "linked-permits.jsonl")):
        r = json.loads(line)
        if r.get("link_state") != "linked" or not r.get("parcel_identifier"):
            continue
        m = base(src, spec, "cityview", r.get("record_key"), r.get("permit_number"), str(r["parcel_identifier"]),
                 r.get("link_evidence"), {"method": "GET", "url": r.get("detail_url") or r.get("source_url")},
                 keys_of(("MERGE-PN v1", r.get("permit_number"))))
        m["source_system"] = "cityview:carrollton"
        ev = r.get("evidence_states") or {}
        m["status"] = {"value": r.get("permit_status"), "state": ev.get("permit_status") or "unknown"}
        m["dates"] = {"issued": dateq(r.get("issue_date"), ev.get("issue_date"), r.get("issue_date_raw"), r.get("issue_date_label"),
                                      r.get("issue_date_quarantine_reason"))}
        m["permit_type"], m["permit_subtype"], m["description"] = r.get("permit_type"), r.get("sub_type") or r.get("work_class"), r.get("description")
        m["fee"] = None; m["contractors"] = []
        m["evidence"] = {"snapshot_sha256": summary.get("snapshotSha256"), "raw_sha256": r.get("raw_sha256")}
        yield m


def apply_series_rules(m, spec):
    """SERIES-RULE v1: a source that mixes permit series (EnerGov Denton County: development + OSSF) sets the
    series from its own permit type/subtype text, first matching regex wins; otherwise the source default."""
    t = " ".join(str(x) for x in (m.get("permit_type"), m.get("permit_subtype")) if x).upper()
    for rx, series in spec.get("series_rules", []):
        if re.search(rx, t):
            m["series"] = series; m["series_rule"] = "SERIES-RULE v1: " + rx
            return


def read_ossf_crosscheck(path):
    """OSSF rows have no parcel: exact-number cross-check evidence only, never written"""
    idx = collections.defaultdict(list)
    for line in open(os.path.join(path, "unlinked-permits.jsonl")):
        r = json.loads(line)
        k = pn_key(r.get("permit_number_raw"))
        if k:
            idx[k].append({"source": "denton-county-ossf", "source_record_key": r.get("source_record_key"),
                           "permit_number": r.get("permit_number_raw"), "issued": snap_date(r.get("issued_date")),
                           "source_row_key": r.get("source_row_key")})
    return idx


UNLINKED_CKAN = []
READERS = {"bulk": read_bulk, "ckan-yearly-internal": read_ckan_yearly, "energov": read_energov, "mygov": read_mygov,
           "etrakit": read_etrakit, "cityview": read_cityview}


# ------------------------------------------------------------------ DCAD side
def dcad_keys(issuer, pn, issue_year):
    ks = [("MERGE-PN v1", pn)]
    p = pn_key(pn) or ""
    if issuer == "G01MP":
        mm = re.fullmatch(r"(\d{4})-(\d{4})", p)
        if mm and mm.group(1) == issue_year:
            ks.append(("DCO-PN-G01MP v1", mm.group(1) + mm.group(2)))
    if issuer in ("C13", "C49"):
        mm = re.fullmatch(r"[A-Z0-9]+-(\d{2})-(\d+)", p)
        if mm:
            ks.append(("MYGOV-PN v1", f"{mm.group(1)}-{int(mm.group(2)):06d}"))
    if issuer == "C02":
        mm = re.fullmatch(r"(\d{2})-0*(\d+)", p)
        if mm:
            ks.append(("CV-PN v1", f"PR{mm.group(1)}-{mm.group(2)}"))
    if issuer == "C07":
        mm = re.fullmatch(r"([A-Z]+)-(\d{2}-\d+)", p)
        if mm:
            ks.append(("ETK-FM v1", mm.group(1) + mm.group(2)))
    return keys_of(*ks)


def period_of(periods, d):
    for p in periods:
        if (p["start"] is None or d >= p["start"]) and (p["end"] is None or d <= p["end"]):
            return p
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--dcad", default=os.path.join(JOB, "downloads/dcad-certified-json/dcad-permits-2026.jsonl"))
    ap.add_argument("--group", default=os.path.join(JOB, "runs/full-2026-11/group"))
    ap.add_argument("--coverage", default=os.path.join(HERE, "coverage.json"))
    ap.add_argument("--attribution", default=os.path.join(HERE, "work/issuer-attribution-rows.jsonl"))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    cov = read_json(a.coverage)
    group = {n[:-4] for n in os.listdir(a.group) if n.endswith(".zip")}
    C = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))  # jur -> source -> state
    F = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(collections.Counter)))  # jur->src->field->state

    def rj(issuer, series):
        if issuer.startswith("G01") or issuer == "G01":
            return {"dev": "G01MP", "culvert": "G01-culvert", "ossf": "G01HD", "td": "G01TD"}.get(series, issuer)
        return issuer

    # ---- sources
    sources_state, prim, idx = {}, [], collections.defaultdict(list)
    ossf_idx = {}
    unl_idx = {}  # (group, key) -> (source, unlinked_reason)
    build_overlays(cov)
    src_keys = {}  # (source, issuer[:3], permit key) -> index of that source's first written primary (PN-DEDUPE v1)
    PN_DEDUPE = collections.Counter()
    for src, spec in sorted(cov["sources"].items(), key=lambda kv: (kv[1]["precedence"], bool(kv[1].get("overlay_of")), kv[0])):
        state, path, summary = source_state(spec)
        info = {"state": state, "path": path, "kind": spec["kind"], "issuer": spec["issuer"], "series": spec["series"]}
        if summary:
            info.update({k: summary.get(k) for k in ("snapshotSha256", "completedAt", "harvestPhase", "harvestComplete", "complete") if k in summary})
        sources_state[src] = info
        if state != "complete":
            continue
        if spec["kind"] == "bulk-unlinked-crosscheck":
            ossf_idx = read_ossf_crosscheck(path); info["crosscheck_numbers"] = len(ossf_idx); continue
        if spec["kind"] == "ckan-yearly-internal":
            info["fileSha256"] = sha_file(path)
        n = collections.Counter()
        ov = spec.get("overlay_of")
        rsum = summary or {}
        if ov:
            bstate, _, bsum = source_state(cov["sources"][ov])
            rsum = bsum or {}  # base portal metadata (route key, source URL); the overlay only re-links rows
            info["overlay"] = OVERLAY_STATS.get(src)
        against = spec.get("dedupe_by_permit_number_against") or []
        for m in READERS[spec["kind"]](src, spec, path, rsum):
            if m is None:
                n["unlinked_in_source"] += 1; continue
            if m.get("_unlinked"):
                continue
            if ov:
                m["overlay_source"] = src; m["source"] = ov
            if against:
                # PN-DEDUPE v1: the same permit number (any key, same issuer family) is already a primary from a named
                # source: not written again; kept as cross-check on that primary (parcel agree / conflicting)
                hit = next(((a_, src_keys[(a_, m["issuer"][:3], k)]) for a_ in against for _, k in m["pn_keys"]
                            if (a_, m["issuer"][:3], k) in src_keys), None)
                if hit:
                    i0 = hit[1]
                    prim[i0]["cross_check"].append({"source": src, "source_record_key": m["source_record_key"],
                                                    "permit_number": m["permit_number"], "parcel": m["parcel"],
                                                    "issued": (m.get("dates") or {}).get("issued"),
                                                    "parcel_state": "agree" if m["parcel"] == prim[i0]["parcel"] else "conflicting",
                                                    "rule": "PN-DEDUPE v1"})
                    n["deduped_permit_number_in_" + hit[0]] += 1; PN_DEDUPE[(src, hit[0])] += 1; continue
            n["read_linked"] += 1
            m["precedence"] = spec["precedence"]
            apply_series_rules(m, spec)
            if m["parcel"] not in group:
                n["excluded_no_group_zip"] += 1; C[rj(m["issuer"], m["series"])][src]["excluded_no_group_zip"] += 1; continue
            i = len(prim); prim.append(m)
            for _, k in m["pn_keys"]:
                idx[(gk(m["issuer"], m["series"]), k)].append(i)
                src_keys.setdefault((m["source"], m["issuer"][:3], k), i)
        if ov or spec.get("linked_only"):
            info["counts"] = dict(n)
            print(f"source {src} ({'overlay of ' + ov if ov else 'linked rows only'}): {state} {dict(n)}", file=sys.stderr)
            continue
        # numbers the source holds but could not link (kept unlinked by the builder): detection only
        up = os.path.join(path, "unlinked-permits.jsonl") if spec["kind"] != "ckan-yearly-internal" else None
        for u in (_rows(up) if up else []):
            k = pn_key(u.get("permit_number_raw") or u.get("permit_number") or u.get("permitNumber"))
            if k:
                unl_idx.setdefault((gk(spec["issuer"], spec["series"]), k), (src, u.get("unlinked_reason") or u.get("unlinkedReason") or u.get("reason")))
            for rule, k2 in ((u.get("permit_number_normalization_version") or "snapshot", u.get("permit_number_normalized")),
                             ("DAL-PN v1", u.get("permit_number_dcad_form")), ("DCO-PN-G01MP v1", u.get("permit_number_g01mp_form"))):
                if pn_key(k2):
                    unl_idx.setdefault((gk(spec["issuer"], spec["series"]), pn_key(k2)), (src, u.get("unlinked_reason")))
        if spec["kind"] == "ckan-yearly-internal":
            for no, why in UNLINKED_CKAN:
                if pn_key(no):
                    unl_idx.setdefault((gk(spec["issuer"], spec["series"]), pn_key(no)), (src, why))
        info["counts"] = dict(n)
        print(f"source {src}: {state} {dict(n)}", file=sys.stderr)

    # ---- DCAD-NUM-LINK v1 (pre-pass): exact DCAD number -> set(pID) within (jurisdiction group, series)
    attributed = {}
    for line in open(a.attribution):
        x = json.loads(line); attributed[x["buildingPermitID"]] = x["authority"]
    unknown_codes = set(cov["unknown_issuer_codes"])
    dnum = collections.defaultdict(set)
    for line in open(a.dcad):
        r = json.loads(line)
        ir = str(r.get("issuer") or "")
        stat = {str(r.get("permitStatus") or "").upper(), str(r.get("cadStatus") or "").upper()}
        note = (r.get("projectNotes") or "").upper()
        if stat & NO_PERMIT or "NO BP REC" in note or "ENTERED HERE IN ERROR" in note:
            continue
        if ir == "I":
            continue  # ISSUER-ATTR v1.1 ("I" rows) relabels/dedupes only; it never creates DCAD-NUM-LINK links
        iss_ = attributed.get(r.get("buildingPermitID")) if ir in unknown_codes else ir
        if not iss_ or not str(r.get("permitNumber") or "").strip():
            continue
        ser = cov["dcad_series"].get(iss_, cov["dcad_series"]["default"])
        for _, k in dcad_keys(iss_, str(r["permitNumber"]).strip(), str(r.get("issueDate") or "")[:4]):
            dnum[(gk(iss_, ser), k)].add(str(r["pID"]))
    NL = collections.Counter()
    for src, spec in sorted(cov["sources"].items(), key=lambda kv: kv[1]["precedence"]):
        if sources_state[src]["state"] != "complete" or spec["kind"] not in READERS:
            continue
        path = sources_state[src]["path"]
        summ = read_json(os.path.join(path, "summary.json")) if os.path.exists(os.path.join(path, "summary.json")) else {}
        for m in READERS[spec["kind"]](src, {**spec, "_unlinked": True}, path, summ):
            if m is None:
                continue
            apply_series_rules(m, spec)
            g = gk(m["issuer"], m["series"]); J = rj(m["issuer"], m["series"])
            why = str(m.get("source_unlinked_reason") or "")
            if any(w in why for w in ("differ", "conflict")):
                NL[(J, src, "kept_unlinked_source_parcel_differs")] += 1; continue
            if any(idx.get((g, k)) for _, k in m["pn_keys"]):
                NL[(J, src, "kept_unlinked_number_already_linked")] += 1; continue
            pids = set().union(*[dnum.get((g, k), set()) for _, k in m["pn_keys"]]) if m["pn_keys"] else set()
            if len(pids) != 1:
                NL[(J, src, "kept_unlinked_dcad_number_on_%s_pids" % ("0" if not pids else "multiple"))] += 1; continue
            pid = next(iter(pids))
            if pid not in group:
                NL[(J, src, "kept_unlinked_pid_without_group_zip")] += 1; continue
            m["parcel"] = pid
            m["link_rule"] = "DCAD-NUM-LINK v1 (exact DCAD permit number on exactly one pID in the jurisdiction; source left it unlinked: %s)" % why
            m["precedence"] = spec["precedence"]
            i = len(prim); prim.append(m)
            for _, k in m["pn_keys"]:
                idx[(g, k)].append(i)
            NL[(J, src, "linked_by_dcad_number")] += 1
    for (J, src, st_), v in NL.items():
        C[J][src]["unlinked_" + st_] += v

    # cross-source dedupe among primaries (MERGE-DEDUPE v1): same key, same parcel, different source
    dup_of = {}
    for (g, k), ids in idx.items():
        if len(ids) < 2:
            continue
        ids = sorted(set(ids), key=lambda i: (prim[i]["precedence"], i))
        top = ids[0]
        for j in ids[1:]:
            if prim[j]["source"] == prim[top]["source"] or j in dup_of:
                continue
            if prim[j]["parcel"] == prim[top]["parcel"]:
                dup_of[j] = top
    for j, top in dup_of.items():
        o = prim[j]
        prim[top]["cross_check"].append({"source": o["source"], "source_record_key": o["source_record_key"], "parcel": o["parcel"],
                                         "issued": o["dates"].get("issued"), "parcel_state": "agree"})

    # ---- jurisdictions / periods
    jur = cov["jurisdictions"]
    def runtime_kind(p):
        if p["kind"] != "portal":
            return "dcad_secondary"
        return "primary_available" if all(sources_state[s]["state"] == "complete" for s in p["sources"]) else "pending"

    matrix = collections.defaultdict(collections.Counter)  # (jur, period label) -> outcome

    def plabel(code, p):
        return f"{code}|{p['start'] or '..'}..{p['end'] or 'now'}|{p['kind']}"

    # ---- DCAD
    held = open(os.path.join(a.out, "held-dcad.jsonl.tmp"), "w")
    conflicts = open(os.path.join(a.out, "conflicts.jsonl.tmp"), "w")
    dcad_out = []
    seen = set()
    agree_on_parcel = set()          # prim ids with an agreeing DCAD row
    other_parcel = collections.defaultdict(list)  # prim id -> DCAD rows on other parcels
    pending_other = []               # DCAD rows held for parcel conflict (decided after the pass)
    for line in open(a.dcad):
        r = json.loads(line)
        issuer_raw = str(r.get("issuer") or "")
        pid = str(r["pID"]); bpid = r.get("buildingPermitID")
        stat = {str(r.get("permitStatus") or "").upper(), str(r.get("cadStatus") or "").upper()}
        note = (r.get("projectNotes") or "").upper()
        attr = attributed.get(bpid) if issuer_raw in unknown_codes else None
        issuer = attr or issuer_raw
        unknown = issuer_raw in unknown_codes and not attr
        jcode = "(issuer unknown)" if unknown else issuer
        if stat & NO_PERMIT or "NO BP REC" in note:
            C[jcode]["dcad"]["skipped_no_permit"] += 1; continue
        if "ENTERED HERE IN ERROR" in note:
            C[jcode]["dcad"]["skipped_entered_in_error"] += 1; continue
        pno = str(r.get("permitNumber") or "").strip()
        dk = (pid, issuer_raw, (None if date_shaped(pno) else pn_key(pno)) or f"id{bpid}")  # DATE-PN-NOKEY v1
        if dk in seen:
            C[jcode]["dcad"]["skipped_duplicate_row"] += 1; continue
        seen.add(dk)
        iss = dateq(str(r.get("issueDate") or "")[:10], "confirmed_present" if r.get("issueDate") else "unknown",
                    r.get("issueDate"), "issueDate")
        comp = dateq(str(r.get("permitDateCompleted") or "")[:10], "confirmed_present" if r.get("permitDateCompleted") else "unknown",
                     r.get("permitDateCompleted"), "permitDateCompleted")
        series = cov["dcad_series"].get(issuer, cov["dcad_series"]["default"]) if not unknown else "unknown"
        keys = dcad_keys(issuer, pno, (iss["value"] or "")[:4]) if pno and not unknown else []
        d = {"source": "dcad", "kind": "dcad", "issuer": issuer if not unknown else "unknown", "issuer_raw": issuer_raw,
             "issuer_attribution": "ISSUER-ATTR v1" if attr else None, "series": series,
             "source_record_key": f"dcad-building-permit-{bpid}", "permit_number": pno or None, "pn_keys": keys,
             "parcel": pid, "link_rule": "DCAD permit record on the property (pID)",
             "source_http_request": {"method": "GET", "url": DCAD_URL}, "cross_check": [], "role": "dcad_secondary",
             "status": {"value": None, "state": "unavailable"},
             "dates": {"issued": iss, "completion": comp},
             "dcad": {"permitType": r.get("permitType"), "projectNotes": (r.get("projectNotes") or "").split("Assigned appraiser")[0].split("{")[0][:600],
                      "permitDateCompleted": r.get("permitDateCompleted"), "pctComplete": r.get("pctComplete"),
                      "issueDate": r.get("issueDate"), "buildingPermitID": bpid},
             "contractors": [{"name": v, "role": k, "attribution": "source_name_only"} for k, v in (("builder", r.get("builder")), ("issuedTo", r.get("issuedTo"))) if v],
             "fee": None, "historical_records": False,
             "_situs": " ".join(x for x in (str(r.get("situsStreetNum") or "").strip(), str(r.get("situsStreet") or "").strip()) if x)}
        # 1. match against primaries
        hits = set()
        if keys:
            g = gk(issuer, series)
            for rule, k in keys:
                for i in idx.get((g, k), ()):
                    if i not in dup_of:
                        hits.add((i, rule))
        same = [(i, rule) for i, rule in hits if prim[i]["parcel"] == pid]
        if same:
            i, rule = sorted(same, key=lambda t: (prim[t[0]]["precedence"], t[0]))[0]
            p = prim[i]; agree_on_parcel.add(i)
            pi = p["dates"].get("issued") or {}
            if pi.get("state") == "confirmed_present" and pi.get("value") and iss["value"]:
                dstate = "agree" if pi["value"] == iss["value"] else "conflicting"
            else:
                dstate = "not_compared"
            p["cross_check"].append({"source": "dcad", "source_record_key": d["source_record_key"], "permit_number": pno,
                                     "match_rule": rule, "parcel": pid, "parcel_state": "agree", "issued": iss,
                                     "issued_state": dstate, "issuer_raw": issuer_raw})
            if dstate == "conflicting":
                conflicts.write(json.dumps({"type": "issue_date", "jurisdiction": rj(p["issuer"], p["series"]), "pID": pid,
                                            "primary": {"source": p["source"], "key": p["source_record_key"], "issued": pi},
                                            "dcad": {"key": d["source_record_key"], "number": pno, "issued": iss}}) + "\n")
            C[rj(p["issuer"], p["series"])]["dcad"]["replaced_by_primary"] += 1
            C[rj(p["issuer"], p["series"])]["dcad"]["replaced_issued_" + dstate] += 1
            per = period_of(jur.get(issuer, {}).get("periods", []), iss["value"]) if iss["value"] else None
            if per: matrix[plabel(issuer, per)]["dcad_replaced"] += 1
            continue
        if hits:
            for i, rule in hits:
                other_parcel[i].append(d)
            pending_other.append((d, sorted({i for i, _ in hits})))
            continue
        # 2. not matched: OSSF cross-check (G01HD) then coverage
        if issuer == "G01HD" and pno and pn_key(pno) in ossf_idx:
            for o in ossf_idx[pn_key(pno)]:
                d["cross_check"].append({**o, "match_rule": "MERGE-PN v1", "parcel_state": "not_compared (source has no parcel)"})
        mlabel = None
        if unknown:
            outcome, reason = "write", "dcad_only_issuer_unknown"
        else:
            j = jur.get(issuer)
            if j is None:
                outcome, reason = "hold", "issuer_not_in_coverage"
            elif j.get("custodian_only"):
                outcome, reason = "write", "dcad_secondary_custodian_only"
                mlabel = f"{issuer}|all|custodian_only"
            else:
                per = period_of(j["periods"], iss["value"]) if iss["value"] else None
                if per is None:
                    if all(p["kind"] == "dcad_secondary" for p in j["periods"]):
                        outcome, reason = "write", "dcad_secondary_undated"
                    else:
                        outcome, reason = "write", "dcad_fill_undated_in_mixed_coverage"  # DCAD-FILL v1
                    mlabel = f"{issuer}|undated"
                else:
                    k = runtime_kind(per)
                    if k == "dcad_secondary":
                        outcome, reason = "write", "dcad_secondary_not_minable"
                        d["dcad_secondary_reason"] = per["reason"]
                    elif k == "pending":
                        outcome, reason = "hold", "pending_portal_snapshot"
                    else:
                        u = next((unl_idx[(gk(issuer, series), k)] for _, k in keys if (gk(issuer, series), k) in unl_idx), None)
                        if u:
                            outcome, reason = "write", "dcad_fill_in_source_but_unlinked_there"  # DCAD-FILL v1
                            d["source_unlinked"] = {"source": u[0], "reason": u[1]}
                        else:
                            outcome, reason = "write", "dcad_fill_unmatched_in_minable_source"  # DCAD-FILL v1
                    mlabel = plabel(issuer, per)
        if outcome == "write" and pid not in group:
            C[jcode]["dcad"]["no_group_zip"] += 1
            if mlabel: matrix[mlabel]["dcad_no_group_zip"] += 1
            continue
        if mlabel:
            matrix[mlabel]["dcad_written_secondary" if outcome == "write" else "dcad_held_" + reason] += 1
        if outcome == "write":
            d["dcad_secondary_basis"] = reason
            dcad_out.append(d); C[jcode]["dcad"]["written_" + reason] += 1
        else:
            C[jcode]["dcad"]["held_" + reason] += 1
            held.write(json.dumps({"pID": pid, "buildingPermitID": bpid, "issuer_raw": issuer_raw, "issuer": issuer,
                                   "permitNumber": pno or None, "issueDate": r.get("issueDate"), "reason": reason,
                                   **({"source_unlinked": d["source_unlinked"]} if d.get("source_unlinked") else {})}) + "\n")

    # DCAD-SITUS-COLLISION v1 (2026-11-30): a DCAD row held for a parcel conflict whose own printed situs (number +
    # street, directions/suffix ignored) equals its own pID's nightly situs and differs from the situs of EVERY primary's
    # pID is the same number reused on another property: written as a DCAD secondary record on its own pID with
    # number_collision_with evidence; the primary is not marked conflicting by it. Nothing is merged.
    situs_core = load_situs_core(os.path.normpath(os.path.join(HERE, cov["situs_roll"])) if cov.get("situs_roll")
                                 else os.path.join(JOB, "downloads/dcad/nightly-20261130/nightly_appraisals.csv"))
    collided = set()
    if situs_core:
        keep = []
        for d, ids in pending_other:
            own = situs_core.get(d["parcel"]); dc = street_core(d.get("_situs"))
            if dc and own and dc == own and all(situs_core.get(prim[i]["parcel"]) and situs_core[prim[i]["parcel"]] != dc for i in ids):
                collided.add(id(d))
                d["number_collision_with"] = [{"source": prim[i]["source"], "source_record_key": prim[i]["source_record_key"],
                                               "pID": prim[i]["parcel"], "pID_situs_core": situs_core.get(prim[i]["parcel"])} for i in ids]
                d["dcad_situs_core"] = dc
                jcode = d["issuer"] if d["issuer"] != "unknown" else "(issuer unknown)"
                if d["parcel"] not in group:
                    C[jcode]["dcad"]["no_group_zip"] += 1; continue
                d["dcad_secondary_basis"] = "dcad_situs_collision"
                d["link_rule"] = "DCAD permit record on the property (pID); DCAD-SITUS-COLLISION v1: same number on another pID's primary, DCAD situs is this pID's situs"
                dcad_out.append(d); C[jcode]["dcad"]["written_dcad_situs_collision"] += 1
                for i in ids:
                    prim[i]["cross_check"].append({"source": "dcad", "source_record_key": d["source_record_key"], "permit_number": d["permit_number"],
                                                   "parcel": d["parcel"], "parcel_state": "number_collision_other_property",
                                                   "issued": d["dates"]["issued"], "issued_state": "not_compared", "issuer_raw": d["issuer_raw"],
                                                   "rule": "DCAD-SITUS-COLLISION v1"})
            else:
                keep.append((d, ids))
        pending_other = keep

    # parcel conflicts (decision 2026-11-28): the primary stays on its own exact-linked parcel, marked conflicting,
    # with the DCAD pID kept as evidence; the DCAD copy is never written and nothing is merged
    for i, rows in other_parcel.items():
        for d in rows:
            if id(d) in collided:
                continue
            prim[i]["cross_check"].append({"source": "dcad", "source_record_key": d["source_record_key"], "permit_number": d["permit_number"],
                                           "parcel": d["parcel"], "parcel_state": "conflicting", "issued": d["dates"]["issued"],
                                           "issued_state": "not_compared", "issuer_raw": d["issuer_raw"]})
    for d, ids in pending_other:
        C[rj(prim[ids[0]]["issuer"], prim[ids[0]]["series"])]["dcad"]["not_written_parcel_conflicting_primary_kept"] += 1
        held.write(json.dumps({"pID": d["parcel"], "buildingPermitID": d["dcad"]["buildingPermitID"], "issuer_raw": d["issuer_raw"],
                               "permitNumber": d["permit_number"], "issueDate": d["dcad"]["issueDate"], "reason": "parcel_conflicting_primary_kept",
                               "primary": [{"source": prim[i]["source"], "key": prim[i]["source_record_key"], "pID": prim[i]["parcel"]} for i in ids]}) + "\n")
        conflicts.write(json.dumps({"type": "parcel", "dcad": {"key": d["source_record_key"], "number": d["permit_number"], "pID": d["parcel"],
                                                               "issued": d["dates"]["issued"]},
                                    "primary": [{"source": prim[i]["source"], "key": prim[i]["source_record_key"], "pID": prim[i]["parcel"],
                                                 "kept": True, "link_rule": prim[i]["link_rule"]} for i in ids]}) + "\n")
    held.close(); conflicts.close()

    # ---- assemble per pID
    by_pid = collections.defaultdict(list)
    for i, m in enumerate(prim):
        J = rj(m["issuer"], m["series"])
        if i in dup_of:
            C[J][m["source"]]["deduped_into_higher_precedence_source"] += 1; continue
        cc = [x for x in m["cross_check"] if x["source"] == "dcad"]
        if any(x["parcel_state"] == "conflicting" for x in cc):
            st = "written_primary_parcel_conflicting"
            m["parcel_evidence_state"] = "conflicting"
        elif not cc:
            st = "written_primary_no_dcad_copy"
        elif any(x["issued_state"] == "conflicting" for x in cc):
            st = "written_primary_dcad_issued_conflicting"
        else:
            st = "written_primary_dcad_agrees"
        m["merge_state"] = st
        C[J][m["source"]][st] += 1
        for f, v in m["dates"].items():
            F[J][m["source"]][f + "_date"][v["state"]] += 1
        F[J][m["source"]]["status"][m["status"]["state"]] += 1
        m.pop("precedence", None)
        by_pid[m["parcel"]].append(m)
    for d in dcad_out:
        J = d["issuer"] if d["issuer"] != "unknown" else "(issuer unknown)"
        d["merge_state"] = d["dcad_secondary_basis"]
        for f, v in d["dates"].items():
            F[J]["dcad"][f + "_date"][v["state"]] += 1
        by_pid[d["parcel"]].append(d)

    # DCAD-DATE-DEDUPE v1 (flag only, never merged): a DCAD-FILL row whose issued date equals the issued date of a
    # portal primary of the same issuer on the same pID gets possible_duplicate_of (the numbers differ in form)
    nflag = 0
    for pid_, recs in by_pid.items():
        pd_ = collections.defaultdict(list)
        for x in recs:
            if x["source"] != "dcad":
                v = ((x["dates"].get("issued") or {}).get("value"))
                if v:
                    pd_[(x["issuer"], v)].append(x)
        for x in recs:
            x.pop("_situs", None)
            if x["source"] == "dcad" and str(x.get("dcad_secondary_basis") or "").startswith("dcad_fill"):
                v = (x["dates"].get("issued") or {}).get("value")
                hit = pd_.get((x["issuer"], v)) if v else None
                if hit:
                    x["possible_duplicate_of"] = [{"source": y["source"], "source_record_key": y["source_record_key"],
                                                   "permit_number": y["permit_number"], "rule": "DCAD-DATE-DEDUPE v1 (same issuer, pID, issued date)"} for y in hit]
                    nflag += 1
                    C[x["issuer"] if x["issuer"] != "unknown" else "(issuer unknown)"]["dcad"]["flag_dcad_date_dedupe_possible_duplicate"] += 1

    tmp = os.path.join(a.out, "merged-by-pid.jsonl.tmp")
    h = hashlib.sha256(); npermits = 0
    with open(tmp, "w") as f:
        for pid in sorted(by_pid, key=int):
            recs = sorted(by_pid[pid], key=lambda x: ((x["dates"].get("issued") or {}).get("value") or "", x["source"], str(x["source_record_key"])))
            line = json.dumps({"pID": pid, "permits": recs}, sort_keys=True, ensure_ascii=False) + "\n"
            h.update(line.encode()); f.write(line); npermits += len(recs)
    os.replace(tmp, os.path.join(a.out, "merged-by-pid.jsonl"))
    for n in ("held-dcad.jsonl", "conflicts.jsonl"):
        os.replace(os.path.join(a.out, n + ".tmp"), os.path.join(a.out, n))

    # coverage matrix rows (static + runtime)
    mrows = []
    for code, j in sorted(jur.items()):
        if j.get("custodian_only"):
            mrows.append({"jurisdiction": code, "name": j["name"], "period": "all", "kind": "dcad_secondary", "runtime": "dcad_secondary",
                          "sources": [], "dcad_secondary_allowed": True, "historical_records": False, "reason": j["reason"],
                          "counts": dict(matrix.get(f"{code}|all|custodian_only", {}))})
            continue
        for p in j["periods"]:
            k = runtime_kind(p)
            mrows.append({"jurisdiction": code, "name": j["name"], "period": f"{p['start'] or '..'} .. {p['end'] or 'now'}",
                          "kind": p["kind"], "runtime": k, "sources": p.get("sources", []),
                          "source_states": {s: sources_state[s]["state"] for s in p.get("sources", [])},
                          "dcad_secondary_allowed": k == "dcad_secondary", "historical_records": False if k == "dcad_secondary" else None,
                          "reason": p.get("reason") or p.get("note"), "counts": dict(matrix.get(plabel(code, p), {}))})
        if matrix.get(f"{code}|undated"):
            mrows.append({"jurisdiction": code, "period": "undated DCAD rows", "counts": dict(matrix[f"{code}|undated"])})

    tot = collections.Counter()
    for J, srcs in C.items():
        for s, cs in srcs.items():
            for k, v in cs.items():
                tot[f"{'dcad' if s == 'dcad' else 'primary'}:{k}"] += v
    summary = {"mergeVersion": MERGE_VERSION, "kit": cov["kit"], "builtAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "coverageVersion": cov["version"], "coverageSha256": sha_file(a.coverage), "attributionSha256": sha_file(a.attribution),
               "dcadExtract": a.dcad, "dcadExtractSha256": sha_file(a.dcad), "groupZips": len(group),
               "rules": ["MERGE-PN v1", "MERGE-DEDUPE v2", "DCAD-NUM-LINK v1", "SERIES-RULE v1", "DATE-Q v1", "MYGOV-IMD v1", "MYGOV-PN v1", "CV-PN v1", "ETK-FM v1",
                         "DCO-PN-G01MP v1", "ISSUER-ATTR v1", "snapshot rules as recorded per record (pn_keys[].rule)"],
               "output": {"pids": len(by_pid), "permits": npermits, "mergedSha256": h.hexdigest()},
               "totals": dict(sorted(tot.items())),
               "sources": sources_state,
               "countsByJurisdictionSourceState": {J: {s: dict(cs) for s, cs in srcs.items()} for J, srcs in sorted(C.items())},
               "fieldEvidenceStates": {J: {s: {f: dict(c) for f, c in fs.items()} for s, fs in srcs.items()} for J, srcs in sorted(F.items())},
               "coverageMatrix": mrows}
    with open(os.path.join(a.out, "merge-summary.json"), "w") as f:
        json.dump(summary, f, indent=1, sort_keys=False)
    print(json.dumps({"output": summary["output"], "totals": summary["totals"]}, indent=1))


if __name__ == "__main__":
    main()
