"""Load the Texas Comptroller Active Franchise Taxpayers extract (Collin scope) into the
local Query DB as the official corporate identity baseline.

Input: run/data/identity/comptroller-collin.jsonl (+ .meta.json), downloaded from
data.texas.gov 9cir-efmm with taxpayer_county_code = 43 (approved scope, 2026-11-26).

Writes, idempotently (ON CONFLICT DO NOTHING on source_system + source_record_key):
  companies                        one per taxpayer, source_system tx_comptroller_franchise
  business_registrations           one per taxpayer, document_number = taxpayer_number
  business_registration_addresses  the taxpayer mailing address (role "mailing")

Rules: no fuzzy matching, no link to appraisal owners, every source field kept in
source_payload. Companies carry the official account-status detail URL.

Usage: python3 -I run/load-tx-comptroller.py <jsonl> <out.sql>
Then: docker compose exec -T postgres psql -U postgres -d elephant -v ON_ERROR_STOP=1 -f - < out.sql
"""
import hashlib
import json
import re
import sys
import uuid

SYSTEM = "tx_comptroller_franchise"
DATASET = "https://data.texas.gov/resource/9cir-efmm.json"
DETAIL = "https://comptroller.texas.gov/taxes/franchise/account-status/search/{}"
NS = uuid.UUID("6f3b2c1e-6a43-4c5e-9f3e-0b7f6c1d2a10")
PARSER = "collin/run/load-tx-comptroller.py"
SCHEMA = "tx-comptroller-9cir-efmm"


def norm(s):
    s = re.sub(r"[^A-Z0-9 ]+", " ", (s or "").upper())
    return re.sub(r"\s+", " ", s).strip() or None


def day(v):
    return v[:10] if v else None


def lit(v):
    if v is None:
        return "\\N"
    return str(v).replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n").replace("\r", "\\r")


def main():
    src, out = sys.argv[1], sys.argv[2]
    meta = json.load(open(src + ".meta.json"))
    artifact = f"{DATASET}?$where={meta['where']} sha256:{meta['sha256']}"
    co, br, ad = [], [], []
    seen = set()
    for line_no, line in enumerate(open(src), 1):
        r = json.loads(line)
        tpn = r["taxpayer_number"].strip()
        if tpn in seen:
            continue
        seen.add(tpn)
        h = hashlib.sha256(line.encode()).hexdigest()
        payload = json.dumps(r, sort_keys=True)
        ck, bk, ak = f"tx-comptroller:{tpn}:company", f"tx-comptroller:{tpn}:business_registration", f"tx-comptroller:{tpn}:address:mailing"
        cid, bid, aid = (str(uuid.uuid5(NS, k)) for k in (ck, bk, ak))
        req = json.dumps({"method": "GET", "url": DETAIL.format(tpn)})
        co.append([cid, ck, r.get("taxpayer_name"), norm(r.get("taxpayer_name")), req, payload, SYSTEM, ck, h, artifact])
        rtb = r.get("right_to_transact_business_code")
        br.append([bid, cid, bk, DATASET, "comptroller-collin.jsonl", line_no, SCHEMA, PARSER, tpn,
                   r.get("taxpayer_name"), rtb, {"A": "Active"}.get(rtb, None),
                   r.get("taxpayer_organizational_type"), None, day(r.get("sos_charter_date")),
                   "TX" if r.get("secretary_of_state_sos_or_coa_file_number") else None,
                   "{mailing}", "{}", payload, SYSTEM, bk, h, artifact])
        parts = [r.get("taxpayer_address"), r.get("taxpayer_city"), r.get("taxpayer_state"), r.get("taxpayer_zip")]
        single = ", ".join(p for p in parts if p)
        ad.append([aid, bid, ak, tpn, "mailing", r.get("taxpayer_address"), None, r.get("taxpayer_city"),
                   r.get("taxpayer_state"), r.get("taxpayer_zip"), "US", single or None, norm(single),
                   "{}", payload, SYSTEM, ak, h, artifact])

    with open(out, "w") as f:
        f.write("BEGIN;\n")
        specs = [
            ("companies", "company_id, request_identifier, name, normalized_name, source_http_request, source_payload, source_system, source_record_key, source_record_hash, source_artifact_uri", co,
             "uuid,text,text,text,jsonb,jsonb,text,text,text,text"),
            ("business_registrations", "business_registration_id, company_id, request_identifier, source_data_uri, source_file_name, source_line_number, schema_version, parser_source, document_number, entity_name, status_code, status, filing_type_code, filing_type, filed_date, state_country, matched_address_roles, matched_zip_prefixes, source_payload, source_system, source_record_key, source_record_hash, source_artifact_uri", br,
             "uuid,uuid,text,text,text,int,text,text,text,text,text,text,text,text,date,text,text[],text[],jsonb,text,text,text,text"),
            ("business_registration_addresses", "business_registration_address_id, business_registration_id, request_identifier, document_number, address_role, line_1, line_2, city, state, zip, country, single_line, normalized, matched_zip_prefixes, source_payload, source_system, source_record_key, source_record_hash, source_artifact_uri", ad,
             "uuid,uuid,text,text,text,text,text,text,text,text,text,text,text,text[],jsonb,text,text,text,text"),
        ]
        for table, cols, rows, types in specs:
            names = [c.strip() for c in cols.split(",")]
            tt = "stg_" + table
            f.write(f"CREATE TEMP TABLE {tt} ({', '.join(f'{n} {t}' for n, t in zip(names, types.split(',')))}) ON COMMIT DROP;\n")
            f.write(f"COPY {tt} ({cols}) FROM STDIN;\n")
            for row in rows:
                f.write("\t".join(lit(v) for v in row) + "\n")
            f.write("\\.\n")
            f.write(f"INSERT INTO {table} ({cols}) SELECT {cols} FROM {tt} ON CONFLICT DO NOTHING;\n")
        f.write("COMMIT;\n")
    print(json.dumps({"source_rows": line_no, "taxpayers": len(seen), "companies": len(co), "registrations": len(br), "addresses": len(ad)}))


if __name__ == "__main__":
    main()
