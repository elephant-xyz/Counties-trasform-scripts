#!/bin/bash
# Converse SmartGov backfill (IssuedOn 2022-01-01..2025-09-08) staged with the part 6/7 rules, against #249:
#  1 parse.py (sender's parser) on the backfill dir
#  2 staged-sources build, loader converse_smartgov (address linker; numbers #249 publishes from Converse -> holdout + dropped)
#  3 BxCoMAT corroborated rerun on its unlinked rows; class a only (3b held, Oracle 2026-12-01)
#  4 links -> $BEXAR_IN_DIR/next/gaps2/converse/links.jsonl (input of cross_method_sweep_gaps.py)
set -e
C=${CONV_DIR:-$BEXAR_IN_DIR/next/converse/backfill}; G=${CONV_OUT:-$BEXAR_IN_DIR/next/gaps2/converse}; A=$BEXAR_DATA_DIR/atlas/county7
T=$BEXAR_CONVERT_DIR/tracks; PY=$BEXAR_DATA_DIR/venv/bin/python3; S=$BEXAR_WORK_DIR
mkdir -p $G; cd /tmp
cp $BEXAR_IN_DIR/next/converse/x/data/parse.py $G/parse.py.used
$PY -I $BEXAR_IN_DIR/next/converse/x/data/parse.py $C
cat > $G/sources.json <<EOF
{"converse-smartgov": {"permits": "$C/building-permits.csv", "receipts": "$C/receipts.jsonl", "raw": "$C/raw",
  "published_pi": "$BEXAR_DATA_DIR/atlas/pi249", "sender": "this thread (T-01a21a84), harvest.py START=2022-01-01 ORDER=newest"}}
EOF
export BEXAR_ATLAS_DIR=$A BEXAR_SEEDS=$A/published-seeds.jsonl BEXAR_SITUS_TSV=$A/situs.tsv BEXAR_PUBLISHED_PI_DIR=$BEXAR_DATA_DIR/atlas/pi249
export BEXAR_SCHEMA_CACHE=$BEXAR_DATA_DIR/converted/_work/schema-cache-p7 BEXAR_SEED_CID=bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu
rm -rf $G/work; mkdir -p $G/work
$PY -I $T/staged-sources/build $G/sources.json $G/work > $G/build.out 2> $G/build.err
BX_CONVERSE_CSV=$C/building-permits.csv BX_CONVERSE_UNLINKED=$G/work/unlinked.jsonl $PY -I $S/bxcomat_corrob.py $G/bx > $G/bx.out 2> $G/bx.err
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
