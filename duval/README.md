# Duval County, FL

What was mined for Duval, from which sources, and the scripts that did it.

| Data group | Source | Result (published 2026-11-27) |
|---|---|---|
| County | Florida statewide cadastral layer (earlier run, Atlas PR 167) | 403,777 properties |
| Sales | Property Appraiser bulk files | 2,397,557 sales, 2,041,664 deeds |
| Tax | Property Appraiser certified roll | 800,519 rows (2026 and 2025) |
| Permits | City of Jacksonville Building Inspection Division "All Permits" map layer | 3,374,380 permits on 337,144 properties |
| Mortgage | Duval Clerk Official Records (Acclaim, or.duvalclerk.com) | Pilot only: 100 mortgages, 97 linked and validated; not published (lexicon gap) |

Atlas PRs: 175 (permits), 177 (county rebuild with sales and tax), 205 (permits linked without a parcel number).

## Layout

| Folder | Holds |
|---|---|
| `scripts/` | The appraiser page transform (older work, unchanged) |
| `capture/` | Source fetchers. Raw responses are stored byte for byte with a receipt per request |
| `transform/` | Raw files to lexicon records, plus the linking of permits to parcels |
| `pipeline/` | The order of steps for each run, and the Filebase upload |
| `mortgage/` | Mortgage data group: clerk index harvest, detail enrichment, S3 store, transform to the Mortgage group (see `mortgage/README.md`) |
| `docs/` | Sources catalog and findings (`duval-mortgage-findings.md` for mortgages) |
| `tests/`, `fixtures/` | A smoke test for the permit converter and its small sample; mortgage parser and offline replay tests (`tests/mortgage/`, `fixtures/mortgage/`) |

The County rebuild (`transform/rebuild_county.py`) also runs per parcel through the county pipeline: `../bulk/` (shared by every bulk-file county), with Duval's sources and steps in `../bulk/counties/duval-fl.json`.

No Restate workflow of the Oracle runtime was changed for Duval. These runs used the standalone scripts below, so there is no `workflows/` folder.

## Settings

The scripts read their locations from the environment. Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `DUVAL_WORK_DIR` | Work folder with `raw/`, `full/`, `county-rebuild/`, `county-published/` |
| `COUNTY_REPAIR_JOB_DIR` | Checkout of `prismteam-ai/county-repair-job` (pin check and `import-tables.mjs`) |
| `FILEBASE_ENV_FILE` | File that exports the team Filebase keys and bucket. Never commit it |
| `ELEPHANT_CLI` | Path to `elephant-cli` (default: the one on `PATH`) |

## Runs

Permits, first publication:

1. `capture/pilot_fetch.py`: a few pages, to check the source and the record shape.
2. `capture/harvest_bid.py`: the full layer, 1,824 pages, keyset pagination on `OBJECTID`, resumable.
3. `transform/extract_identity.py`: parcel identity and seed blocks from the published `county` archive.
4. `pipeline/full_pipeline.sh`: convert (`transform/convert_permits.py`), validate, hash, validate the archive, export tables.

County rebuild (sales and tax):

1. Download the Property Appraiser bulk files by hand from the data offerings page into `raw/pa-bulk/`.
2. `pipeline/county_pipeline.sh`: `transform/rebuild_county.py`, then validate, hash, export.

Permits without a parcel number:

1. `capture/fetch_points.py`: the City's point for each such record, plus a validation sample.
2. `transform/link_no_re.py`, then `transform/link_v2.py`: link by shared address ID, by point inside exactly one parcel, or by exact address. A link is kept only when it names exactly one parcel.
3. `pipeline/pipeline_v2.sh`: add the links (`transform/add_links_v2.py`) and rebuild the archive.

Upload, any group: `pipeline/upload_group.sh` with `CAR`, `TABLES`, `ROOT`, `TROOT` and `GROUP` set.

## Reuse notes

- **ArcGIS layer behind a map proxy.** The harvest posts to the map page's proxy with the map page as `Referer`. Keyset pagination on `OBJECTID` against a frozen maximum gives a stable snapshot.
- **Rebuilding a group without changing property CIDs.** `rebuild_county.py` and `convert_permits.py` re-emit the published seed blocks unchanged, so new records attach to the same properties.
- **Large archives on Filebase.** A server-side copy drops the `import=car` metadata. `upload_group.sh` sends the local archive straight to the `import/` key, and pins the tables root with the archive's blocks.
- **Linking by location.** Point-in-parcel was right in 99.75% of 12,346 test cases where the point fell in exactly one parcel. It added little here because the City had not located most of the records without a parcel number.

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above. After that change these were run again from this folder and compared with the original output:

| Script | Test | Result |
|---|---|---|
| `transform/convert_permits.py` | One full page of 2,000 source records | 1,717 of 1,879 permits identical to the published ones. The other 162 differ only in completion and close date, because the bulk-stamp rule for those dates looks at the whole dataset |
| `transform/link_v2.py` | The full linking run | All 2,811 links identical: same permit, parcel and method |
| `transform/rebuild_county.py` | The 30 pilot parcels (`--pins`) | All 30 properties identical file for file |

`tests/smoke_convert.sh` converts the fixture in `fixtures/` (120 source records from one harvested page, with owner names, project contact and comments blanked) and checks the counts: 118 permits on 99 properties.

Not run again, syntax-checked only: the capture scripts, `transform/extract_identity.py`, `transform/link_no_re.py`, `transform/add_links_v2.py`, and everything in `pipeline/`. `upload_group.sh` is the county upload script with the archive, tables and group turned into settings. The three `pipeline/*_pipeline*.sh` files still carry Duval's snapshot date and schema CIDs.
