"""Daily Bexar OSSF (GovPilot layer 308) delta, Oracle ruling 2 (2026-12-02). One GET per run, 1 worker; the raw
response is kept with its sha256 as the receipt. Records whose Reference No is in no earlier snapshot are linked and
staged with Oracle's link-delta / stage-delta rules (transform/permits/county-ossf-govpilot/ossf.py) (addrmatch number+street unique or suffix-unique; a real
FADDRESS geocode must agree; no Renew-only; issued statuses only; a date required), deduped by permit_number against
#257, the 2026-12-02 delta and earlier daily rows, and appended to ossf/daily/ossf_daily_staged.jsonl.
usage: ossf_daily.py   (refuses a second pull on the same UTC date)
       ossf_daily.py --check <snapshot.json> <out.jsonl>   (no fetch, no prior snapshots, writes only <out.jsonl>)"""
import collections, datetime, glob, hashlib, json, os, sys, urllib.request
import duckdb, pyarrow.parquet as pq
DATA_DIR = os.environ["BEXAR_DATA_DIR"]
IN_DIR = os.environ["BEXAR_IN_DIR"]
H = os.path.expanduser("~"); N = f"{IN_DIR}/next/ossf"; DD = f"{N}/daily"; os.makedirs(DD, exist_ok=True)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "transform", "permits", "common"))
from addrmatch import situs_index, match
URL = "https://map.govpilot.com/api/v1/datalayer/308/data"
now = datetime.datetime.now(datetime.timezone.utc); day = now.date().isoformat()
CHECK = sys.argv[1:2] == ["--check"]
raw_path = sys.argv[2] if CHECK else f"{DD}/l308_{day}.json"
if not CHECK and os.path.exists(raw_path): sys.exit(f"already pulled {day}")
prior = [] if CHECK else sorted(glob.glob(f"{DD}/l308_*.json")) + [f"{N}/delta-20261202/bexar-ossf-l308_20261202.json"]
body = open(raw_path, "rb").read() if CHECK else urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"}), timeout=120).read()
if not CHECK: open(raw_path, "wb").write(body)
sha = hashlib.sha256(body).hexdigest()
data = json.loads(body)["data"]
if not CHECK: json.dump({"url": URL, "method": "GET", "retrieved_at": now.isoformat(timespec="seconds"), "bytes": len(body), "sha256": sha,
           "records": len(data)}, open(raw_path + ".receipt.json", "w"), indent=1)
old = set()
for p in prior: old |= {r["Reference No"] for r in json.load(open(p))["data"]}
T = f"{DATA_DIR}/converted11/publish/pi-pr7/tables"
pi = pq.read_table(f"{T}/property_improvement", columns=["permit_number", "source_http_request"]).to_pydict()
have = {str(n) for n, s in zip(*pi.values()) if "govpilot" in (s or "")}
have |= set() if CHECK else {json.loads(l)["property_improvement"]["permit_number"] for f in (f"{N}/delta-20261202/bexar-ossf-ossf_delta.jsonl", f"{DD}/ossf_daily_staged.jsonl")
         if os.path.exists(f) for l in open(f) if l.strip()}
covered = set(map(str, pq.read_table(f"{T}/parcel", columns=["parcel_identifier"]).column(0).to_pylist()))
import pyarrow as pa
rows = [l.rstrip("\n").split("\t") for l in open(f"{DATA_DIR}/atlas/county7/situs.tsv")]
props = pa.table({"pid": [r[2] for r in rows], "addr": [r[0] for r in rows], "zip": [r[1] for r in rows],
                  "in202": [r[2] in covered for r in rows], "inp5": [False] * len(rows)})
con = duckdb.connect(); con.register("props", props)
idx = situs_index(con)
PLACEHOLDER = ("14806 VALENCIA CIR", "2011 SANDY BND")
STATUS = {"Completed": "Completed", "Renewal Completed": "Completed", "Updated by Repair": "Completed", "Approved": "Permitted"}
ACTION = {"New Construction": "New", "Repair": "Repair", "Emergency Repair": "Repair", "Emergency Repair and Renew": "Repair",
          "Temporary Holding Tank": "Other", "": None}
d = lambda s: datetime.datetime.strptime(s.split()[0], "%m/%d/%Y").date().isoformat() if s else None
why = collections.Counter(); out = []
for r in data:
    ref = r["Reference No"]
    if ref in old: why["seen_before"] += 1; continue
    if ref in have: why["already_staged_or_published"] += 1; continue
    pid, rule, _ = match(idx, r["Well Address"])
    if rule not in ("num_street_unique", "num_street_suffix_unique"): why[rule] += 1; continue
    fadd = r.get("FADDRESS") or ""; real = bool(fadd) and not any(p in fadd.upper() for p in PLACEHOLDER)
    if real and match(idx, fadd)[0] != pid: why["geocode_disagrees"] += 1; continue
    if r["Application Type"] == "Renew": why["renewal_only"] += 1; continue
    if r["Status"] not in STATUS: why["not_issued:" + r["Status"]] += 1; continue
    if not r["Application Date"] and not r["Decision Date"]: why["no_date"] += 1; continue
    rec = {"source_http_request": {"method": "GET", "url": URL, "retrieved_at": day}, "request_identifier": "bexar-ossf:" + ref,
           "permit_number": ref, "improvement_type": "Plumbing", "improvement_action": ACTION.get(r["Application Type"]),
           "improvement_status": STATUS[r["Status"]], "application_received_date": d(r["Application Date"]),
           "permit_issue_date": d(r["Decision Date"]), "completion_date": None, "contractor_type": None, "permit_required": True}
    out.append({"bcad_prop_id": pid, "rule": "ossf_" + rule + ("+geocode_agree" if real else ""), "first_permit_property": pid not in covered,
                "source": "Bexar County Environmental Services OSSF (GovPilot public map)", "source_role": "issuer",
                "receipt": {"file": os.path.basename(raw_path), "sha256": sha}, "property_improvement": rec})
    have.add(ref)
with open(sys.argv[3] if CHECK else f"{DD}/ossf_daily_staged.jsonl", "w" if CHECK else "a") as f:
    for o in out: f.write(json.dumps(o) + "\n")
res = {"day": day, "records": len(data), "sha256": sha, "new_refs": len(data) - why["seen_before"], "staged": len(out),
       "first_permit_props": len({o["bcad_prop_id"] for o in out if o["first_permit_property"]}), "why": dict(why)}
None if CHECK else open(f"{DD}/log.jsonl", "a").write(json.dumps(res) + "\n"); print(json.dumps(res))
