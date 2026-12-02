"""Balcones Heights, Oracle ruling 3 (2026-12-02):
- final_inspection_date only from inspection-log lines for Building Final / Final Inspection / C of O / Certificate of
  Occupancy / Re-Certificate of Occupancy (printed inspection date; latest qualifying line per permit);
- Permit Fee Report date = Issued date -> permit_issue_date;
- new permits (not in the base BH rows or the staged BH gap set) linked with the BH packet linker (unique address in
  the city ZIPs, one pid across the permit's lines); provenance keeps the PDF URL (#embedded=...) and page.
usage: bh_rulings_stage.py <bh-all.jsonl> <bh-rows.jsonl> <out dir>"""
import collections, json, os, re, sys, urllib.parse
import pyarrow.parquet as pq
DATA_DIR = os.environ["BEXAR_DATA_DIR"]
IN_DIR = os.environ["BEXAR_IN_DIR"]
H = os.path.expanduser("~")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from linker import Index
ALL, ROWS, OUT = sys.argv[1:4]
T = f"{DATA_DIR}/converted11/publish/pi-pr7/tables"
QUAL = re.compile(r"building final|final inspection|\bc of o\b|certificate of occupancy", re.I)  # covers Re-Certificate
NON_BUILDING = re.compile(r"contractor|registration|special event|vendor|garage sale|alarm|rental|sign|banner|food|liquor", re.I)

lines = list({json.dumps(json.loads(l), sort_keys=True): json.loads(l) for l in open(ALL)}.values())
missing_rows = {json.dumps(json.loads(l), sort_keys=True) for l in open(ROWS)}
enc = lambda u: urllib.parse.quote(u, safe=":/#=%")

# base BH permits (#257 tables) and staged BH gap permits
pi = pq.read_table(f"{T}/property_improvement", columns=["permit_number", "request_identifier", "source_http_request",
                   "permit_issue_date", "final_inspection_date", "application_received_date", "completion_date", "permit_close_date"]).to_pylist()
base = {str(r["permit_number"] or r["request_identifier"]).strip(): r for r in pi if "bhtx.gov" in (r["source_http_request"] or "")}
gap = {json.loads(l)["permit_number"]: json.loads(l) for l in open(f"{IN_DIR}/next/gaps2/bh/staged/bh_gap_new.jsonl")}

final, issue, by_pno = {}, collections.defaultdict(set), collections.defaultdict(list)
for x in lines:
    p = x["permit_number"]; by_pno[p].append(x)
    if x["kind"] == "inspection_report" and QUAL.search(x["work_description"] or "") and x.get("inspection_date"):
        if p not in final or x["inspection_date"] > final[p]["inspection_date"]: final[p] = x
    if x["kind"] == "permit_fee_report" and x.get("issue_date"):
        issue[p].add((x["issue_date"], x["source_pdf_url"], x["page"]))

ix = Index(["78201", "78228", "78213"])
stats = collections.Counter(); new, updates = [], []
for p, xs in sorted(by_pno.items(), key=lambda kv: int(re.sub(r"\D", "", kv[0]) or 0)):
    fin = final.get(p); iss = sorted(issue.get(p, ()))
    iss_date = iss[0][0] if iss else None
    if len({d for d, _, _ in iss}) > 1: stats["fee_multiple_dates"] += 1
    if p in base or p in gap:
        b = base.get(p) or gap[p]; where = "base_257" if p in base else "staged_gap"
        upd = {"permit_number": p, "target": where}
        if fin: upd["final_inspection_date"] = fin["inspection_date"]; upd["final_evidence"] = {"url": enc(fin["source_pdf_url"]), "page": fin["page"], "row_text": fin["raw"]}
        if iss_date:
            if b.get("permit_issue_date") and str(b["permit_issue_date"])[:10] != iss_date: stats["issue_conflict_kept_existing"] += 1
            elif not b.get("permit_issue_date"): upd["permit_issue_date"] = iss_date; upd["issue_evidence"] = {"url": enc(iss[0][1]), "page": iss[0][2]}
        if len(upd) > 2:
            dated = any(b.get(c) for c in ("permit_issue_date", "application_received_date", "completion_date", "final_inspection_date", "permit_close_date"))
            upd["was_undated"] = not dated; updates.append(upd); stats[f"update_{where}"] += 1
        continue
    if re.match(r"PR", p): stats["new_plan_review_case_PR"] += 1; continue  # plan-review case numbers, not permits
    types = {x["work_description"] for x in xs if x["kind"] == "permit_fee_report"}
    if types and all(NON_BUILDING.search(t or "") for t in types): stats["new_non_building"] += 1; continue
    cands = [(x, *ix.link(x["address"])) for x in xs if x["kind"] == "inspection_report" and x.get("address")]
    pids = {c[1] for c in cands if c[1]}
    if len(pids) != 1: stats["new_" + ("conflict" if len(pids) > 1 else (cands[0][2] if cands else "no_address"))] += 1; continue
    pid = next(iter(pids)); good = [c for c in cands if c[1] == pid]; first = good[0][0]
    rec = {"source_http_request": {"method": "GET", "url": enc(first["source_pdf_url"].split("#")[0])},
           "request_identifier": f"BH-{p}", "permit_number": p, "permit_issue_date": iss_date,
           "final_inspection_date": fin["inspection_date"] if fin else None,
           "application_received_date": None, "completion_date": None, "permit_close_date": None}
    new.append({"source": "balcones_heights_council_packets", "bcad_property_id": pid, "address_as_printed": first["address"],
                "address_key": good[0][3], "situs_address": ix.addr.get(pid), "link_method": "unique_exact_normalized_address_in_city_zips",
                "first_permit_property": pid not in ix.permitted, "in_missing_months": any(json.dumps(c[0], sort_keys=True) in missing_rows for c in good),
                "property_improvement": rec,
                "evidence": [{"url": enc(c[0]["source_pdf_url"]), "page": c[0]["page"], "date": c[0]["inspection_date"],
                              "work": c[0]["work_description"], "row_text": c[0]["raw"]} for c in good]})
    stats["new_linked"] += 1
os.makedirs(OUT, exist_ok=True)
for name, rows in (("bh_new.jsonl", new), ("bh_updates.jsonl", updates)):
    with open(f"{OUT}/{name}", "w") as f:
        for r in rows: f.write(json.dumps(r) + "\n")
fp = {r["bcad_property_id"] for r in new if r["first_permit_property"]}
print(json.dumps({"stats": dict(stats), "qualifying_final_lines": sum(1 for x in lines if x["kind"] == "inspection_report" and QUAL.search(x["work_description"] or "")),
                  "permits_with_final": len(final), "permits_with_fee_issue": len(issue), "new_permits": len(new),
                  "new_properties": len({r["bcad_property_id"] for r in new}), "new_first_permit_props": len(fp),
                  "new_with_final": sum(1 for r in new if r["property_improvement"]["final_inspection_date"]),
                  "updates_final": sum(1 for u in updates if "final_inspection_date" in u),
                  "updates_issue": sum(1 for u in updates if "permit_issue_date" in u),
                  "updates_undated_before": sum(1 for u in updates if u["was_undated"])}, indent=1))
