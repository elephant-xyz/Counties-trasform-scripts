"""Council-packet permit lists (Balcones Heights, China Grove): the address linker and the stagers.
usage: council_packets.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- linker (library): was linker.py
def _lib_linker():
    """Address -> BCAD property linker over the Atlas County group (#215) situs addresses.
Link only when the normalized (house number, street core) key maps to exactly one property
within the city's ZIP set."""
    import re, duckdb, os

    BASE = os.path.join(os.path.dirname(__file__), "..", "baseline", "base.duckdb")
    SUFFIX = {"RD", "ROAD", "DR", "DRIVE", "ST", "STREET", "AVE", "AV", "AVENUE", "BLVD", "BOULEVARD", "LN", "LANE",
              "CT", "COURT", "PL", "PLACE", "PKWY", "PARKWAY", "CIR", "CIRCLE", "TRL", "TRAIL", "WAY", "HWY", "LOOP",
              "TER", "TERRACE", "PASS", "RUN", "XING", "SQ", "PATH", "BND", "BEND", "CV", "COVE", "PT", "GRV", "HL"}
    DIRS = {"N", "S", "E", "W", "NE", "NW", "SE", "SW", "NORTH", "SOUTH", "EAST", "WEST"}


    def norm(addr):
        if not addr:
            return None
        a = addr.upper()
        a = re.sub(r"\bIH ?10W\b", "IH 10 W", a.replace("IH-10", "IH 10")).replace("I-10", "IH 10").replace("IH10", "IH 10")
        a = re.split(r",|\s-|-\s|\(|\bSTE\b|\bSUITE\b|\bUNIT|\bAPT|\bBLDG|#", a)[0]
        a = re.sub(r"[^A-Z0-9 ]", " ", a)
        toks = a.split()
        if len(toks) < 2 or not re.fullmatch(r"\d{1,6}[A-Z]?", toks[0]):
            return None
        num, rest = toks[0], toks[1:]
        if rest[:2] == ["IH", "10"]:
            return num + " IH 10"
        if rest and rest[0] in DIRS and len(rest) > 1:
            rest = rest[1:]
        for i, t in enumerate(rest):  # keep the street name up to its suffix
            if t in SUFFIX and i > 0:
                rest = rest[:i]
                break
        while rest and rest[-1] in DIRS and len(rest) > 1:
            rest = rest[:-1]
        return num + " " + " ".join(rest)


    class Index:
        def __init__(self, zips):
            con = duckdb.connect(BASE, read_only=True)
            q = "select pid, addr from situs where not from_cad and zip in (%s)" % ",".join("'%s'" % z for z in zips)
            self.idx = {}
            for pid, addr in con.execute(q).fetchall():
                k = norm(addr)
                if k:
                    self.idx.setdefault(k, set()).add(pid)
            self.permitted = {r[0] for r in con.execute("select pid from permitted").fetchall()}
            self.addr = {}
            for pid, addr in con.execute(q).fetchall():
                self.addr.setdefault(pid, addr)

        def link(self, addr):
            k = norm(addr)
            if not k:
                return None, "unparsed", k
            s = self.idx.get(k, set())
            if len(s) == 1:
                return next(iter(s)), "unique_address", k
            return None, ("ambiguous" if s else "no_match"), k
    return _ns(locals())


linker = _lib_linker()


# ---- bh-stage: was bh_stage.py
def cmd_bh_stage():
    """Merge Balcones Heights monthly permit reports (issued permits with address) and building
inspection logs (permit # with address) by permit number, keep building-related permit types,
link each permit to exactly one BCAD property and write staged/balcones_heights_permits.jsonl."""
    import json, sys, os, re, collections
    Index = linker.Index

    ROOT, OUT = sys.argv[1], sys.argv[2]
    ix = Index(["78201", "78228", "78213"])
    NON_BUILDING = re.compile(r"contractor|registration|special event|vendor|exhibitor|garage sale|yard sale|alarm permit|"
                              r"massage|animal|rprip|rental|peddler|rogiers|pavilion|zoning verification|board of|"
                              r"right of way|sign-banner|banner|food|liquor|solicit", re.I)

    monthly = [json.loads(l) for l in open(f"{ROOT}/parsed_monthly.jsonl")]
    insp = [json.loads(l) for l in open(f"{ROOT}/parsed_inspections.jsonl")]
    fees = [json.loads(l) for l in open(f"{ROOT}/parsed_fees.jsonl")]
    fee_by = collections.defaultdict(list)
    for f in fees:
        fee_by[f["permit_no"]].append(f)
    m_by = collections.defaultdict(list)
    for m in monthly:
        m_by[m["permit_no"]].append(m)
    i_by = collections.defaultdict(list)
    for r in insp:
        i_by[r["permit_no"]].append(r)


    def ptype(pno):
        for m in m_by.get(pno, []):
            if m["permit_type"]:
                return m["permit_type"]
        for f in fee_by.get(pno, []):
            if f.get("permit_type"):
                return f["permit_type"]
        return None


    out, stats = [], collections.Counter()
    for pno in sorted(set(m_by) | set(i_by), key=int):
        t = ptype(pno)
        if t and NON_BUILDING.search(t):
            stats["non_building_type"] += 1
            continue
        cands = []  # (source_kind, row, pid, how, key)
        for m in m_by.get(pno, []):
            pid, how, key = ix.link(m["address_text"])
            cands.append(("monthly_permit_report", m, pid, how, key))
        for r in i_by.get(pno, []):
            pid, how, key = ix.link(r["address_text"])
            cands.append(("inspection_log", r, pid, how, key))
        pids = {c[2] for c in cands if c[2]}
        if len(pids) != 1:
            stats["conflict" if len(pids) > 1 else (cands[0][3] if cands else "no_rows")] += 1
            continue
        pid = next(iter(pids))
        good = [c for c in cands if c[2] == pid]
        kind, first = good[0][0], good[0][1]
        mrow = next((c[1] for c in good if c[0] == "monthly_permit_report"), None) or (m_by.get(pno) or [None])[0]
        frow = next((f for f in fee_by.get(pno, []) if f.get("permit_date")), None)
        issue = (mrow or {}).get("permit_date") or (frow or {}).get("permit_date")
        out.append(dict(
            source="balcones_heights_council_packets",
            request_identifier=f"BH-{pno}",
            source_http_request={"method": "GET", "url": first["packet_url"]},
            source_document={"url": first["packet_url"], "embedded_file": first["embedded"], "page": first["page"],
                             "raw_file": first["packet_file"], "table": kind},
            permit_number=pno,
            permit_type=t,
            permit_issue_date=issue,
            valuation=(mrow or {}).get("valuation") or (frow or {}).get("valuation"),
            applicant_or_project_name=(mrow or {}).get("name"),
            address_as_printed=first["address_text"],
            address_key=good[0][4],
            bcad_property_id=pid,
            link_method="unique_exact_normalized_address_in_city_zips",
            situs_address=ix.addr.get(pid),
            first_permit_property=pid not in ix.permitted,
            evidence=[dict(table=c[0], packet_url=c[1]["packet_url"], embedded_file=c[1]["embedded"], page=c[1]["page"],
                           date=c[1].get("inspection_date") or c[1].get("permit_date"),
                           inspection_type=c[1].get("inspection_type"), row_text=c[1]["row_text"]) for c in good],
        ))
        stats["linked"] += 1

    with open(OUT, "w") as f:
        for o in out:
            f.write(json.dumps(o) + "\n")
    fp = {o["bcad_property_id"] for o in out if o["first_permit_property"]}
    print(dict(stats), "linked permits", len(out), "properties", len({o['bcad_property_id'] for o in out}),
          "first-permit properties", len(fp))
    yrs = collections.Counter((o["permit_issue_date"] or o["evidence"][0]["date"] or "")[-4:] for o in out)
    print(sorted(yrs.items()))


# ---- bh-rulings: was bh_rulings_stage.py
def cmd_bh_rulings():
    """Balcones Heights, Oracle ruling 3 (2026-12-02):
- final_inspection_date only from inspection-log lines for Building Final / Final Inspection / C of O / Certificate of
  Occupancy / Re-Certificate of Occupancy (printed inspection date; latest qualifying line per permit);
- Permit Fee Report date = Issued date -> permit_issue_date;
- new permits (not in the base BH rows or the staged BH gap set) linked with the BH packet linker (unique address in
  the city ZIPs, one pid across the permit's lines); provenance keeps the PDF URL (#embedded=...) and page.
usage: council_packets.py bh-rulings <bh-all.jsonl> <bh-rows.jsonl> <out dir>"""
    import collections, json, os, re, sys, urllib.parse
    import pyarrow.parquet as pq
    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    H = os.path.expanduser("~")
    Index = linker.Index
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


# ---- cg-stage: was cg_stage.py
def cmd_cg_stage():
    """Stage China Grove Aug 2026 permits (page 6 image table of the 2026-10-01 Staff & Mayor Reports PDF,
read with tesseract --psm 4 at 300 dpi and checked visually) -> staged/china_grove_aug2026_permits.jsonl."""
    import json, sys, os
    Index = linker.Index
    ix = Index(["78263", "78222", "78220", "78223"])
    url = "https://05ec3330-f478-43a0-b219-f04eae2f808d.filesusr.com/ugd/80f3e6_0a9cf9bd0885461193bffe042fd3391b.pdf"
    rows = [("7411 US HWY 87", "PROSPERITY BANK", "COO"), ("7428 REAL RD", "BAIRD FOUNDATION REPAIR", "FOUNDATION REPAIR"),
            ("7424 REAL RD", "WILL FIX IT", "ELECTRIC"), ("7424 REAL RD", "WILL FIX IT", "PLUMBING"),
            ("7630 TRIPLE BEND", "RKK CUSTOM HOMES - RYAN B.", "GARAGE"), ("7210 TIERRA BONITA", "HOMEOWNER", "DRIVEWAY"),
            ("7021 TIERRA BONITA", "HOMEOWNER/SAFEGUARD", "ACCESSORY BUILDING"), ("7322 TRIPLE ELM", "HOMEOWNER", "FENCE")]
    out = []
    for a, n, d in rows:
        pid, how, key = ix.link(a)
        if pid:
            out.append(dict(source="china_grove_staff_mayor_reports",
                            request_identifier=f"CG-2026-08-{a.replace(' ', '_')}-{d.replace(' ', '_')}",
                            source_http_request={"method": "GET", "url": url},
                            source_document={"url": url, "page": 6, "meeting": "2026-10-01 city council regular meeting",
                                             "table": "August 2026 Permits (image; OCR + visual check)"},
                            permit_number=None, permit_type=d, permit_month="2026-08", applicant_name=n,
                            address_as_printed=a, address_key=key, bcad_property_id=pid,
                            link_method="unique_exact_normalized_address_in_city_zips", situs_address=ix.addr.get(pid),
                            first_permit_property=pid not in ix.permitted))
    os.makedirs("staged", exist_ok=True)
    open("staged/china_grove_aug2026_permits.jsonl", "w").write("".join(json.dumps(o) + "\n" for o in out))
    print(len(out))


COMMANDS = {
    'bh-stage': cmd_bh_stage,
    'bh-rulings': cmd_bh_rulings,
    'cg-stage': cmd_cg_stage,
}
HELP = {
    'bh-stage': 'bh-stage <raw/bh dir> <out.jsonl>: merge monthly reports and inspection logs, link, stage',
    'cg-stage': 'cg-stage: stage the China Grove Aug 2026 permits',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
