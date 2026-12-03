Denton County TX (48121) gap data -- how to rerun (all anonymous public sources; nothing here was published or uploaded)
All times Pacific. Built 2026-11-29.

0. venv:   python3 -m venv gap-data/.venv && gap-data/.venv/bin/pip install duckdb openpyxl shapely pyogrio pyproj
1. Downloads (resumable, 1 worker, >=1.5 s spacing, sha256 manifest, stops under 31 GB free):
     cd gap-data/dcad && python3 -I ../bin/fetch_list.py fetch-list.tsv . manifest.jsonl --min-free-gb 31
     cd gap-data/tx-comptroller-rates && python3 -I ../bin/fetch_list.py fetch-list.tsv . manifest.jsonl
   (2015-2018 roll ZIPs were extracted then removed locally for the 30 GB disk floor: dcad/raw-removed.jsonl.)
2. GIS layers (ArcGIS REST, resumable per OID range, splits failing pages):
     bash gap-data/bin/run_gis.sh      # FEMA NFHL (Denton DFIRM 48121C) + Denton County GIS (OSSF, CCN, historic sites)
     bash gap-data/bin/run_zoning.sh 0 # city zoning: Lewisville, Frisco, Corinth, Sanger, Argyle, Celina, Flower Mound
3. Extracts (stream ZIPs, no unzip to disk):
     python3 -I gap-data/bin/dcad_json_gap_extract.py <2026 JSON zip> gap-data/dcad/extract-2026
     bash gap-data/bin/run_legacy_all.sh            # 2015-2025 corrected rolls -> dcad/extract-legacy/<year>/
4. Tables:  gap-data/.venv/bin/python -I gap-data/bin/build_gap_tables.py gap-data
            gap-data/.venv/bin/python -I gap-data/bin/build_rates.py gap-data
            gap-data/.venv/bin/python -I gap-data/bin/build_gis_joins.py gap-data
5. Transform v0.5.0-gap (imports runtime/bin/denton-dcad-transform.py v0.4.0 unchanged, adds gap entities):
     gap-data/.venv/bin/python -I gap-data/bin/denton-dcad-transform-v050.py \
        gap-data/dcad/raw/2026/CertifiedDataJSON/2026_CERTIFIED_DATA_-_JSON.zip gap-data/tables <out> [--pids file]
     elephant-cli (v2 94db3af) validate <out>/group
   Full county run writes ~6-8 GB of ZIPs; run on a disk with room. Sample: gap-data/sample-v050/.
