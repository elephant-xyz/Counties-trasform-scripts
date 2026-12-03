#!/usr/bin/env python3
"""Texas Comptroller Tax Rates and Levies (2021-2025) -> Denton CAD (CAD ID 61) unit rates, keyed by the 10-char taxing unit
number that DCAD also carries (taxingunits.taxingUnitNum, e.g. 061-112-03). Rates are per $100 of taxable value.
Rerun: gap-data/.venv/bin/python -I gap-data/bin/build_rates.py gap-data"""
import sys, json, openpyxl, duckdb, warnings
warnings.filterwarnings("ignore")
G = sys.argv[1]; R = f"{G}/tx-comptroller-rates"
man = {json.loads(l)["relpath"]: json.loads(l) for l in open(f"{R}/manifest.jsonl")}
rows = []
for rel, m in man.items():
    y = int(rel.split("/")[-1][:4]); kind = rel.split("/")[-1][5:].replace("-rates-levies.xlsx", "")
    ws = openpyxl.load_workbook(f"{R}/{rel}", read_only=True).worksheets[0]
    hdr = None
    for r in ws.iter_rows(values_only=True):
        if r and r[0] == "CAD ID": hdr = [" ".join(str(x).upper().replace("&", " & ").replace("M & O", "M&O").replace("I & S", "I&S").split()) if x else "" for x in r]; continue
        if not hdr or not r or str(r[0]).strip().lstrip('0') != '61': continue
        d = dict(zip(hdr, r))
        tot = d.get("TOTAL TAX RATE") or d.get("TOTAL COUNTY TAX RATE")
        rows.append((y, kind, str(d["TAXING UNIT ID"])[:10], str(d["TAXING UNIT ID"]), (d.get("TAXING UNIT NAME") or d.get("TU NAME") or "Denton County").strip(),
                     tot, d.get("M&O RATE") or d.get("GF M&O TAX RATE"), d.get("I&S RATE") or d.get("GF I&S TAX RATE"), m["url"], m["sha256"]))
c = duckdb.connect()
c.execute("create table r(tax_year int, kind varchar, unit_num varchar, unit_id_full varchar, unit_name varchar, total_rate_per_100 double, mo_rate double, is_rate double, source_url varchar, source_sha256 varchar)")
c.executemany("insert into r values (?,?,?,?,?,?,?,?,?,?)", rows)
c.execute(f"copy r to '{G}/tables/tax_rates_comptroller.parquet' (format parquet)")
print(c.execute("select tax_year, kind, count(*) from r group by 1,2 order by 1,2").fetchall())
X = f"{G}/dcad/extract-2026/taxingunit.csv.gz"
print("2026 DCAD units matched to 2025 comptroller rate:", c.execute(f"""select count(distinct t.taxingUnitNum), count(distinct r.unit_num) from read_csv('{X}', all_varchar=true, quote='\"', escape='\"') t
  left join r on r.unit_num=t.taxingUnitNum and r.tax_year=2025 where t.taxingUnitType<>'Appraisal District'""").fetchall())
