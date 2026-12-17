# Harris County, TX

What was mined for Harris from 2026-11-13 to 2026-12-01, from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County | Harris Central Appraisal District (HCAD) public data files, 2026 certified roll, and HCAD GIS parcels | 1,628,388 of 1,628,388 real property accounts; 1,535,941 with their own polygon |
| Sales | HCAD `deeds.txt` (dated transfers with the County Clerk instrument number; Texas publishes no price) and `owners.txt` | 2,551,968 dated sales and deeds on 1,111,429 accounts; 1,876,554 owners |
| Tax | HCAD `real_acct.txt` 2026 values (land, building, market, assessed) | One 2026 record per account; no levy in the source |
| Permits | 20+ sources: Houston, Harris County Engineer, EnerGov cities, small-city reports, state and regional sources, and the HCAD copy for cities that cannot be mined | 2,425,710 permits on 880,330 properties (Atlas 258); 2,422,802 on 879,911 once Atlas 260 merges |

Exact counts, the linking rules, the gaps and the blocked sources are in
[`docs/harris-county-findings.md`](docs/harris-county-findings.md); every source, its vendor and its access notes
are in [`docs/harris-sources.yaml`](docs/harris-sources.yaml).

Atlas PRs: County 161, 189 (dated sales and owners); Permits 165 (v1), 216 (v3), 242 (v5), 258 (v6b), 260 (v7b, open on 2026-12-02).

## Layout

| Folder | Holds |
|---|---|
| `capture/` | Source fetchers for the permit sources, one folder per source or platform. Raw responses are stored byte for byte with a receipt per request |
| `transform/` | The County transform (`harris-tx/`), the permit transforms that built a published group (`harris-tx-permits/`, `-v3/`, `-v5/`), their shared modules (`engine.mjs`, `fl-statewide/`), and `permits/`: row readers, linkers, link rules and the builder of v6 to v7b |
| `pipeline/` | The run order as scripts: `permits/` (validate, hash, validate CAR, export tables for v5 and for v6 to v7b), `merge-county-cars.mjs` (County built in parts), `county-repair-job/` (the convert and publish steps of the retired runner, see [its README](pipeline/county-repair-job/README.md)) |
| `workflows/` | No Restate runtime file was changed for Harris. The README there says how that was checked |
| `docs/` | `harris-sources.yaml` and `harris-county-findings.md` |
| `fixtures/` | One street-keyword list (Deer Park), the input shape of the EnerGov street harvest. No captured data is saved here |

There is no `scripts/` folder: Harris has no appraiser page transform (the County group comes from bulk files),
and no `tests/` folder: no Harris test existed.

## Which transform built which published group

| Published group | Atlas PR | Code |
|---|---|---|
| County (first, no owners or deeds) | 161 | `transform/harris-tx/transform.mjs`, an earlier state of the same file (the saved file is the later one) |
| County with dated sales and owners | 189 | `transform/harris-tx/transform.mjs` and `geo.mjs`, 8 parts merged by `pipeline/merge-county-cars.mjs` |
| Permits v1 (HCAD permits.txt only) | 165 | `transform/harris-tx-permits/transform.mjs` (also imported by every later permit transform) |
| Permits v3 | 216 | `transform/harris-tx-permits-v3/transform.mjs` |
| Permits v5 | 242 | `transform/harris-tx-permits-v5/transform.mjs` with inputs from `transform/permits/v4/` and `v5/` |
| Permits v6b | 258 | `transform/permits/build-permits-v6.mjs` over the published v5 archive, additions from `measure-new-sources.mjs`, Katy drop list |
| Permits v7b | 260 | The same builder with the drop list of `v7-apply-rules.mjs` |

Not saved: the v2 and v4 permit transforms. Neither built a published group, v3 reads every v2 source and v5
reproduces the v4 build record for record before adding its own sources. The helper scripts of v2 and v4 that
v3 and v5 still depend on are kept under `capture/` and `transform/permits/v2`, `v4`.

## Settings

The scripts read their locations from the environment. Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `HARRIS_REPAIR_DIR` | Work folder that holds `repair/`: `repair/harris-tx/source/full/` (the unpacked HCAD files, `parcels.ndjson.gz`, receipts), `repair/harris-tx-permits-v2/source/`, `-v3/source/`, `-v4/` (`source/`, `work-houston/`), `-v5/` (`source/`, `work/`, `build/`). Used by `transform/permits/v3`, `v4`, `v5`, `capture/permits/arcgis/fetch-arcgis.mjs` and `pipeline/permits/run-permits-v5-cli2.sh` |
| `--v2`, `--v3`, `--v4`, `--v5` (options of the permit transforms) | The four permit work folders. Their default is `repair/harris-tx-permits-v<n>` two levels above the transform, so either pass them or link `harris/repair` to `$HARRIS_REPAIR_DIR/repair` |
| `DATA_DIR` | Data folder of the Oracle run: `artifacts/permits/harris/` (`sources/<source_key>/`, `checks/`, `published-v5-inputs/`) and `runs/harris/<version>/`. Always set it: the default is a relative path that only fits the Oracle runtime layout |
| `ORACLE_RUNTIME_DIR` | Folder that holds `data/` (`groups/`, `publish/`, `runs/`), for `pipeline/permits/run-permits-v6-local.sh` |
| `ELEPHANT_CLI` | Path to `elephant-cli`. Permit builds v5 to v7b used Elephant CLI 2 build `94db3af` |
| `VER` | Build version folder for the v6 to v7b scripts (`permits-v6`, `permits-v6b`, `permits-v7`, `permits-v7b`) |
| `DROP` | Drop list (`acct<TAB>request_identifier`) for `build-permits-v6.mjs`; `none` builds without one |
| `NO_NOZIP`, `EMIT`, `EMIT_HCAD_COPY` | `measure-new-sources.mjs`: switch the no-ZIP link rule off, and where to write the additions and the rows held back |
| `FLOOR_GB`, `WAIT_PID` | Pipeline scripts: stop when free disk falls below this many GB (default 60); wait for a process to end first |
| `PERMITS_OUT_ZIP=1` | v5 transform: write one flat zip per property (Elephant CLI 2 input) |
| `ENERGOV_UA=none` | v2 EnerGov collectors: send Node's default user agent |
| `NO_PROGRESS`, `SKIP_URLS` | Piney Point harvest: do not rewrite the progress record; URLs to skip |
| `ATLAS_DIR`, `ATLAS_WORKTREES`, `ATLAS_GIT_USER`, `ATLAS_GIT_EMAIL`, `REPAIR_DIR` | `pipeline/county-repair-job/publish.mjs`: the Atlas checkout, the folder for its worktrees, the git identity for the Atlas commit, the `repair/` folder |
| `FILEBASE_ENV_FILE` | File that exports `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`. Mode 0600, never commit it |

Tools: Node 22 or newer; Python 3 with GDAL (pyogrio) and pyproj for the parcel preparation; `pdftotext` and
`unzip` for the city reports; `@duckdb/node-api`, `@ipld/car` and `multiformats` for the checks and the CAR tools.

## Runs

County, Sales and Tax (Atlas 161, 189):

1. Download `Real_acct_owner.zip`, `Parcels.zip`, `Code_description_real.zip` and `Real_building_land.zip` from
   `download.hcad.org`, one GET each, 3 s apart (robots Crawl-Delay), with a receipt per file (URL, status,
   Last-Modified, size, sha256). The script that did this (`repair/harris-tx/fetch.mjs`) was not found; see
   "Not saved" below.
2. Read `Parcels.gdb` and reproject EPSG:2278 to EPSG:4326 into `parcels.ndjson.gz` (GDAL 3.10.3 through
   pyogrio, PROJ 9.3; `repair/harris-tx/prepare-parcels.py`, not found either).
3. `node transform/harris-tx/transform.mjs <source/full dir> <out-dir> [--sample N] [--accts a,b,c]`: one property
   per account with parcel, address, lot, tax, geometry, owners and dated sales with deeds.
4. `pipeline/county-repair-job/convert.mjs`: validate, hash, validate CAR, export tables. The 2026-11-27 build
   ran in 8 parts, merged by `node pipeline/merge-county-cars.mjs <out.car> <part.car>...`.
5. `pipeline/county-repair-job/publish.mjs`: upload to Filebase, pin check, draft Atlas pull request.

Permits v1 to v5 (Atlas 165, 216, 242):

1. Capture per source with `capture/permits/<source>/` (table below).
2. Flatten and link: `transform/permits/v2/houston-ereport-to-csv.py`, `v3/houston-wayback-to-csv.py`,
   `v3/spatial-join.mjs` (points to HCAD parcel polygons), `v4/twdb-extract.py` and `v4/twdb-link.mjs`,
   `v4/houston-baseline.mjs` (the roll summary `work-houston/roll.tsv` the v4 and v5 scripts read),
   then for v5 `v5/relink.py`, `v5/addr-points-filter.py`, `v5/addr-points-merge.py` and `v5/build-v5-inputs.py`.
3. `node transform/harris-tx-permits-v5/transform.mjs <source/full dir> <out-dir> [--stats-only] [--sample N]`
   (v3: `transform/harris-tx-permits-v3/transform.mjs`, v1: `transform/harris-tx-permits/transform.mjs`).
4. `pipeline/permits/run-permits-v5-cli2.sh <work dir>`: transform, validate, hash (packed), validate CAR,
   export tables, `check-permits.mjs`. v1 and v3 went through `pipeline/county-repair-job/convert.mjs` instead.
5. Upload and the Atlas pull request (by hand for v5: the tables root was pinned with an S3 `import=car` upload,
   see the findings).

Permits v6 to v7b (Atlas 258, 260), all under `DATA_DIR`:

1. New sources: `capture/permits/energov/fetch-energov-streets.mjs` (League City),
   `capture/permits/piney-point/piney-point-harvest.mjs` then `transform/permits/piney-point-rows.mjs`,
   `capture/permits/spring-valley/spring-valley-harvest.mjs` then `transform/permits/spring-valley-rows.mjs`.
2. `NO_NOZIP=1 EMIT=<additions.ndjson> node transform/permits/measure-new-sources.mjs [source_key ...]`.
3. Link checks: `transform/permits/check-katy-nozip.mjs`, `check-nozip-sample.mjs pasadena|harris-county`; evidence
   re-read with `capture/permits/harris-county/fetch-harris-county-permits-by-number.mjs`,
   `capture/permits/energov/fetch-energov-streets.mjs` and `capture/permits/houston/replay-published-requests.mjs`
   (then `transform/permits/v7-houston-evidence.py`).
4. `node transform/permits/v7-candidates.mjs`, then `node transform/permits/v7-apply-rules.mjs`
   (`VER=permits-v7` applies the first-word rule literally; the default `permits-v7b` keeps same-ZIP rows).
5. `DROP=<drops.tsv> node --max-old-space-size=16384 transform/permits/build-permits-v6.mjs <published.car> <additions.ndjson> <real_acct.txt.gz> <group-dir> <stats.json>`.
6. `VER=permits-v7b zsh pipeline/permits/run-permits-v6-local.sh`: validate, hash, validate CAR, export tables
   onto a staged Atlas page. Then `node --max-old-space-size=16384 pipeline/permits/compare-car-blocks.mjs <previous.car> <new.car>`.
7. Upload and the Atlas pull request are separate steps and were run by hand after the owner's approval.

## Permit sources

| Source | Capture | Transform / link |
|---|---|---|
| HCAD `permits.txt` (the appraisal district's copy, every agency) | part of the County download | `transform/harris-tx-permits/transform.mjs` |
| Houston weekly Web eReport, current year | `capture/permits/houston/fetch-houston-ereport.mjs` | `transform/permits/v2/houston-ereport-to-csv.py` |
| Houston weekly Web eReport 2014-2025, Internet Archive copies | `capture/permits/houston/fetch-wayback-houston.mjs`, `verify-wayback-schemeless.mjs` | `transform/permits/v3/houston-wayback-to-csv.py` |
| Houston eReport files on the live archive page | `capture/permits/houston/fetch.py` (URL-list fetcher), `post.py` (one POST with a receipt) | `transform/permits/v5/ereport-live.py` |
| Houston Online Sold Permit Search (WebFOCUS report) | `capture/permits/houston/fetch-houston-soldpermits.py` | `transform/permits/houston_soldpermits_parse.py`, `v4/count-houston-soldpermits.py`, `v4/houston_addr.py` |
| Houston Planning layers (single- and multi-family 2015-2024, sidewalk 2020-2023), Harris County Engineer IssuedPermits and Culvert_Permit_History, H-GAC septic permits, address points | `capture/permits/arcgis/fetch-arcgis.mjs` | `transform/permits/v3/spatial-join.mjs`, `v4/count-houston-arcgis.py`, `v5/count-culvert.py` |
| Pasadena, Baytown, Katy, Deer Park, La Porte (Tyler EnerGov) | `capture/permits/energov/v2/` (published harvests), `capture/permits/energov/` (current), `extra-tokens.py` | inside the v3 and v5 transforms |
| League City (Tyler EnerGov) | `capture/permits/energov/fetch-energov-streets.mjs` | `transform/permits/measure-new-sources.mjs` |
| TWDB water-well reports (state download) | one file download | `transform/permits/v4/twdb-extract.py`, `v4/twdb-link.mjs` |
| Bunker Hill Village and Spring Valley Village reports to 2024 | `capture/permits/houston/fetch.py` (the URL-list fetcher of the v5 script set; the URL lists were not kept) | `transform/permits/v5/count-city-reports.py`, `v5/build-v5-inputs.py` |
| Spring Valley Village monthly reports from 2025-01 | `capture/permits/spring-valley/spring-valley-harvest.mjs` | `transform/permits/spring-valley-rows.mjs` |
| Piney Point Village inspection results | `capture/permits/piney-point/piney-point-harvest.mjs` | `transform/permits/piney-point-rows.mjs` |
| Jersey Village (Vertexplans): blocked, probe only | `capture/permits/probes/vertex-probe.mjs` | none |

## Pacing that held

| Source | Setting | Measured |
|---|---|---|
| HCAD downloads | One request at a time, 3 s apart (robots Crawl-Delay 3) | 660 MB in about 6.5 min |
| Tyler EnerGov public search | 1 connection, 2,000 to 2,500 ms between requests; gap doubled on HTTP 429, stop after three; stop on 401, 403 or a challenge page | |
| ArcGIS layers | 1 request at a time, 2,500 ms apart, OBJECTID ranges | Harris County Engineer layer: 1,079,535 rows |
| Houston weekly files and report pages | 1 connection, at least 1.5 s apart | |
| Internet Archive | 1 request at a time, at least 3 s apart, backoff 2 to 30 min on "Temporarily Offline" and 5xx | |
| Spring Valley Village (CivicPlus) | At least 10 s apart (robots Crawl-delay 10) | |
| Permits v1 conversion | | Transform 28 min, hash 2 h 47 min, CAR validate 32 min, export tables 4 min |

## Reuse notes

- **Texas appraisal district bulk files.** One zip gives the roll, owners, deeds and the district's copy of
  every agency's permits, all keyed by the account number. Use the district's permit copy only for cities whose
  own source cannot be mined, and for years before the city's source starts.
- **EnerGov result window.** A query serves its first 10,000 hits and ignores date and type filters. Search one
  street name at a time; for a city that straddles counties, use the roll's streets in the ZIPs the city shares
  with the county.
- **Links without a ZIP.** A unique house number and street is not enough across a county this large: 71% of
  Katy's no-ZIP links were wrong. Require the ZIP, or check the taxing city or the distance
  (`transform/permits/harris-link-rules-v7.mjs`).
- **Extending a published group without its inputs.** `transform/permits/build-permits-v6.mjs` reads the
  published archive, re-emits every property unchanged and appends new records, so property CIDs stay the same.
- **Archived city reports.** When a city's own report archive is gone, the Internet Archive copies are the
  city's own files; fetch them in raw (`id_`) mode and cite the schemeless Wayback URL.

## Not saved, and why

| Script | Reason |
|---|---|
| `repair/harris-tx/fetch.mjs`, `prepare-parcels.py`, `scripts/run-convert.mjs` (HCAD download, parcel reprojection, full County conversion) | Never committed to the retired repo and no copy was found on the work machine. What they did is described in Runs and in the findings |
| Permit transforms v2 and v4, and the v4 probe copy that dumped its account set (`v4-transform-dump-have.mjs`) | Superseded by v3 and v5; built no published group |
| `HOUSTON-NOTES.md` and the v3 to v5 findings files | Not found; their counts survive in the Atlas pull requests and are merged into the findings |
| Uncommitted changes of the runner (`convert.mjs`, `publish.mjs`, uploaders) | Kept only as a diff whose base commits are gone; see `pipeline/county-repair-job/README.md` |
| The unmodified Oracle runtime, raw captures, street lists, archives, tables, logs, run state | Not code, or forbidden by the collection rule |

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above and imports pointed at
their new places. Each JavaScript file passes `node --check` and each Python file parses; nothing was re-run
against the sources. Scripts from the retired repo keep their comments, so a comment that says `repair/...`
means a folder under `HARRIS_REPAIR_DIR`.

Where the code came from: `transform/harris-tx*`, `engine.mjs` and `fl-statewide/transform.mjs` from the
archive of the retired `county-repair-job` repo; `capture/permits/` and `transform/permits/` from the Oracle
run's county folder (`counties/harris-tx/harvest` and `archive-scripts/v2` to `v5`, team kit 0.203.0);
`capture/permits/arcgis/fetch-arcgis.mjs`, `pipeline/permits/check-permits.mjs` and
`pipeline/merge-county-cars.mjs` from the shared scripts of the same retired repo;
`pipeline/county-repair-job/` from that repo's `main`. `transform/fl-statewide/counties.mjs` is a stub.
