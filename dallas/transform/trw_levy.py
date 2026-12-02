"""Parse the Dallas County Tax Office TRW roll (layout TRW-02, member flat404.*) into
per-account 2026 levy totals (LEVY has 2 implied decimals). TRW lists every account's
current-year (2026) levy plus unpaid prior years, so only 2026 is a complete year.
complete=True only when DCTO collects every taxing unit DCAD assigns to the account
(TRW-03 entity list), so yearly_tax_amount is never a partial bill."""
import zipfile, duckdb, os, io, collections, json
WD = os.environ["DALLAS_WORKDIR"]
Z = f"{WD}/captures/tax-office/trwfile.761953.zip"
os.makedirs(f"{WD}/work/tax", exist_ok=True)
z = zipfile.ZipFile(Z)
member = [n for n in z.namelist() if "/flat404." in n][0]
levy26 = collections.defaultdict(int); juris26 = collections.defaultdict(set)
years = collections.Counter(); bad = 0
with z.open(member) as fh:
    for raw in io.TextIOWrapper(fh, encoding="latin-1"):
        if len(raw) < 121:
            bad += 1; continue
        acct = raw[0:34].strip(); year = raw[34:38]; jur = raw[38:42]
        try:
            levy = int(raw[76:87])
        except ValueError:
            bad += 1; continue
        years[year] += 1
        if year == "2026":
            levy26[acct] += levy; juris26[acct].add(jur)
print("rows by year (last 6):", sorted(years.items())[-6:], "unparsed", bad, "accounts 2026", len(levy26))

DCTO_CITY = {"ADDISON","BALCH SPRINGS","CARROLLTON","CEDAR HILL","COCKRELL HILL","COPPELL","DALLAS","DESOTO","DUNCANVILLE",
  "FARMERS BRANCH","GLENN HEIGHTS","GRAND PRAIRIE","HIGHLAND PARK","HUTCHINS","IRVING","LANCASTER","MESQUITE","RICHARDSON",
  "ROWLETT","SACHSE","SEAGOVILLE","SUNNYVALE","UNIVERSITY PARK","WILMER","NO TOWN"}
DCTO_ISD = {"CEDAR HILL ISD","COPPELL ISD","DALLAS ISD","DESOTO ISD","DUNCANVILLE ISD","GRAND PRAIRIE ISD","HIGHLAND PARK ISD",
  "LANCASTER ISD","MESQUITE ISD","SUNNYVALE ISD","NO SCHOOL"}
DCTO_SPECIAL = {"UNASSIGNED","IRVING FCD, SECTION III","IRVING FCD, SECTION I","VALWOOD IMPROVEMENT AUTHORITY","DALLAS COUNTY MUD4",
  "TEXAS TRI-MODAL MUD2","WILMER MUD1"}
c = duckdb.connect()
c.sql("create table l(acct varchar, levy double, n_juris int)")
c.executemany("insert into l values (?,?,?)", [(a, v / 100.0, len(juris26[a])) for a, v in levy26.items()])
c.sql(f"""create table out as select l.acct, 2026 as year, l.levy, l.n_juris,
   (v.CITY_JURIS_DESC in {tuple(DCTO_CITY)} and v.ISD_JURIS_DESC in {tuple(DCTO_ISD)} and v.SPECIAL_DIST_JURIS_DESC in {tuple(DCTO_SPECIAL)}) as complete
   from l join '{WD}/work/dcad/val_2026cur.parquet' v on v.ACCOUNT_NUM=l.acct where v.DIVISION_CD<>'BPP'""")
c.sql(f"copy out to '{WD}/work/tax/trw_levy.parquet'")
s = c.sql(f"""select count(*), count(*) filter (where complete), count(*) filter (where acct in (select request_identifier from '{WD}/published/county_property.parquet')),
   count(*) filter (where complete and acct in (select request_identifier from '{WD}/published/county_property.parquet')) from out""").fetchall()[0]
print("real-property accounts with 2026 levy, complete, published, published+complete:", s)
json.dump({"member": member, "rows_by_year": dict(years), "accounts_2026": len(levy26), "real_property_2026": s}, open(f"{WD}/work/tax/trw_summary.json", "w"), indent=1)
