# Gwinnett County, GA

What was mined for Gwinnett (FIPS 13135) from 2026-11-24 to 2026-12-01, from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County | Board of Assessors "Property Ownership Database" ZIP (2026 tax digest roll and CAMA workbooks) | 315,343 of 315,343 properties (100%) |
| Sales | The same roll: up to three sales per parcel with deed book and page | 846,145 sales on 304,606 properties |
| Tax | The same roll: 2026 appraised and assessed values | One tax year (2026); no levy amounts |
| Permits | County weekly reports, county Accela, county septic layer, Lilburn, Peachtree Corners, Snellville | 406,255 permits on 215,931 properties (68.5%) |

The denominator is the 2026 tax digest ownership roll (315,343 real-property parcels; the county GIS parcel layer
has 309,555). Exact counts, gaps and blocked sources are in
[`docs/gwinnett-county-findings.md`](docs/gwinnett-county-findings.md); every source, its platform and its access notes
are in [`docs/gwinnett-sources.yaml`](docs/gwinnett-sources.yaml).

Atlas PRs: County and first permits 169; permits 194, 221, 235, 240, 254 (each replaces the one before).

## Layout

| Folder | Holds |
|---|---|
| `capture/county/` | Pager for the GIS Tax Master table (captured, not read by the County transform) |
| `capture/permits/` | One folder per source: `county-weekly-reports/`, `county-accela/`, `lilburn-energov/`, `arcgis/` (Peachtree Corners layers, county septic layer), `snellville/` (live and archived reports, OCR), `internet-archive/` (capture listings and the serial queues) |
| `transform/` | `gwinnett-ga/` (County group), `gwinnett-ga-permits*/` (permit builds), the two shared modules `engine.mjs` and `permits-common.mjs`, and `linking-study/` (the measurements behind the address link rules) |
| `pipeline/` | `county/` (validate and hash the County group), `permits/` (full-run launcher, disk guards, the last build's configuration), `repair-job/` (generic runner and publisher these builds used), `oracle-publish/` (the last publish) |
| `workflows/` | The Oracle runtime port of the permit work (team kit branch, not merged). See [`workflows/README.md`](workflows/README.md) |
| `docs/` | `gwinnett-sources.yaml`, `gwinnett-ga-permit-sources.yaml` (the catalog as it stood for the file-based builds), `gwinnett-county-findings.md` |

There is no top-level `tests/` or `fixtures/` folder. The only tests are those of the runtime port
(`workflows/runtime/tests/`), with synthetic fixtures beside them. No sample capture is saved.

## Which transform built which published group

| Atlas PR | Date | Built by | Result |
|---|---|---|---|
| 169 | 2026-11-25 | `transform/gwinnett-ga/transform.mjs` (County) and `transform/gwinnett-ga-permits/transform.mjs` (permits v1) | County 315,343 properties; permits 44,924 on 34,318 properties |
| 194 | 2026-11-27 | permits v2 (not saved, see below) | 125,127 permits on 82,034 properties |
| 221 | 2026-11-28 | `transform/gwinnett-ga-permits-v3/transform.mjs` | 143,225 permits on 91,669 properties |
| 235 | 2026-11-30 | `transform/gwinnett-ga-permits-v3/transform.mjs` | 189,596 permits on 110,779 properties |
| 240 | 2026-11-30 | `transform/gwinnett-ga-permits-v4b/transform.mjs` (runs v4 with `--aca-closed`) | 330,422 permits on 189,222 properties |
| 254 | 2026-12-01 | the same v4b, with more Accela years collected | 406,255 permits on 215,931 properties (current) |

Versions kept and dropped:

- **v1** is kept: every later version imports its `classify()`, and it built the permits in Atlas 169.
- **v2** `transform.mjs` is not saved. v3 starts as a copy of it and reads every v2 source. Its `parse-pdfs.mjs` was
  byte-identical to v3's.
- **v3** is kept: it built Atlas 221 and 235, the linking study imports its `addrKey` and `looseKey`, and its folder
  holds the two report parsers (`parse-pdfs.mjs`, `parse-snellville.mjs`). v3's `parse-pdfs.mjs` reads the v1 report
  layout too, so v1's parser is not saved.
- **v4** and **v4b** are the working code. v4b is a wrapper that runs v4 with `--aca-closed`; the septic layer is read
  when `<source dir>/septic` exists.

## Settings

The scripts read their locations from the environment. Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `GWINNETT_REPAIR_DIR` | Work folder with one run folder per build: `gwinnett-ga/source/xlsx/` (the roll as TSV), `gwinnett-ga-permits/`, `gwinnett-ga-permits-v2/`, `-v3/`, `-v4/`, `-v4b/`, each with `source/`, `work/`, `convert-sample/`, `convert-full/` and `permits-config.json`. Disk checks measure the disk this folder is on |
| `GWINNETT_COUNTY_SOURCE` | Optional. Folder of the roll TSVs when it is not `$GWINNETT_REPAIR_DIR/gwinnett-ga/source/xlsx` |
| `ELEPHANT_CLI` | `elephant-cli` binary for the file-based builds (1.58.1 was used) |
| `EXPORT_CLI`, `ELEPHANT_CLI_LARGE_CAR` | Optional. A newer build used only for `export-tables` on large archives |
| `REPAIR_JOB_DIR` | Optional. Folder of `pipeline/repair-job` with its `node_modules` (default: that folder) |
| `PERMITS_HEAP_GB`, `PERMITS_MIN_FREE_GB`, `MIN_GB` | Node heap for a permits conversion (default 8), free-disk floor before a full run (default 60; 72 was used), and the disk guard's pause level |
| `ATLAS_DIR`, `ATLAS_WORKTREES` | Checkout of `elephant-xyz/atlas` with an `upstream` remote, and the folder for per-county worktrees |
| `ATLAS_GIT_USER`, `ATLAS_GIT_EMAIL` | GitHub account and commit email of the person publishing |
| `FILEBASE_ENV_FILE` | File that exports `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`. Mode 0600, never commit it |
| `ELEPHANT_CLI_V2` | Elephant CLI 2 binary for the last publish (build 94db3af was used) |
| `GWINNETT_GROUP_DIR`, `GWINNETT_PUBLISH_DIR` | Last publish: the group folder the transform wrote, and the folder the CAR and tables are written to |

`pipeline/repair-job/publish.mjs` and the files under `atlas-upstream/` read further optional tuning variables
(`PUBLISH_*`, `ATLAS_*`, `FILEBASE_RPC`, `AWS_CLI`); they are listed at the top of each file.

Tools: Node 22 or later, `npm install` in `pipeline/repair-job` (DuckDB and IPLD packages), Python 3, `pdftotext`
(poppler) for the report parsers, `curl`, and on macOS `swiftc` to build the OCR helper
(`swiftc -O capture/permits/snellville/ocr/ocr-pdf.swift -o capture/permits/snellville/ocr/ocr-pdf`).

## Runs

County, Sales and Tax (Atlas 169):

1. Download `tax_assessor_property_ownership_data.zip` (URL in the sources catalog) and unzip it.
2. `transform/gwinnett-ga/xlsx2tsv.py <in.xlsx> <out.tsv>` for `2026 Property Ownership`, `CamaFull_Improv` and
   `CamaFull_Land`, into `$GWINNETT_REPAIR_DIR/gwinnett-ga/source/xlsx/`.
3. `node transform/gwinnett-ga/transform.mjs <xlsx-tsv-dir> <out-dir> --zip-shards 10`: one ZIP per property, in 10
   shards (about 40 small files per property did not fit the disk as folders).
4. `pipeline/county/validate-shards.sh <work-dir> <inputs-subdir>`: `elephant-cli validate` on every shard in parallel.
5. `pipeline/county/hash-gates.sh <work-dir> <inputs-subdir> <car> <need-gb>`: hash to one CAR, validate the CAR,
   export tables, check one property ID per row.
6. Upload and Atlas PR. How the County archive was uploaded is not recorded in the saved files; the PR says both
   roots were pinned on Filebase and the single-file CARs were read back.

Permits, file-based builds (Atlas 169 to 235):

1. Capture each source (table below) into `$GWINNETT_REPAIR_DIR/<build>/source/`.
2. Parse the reports: `node transform/gwinnett-ga-permits-v3/parse-pdfs.mjs <pdf dir> <permits-raw.ndjson>` and
   `node transform/gwinnett-ga-permits-v3/parse-snellville.mjs <snellville dir> <permits-raw.ndjson>`.
3. `node pipeline/repair-job/repair/permits/run-convert.mjs <build> --sample 25`, then `--full`
   (`pipeline/permits/launch-full-v2.sh` waits for free disk and starts the disk guard). It reads
   `$GWINNETT_REPAIR_DIR/<build>/permits-config.json`, runs the transform, validates, hashes, exports tables and checks
   that every permit hangs off the property ID the County group publishes.
4. `node pipeline/repair-job/publish.mjs <build> --apply`: upload to Filebase, pin, and open the Atlas PR on branch
   `repair/ga-gwinnett` (Atlas 194, 221, 235).

Permits, last builds (Atlas 240 and 254, through Oracle):

1. Captures as above; the Accela collector kept running between the two builds. A source cut holds every source and
   only the Accela years with a `DONE.json`.
2. `node transform/gwinnett-ga-permits-v4b/transform.mjs <source cut> <group dir>`.
3. `pipeline/oracle-publish/run-steps-1-4.sh`: validate the folder, hash, validate the CAR, export tables
   (Elephant CLI 2, packed layout).
4. Upload: `elephant-cli upload` for the archive; Filebase refused the tables CAR ("missing blocks its DAG requires"),
   so the tables root, the seven parts and the archive's blocks went up as one CAR through `dag/import`; then the CAR
   was added as one file and read back. These upload commands were run by hand and are not saved as a script. The
   same step exists as code in `hillsborough/pipeline/tables_full_car.py` and `dag_import.py`.

## Permit sources

| Source | Capture | Transform |
|---|---|---|
| County weekly "Permits Issued" PDFs, 2022-2026 (county site) | `capture/permits/county-weekly-reports/fetch-permit-pdfs.mjs` | `parse-pdfs.mjs`, then the permit transform |
| County weekly PDFs, 2010-2021 (Internet Archive raw captures; the county URLs return 404) | `fetch-wayback-bld.mjs`, `refetch-wayback-schemeless.mjs` in the same folder | the same |
| County Accela Citizen Access, building cases by case-number prefix | `capture/permits/county-accela/fetch-aca-cases.mjs` | permit transform (`aca/grid`, `aca/detail`) |
| County septic tank records layer | `capture/permits/arcgis/fetch-layer.sh` with `get.sh` | permit transform (`septic/`) |
| City of Lilburn EnerGov public search | `capture/permits/lilburn-energov/fetch-energov.mjs` | permit transform (`lilburn/`) |
| City of Peachtree Corners monthly ArcGIS layers, 2018-2021 | `capture/permits/arcgis/fetch-arcgis.mjs` | permit transform (`peachtree-corners/`) |
| City of Snellville monthly reports (city site and Internet Archive), scanned | `capture/permits/snellville/` (`fetch-live-list.mjs`, `fetch-wayback-list.mjs`, `salvage-truncated-pdf.py`, `ocr/`) | `parse-snellville.mjs`, then the permit transform |
| Internet Archive listings of every city's documents and portals | `capture/permits/internet-archive/` (`cdx-domains.sh`, `cdx-prefix.sh`, `archive-queue*.sh`) | none (search for sources) |

Blocked and paper-only cities are listed in the findings.

## Pacing that held

| Source | Setting | Measured |
|---|---|---|
| County Accela | One connection, one request at a time, 2 s apart (`--delay-ms 2000`) | The portal answers HTTP 429 with `Retry-After: 300`, which is honoured; the gap widens after each 429 or 5xx |
| Internet Archive | One connection to the host across all jobs (the serial queues), 1.5 to 3 s apart | Captures cut at 1 MiB by the crawler are salvaged page by page |
| Lilburn EnerGov | 1.5 s between pages of 100 | No refusals |
| Peachtree Corners ArcGIS | 1.2 s between pages | No refusals |
| County site PDFs and GIS | 1 to 1.5 s between requests | No refusals |

## Reuse notes

- **Accela with no date search.** The General Search "Permit Number" field matches by prefix, so `BLD<year>-NNNN`
  lists ten case numbers per request with no login. A year ends after 300 empty numbers past the last hit.
- **Archived PDFs.** Cite the URL actually fetched. The lexicon URL pattern refuses `https:` inside a path, so the
  Internet Archive capture is fetched in its scheme-less form (`.../web/<ts>id_/www.example.com/...`).
- **County CMS prefix.** The county site puts a short script snippet before the PDF bytes; keep the file from the
  first `%PDF`.
- **Scanned reports.** macOS Vision OCR (`ocr/ocr-pdf.swift`) gives text boxes with positions; rows are rebuilt from
  them. A row whose only match is a street one OCR edit away stays unlinked.
- **Address links.** Each rule links only when it names exactly one roll parcel, and was measured against permits
  with a printed parcel number before use (`transform/linking-study/`). Every permit records its rule in
  `links.ndjson.gz`.
- **Identity.** A permits build never rebuilds the property: `permits-common.mjs` runs the County transform for the
  parcels that have permits, so the property ID is the published one.

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above and script-to-script paths
pointed at this layout. No logic was changed. Defaults that named a location on the mining machine are gone, so
`publish.mjs` now takes `ATLAS_DIR`, `ATLAS_WORKTREES`, `ELEPHANT_CLI`, the git identity and `FILEBASE_ENV_FILE` from
the environment only, and finds the AWS CLI through `AWS_CLI` or `PATH`. The publish hold note in
`pipeline/repair-job/config/transforms.json` lost a person's first name. Syntax was checked (`node --check`, `python3 -m py_compile`,
`bash -n`); they were not run again from this folder.

## Where the code came from

| Part | Origin |
|---|---|
| `transform/` (except `linking-study/`), `capture/county/`, `fetch-permit-pdfs.mjs`, `pipeline/county/*.sh` | `transforms/` of the retired `prismteam-ai/county-repair-job` working copy (uncommitted there), archived on the mining machine |
| Other `capture/permits/` scripts, `transform/linking-study/`, `pipeline/permits/` | The builds' `repair/gwinnett-ga-permits-v2`, `-v3`, `-v4` `scripts/` folders, moved into the Oracle runtime's artifacts on 2026-12-01 |
| `pipeline/repair-job/publish.mjs`, `import-dag.mjs`, `import-tables.mjs`, `repair/check-ids.mjs`, `atlas-upstream/`, `package.json` | `prismteam-ai/county-repair-job` at commit `8ea2b25`. Generic over counties; only what the Gwinnett builds called is copied. `atlas-upstream/` is that repository's copy of `elephant-xyz/atlas` scripts (commit in `UPSTREAM_COMMIT`) |
| `pipeline/repair-job/repair/permits/run-convert.mjs`, `check-permits.mjs` | The same repository's `repair/permits/` folder (never committed there), from the copy kept in the Oracle runtime |
| `pipeline/repair-job/config/` | The Gwinnett entries of the repair job's `config/counties.json` and `config/transforms.json` |
| `pipeline/oracle-publish/run-steps-1-4.sh` | The Oracle runtime's publish folder of job `permits-20261201` |
| `workflows/runtime/` | Team kit branch `oracle/gwinnett-ga-permits` (0.206.0), soofi-xyz-team-kit pull request 470 |
