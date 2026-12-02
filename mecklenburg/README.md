# Mecklenburg County, NC

What was mined for Mecklenburg, from which sources, and the scripts that did it.

| Data group | Source | Result (published 2026-11-27) |
|---|---|---|
| County | County GIS `TaxParcel_camadata` (earlier run, Atlas PR 122) plus the full transfer chain from `TaxParcelSales` | 430,369 properties, 1,518,487 sales, 1,522,617 deeds |
| Tax | County GIS `TaxParcel_camadata` (earlier run) | Unchanged: one 2026 row per property, values only |
| Permits | County WebPermit portal, GIS layers `BuildingPermits` and `AccelaAllPermits`, GWS `Wells_Permitted` | 1,322,734 permits on 310,752 properties |

Atlas PRs (elephant-xyz/atlas): [122](https://github.com/elephant-xyz/atlas/pull/122) (first county group) and [164](https://github.com/elephant-xyz/atlas/pull/164) (first permits group), both built by `prismteam-ai/county-repair-job`; then from the scripts here [172](https://github.com/elephant-xyz/atlas/pull/172) (full sales chain and GIS permits), [181](https://github.com/elephant-xyz/atlas/pull/181) (455 new parcels, 14 withdrawn), [185](https://github.com/elephant-xyz/atlas/pull/185) (one sale per transfer), [200](https://github.com/elephant-xyz/atlas/pull/200) (WebPermit portal, retired-parcel re-join, wells). These Atlas PRs were merged before this folder existed, so they do not link here; this README links to them instead.

## Layout

| Folder | Holds |
|---|---|
| `capture/` | Source fetchers. Raw responses are stored byte for byte with a receipt per request |
| `capture/published/` | Fetch and proof of the published Atlas groups, so new records attach to the published properties |
| `capture/probes/` | Probes of sources that were measured but not harvested (Accela portal, tax bill search, single WebPermit pages) |
| `transform/` | Raw files to lexicon records, the WebPermit address join, archive merge |
| `transform/analysis/` | One-off measurements behind the join numbers in the findings |
| `pipeline/` | The order of steps for each run, identity checks, the Filebase upload with readback |
| `docs/` | Sources catalog and findings |
| `tests/` | Tests of the WebPermit listing parser and the address join, on the fixtures |
| `fixtures/` | One small sample per source, in the work-folder layout (`capture/`, `base/`) |

No Restate workflow of the Oracle runtime was changed for Mecklenburg. The runtime ran unmodified from team kit 0.203.0; these runs used the standalone scripts below, so there is no `workflows/` folder.

## Settings

The scripts read their locations from the environment. Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `MECKLENBURG_WORK_DIR` | Work folder with `capture/`, `base/`, `work/`, `logs/`, `probe/` |
| `COUNTY_REPAIR_JOB_DIR` | Checkout of `prismteam-ai/county-repair-job`: the published transforms `transforms/mecklenburg-nc` and `transforms/mecklenburg-nc-permits`, and `import-tables.mjs` |
| `ELEPHANT_CLI` | Path to `elephant-cli` 2 (build 94db3af, the one Atlas pins; default: the one on `PATH`) |
| `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET` | Team Filebase keys and bucket for the upload scripts. `pipeline/with-filebase.py` reads the keys from the team secret store (`FILEBASE_SECRET_PREFIX`, with `AWS_PROFILE`) at call time. Never commit them |
| `DATABASE_URL` | Local Query DB for `transform/load-querydb.mjs` (internal reconciliation only) |

The Node scripts use only built-in modules (`transform/carlib.mjs` reads and writes CARs itself), except `transform/load-querydb.mjs`, which needs `pg` in the current folder. The Python scripts use the standard library, except `capture/published/tables-to-ndjson.py`, which runs with `uv run --with duckdb`.

## Runs

Published base (once per run):

1. `capture/published/fetch-county-tables.py`, then `tables-to-ndjson.py`: the published county tables.
2. `capture/published/rebuild-base.mjs`: every published County block rebuilt from its table row and kept only when it hashes to the published CID (429,913 of 429,928 properties in 153 s). `fetch-missing-blocks.mjs` reads the rest from the gateway by CID; `verify-packs.mjs` re-checks.
3. `capture/published/pi-index.mjs`, `fetch-packed-index.mjs`: the published permits archive and packed county index.

Sales (Atlas PR 172, 185):

1. `capture/fetch-layer.mjs TaxParcelSales/FeatureServer/0`: objectid ranges of 2,000, one request at a time, 1.5 s apart.
2. `pipeline/county-build-shards.sh` (`transform/sales-build.mjs`, 8 shards), then `pipeline/run-county2.sh` and `pipeline/post-hash.sh`.
3. Correction to one sale per transfer: `transform/v4-build.mjs`, `transform/merge-cars.mjs`, `pipeline/check-v4.mjs`, `pipeline/run-county-v4-upload.sh`.

New and withdrawn parcels (Atlas PR 181): `capture/fetch-layer-ids.mjs`, `transform/prove-mapping.mjs`, `transform/new-parcels-build.mjs`, `pipeline/run-county-v3.sh`.

Permits (Atlas PR 172, 200):

1. GIS layers: `capture/fetch-permits.sh` (`AccelaAllPermits`, `BuildingPermits_Accela`, `BuildingPermits`), then `pipeline/run-pi.sh` (`transform/permits-build.mjs`).
2. WebPermit portal: `capture/webpermit_pilot.py` (25 parcels), then `capture/webpermit_harvest.py` (permit-number prefix search, letters E, M, P, B, 72,404 listing requests, resumable). `capture/single_hits.py` reads the prefixes that returned a single permit page.
3. Join and build: `pipeline/pi-v5-pipeline.sh` runs `transform/webpermit_join.py` (`JOIN_V2=1 CO_JOIN=1 SINGLE_HITS=...`, with `transform/address_canon.py`) and `transform/permits-v5-build.mjs`. `PI_EXTRA` adds the records from `transform/legacy-recover.py` + `transform/legacy-records.mjs` with `transform/accela-map.mjs` (retired parcels) and `transform/wells-records.mjs` (wells, fetched by `capture/fetch-edms-layer.py`).
4. Upload: `pipeline/run-pi-v5-upload.sh` and `pipeline/upload-tables-full.sh`, then `pipeline/check-pi-v5.mjs`.

Upload, any group: through `pipeline/with-filebase.py --s3`; one large upload at a time (`pipeline/sequence-uploads.sh`). Each upload pins the archive and tables roots and reads them back by CID.

## Reused code

- `prismteam-ai/county-repair-job`: the published Mecklenburg transforms (`transforms/mecklenburg-nc`, `transforms/mecklenburg-nc-permits`) are imported unchanged by `sales-build.mjs`, `permits-build.mjs`, `new-parcels-build.mjs`, `prove-mapping.mjs` and `wells-records.mjs`, so new records are written exactly as the published ones; `import-tables.mjs` is used for the tables upload.
- This repository had no Mecklenburg folder and no vendor entry for these platforms when the work started, so nothing else was reused.

## Reuse notes

- **ArcGIS FeatureServer layers (meckgis, edmsgis).** Objectid ranges of 2,000 with `returnGeometry=false`, one request at a time. `fetch-layer-strict.mjs` stops on the first throttle instead of retrying.
- **POSSE / WebPermit portals.** No date-range listing; a permit-number prefix (letter + 5 digits) returns the up to 100 permits of that block with issue date and address. Join the address text to the county master address table, keep only exactly-one-parcel matches.
- **Extending a published group without changing property CIDs.** Rebuild the published blocks from the published tables and keep each only when it hashes to the published CID; then add records and merge with the published archive (`merge-cars.mjs`).
- **Packed archives.** Atlas requires packed archives for a group that supersedes a packed one: `hash` without `--linked`. Properties over the packed block size limit stay linked.

## Tests

Run from the repository root:

```
python3 -m unittest discover -s mecklenburg/tests
```

- The listing parser of `capture/webpermit_harvest.py` turns the four fixture listing pages into exactly the 57 rows the harvest stored for them.
- `transform/webpermit_join.py` (`JOIN_V2=1 CO_JOIN=1`) over the fixture master address and Certificate of Occupancy rows joins those 57 permits to the same parcels as the published run (55 joined, 2 not joined), through exact, canonical and Certificate of Occupancy matches.

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above and the folder layout above; nothing else was changed. All were syntax-checked after that change (`node --check`, `py_compile`, `bash -n`). The listing parser and `transform/webpermit_join.py` were run again from this folder by the tests above; the other scripts were not.

The scripts in `transform/legacy-*`, `transform/accela-map.mjs`, `transform/wells-records.mjs`, `transform/analysis/`, `capture/single_hits.py`, `capture/probes/webpermit_single_probe.py` and `pipeline/upload-tables-full.sh` lived in the run's work folder, which was cleared after publication. They were restored from the run log, as last written; any later in-place edit made with a shell command is not in them. `transform/accela-map.mjs` was generated during the run from the head of `transform/permits-build.mjs` and is regenerated here the same way; importing it gives the same four exports.

The `pipeline/*.sh` files still carry the run's archive and schema CIDs.

## Not saved

| What | Why |
|---|---|
| `have_permits.py`, `marginal.py` | Estimated how many new properties the 30400–31999 number band would add before it was harvested; the band was then harvested, so the estimate is not in the findings |
| `accela_measure.py` | Checked whether the Accela GIS copy carries WebPermit-style numbers and whether a second parcel field rescues unjoined Accela permits; the answer only confirmed the sources catalog, no number in the findings |
| `progress.py` | A local progress view over the run's files; it produced no number and changes no data |
| One-line `node -e` / `python3 -c` commands typed during the run | Ad-hoc counts and checks; the numbers that matter are in the findings, and the checks that gate publication are in `pipeline/` |
| The Oracle runtime (Restate services) | Ran unmodified from team kit 0.203.0 |
