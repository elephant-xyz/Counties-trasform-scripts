# Wake County, NC

What was mined for Wake (FIPS 37183), from which sources, and the scripts that did it. Work ran from 2026-11-26 to 2026-12-02.

| Data group | Source | Result |
|---|---|---|
| County | Wake County GIS parcels and the assessor bulk extracts on wake.gov (superset of the earlier county run) | 439,550 parcels, with owners, sales and tax years 2019, 2023 and 2026 |
| Permits | 25 permit sources: town and county portals, open-data layers, Wake Tax permit workbooks, archived town reports (see `docs/wake-sources.yaml`) | v13: 2,286,748 permit links on 399,199 properties (87.2%), Atlas PR 244 |
| Permits, v14 | v13 + dated rows of recheck snapshot 20261201-0315 + dated rows of dates-fill snapshot 20261202-0906 | In progress on 2026-12-02: about +40,300 links and 401,693 properties (87.7%) |

Every release v3 to v13 is listed in `docs/wake-county-findings.md`.

## Layout

| Folder | Holds |
|---|---|
| `capture/county/` | County GIS and assessor extract fetchers |
| `capture/permits/` | Permit fetchers: ArcGIS layers, Tyler EnerGov Self Service (Raleigh, Wake County, Morrisville), eSuite (Apex, Fuquay-Varina, Wake Forest, Holly Springs), seed blocks from the published county archive |
| `capture/energov-aws/` | The same EnerGov client packaged for an AWS run (used when the portals answered 403 to the mining Mac) |
| `capture/gap-search/` | Per-town searches for properties still without permits (rounds v9, v11, v12). Each folder is one town; the scripts that produced candidates or numbers in the findings are kept, probes are not |
| `transform/county/` | County transform (`transform.mjs`, `assessor.mjs`, `engine.mjs`) and the owner, sales and tax additions |
| `transform/permits/` | Permit superset builder (`transform.mjs` with `sources.mjs`, `writer.mjs`, `published-pi.mjs`, `carlib.mjs`), the per-source candidate builders, linking (`links-v3.mjs`, `build-units.py`, `wake-repin-build.py`) and the handoff loaders (`v13-recheck-validate.py`, `v14-recheck-validate.py`, `v14-dates-candidates.py`) |
| `transform/linking-study/` | The study behind the strict link rule for permits without a PIN (address and point agree; 99.3-99.99% on permits that have a PIN) |
| `pipeline/` | Build order per release (`build-v1x.sh`, `finish-v1x.sh`), archive checks (`verify-car.mjs`, `verify-superset.mjs`), coverage reports |
| `pipeline/upload/` | Filebase upload: compress (`prep-v13.sh`), tables archive (`build-tables-car.mjs`), AWS route (`aws-push.sh`, `lambda_function.py`), direct RPC and S3 routes, pin check |
| `pipeline/handoff/` | Loading snapshots from the collection machine and pushing the coverage report |
| `docs/` | Sources catalog and findings |
| `tests/`, `fixtures/` | Round-trip test of the permit writer; a few sample rows of each input format |

No Restate workflow of the Oracle runtime was changed for Wake: the local runtime equals the bundled runtime of team kit 0.203.0, so there is no `workflows/` folder. The runtime was used only for its data folder (per-source `progress.json` for the coverage report).

## Settings

On the mining machine the scripts lived in one work tree: county code in `track-a/`, permit code in `track-b/scripts/`, gap searches in `track-e/`, the linking study in `track-d/`, uploads at the top and in `upload/`. Paths inside the scripts are relative to that tree; to run them, put each file back at its place in the tree (`capture/permits/*`, `transform/permits/*`, `pipeline/*.sh|.mjs|.py` go to `track-b/scripts/`).

| Variable | Meaning |
|---|---|
| `WAKE_WORK_DIR` | The work tree above (inputs, work folders, outputs) |
| `MINING_HANDOFF_DIR` | Checkout of the private handoff repository with the collection machine's snapshots |
| `REPORT_REPO_DIR` | Checkout of `prismteam-ai/meet-backfill-progress-report` (permit-sources catalog, report push) |
| `FILEBASE_ENV_FILE` | File that exports the team Filebase keys and bucket. Never commit it |
| `ELEPHANT_CLI` | Path to Elephant CLI 2 (default: `elephant-cli` on `PATH`) |
| `AWS_PROFILE` | AWS profile for the temporary upload bucket and Lambda in `pipeline/upload/aws-push.sh` |
| `SCRATCH_DIR` | Temporary folder for one gap-search script (default `/tmp`) |

## Runs

Permits, one release (v14 as the example):

1. Load the collection machine's snapshots: `pipeline/handoff/load-snapshot.sh` (dates-fill) and `transform/permits/v14-recheck-validate.py <snapshot> <local-csv-dir>` (recheck). The local CSVs (`county-parcels.csv`, the previous release's parcels and links) are exported from the previous release's tables with DuckDB.
2. `transform/permits/v14-dates-candidates.py`: dates-fill rows to premapped candidates. Only dated rows; a permit the previous release already holds dated is dropped.
3. `pipeline/build-v14.sh plan`: counts, and the PINs that need a seed block. Fetch missing seeds with `capture/permits/fetch-seeds.mjs` (retry with lower concurrency; the gateway fails about 10% on the first pass).
4. `pipeline/build-v14.sh write`: write every property and validate against the lexicon.
5. `pipeline/finish-v14.sh` with `EXPECT_ADDED` set: hash, archive validation, table export, re-read check, and the superset check against the previous release (no earlier link may be lost).
6. `pipeline/upload/prep-v13.sh` (compress and build the tables archive), then `pipeline/upload/aws-push.sh`; success is judged by `pipeline/upload/pin-check.sh`, not by the upload reply.
7. Atlas PR changing only `counties/NC/wake.json`.

County group: `capture/county/*` then `transform/county/transform.mjs`, the `add_*.py` steps, validate, hash and upload as above.

## Reuse notes

- Tyler EnerGov Self Service: the search keyword is a word-prefix match and date filters are ignored; slice by permit-number prefix and split any slice over the 10,000-result window. One paced client (6 s, 300-request batches, 20-minute rests); the portals return 401/403 when pushed.
- eSuite search rows carry no dates and repeat numbers across types: key by number and detail id.
- Wake County and Raleigh ArcGIS layers accept POST queries by PIN in batches of 200.
- Wake Tax Administration monthly permit workbooks date permits that town portals show undated; numbers are zero-padded, so compare normalized numbers (upper case, separators removed, leading zeros of each digit run stripped).
- Filebase drops the reply on large `dag/import` calls: use the AWS route and check `pin/ls`.

## Not in this folder

- Code written on the collection machine (the recheck and dates-fill collectors, `tools/dfill.py`, the snapshot publisher) lives on that machine and goes in a separate pull request from there.
- Superseded versions: `transform.v1`-`v5.mjs`, `transform-v10/v11/v12a.mjs`, `sources.v2.mjs`, `build-v4` to `build-v11` scripts and their resume variants, the per-release recheck scripts `v5` to `v11`, and one-off probes.
