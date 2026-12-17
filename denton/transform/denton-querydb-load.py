#!/usr/bin/env python3
"""Internal Query DB load + reconciliation for Denton County (query-db-loading-matching stage).

Internal working store only (docker compose project oracle-tx-denton, 127.0.0.1:5433). Never a publication source.
Single writer: every load runs inside one transaction holding pg_advisory_xact_lock(hashtext('oracle:tx-denton')).
Idempotent: staging tables + INSERT .. ON CONFLICT; watermarks keyed by (county, job, track, path, artifact sha256);
tombstones remove/downgrade rows for excluded or no-longer-present folios.

Tracks: appraisal (county run results.jsonl), permits (permits-internal.jsonl), official identity snapshots
(Comptroller franchise taxpayers, TDLR licenses). Contractor names are resolved to official identity ONLY by license
number; City of Denton permits print none, so every contact stays unresolved, with name-equality candidates recorded
for diagnostics (candidates are never links).

Usage: denton-querydb-load.py <job-dir> <county-run> <permit-run> <identity-dir>
"""
import csv
import hashlib
import io
import json
import os
import re
import subprocess
import sys

CONTAINER = "oracle-tx-denton-postgres-1"
COUNTY = "denton"
JUR = "tx-denton"
JOB = os.environ.get("ORACLE_JOB_ID", "full-2026-11")
RESOLVER_VERSION = "denton-contact-resolver-v0.1.0"

SCHEMA = """
CREATE SCHEMA IF NOT EXISTS oracle;
CREATE TABLE IF NOT EXISTS oracle.parcels (
  jurisdiction_key text NOT NULL, request_identifier text NOT NULL, status text NOT NULL,
  state_code text, property_usage_type text, property_type text, situs text, geo_id text,
  sales_count int, priced_sales_count int, has_tax boolean, warnings jsonb,
  transform_version text, source_sha256 text, artifact_sha256 text, loaded_at timestamptz DEFAULT now(),
  PRIMARY KEY (jurisdiction_key, request_identifier));
CREATE TABLE IF NOT EXISTS oracle.tombstones (
  jurisdiction_key text NOT NULL, request_identifier text NOT NULL, track text NOT NULL, reason text NOT NULL,
  evidence jsonb, recorded_at timestamptz DEFAULT now(), PRIMARY KEY (jurisdiction_key, request_identifier, track));
CREATE TABLE IF NOT EXISTS oracle.permits (
  source_key text NOT NULL, permit_no text NOT NULL, site_apn text, property_request_identifier text,
  match_method text, match_version text, category text, subtype text, status text, issued_date date,
  job_value numeric, fees_charged numeric, source_url text, source_file_sha256 text, source_payload jsonb,
  PRIMARY KEY (source_key, permit_no));
CREATE TABLE IF NOT EXISTS oracle.permit_contacts (
  source_key text NOT NULL, permit_no text NOT NULL, role text NOT NULL, name_raw text NOT NULL,
  license_number_raw text, company_id text, resolution text NOT NULL, candidate_count int, candidates jsonb,
  resolver_version text, PRIMARY KEY (source_key, permit_no, role));
CREATE TABLE IF NOT EXISTS oracle.official_companies (
  source text NOT NULL, official_id text NOT NULL, name text, name_key text, city text, zip text, org_type text,
  sos_file_number text, sos_status text, right_to_transact text, snapshot_sha256 text, snapshot_at text,
  detail_url text, PRIMARY KEY (source, official_id));
CREATE TABLE IF NOT EXISTS oracle.licenses (
  source text NOT NULL, license_number text NOT NULL, license_type text NOT NULL, business_name text, name_key text,
  owner_name text, business_county text, expiration text, snapshot_sha256 text, snapshot_at text,
  PRIMARY KEY (source, license_type, license_number));
CREATE TABLE IF NOT EXISTS oracle.watermarks (
  county text NOT NULL, job_id text NOT NULL, track text NOT NULL, path text NOT NULL, artifact_sha256 text NOT NULL,
  merged_count bigint, merged_at timestamptz DEFAULT now(), PRIMARY KEY (county, job_id, track, path));
CREATE TABLE IF NOT EXISTS oracle.roof_age_lineage (
  jurisdiction_key text NOT NULL, request_identifier text NOT NULL, evidence_permit_no text, evidence_kind text,
  roof_date date, accepted_statuses text, source_profile text, confidence text, coverage_caveat text, as_of date,
  PRIMARY KEY (jurisdiction_key, request_identifier));
CREATE INDEX IF NOT EXISTS permits_property_idx ON oracle.permits (property_request_identifier);
CREATE INDEX IF NOT EXISTS permit_contacts_company_idx ON oracle.permit_contacts (company_id);
CREATE INDEX IF NOT EXISTS official_companies_name_idx ON oracle.official_companies (name_key);
CREATE INDEX IF NOT EXISTS licenses_name_idx ON oracle.licenses (name_key);
"""


def psql(sql, stdin=None):
    p = subprocess.run(["docker", "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "elephant", "-v", "ON_ERROR_STOP=1", "-q", "-At", "-c", sql]
                       if stdin is None else
                       ["docker", "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "elephant", "-v", "ON_ERROR_STOP=1", "-q", "-At"],
                       input=stdin, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit(f"psql failed: {p.stderr[-2000:]}")
    return p.stdout


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def name_key(n):
    n = re.sub(r"[^A-Z0-9 ]", " ", (n or "").upper())
    n = re.sub(r"\b(LLC|INC|CORP|CO|LP|LTD|LLP|PLLC|THE|DBA|COMPANY|CORPORATION|INCORPORATED)\b", " ", n)
    return re.sub(r"\s+", " ", n).strip()


def tsv(rows):
    out = io.StringIO()
    w = csv.writer(out, delimiter="\t", quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    for r in rows:
        w.writerow(["\\N" if v is None else v for v in r])
    return out.getvalue()


def copy_block(table, cols, rows):
    return f"\\copy {table} ({','.join(cols)}) FROM STDIN WITH (FORMAT csv, DELIMITER E'\\t', NULL '\\N')\n" + tsv(rows) + "\\.\n"


def main():
    job_dir, county_run, permit_run, identity_dir = sys.argv[1:5]
    psql(SCHEMA)
    results = os.path.join(county_run, "results.jsonl")
    permits_path = os.path.join(permit_run, "permits-internal.jsonl")
    comp = os.path.join(identity_dir, "comptroller-active-franchise-denton-061.csv")
    tdlr = os.path.join(identity_dir, "tdlr-licenses-denton.csv")
    snap_at = open(os.path.join(identity_dir, "snapshot_at.txt")).read().strip()
    marks = {"appraisal": (results, sha(results)), "permits": (permits_path, sha(permits_path)),
             "identity_comptroller": (comp, sha(comp)), "identity_tdlr": (tdlr, sha(tdlr))}
    existing = dict((l.split("|")[0], l.split("|")[1]) for l in psql(
        f"SELECT track||'|'||artifact_sha256 FROM oracle.watermarks WHERE county='{COUNTY}' AND job_id='{JOB}'").split("\n") if "|" in l)

    script = ["BEGIN;", f"SELECT pg_advisory_xact_lock(hashtext('oracle:{JUR}'));"]
    loaded = []

    # Official identity first (precedes permit contact resolution).
    comp_rows, comp_keys = [], {}
    for r in csv.DictReader(open(comp, encoding="utf-8")):
        tid = r["taxpayer_number"].strip()
        k = name_key(r["taxpayer_name"])
        comp_keys.setdefault(k, []).append(tid)
        comp_rows.append(["tx_comptroller_franchise", tid, r["taxpayer_name"].strip(), k, r["taxpayer_city"], r["taxpayer_zip"],
                          r["taxpayer_organizational_type"], r["secretary_of_state_sos_or_coa_file_number"] or None,
                          r["sos_status_code"] or None, r["right_to_transact_business_code"] or None, marks["identity_comptroller"][1], snap_at,
                          f"https://comptroller.texas.gov/data-search/franchise-tax/{tid}"])
    lic_rows, lic_keys = [], {}
    for r in csv.DictReader(open(tdlr, encoding="utf-8")):
        k = name_key(r["business_name"])
        if k:
            lic_keys.setdefault(k, []).append(r["license_number"])
        lic_rows.append(["tx_tdlr", r["license_number"], r["license_type"], r["business_name"] or None, k or None, r["owner_name"] or None,
                         r["business_county"] or None, r["license_expiration_date_mmddccyy"] or None, marks["identity_tdlr"][1], snap_at])
    if existing.get("identity_comptroller") != marks["identity_comptroller"][1]:
        script += ["CREATE TEMP TABLE s_comp (LIKE oracle.official_companies);",
                   copy_block("s_comp", ["source", "official_id", "name", "name_key", "city", "zip", "org_type", "sos_file_number", "sos_status", "right_to_transact", "snapshot_sha256", "snapshot_at", "detail_url"], comp_rows),
                   "INSERT INTO oracle.official_companies SELECT DISTINCT ON (source, official_id) * FROM s_comp ON CONFLICT (source, official_id) DO UPDATE SET name=EXCLUDED.name, name_key=EXCLUDED.name_key, city=EXCLUDED.city, zip=EXCLUDED.zip, org_type=EXCLUDED.org_type, sos_file_number=EXCLUDED.sos_file_number, sos_status=EXCLUDED.sos_status, right_to_transact=EXCLUDED.right_to_transact, snapshot_sha256=EXCLUDED.snapshot_sha256, snapshot_at=EXCLUDED.snapshot_at, detail_url=EXCLUDED.detail_url;",
                   "DELETE FROM oracle.official_companies o WHERE o.source='tx_comptroller_franchise' AND NOT EXISTS (SELECT 1 FROM s_comp s WHERE s.official_id=o.official_id);"]
        loaded.append("identity_comptroller")
    if existing.get("identity_tdlr") != marks["identity_tdlr"][1]:
        script += ["CREATE TEMP TABLE s_lic (LIKE oracle.licenses);",
                   copy_block("s_lic", ["source", "license_number", "license_type", "business_name", "name_key", "owner_name", "business_county", "expiration", "snapshot_sha256", "snapshot_at"], lic_rows),
                   "INSERT INTO oracle.licenses SELECT DISTINCT ON (source, license_type, license_number) * FROM s_lic ON CONFLICT (source, license_type, license_number) DO UPDATE SET business_name=EXCLUDED.business_name, name_key=EXCLUDED.name_key, owner_name=EXCLUDED.owner_name, business_county=EXCLUDED.business_county, expiration=EXCLUDED.expiration, snapshot_sha256=EXCLUDED.snapshot_sha256, snapshot_at=EXCLUDED.snapshot_at;",
                   "DELETE FROM oracle.licenses o WHERE o.source='tx_tdlr' AND NOT EXISTS (SELECT 1 FROM s_lic s WHERE s.license_type=o.license_type AND s.license_number=o.license_number);"]
        loaded.append("identity_tdlr")

    # Appraisal parcels + tombstones.
    if existing.get("appraisal") != marks["appraisal"][1]:
        prow, trow = [], []
        for l in open(results):
            r = json.loads(l)
            if r["status"] == "transformed":
                prow.append([JUR, r["pID"], "live", r.get("state_code"), r.get("usage"), r.get("property_type"), r.get("situs"), r.get("geoID"),
                             r.get("sales"), r.get("priced_sales"), r.get("has_tax"), json.dumps(r.get("warnings") or []),
                             r["transformVersion"], r["sourceSha256"], r.get("zipSha256")])
            else:
                trow.append([JUR, r["pID"], "appraisal", r["status"], json.dumps({k: r.get(k) for k in ("warnings", "error", "sourceSha256", "transformVersion")})])
        script += ["CREATE TEMP TABLE s_par (LIKE oracle.parcels INCLUDING DEFAULTS);",
                   copy_block("s_par", ["jurisdiction_key", "request_identifier", "status", "state_code", "property_usage_type", "property_type", "situs", "geo_id", "sales_count", "priced_sales_count", "has_tax", "warnings", "transform_version", "source_sha256", "artifact_sha256"], prow),
                   "INSERT INTO oracle.parcels SELECT * FROM s_par ON CONFLICT (jurisdiction_key, request_identifier) DO UPDATE SET status=EXCLUDED.status, state_code=EXCLUDED.state_code, property_usage_type=EXCLUDED.property_usage_type, property_type=EXCLUDED.property_type, situs=EXCLUDED.situs, geo_id=EXCLUDED.geo_id, sales_count=EXCLUDED.sales_count, priced_sales_count=EXCLUDED.priced_sales_count, has_tax=EXCLUDED.has_tax, warnings=EXCLUDED.warnings, transform_version=EXCLUDED.transform_version, source_sha256=EXCLUDED.source_sha256, artifact_sha256=EXCLUDED.artifact_sha256, loaded_at=now();",
                   "CREATE TEMP TABLE s_tomb (LIKE oracle.tombstones INCLUDING DEFAULTS);",
                   copy_block("s_tomb", ["jurisdiction_key", "request_identifier", "track", "reason", "evidence"], trow),
                   "INSERT INTO oracle.tombstones SELECT * FROM s_tomb ON CONFLICT (jurisdiction_key, request_identifier, track) DO UPDATE SET reason=EXCLUDED.reason, evidence=EXCLUDED.evidence, recorded_at=now();",
                   # consume tombstones: a tombstoned folio cannot stay live; folios absent from this run are retired
                   f"UPDATE oracle.parcels p SET status='tombstoned' FROM oracle.tombstones t WHERE t.jurisdiction_key=p.jurisdiction_key AND t.request_identifier=p.request_identifier AND t.track='appraisal' AND p.jurisdiction_key='{JUR}' AND NOT EXISTS (SELECT 1 FROM s_par s WHERE s.request_identifier=p.request_identifier);",
                   f"DELETE FROM oracle.tombstones t WHERE t.track='appraisal' AND t.jurisdiction_key='{JUR}' AND EXISTS (SELECT 1 FROM s_par s WHERE s.request_identifier=t.request_identifier);",
                   f"UPDATE oracle.parcels p SET status='retired' WHERE p.jurisdiction_key='{JUR}' AND p.status='live' AND NOT EXISTS (SELECT 1 FROM s_par s WHERE s.request_identifier=p.request_identifier);"]
        loaded.append("appraisal")

    # Permits + contacts (always after identity; resolution by license number only).
    if existing.get("permits") != marks["permits"][1] or loaded:
        pr, cr = [], []
        for l in open(permits_path):
            r = json.loads(l)
            row = r["row"]
            def num(v):
                try: return float(str(v).replace(",", ""))
                except ValueError: return None
            pr.append(["denton_city_ckan", r["permit_no"], r["site_apn"] or None, r["linked_pid"], r["match_method"], "exact-site-apn-v1" if r["linked_pid"] else None,
                       row["PERMIT_CATEGORY"], row["PERMIT_SUBTYPE"] or None, row["STATUS"], row["ISSUED_DATE"][:10] or None,
                       num(row["JOB_VALUE"]), num(row["FEES_CHARGED"]), r["source_url"], r["source_file_sha256"], json.dumps(row)])
            if r["contractor_name_raw"]:
                k = name_key(r["contractor_name_raw"])
                cands = [{"source": "tx_comptroller_franchise", "id": x} for x in comp_keys.get(k, [])][:5] + \
                        [{"source": "tx_tdlr", "license": x} for x in lic_keys.get(k, [])][:5]
                cr.append(["denton_city_ckan", r["permit_no"], "contractor", r["contractor_name_raw"], None, None,
                           "unresolved_no_license_number", len(cands), json.dumps(cands), RESOLVER_VERSION])
        script += ["CREATE TEMP TABLE s_perm (LIKE oracle.permits);",
                   copy_block("s_perm", ["source_key", "permit_no", "site_apn", "property_request_identifier", "match_method", "match_version", "category", "subtype", "status", "issued_date", "job_value", "fees_charged", "source_url", "source_file_sha256", "source_payload"], pr),
                   "INSERT INTO oracle.permits SELECT * FROM s_perm ON CONFLICT (source_key, permit_no) DO UPDATE SET site_apn=EXCLUDED.site_apn, property_request_identifier=EXCLUDED.property_request_identifier, match_method=EXCLUDED.match_method, match_version=EXCLUDED.match_version, category=EXCLUDED.category, subtype=EXCLUDED.subtype, status=EXCLUDED.status, issued_date=EXCLUDED.issued_date, job_value=EXCLUDED.job_value, fees_charged=EXCLUDED.fees_charged, source_url=EXCLUDED.source_url, source_file_sha256=EXCLUDED.source_file_sha256, source_payload=EXCLUDED.source_payload;",
                   # permits must not link to tombstoned/retired parcels
                   f"UPDATE oracle.permits p SET property_request_identifier=NULL, match_method='unlinked_parcel_not_live' FROM oracle.parcels x WHERE x.jurisdiction_key='{JUR}' AND x.request_identifier=p.property_request_identifier AND x.status<>'live';",
                   "CREATE TEMP TABLE s_pc (LIKE oracle.permit_contacts);",
                   copy_block("s_pc", ["source_key", "permit_no", "role", "name_raw", "license_number_raw", "company_id", "resolution", "candidate_count", "candidates", "resolver_version"], cr),
                   "INSERT INTO oracle.permit_contacts SELECT * FROM s_pc ON CONFLICT (source_key, permit_no, role) DO UPDATE SET name_raw=EXCLUDED.name_raw, license_number_raw=EXCLUDED.license_number_raw, company_id=EXCLUDED.company_id, resolution=EXCLUDED.resolution, candidate_count=EXCLUDED.candidate_count, candidates=EXCLUDED.candidates, resolver_version=EXCLUDED.resolver_version;",
                   # roof-age lineage: latest completed roof permit per live parcel (City of Denton source only)
                   f"DELETE FROM oracle.roof_age_lineage WHERE jurisdiction_key='{JUR}';",
                   f"INSERT INTO oracle.roof_age_lineage SELECT DISTINCT ON (p.property_request_identifier) '{JUR}', p.property_request_identifier, p.permit_no, p.category||'/'||coalesce(p.subtype,''), p.issued_date, 'FINALED,CLOSED', 'denton_city_ckan yearly permits 2020-2026', 'medium: completed roof permit; issue date used as roof date', 'only City of Denton permits 2020-2026; absence of a permit is not evidence of an older roof', current_date FROM oracle.permits p JOIN oracle.parcels x ON x.jurisdiction_key='{JUR}' AND x.request_identifier=p.property_request_identifier AND x.status='live' WHERE (p.category ILIKE '%ROOF%' OR p.subtype ILIKE 'ROOF') AND p.status IN ('FINALED','CLOSED') ORDER BY p.property_request_identifier, p.issued_date DESC;"]
        loaded.append("permits")
    for track in loaded:
        path, digest = marks[track]
        script.append(f"INSERT INTO oracle.watermarks (county, job_id, track, path, artifact_sha256, merged_count) VALUES ('{COUNTY}','{JOB}','{track}','{os.path.relpath(path, job_dir)}','{digest}', NULL) ON CONFLICT (county, job_id, track, path) DO UPDATE SET artifact_sha256=EXCLUDED.artifact_sha256, merged_at=now();")
    script += ["COMMIT;", "ANALYZE oracle.parcels; ANALYZE oracle.permits; ANALYZE oracle.permit_contacts; ANALYZE oracle.official_companies; ANALYZE oracle.licenses;"]
    psql(None, stdin="\n".join(script) + "\n")
    print(json.dumps({"loaded_tracks": loaded}))


if __name__ == "__main__":
    main()
