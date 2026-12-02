"""SmartGov cities: Universal City links for issued permits missing from #199, and the Converse backfill staging.
usage: smartgov.py <subcommand> <args>"""
import subprocess, sys


# ---- uc-links: was uc-links.py
def cmd_uc_links():
    """Build UC SmartGov links {ap_number, bcad_prop_id, rule} for issued permits missing from #199,
at situs that map to a single BCAD ID. usage: venv/python -I smartgov.py uc-links <baseline-dir> <out-dir> <apps.csv> <known.csv> <gaps.txt>"""
    import csv, json, os, re, sys
    import duckdb

    base, out, apps_csv, known_csv, gaps_txt = sys.argv[1:]
    BAD = {"Voided", "Cancelled", "Denied", "Withdrawn"}
    SKIP = {"2910 PAT BOOKER RD"}  # mobile-home park relocations: excluded on request
    gaps = set(open(gaps_txt).read().split())
    con = duckdb.connect()
    uc199 = {r[0] for r in con.execute(f"select distinct permit_number from '{base}/pi/property_improvement.0.parquet' where source_http_request ilike '%ci-universalcity-tx%'").fetchall()}
    pi_ids = {r[0] for r in con.execute(f"select distinct parcel_identifier from '{base}/pi/parcel.0.parquet'").fetchall()}
    # situs -> BCAD IDs inside Universal City (County situs, unnormalized_address up to the city name)
    rows = con.execute(f"""
 with uc as (select distinct property_cid from '{base}/county/tax_jurisdiction.0.parquet' where jurisdiction_name='CITY OF UNIVERSAL CITY')
 select p.parcel_identifier, a.unnormalized_address from '{base}/county/parcel.0.parquet' p join uc using(property_cid)
 join '{base}/county/address.0.parquet' a using(property_cid) where a.unnormalized_address ilike '%UNIVERSAL CITY%'""").fetchall()
    situs = {}
    for pid, a in rows:
        s = re.sub(r"\s+", " ", re.split(r",| UNIVERSAL CITY", a.upper())[0]).strip()
        situs.setdefault(s, set()).add(pid)

    def norm(s):
        return re.sub(r"\s+", " ", s.upper()).strip()

    apps = []
    for r in csv.DictReader(open(apps_csv)):
        if r["host"] == "universal-city":
            apps.append((norm(r["street"]), r["num"], r["typ"], r["st"], r["issued"]))
    for r in csv.DictReader(open(known_csv, newline="")):
        if "2280_PAT_BOOKER" in r["file"]:
            apps.append(("2280 PAT BOOKER RD", r["app_number"], r["app_type"], r["status"], r["issued"]))

    links, skipped = [], {"in199": 0, "not_issued": 0, "park": 0, "multi_or_no_bcad": 0}
    seen = set()
    for s, num, typ, st, issued in apps:
        if (num, s) in seen:
            continue
        seen.add((num, s))
        if num in uc199: skipped["in199"] += 1; continue
        if not issued or st in BAD: skipped["not_issued"] += 1; continue
        if s in SKIP: skipped["park"] += 1; continue
        ids = situs.get(s, set())
        if len(ids) != 1: skipped["multi_or_no_bcad"] += 1; continue
        links.append(dict(ap_number=num, bcad_prop_id=next(iter(ids)), rule="smartgov-parcel-page-situs-single-bcad",
                          app_type=typ, status=st, issued=issued, situs=s, in_gap_list=num in gaps,
                          first_permit=next(iter(ids)) not in pi_ids))
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "links.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(links[0])); w.writeheader(); w.writerows(links)
    props = sorted({l["bcad_prop_id"] for l in links})
    open(os.path.join(out, "property_ids.txt"), "w").write("\n".join(props) + "\n")
    summary = dict(links=len(links), properties=len(props), first_permit_properties=sum(1 for p in props if p not in pi_ids),
                   links_in_gap_list=sum(l["in_gap_list"] for l in links), skipped=skipped, gap_numbers_total=len(gaps))
    json.dump(summary, open(os.path.join(out, "summary.json"), "w"), indent=1)
    print(json.dumps(summary, indent=1))
    for p in props:
        print(p, sorted({l["situs"] for l in links if l["bcad_prop_id"] == p}))


# ---- converse-gap: was converse_gap.sh (the same bash script; BEXAR_MODULE = this file)
_SH_CONVERSE_GAP = r"""#!/bin/bash
# Converse SmartGov backfill (IssuedOn 2022-01-01..2025-09-08) staged with the part 6/7 rules, against #249:
#  1 parse.py (sender's parser) on the backfill dir
#  2 staged-sources build, loader converse_smartgov (address linker; numbers #249 publishes from Converse -> holdout + dropped)
#  3 BxCoMAT corroborated rerun on its unlinked rows; class a only (3b held, Oracle 2026-12-01)
#  4 links -> $BEXAR_IN_DIR/next/gaps2/converse/links.jsonl (input of rulings.py cross-method-sweep)
set -e
C=${CONV_DIR:-$BEXAR_IN_DIR/next/converse/backfill}; G=${CONV_OUT:-$BEXAR_IN_DIR/next/gaps2/converse}; A=$BEXAR_DATA_DIR/atlas/county7
T=$BEXAR_CONVERT_DIR/tracks; PY=$BEXAR_DATA_DIR/venv/bin/python3
mkdir -p $G; cd /tmp
cp $BEXAR_IN_DIR/next/converse/x/data/parse.py $G/parse.py.used
$PY -I $BEXAR_IN_DIR/next/converse/x/data/parse.py $C
cat > $G/sources.json <<EOF
{"converse-smartgov": {"permits": "$C/building-permits.csv", "receipts": "$C/receipts.jsonl", "raw": "$C/raw",
  "published_pi": "$BEXAR_DATA_DIR/atlas/pi249", "sender": "this thread (T-01a21a84), capture/permits/smartgov/smartgov.py converse-harvest START=2022-01-01 ORDER=newest"}}
EOF
export BEXAR_ATLAS_DIR=$A BEXAR_SEEDS=$A/published-seeds.jsonl BEXAR_SITUS_TSV=$A/situs.tsv BEXAR_PUBLISHED_PI_DIR=$BEXAR_DATA_DIR/atlas/pi249
export BEXAR_SCHEMA_CACHE=$BEXAR_DATA_DIR/converted/_work/schema-cache-p7 BEXAR_SEED_CID=bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu
rm -rf $G/work; mkdir -p $G/work
$PY -I $T/staged-sources/build $G/sources.json $G/work > $G/build.out 2> $G/build.err
BX_CONVERSE_CSV=$C/building-permits.csv BX_CONVERSE_UNLINKED=$G/work/unlinked.jsonl $PY -I "$(dirname "$BEXAR_MODULE")/../bxcomat/bxcomat.py" corrob $G/bx > $G/bx.out 2> $G/bx.err
$PY -I - "$G" <<'EOF'
import json, sys
G = sys.argv[1]
with open(f"{G}/links.jsonl", "w") as f:
    for x in map(json.loads, open(f"{G}/work/links.jsonl")):
        if x["source"] == "converse-smartgov":
            f.write(json.dumps({"permit_number": x["key"].removeprefix("CONVERSE-SG-"), "pid": str(x["pid"]), "rule": x["rule"]}) + "\n")
    for x in map(json.loads, open(f"{G}/bx/candidates.jsonl")):
        if x["src"] == "converse-smartgov" and x["class"] == "a":
            f.write(json.dumps({"permit_number": x["permit_number"].removeprefix("CONVERSE-SG-"), "pid": str(x["pid"]),
                                "rule": "situs_bxcomat_unique:exact"}) + "\n")
EOF
echo "converse gap staged: $(wc -l < $G/links.jsonl) links"
"""


def cmd_converse_gap():
    """converse-gap: stage the Converse SmartGov backfill (2022-01-01..2025-09-08) against #249"""
    import os, subprocess
    env = dict(os.environ, BEXAR_MODULE=os.path.abspath(__file__))
    sys.exit(subprocess.run(["bash", "-c", _SH_CONVERSE_GAP, 'smartgov.py converse-gap', *sys.argv[1:]], env=env).returncode)


COMMANDS = {
    'uc-links': cmd_uc_links,
    'converse-gap': cmd_converse_gap,
}
HELP = {
    'converse-gap': 'converse-gap: stage the Converse SmartGov backfill (2022-01-01..2025-09-08) against #249',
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
