#!/usr/bin/env python3
"""Rebuild the Duval `county` group from the PUBLISHED county CAR plus the Property Appraiser bulk files.

Every published entity and relationship is re-emitted unchanged (seed included, so property CIDs
do not change), except a published dated sale (FDOR NAL, month precision) whose deed book/page is
found in the appraiser sales file: that sale and its deed are superseded by the appraiser record
(exact date, same book/page, deed type). A published 2026 tax row is superseded by the certified-roll
row only when the certified roll reproduces every value the published row carries.

Usage: rebuild_county.py <out-dir> [--pins <file>] [--unchanged]
Writes <out-dir>/properties/<parcel>.zip, <out-dir>/aside-sales.ndjson.gz, <out-dir>/rebuild-summary.json
"""
import base64, collections, datetime, gzip, json, os, re, shutil, sys, zipfile
import pyarrow.parquet as pq

W = __import__("os").environ["DUVAL_WORK_DIR"]  # work folder: raw/, full/, county-rebuild/
PUB = W + "/county-published"
out_dir = sys.argv[1]
pins = set(l.strip() for l in open(sys.argv[sys.argv.index("--pins") + 1]) if l.strip()) if "--pins" in sys.argv else None
UNCHANGED = "--unchanged" in sys.argv
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
COUNTY = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
ASSET = "https://www.jacksonville.gov/getContentAsset/%s/135b97c9-84fa-4e82-b956-0fbccec4aa1f/%s"
req = lambda a, f: {"method": "GET", "url": ASSET % (a, f), "multiValueQueryString": {"language": ["en"]}}
SALES_REQ = req("59d36cc3-5d72-4b1e-83b7-2e40b4391c6a", "DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-11-02-2026.zip")
ROLLS = {2026: (req("e360b0bc-4d43-44bd-ab06-bbfd27bab350", "DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-26.zip"),
                W + "/raw/pa-bulk/re-certified/DCPAO REAL ESTATE PIPE DELIMITED TEXT CERTIFIED AS OF 10-13-26.txt"),
         2025: (req("f15b65c5-3225-4c4b-ab0d-162ceb0a427f", "DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-25.zip"),
                W + "/raw/pa-bulk/re-certified-2025/DCPAO REAL ESTATE PIPE DELIMITED TEXT CERTIFIED AS OF 10-13-25.txt")}
SALES_FILE = W + "/raw/pa-bulk/sales/DCPAO REAL ESTATE SALES FIXED FORMAT TEXT FILE 11-02-2026.txt"
SALES_FILE_DATE = "2026-11-02"
# appraiser instrument code -> lexicon deed_type; a code with no lexicon value writes no deed_type
DEED_TYPE = {"WD": "Warranty Deed", "SW": "Special Warranty Deed", "QC": "Quitclaim Deed", "TD": "Tax Deed",
             "RW": "Right of Way Deed", "AG": "Contract for Deed", "MS": "Miscellaneous"}
NOT_A_TRANSFER = {"PB"}  # Plat Book: a plat recording, not a transfer of ownership
stats = collections.Counter()

# ---------- published identity ----------
identity = {}
for line in open(PUB + "/identity.jsonl"):
    r = json.loads(line)
    if pins is None or r["parcel_identifier"] in pins:
        identity[r["parcel_identifier"]] = r
allpids = set(json.loads(l)["parcel_identifier"] for l in open(PUB + "/identity.jsonl")) if pins is not None else set(identity)
dg_of = {}
for r in pq.read_table(PUB + "/properties-part-00000.parquet").to_pylist():
    dg_of[r["property_cid"]] = r[COUNTY]
print("properties", len(identity), flush=True)


# ---------- published CAR blocks ----------
def read_varint(f):
    shift = 0; val = 0
    while True:
        c = f.read(1)
        if not c: return None
        b = c[0]; val |= (b & 0x7F) << shift
        if not b & 0x80: return val
        shift += 7


def varint(buf, pos):
    shift = 0; val = 0
    while True:
        b = buf[pos]; pos += 1; val |= (b & 0x7F) << shift
        if not b & 0x80: return val, pos
        shift += 7


need = set(dg_of[i["property_cid"]] for i in identity.values())
blocks = {}
with open(PUB + "/duval-county.car", "rb") as f:
    f.read(read_varint(f))
    while True:
        ln = read_varint(f)
        if ln is None: break
        data = f.read(ln)
        _, p = varint(data, 0); _, p = varint(data, p); _, p = varint(data, p); dl, p = varint(data, p); cl = p + dl
        cid = "b" + base64.b32encode(data[:cl]).decode().lower().rstrip("=")
        blocks[cid] = data[cl:]
print("blocks", len(blocks), flush=True)


def group_of(dg_cid):
    """Published county data group as {relationships: {type: [(from, to)] | (from, to)}, entities: {cid: obj}} (cids as str)."""
    j = json.loads(blocks[dg_cid])
    if "entities" in j:
        rels = {t: ([(x["from"], x["to"]) for x in v] if isinstance(v, list) else (v["from"], v["to"])) for t, v in j["relationships"].items() if v is not None}
        return rels, j["entities"], "packed"
    ents = {}

    def rel(link):
        b = json.loads(blocks[link["/"]]); fr, to = b["from"]["/"], b["to"]["/"]
        for c in (fr, to):
            if c not in ents: ents[c] = json.loads(blocks[c])
        return (fr, to)
    rels = {t: ([rel(x) for x in v] if isinstance(v, list) else rel(v)) for t, v in j["relationships"].items() if v is not None}
    return rels, ents, "linked"


# ---------- appraiser sales file ----------
RX = re.compile(r"^00003(.{12})(.{5})(.{50})(.{8})(.{8})(.{2})(.)(.{2})(.)(.)(.{25})(.{25})(.*)$")
sales = collections.defaultdict(list)
aside = None
if not UNCHANGED:
    os.makedirs(out_dir, exist_ok=True)
    aside = gzip.open(out_dir + "/aside-sales.ndjson.gz", "wt")
    for line in open(SALES_FILE, errors="replace"):
        if not line.startswith("00003"): continue
        stats["sales_file_rows"] += 1
        m = RX.match(line.rstrip("\n"))
        if not m:
            stats["sales_unparsed"] += 1; aside.write(json.dumps({"reason": "unparsed", "line": line.rstrip("\n")}) + "\n"); continue
        pid = m.group(1).strip()
        if pid not in allpids:
            stats["sales_parcel_not_published"] += 1
            if pins is None: aside.write(json.dumps({"reason": "parcel_not_in_published_group", "parcel": pid, "book": m.group(4).strip(), "page": m.group(5).strip(), "date": m.group(11).strip(), "price": m.group(13).strip(), "instrument": m.group(8)}) + "\n")
            continue
        if pid in identity:
            sales[pid].append((m.group(2).strip(), m.group(4).strip(), m.group(5).strip(), m.group(8).strip(), m.group(11).strip(), m.group(13).strip()))
    print("sales rows on selected parcels", sum(len(v) for v in sales.values()), flush=True)

# ---------- certified rolls ----------
rolls = {}
if not UNCHANGED:
    for yr, (_, path) in ROLLS.items():
        d = {}; land = collections.Counter()
        for line in open(path, errors="replace"):
            if line.startswith("00001|"):
                f = line.rstrip("\n").split("|")
                if f[1] in identity: d[f[1]] = f
            elif line.startswith("00012|") and yr == 2026:
                f = line.rstrip("\n").split("|")
                if f[1] in identity:
                    try: land[f[1]] += float(f[10] or 0)
                    except ValueError: pass
        rolls[yr] = (d, land)
        print("roll", yr, len(d), flush=True)


def num(s):
    v = float(s)
    return int(v) if v == int(v) else v


def sale_date(s):
    try:
        d = datetime.datetime.strptime(s, "%m/%d/%Y").date().isoformat()
    except ValueError:
        stats["sale_date_unparseable_nulled"] += 1; return None
    if d < "1900-01-01":
        stats["sale_date_before_1900_nulled"] += 1; return None
    if d > SALES_FILE_DATE:
        stats["sale_date_after_file_date_nulled"] += 1; return None
    return d


norm = lambda s: s.lstrip("0")
link = lambda f: {"/": "./" + f}
CLASS = {"mailing_address": "address"}
props_dir = out_dir + "/properties"
shutil.rmtree(props_dir, ignore_errors=True); os.makedirs(props_dir)
cov = collections.defaultdict(collections.Counter)  # class -> field -> non-null count (after)
rowc = collections.Counter(); relc = collections.Counter(); taxyears = collections.Counter()
years = [None, None]

for n_done, pid in enumerate(sorted(identity)):
    idn = identity[pid]
    rels, ents, layout = group_of(dg_of[idn["property_cid"]])
    stats["layout_" + layout] += 1
    ents = dict(ents)
    cls = {}
    for t, v in rels.items():
        a, b = t.split("_has_"); b = CLASS.get(b, b)
        for fr, to in (v if isinstance(v, list) else [v]):
            cls[fr] = a; cls[to] = b
    assert set(cls) == set(ents), "entity without relationship in " + pid
    prop_cid = next(c for c, k in cls.items() if k == "property")
    new_ents = {}   # key -> (class, obj)
    new_rels = collections.defaultdict(list)

    if not UNCHANGED:
        # --- sales ---
        rows = []; seen = set()
        for (sid, bk, pg, ins, dt, pr) in sales.get(pid, []):
            if ins in NOT_A_TRANSFER:
                stats["sales_plat_book_rows_not_written"] += 1; continue
            key = (bk, pg, ins, dt, pr)
            if key in seen:
                stats["sales_exact_duplicate_rows_not_written"] += 1; continue
            seen.add(key); rows.append((sid, bk, pg, ins, dt, pr))
        bulk_bp = set((norm(bk), norm(pg)) for (_, bk, pg, _, _, _) in rows if bk.strip("0") and pg.strip("0"))
        # published dated sales superseded when every deed book/page they carry is in the appraiser rows
        deeds_of = collections.defaultdict(list)
        for fr, to in rels.get("sales_history_has_deed", []): deeds_of[fr].append(to)
        superseded = set()
        for to in dict.fromkeys(to for _, to in rels.get("property_has_sales_history", [])):
            e = ents[to]
            if e.get("ownership_transfer_date") is None: continue
            stats["published_dated_sales"] += 1
            ds = deeds_of.get(to, [])
            if ds and all((norm(ents[d]["book"]), norm(ents[d]["page"])) in bulk_bp for d in ds) \
               and not any(to in (x, y) for t in ("sales_history_has_person", "sales_history_has_company") for x, y in rels.get(t, [])):
                stats["published_dated_sales_superseded"] += 1; superseded.add(to)
            else:
                stats["published_dated_sales_kept"] += 1
        if superseded:
            rels["property_has_sales_history"] = [(x, y) for x, y in rels["property_has_sales_history"] if y not in superseded]
            gone = set(y for x, y in rels["sales_history_has_deed"] if x in superseded)
            rels["sales_history_has_deed"] = [(x, y) for x, y in rels["sales_history_has_deed"] if x not in superseded]
            still = set(c for v in rels.values() for pair in (v if isinstance(v, list) else [v]) for c in pair)
            for c in superseded | gone:
                if c not in still:
                    del ents[c]
                    if c in gone: stats["published_deeds_superseded"] += 1
            if not rels["property_has_sales_history"]: del rels["property_has_sales_history"]
        if "sales_history_has_deed" in rels and not rels["sales_history_has_deed"]: del rels["sales_history_has_deed"]
        base = {"source_http_request": SALES_REQ, "request_identifier": pid}
        for k, (sid, bk, pg, ins, dt, pr) in enumerate(rows, 1):
            d = sale_date(dt)
            price = int(pr) if pr.isdigit() and int(pr) > 0 else None
            has_deed = bool(bk.strip("0") and pg.strip("0"))
            if d is None and price is None and not has_deed:
                stats["sales_rows_with_nothing_to_write"] += 1; continue
            s = {**base, "ownership_transfer_date": d}
            if price is not None:
                s["purchase_price_amount"] = price
                stats["sales_priced"] += 1
                if price <= 100: stats["sales_price_100_or_less_written_as_recorded"] += 1
            else:
                stats["sales_price_zero_or_blank_omitted"] += 1
            new_ents["s%d" % k] = ("sales_history", s); new_rels["property_has_sales_history"].append((prop_cid, "s%d" % k))
            stats["sales_written"] += 1
            if d:
                if years[0] is None or d < years[0]: years[0] = d
                if years[1] is None or d > years[1]: years[1] = d
            else: stats["sales_written_with_null_date"] += 1
            if has_deed:
                dd = {**base, "book": norm(bk), "page": norm(pg)}
                if ins in DEED_TYPE: dd["deed_type"] = DEED_TYPE[ins]
                else: stats["deed_type_unmapped_%s" % (ins or "blank")] += 1
                new_ents["d%d" % k] = ("deed", dd); new_rels["sales_history_has_deed"].append(("s%d" % k, "d%d" % k))
                stats["deeds_written"] += 1
        # --- tax ---
        pub_tax = [(fr, to) for fr, to in rels.get("property_has_tax", [])]
        for yr in (2025, 2026):
            d, land = rolls[yr]
            f = d.get(pid)
            if not f:
                stats["tax_%d_parcel_not_in_roll" % yr] += 1; continue
            try:
                rec = {"source_http_request": ROLLS[yr][0], "request_identifier": pid, "tax_year": yr,
                       "property_assessed_value_amount": num(f[22]), "property_market_value_amount": num(f[24]),
                       "property_building_amount": num(f[23]), "property_taxable_value_amount": num(f[26]),
                       "county_taxable_value_amount": num(f[26]), "school_taxable_value_amount": num(f[25]),
                       "monthly_tax_amount": None, "period_end_date": None, "period_start_date": None}
            except (ValueError, IndexError):
                stats["tax_%d_row_unparseable" % yr] += 1; continue
            same_year = [(fr, to) for fr, to in pub_tax if ents[to].get("tax_year") == yr]
            if same_year:
                (fr, to), = same_year
                e = ents[to]
                carried = {k: v for k, v in e.items() if v is not None and k not in ("source_http_request", "request_identifier", "tax_year")}
                cand = dict(rec); cand["property_land_amount"] = num(str(land.get(pid, 0)))
                if all(k in cand and cand[k] == v for k, v in carried.items()):
                    rec["property_land_amount"] = cand["property_land_amount"]
                    rels["property_has_tax"].remove((fr, to)); del ents[to]
                    stats["tax_%d_published_row_superseded_by_identical_richer_certified_row" % yr] += 1
                else:
                    stats["tax_%d_published_row_kept_certified_differs_not_added" % yr] += 1; continue
            new_ents["t%d" % yr] = ("tax", rec); new_rels["property_has_tax"].append((prop_cid, "t%d" % yr))
            stats["tax_%d_certified_rows_written" % yr] += 1

    # --- files ---
    files = {}; fname = {}
    counters = collections.Counter()
    seed_parcel, seed_addr = idn["cids"]["parcel_cid"], idn["cids"]["address_cid"]
    for c, e in ents.items():
        if c == seed_parcel: fn = "parcel.json"
        elif c == seed_addr: fn = "address.json"
        else:
            counters[cls[c]] += 1; fn = "%s_%d.json" % (cls[c], counters[cls[c]])
            if cls[c] == "address": fn = "mailing_" + fn
        fname[c] = fn; files[fn] = e
        rowc[cls[c]] += 1
        for k, v in e.items():
            if v is not None: cov[cls[c]][k] += 1
        if cls[c] == "tax": taxyears[e.get("tax_year")] += 1
    for key, (k, e) in new_ents.items():
        counters[k] += 1; fn = "%s_%d.json" % (k, counters[k]); fname[key] = fn; files[fn] = e
        rowc[k] += 1
        for kk, v in e.items():
            if v is not None: cov[k][kk] += 1
        if k == "tax": taxyears[e.get("tax_year")] += 1
    # seed (the seed's own files; parcel.json / address.json are the same entities the county group links)
    if "parcel.json" not in files: files["parcel.json"] = json.loads(idn["parcel"])
    if "address.json" not in files: files["address.json"] = json.loads(idn["address"])
    files["relationship_address_parcel.json"] = {"from": link("address.json"), "to": link("parcel.json")}
    files[SEED + ".json"] = {"label": "Seed", "relationships": {"address_has_parcel": link("relationship_address_parcel.json")}}
    root = {}
    rc = collections.Counter()
    types = list(rels) + [t for t in new_rels if t not in rels]
    for t in types:
        v = rels.get(t)
        single = v is not None and not isinstance(v, list)
        pairs = ([v] if single else list(v or [])) + new_rels.get(t, [])
        links = []
        for fr, to in pairs:
            rc[t] += 1; fn = "relationship_%s_%d.json" % (t, rc[t])
            files[fn] = {"from": link(fname[fr]), "to": link(fname[to])}; links.append(link(fn)); relc[t] += 1
        root[t] = links[0] if single else links
    files[COUNTY + ".json"] = {"label": "County", "relationships": root}
    with zipfile.ZipFile("%s/%s.zip" % (props_dir, pid), "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        for fn, obj in files.items():
            z.writestr(fn, json.dumps(obj, separators=(",", ":"), ensure_ascii=False))
    stats["files_written"] += len(files)
    if n_done % 50000 == 0: print("written", n_done, flush=True)

if aside: aside.close()
summary = {"properties_written": len(identity), "stats": dict(sorted(stats.items())), "rows_by_class": dict(rowc),
           "relationships_by_type": dict(relc), "tax_rows_by_year": {str(k): v for k, v in taxyears.items()},
           "written_sale_date_range": years, "field_coverage": {k: dict(v) for k, v in cov.items()}}
json.dump(summary, open(out_dir + "/rebuild-summary.json", "w"), indent=1)
print(json.dumps(summary["stats"]))
