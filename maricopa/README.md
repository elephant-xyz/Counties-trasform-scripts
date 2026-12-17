# Maricopa County, AZ

What was mined for Maricopa (FIPS 04013) from 2026-11-23 to 2026-12-02, from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County | Maricopa County Assessor free bulk files: Secured Master, Residential Master, Sales Affidavits, Parcels shapefile | 1,762,180 properties (every parcel on the Secured Master) |
| Sales | Sales Affidavits (last affidavit per parcel) plus the last recorded deed on the Secured Master | 1,705,674 properties with a dated sale (1,708,625 sales) |
| Tax | Secured Master values, valuation year 2027 | Tax record on all but 1 property. A second record for 2026 is written by the transform but not published |
| Permits | 26 source labels: 12 cities, the county and one state registry (see below) | Published (Atlas 256): 2,345,105 permits on 789,843 properties. Atlas 261 (open on 2026-12-02): 2,362,713 permits on 794,331 properties |

The denominator is the Assessor's 2025 Abstract: 1,740,754 real property parcels. The Secured Master lists
1,762,180 (1.2% more). Exact counts, gaps and what was not obtained are in
[`docs/maricopa-county-findings.md`](docs/maricopa-county-findings.md); every source, its vendor and its access
notes are in [`docs/maricopa-sources.yaml`](docs/maricopa-sources.yaml) and
[`docs/maricopa-permit-sources.yaml`](docs/maricopa-permit-sources.yaml).

Atlas PRs: County 171, 209; Permits 171, 226, 241, 243, 256, 261 (open).

## Layout

| Folder | Holds |
|---|---|
| `capture/county/` | Assessor bulk download, the Parcel_Data_View 2026 layer fetcher, and the profile scripts that gave the counts in the sources catalog |
| `capture/permits/accela/` | Accela Citizen Access date-window harvester, its slow variant for Tempe, the one-at-a-time queue and the watchdog |
| `capture/permits/phoenix-pdd/`, `energov/`, `internet-archive/`, `layers/` | Phoenix PDD export, Buckeye EnerGov keyword harvest, Internet Archive report copies, ArcGIS and Socrata layer fetchers |
| `capture/permits/probes/` | The probe scripts behind the blocked and "nothing found" entries in the permit catalog |
| `capture/permits/shared/` | The two generic layer fetchers of the retired county-repair-job runner that the first two permit builds used |
| `transform/` | `engine.mjs` and `permits-common.mjs` (shared record writers), `maricopa-az/` (County group), `maricopa-az-permits*/` (permit transforms v1 to v6), `reports/` (readers for city permit reports), `link/` (join preparation and join measurements) |
| `pipeline/` | Run order per build: `county/`, `permits-v1` to `permits-v7`, `publish/` (tables pin and block-size scan), `shared/` (ID and permit checks, CAR merge) |
| `workflows/` | No bundled runtime file was changed for Maricopa. The README there says how that was checked |
| `docs/` | Source catalogs and findings |

There are no tests or fixtures: the run had no Maricopa-specific tests, and no small sample capture was kept apart
from the full captures (see "State of these scripts").

## Settings

The scripts read their locations from the environment. Nothing here holds a credential. Install the Node
packages once with `npm ci` in this folder (Node 22 or later; DuckDB with the spatial extension).

| Variable | Meaning |
|---|---|
| `DATA_DIR` | Data root of the Oracle runtime. Used by the County scripts, the Accela harvests, the transforms and the v6/v7 pipeline. Layout below |
| `COUNTY_REPAIR_JOB_DIR` | Root of the earlier work layout (`repair/<slug>/...`) that the v1 to v5 permit scripts and the join scripts still read. Mapping below |
| `PERMITS_WORK_DIR` | Work folder of one permit build (holds `source/`). The Phoenix fetcher and the probe scripts write under it |
| `MARICOPA_SCRATCH_DIR` | Scratch folder of `transform/link/evaljoin.mjs` and `relink-address-points.mjs`; must hold `parcels-geom.parquet` (APN and WKB polygon, from `prepared/geom.parquet`) |
| `ELEPHANT_CLI` | Path to `elephant-cli`. Permits v5 to v7 and `pipeline/county/merge-parts.sh` used Elephant CLI 2 build `94db3af`; the County part runner used 1.58.1 |
| `ELEPHANT_CLI_V1` | Path to elephant-cli 1.58.1, used by the v1 to v4 permit runners. `EXPORT_CLI` and `ELEPHANT_CLI_LARGE_CAR` optionally name a build that reads archives of more than 2^24 blocks |
| `FILEBASE_ENV_FILE` | File that exports `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`. Mode 0600, never commit it |
| `ACA_TODAY`, `ACA_SKIP`, `ACA_FLOOR_YEAR` | Accela queue: newest window date, agencies to skip (`"QC AVONDALE PARADISEVLY"`), oldest year (default 1990) |
| `VER` | Build name for `pipeline/permits-v7/build.sh` and `upload-rest.sh` (default `permits-v7`; `permits-v6` repeats Atlas 256) |
| `FLOOR_GB`, `PART_GB` | Free-disk floor and per-part need of the part runners |

`DATA_DIR` layout:

| Path | What |
|---|---|
| `artifacts/appraisal/maricopa-az/county/source/` | Bulk ZIP files with receipts, `prepared/*.parquet`, `pdv2026/` |
| `artifacts/appraisal/maricopa-az/county/convert-full-packed/` | The published County archive and tables |
| `artifacts/permits/maricopa-az/v1` ... `v5` | Permit build folders: `source/`, `source-cut/`, `join/`, `derived/`, `county-tables/`, `permits-config.json` |
| `artifacts/permits/maricopa-az/v3/source/<city>/grid` | Live Accela harvest (Chandler, Goodyear, Peoria) |
| `artifacts/permits/maricopa-az/v5/source/tempe-epermits/aca/grid` | Live Tempe ePermits harvest |
| `artifacts/permits/maricopa-az/v6/source-cut`, `v7/source-cut` | Frozen source cuts of the v6 and v7 builds |
| `runs/maricopa-az/<build>/build-a/` | Transform output |
| `groups/maricopa-az/<build>/property_improvement/` | The group directory that is hashed |
| `publish/maricopa-az/<build>/property_improvement/` | CAR, tables, upload and read-back records |
| `logs/maricopa-az/` | Harvest and watchdog logs and pid files |

`COUNTY_REPAIR_JOB_DIR` mapping (the work was moved into the Oracle runtime on 2026-12-01):

| Old path under `COUNTY_REPAIR_JOB_DIR` | Now |
|---|---|
| `repair/maricopa-az/` | `$DATA_DIR/artifacts/appraisal/maricopa-az/county/` |
| `repair/maricopa-az-permits/`, `repair/maricopa-az-permits-v2/` ... `-v5/` | `$DATA_DIR/artifacts/permits/maricopa-az/v1/` ... `v5/` |
| `repair/check-ids.mjs`, `repair/merge-county-cars.mjs`, `repair/permits/*.mjs` | `pipeline/shared/`, `capture/permits/shared/` |
| `transforms/` | `transform/` |

To run a v1 to v5 script again, give it a folder with that `repair/` layout (links to the `DATA_DIR` folders are enough).

## Runs

County group (Atlas 171, then 209 with roll deeds):

1. `capture/county/fetch-bulk.sh <source dir>`: the four Assessor ZIP files, one GET each, with a receipt per file.
2. `transform/maricopa-az/prepare.mjs`: checks each ZIP against its receipt and writes `source/prepared/*.parquet`.
3. `pipeline/county/run-parts.mjs`: 18 parts of 100,000 parcels; each part is transformed
   (`transform/maricopa-az/transform.mjs`), hashed, CAR-validated, exported to tables and ID-checked
   (`pipeline/shared/check-ids.mjs`).
4. `pipeline/county/merge-parts.sh`: merges the part archives (`pipeline/shared/merge-county-cars.mjs`), validates the
   merged archive, exports tables and checks IDs. `pipeline/county/link-tables.sh` gathers the per-part tables for the
   permit checks.
5. Upload and Atlas page: done with `publish.mjs` of the retired runner (not saved, see "Reused code"). The tables
   root was pinned with `pipeline/publish/import-tables.mjs`.

2026 tax record (not published): `capture/county/fetch-pdv2026.mjs --prepare`, then steps 3 and 4 again.

Permits, current build (v6 transform; Atlas 256 and 261):

1. Harvest: `capture/permits/accela/aca-queue.sh` (Chandler, Goodyear), `tempe-slow.sh` (Tempe ePermits) and
   `watchdog.sh`. Peoria refresh:
   `node capture/permits/accela/fetch-aca.mjs https://devservices.peoriaaz.gov/devservices Building source/peoria-aca grid <from> <to> --window month --newest-first --delay-ms 6000`
   from `$DATA_DIR/artifacts/permits/maricopa-az/v3`.
2. `pipeline/permits-v7/cut.sh`: freezes the source cut (the previous cut plus every harvest window whose receipt is written).
3. `node transform/maricopa-az-permits-v6/transform.mjs <source-cut> $DATA_DIR/runs/maricopa-az/permits-v7/build-a/properties`.
4. `zsh pipeline/permits-v7/build.sh <atlas checkout>`: drop rules (`pipeline/permits-v6/derive.mjs`), validate the
   directory, hash, validate the CAR, export tables, `check-ids`, `check-permits`.
   `pipeline/permits-v6/compare-published.mjs` proves the update keeps every published permit.
5. `elephant-cli upload <car>`, then `zsh pipeline/permits-v7/upload-rest.sh`: pin check, the CAR added as one file
   and read back, tables upload (`pipeline/publish/import-tables.mjs` when Filebase refuses the partial tables CAR).
   `pipeline/publish/scan-car-blocks.mjs` checks that no block is over 2 MiB.

Which transform built which published group:

| Transform | Runner | Published as | Sources added |
|---|---|---|---|
| `maricopa-az-permits` (v1) | `pipeline/shared/run-convert.mjs` | Pinned 2026-11-24, replaced by v2 before the first Atlas page. Kept because every later version imports its `classify` and status tables | Mesa (Socrata), Scottsdale (ArcGIS table) |
| `-v2` | `pipeline/permits-v4/run-parts.mjs` (6 parts) | Atlas 171: 1,565,231 permits, 544,884 properties | Phoenix PDD export, Gilbert, unincorporated county layer, Peoria GIS layer, Tempe hub layer |
| `-v3` | `pipeline/permits-v3/cut-increment.sh`, then the part runner | Atlas 226: 1,878,381 permits, 649,468 properties | Buckeye EnerGov, Chandler and Peoria Accela, Internet Archive report copies (Glendale, Avondale, Tempe, Surprise, county), address join for retired or blank APNs |
| `-v4` | the part runner (12 parts) | Atlas 241: 2,131,822 permits, 739,295 properties | County weekly permit reports 2008 on, more Glendale reports, Mesa submittals, Scottsdale certificates of occupancy, Phoenix planning permits, state well registry, three more address rules, point-in-parcel join |
| `-v5` | `pipeline/permits-v5/run-cli2.mjs`, `derive-b.mjs`, `run-cli2-b.sh` | Atlas 243 (build b): 2,263,355 permits, 758,539 properties | Scottsdale My_Neighborhood layer, Mesa building inspections, County permit history points, Glendale BP505 reports 2003-2004, relink through county address points |
| `-v6` | `pipeline/permits-v7/` (with `VER`) | Atlas 256: 2,345,105 permits, 789,843 properties. Atlas 261 (open): 2,362,713 permits, 794,331 properties | Tempe ePermits; Chandler, Goodyear and Peoria read from the frozen harvest cuts |

Each version is a full copy of the one before it plus its additions, so `-v6` is the working code. v2 to v5 are
kept because a published group was built from each. The part runner was the same file in v2, v3 and v4 apart from
the build name; the v4 copy is saved.

## Permit sources

| Source | Capture | Transform or reader |
|---|---|---|
| Phoenix PDD "Issued Permit Data Search" CSV export, 1991 on | `capture/permits/phoenix-pdd/fetch-phoenix-pdd.mjs` | permit transform |
| Mesa (Socrata `dzpk-hxfb`), Scottsdale (`OpenData_Tabular/12`) | `capture/permits/shared/fetch-socrata.mjs`, `fetch-arcgis.mjs` | permit transform |
| Gilbert, unincorporated county, Peoria and Tempe layers | `capture/permits/shared/fetch-arcgis.mjs` | permit transform |
| Chandler, Goodyear, Peoria history (Accela Citizen Access) | `capture/permits/accela/` | permit transform (`acaCity`) |
| Tempe ePermits (self-hosted Accela), 2000-2018 | `capture/permits/accela/fetch-aca-slow.mjs`, `tempe-slow.sh` | permit transform v6 |
| Buckeye (Tyler EnerGov search API) | `capture/permits/energov/` | permit transform |
| Internet Archive copies of city reports: Glendale, Avondale, Tempe, Surprise, county 2009 and 2014-2016 | `capture/permits/internet-archive/` | `transform/reports/parse-glendale-hansen.py`, `parse-glendale-bp505.py`, `parse-glendale-missing.py`, `parse-wayback-xlsx.py`, `parse-surprise-pdf.py`, `parse-county-weekly.py` |
| County weekly permit reports, live archive, 2008 on | `capture/permits/layers/fetch-list.mjs` | `transform/reports/parse-county-archive.py` |
| Mesa submittals and inspections, Scottsdale certificates and My_Neighborhood, Phoenix planning permits, county permit history and address points, state well registry | `capture/permits/layers/` | `transform/reports/scottsdale-myn-records.py`, `transform/link/prep-v5.mjs` |
| Goodyear "Permitted Buildings" layer (measured, not used in a build) | `capture/permits/layers/fetch-arcgis.mjs` | `transform/reports/goodyear-pb-records.py` |

Linking (`transform/link/`): `spatial-join.py` and `spatial-join-v4.mjs` build the point-in-parcel lookups,
`prep-v5.mjs` builds the address-point and spatial lookups of v5, `evaljoin.mjs` measures a candidate source's join
and new parcels before it is added, `relink-address-points.mjs` and `probe-links.mjs` measured the extra link rules,
`coverage-by-city.mjs` and `profile-join.mjs` gave the per-city figures.

## Pacing that held

| Source | Setting | Measured |
|---|---|---|
| `aca-prod.accela.com` (Chandler, Goodyear) | One process for the whole host, 12 s between requests | HTTP 429 with Retry-After about 300 s at a 2 s gap; the limit is per address, across agencies |
| Peoria Accela (`devservices.peoriaaz.gov`) | 6 to 8 s between requests | 429 with Retry-After 260 to 300 s when faster; 13 monthly windows without a refusal at 6 s |
| Tempe ePermits | 120 s between requests, doubled to 300 s after a 429 | The third request within 5 s got 429; at 300 s the harvest makes one request every 5 minutes |
| Buckeye EnerGov | 2 s between requests, one street-name keyword at a time | About 9 keywords a minute; 879 keywords |
| Internet Archive | 2.5 s between requests, back off on 429 and 5xx | |
| County weekly report archive | 10 s (the site's Crawl-delay) | 784 files |
| ArcGIS and Socrata layers | 1.5 to 3 s between pages | |
| Assessor bulk files | One file at a time | About 650 MB at 0.4 MB/s, 30 minutes |

## Reuse notes

- **Accela by date window.** The anonymous General Search takes a date range and needs no login. The CSV export
  lists every record but has no address, so the grid pages are read instead. A fully collected agency-year is
  replayed from its receipts with no request. An agency whose search redirects to `Login.aspx` is not harvested.
- **One queue per host.** `aca-prod.accela.com` limits by address, so all agencies on it share one process.
- **EnerGov result window.** The search API serves only the first 10,000 hits and ignores date filters in the
  "All" search, so the harvest uses one keyword per street name and dedupes by case number.
- **Internet Archive copies.** Where a city's live site blocks scripts, the Archive's `id_` copies give the city's
  own file byte for byte. Each file has a receipt with the capture URL and hash; the live site is not contacted.
- **Large County archives.** 1.76 million parcels were converted in parts and merged into one CountyIndex, because
  loose folders would have needed about 116 GB. The merged archive has more than 2^24 blocks and needed a CLI build
  that reads that many.
- **Updates keep published permits.** Each permit build is compared with the published one by
  (parcel, request identifier); a build goes out only when every published pair is still there.
- **Link rules.** A permit is linked only when a rule names exactly one parcel. Each new rule was measured with
  `evaljoin.mjs` or `probe-links.mjs` first, and one rule that put a permit on two parcels was left out.

## Reused code

| Saved here | Came from |
|---|---|
| `pipeline/shared/check-ids.mjs`, `merge-county-cars.mjs`, `check-permits.mjs`, `run-convert.mjs`, `capture/permits/shared/` | `prismteam-ai/county-repair-job` (archived), `repair/` and `repair/permits/`. Only the files Maricopa called |
| `pipeline/publish/import-tables.mjs` | The same repository, root folder, commit `8ea2b25` |
| `pipeline/publish/atlas-upstream/` | `elephant-xyz/atlas` scripts at the commit named in `UPSTREAM_COMMIT`, with the local change to `transfer-roots.mjs` that the uploads ran with |
| `transform/engine.mjs`, `transform/permits-common.mjs` | The retired runner's `transforms/` folder (shared by its county transforms) |

Not saved: `convert.mjs` and `publish.mjs` of the retired runner. They served every county of that runner, the
copies that ran Maricopa's first publications had local changes that are no longer recoverable as files, and
publication now runs through the steps in `pipeline/permits-v7/`.

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above and tool paths pointed at the
files saved here. Every `.mjs` passes `node --check`, every shell script a syntax check and every Python file
compiles (2026-12-02). None was run again from this folder.

The v1 to v5 pipeline scripts and the `transform/link/` and `transform/reports/` scripts still carry the folder
names, lexicon keys and counts of the build they ran. The permit transforms read the County source through
`DATA_DIR`. The harvest scripts under `capture/permits/accela/` were still running on the mining machine when this
was saved; the copies here are the ones in use on 2026-12-02.
