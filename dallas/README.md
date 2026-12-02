# Dallas County, TX (FIPS 48113)

Code written while mining Dallas County in November–December 2026: the DCAD county rebuild with
tax-office levies, permit harvests for 25+ city portals, the linkers that tie permits to DCAD
accounts, the wave-by-wave build and upload pipeline, and the County Clerk deed-index lookups for
the sales gap.

Published through Atlas (all merged): elephant-xyz/atlas PRs 182 (county + permits, wave 1), 198,
218, 225, 232, 233, 247, 250 and 253 (permit waves 2–9). Counts and decisions per wave are in
[`docs/dallas-county-findings.md`](docs/dallas-county-findings.md) and
[`docs/dallas-wave-notes.md`](docs/dallas-wave-notes.md).

## Sources and data groups

| Group | Source | Code |
|---|---|---|
| `county` (760,355 properties) | DCAD data products (certified rolls 2022–2026 + current roll), anonymous ZIP GETs | `capture/fetch_dcad.sh`, `transform/build_full.py` |
| `county` tax | Dallas County Tax Office weekly TRW roll | `transform/trw_levy.py` |
| `county` sales dates | DCAD `DEED_TXFR_DATE` history; County Clerk deed index (`dallas.tx.publicsearch.us`) for the gap | `capture/clerk_*.mjs`, `transform/clerk_match.py`, `transform/clerk_resolve.py` |
| `property_improvement` (1,170,926 permits on 312,170 properties after wave 9) | City portals, one adapter per platform (table below) | `capture/*_harvest.py`, `transform/wave_normalize.py`, `transform/build_wave.py` |

Full catalog, per jurisdiction: [`docs/dallas-sources.yaml`](docs/dallas-sources.yaml) (the four
discovery tracks it was built from are in `docs/discovery/`).

### Permit adapters

| Platform | Cities | Capture | Reader in `wave_normalize.py` |
|---|---|---|---|
| Socrata open data | City of Dallas (2018+, delta and full), Dallas pre-2018 datasets | `capture/dallas_socrata_full.py` | `dallas-full`, `dallas-historical` |
| ArcGIS feature service | Irving (open data) | wave 1, `transform/permit_normalize.py` | — |
| Tyler EnerGov CSS | Grand Prairie, Mesquite, Coppell, Cedar Hill, Farmers Branch, Addison, Duncanville, DeSoto, DFW Airport, Glenn Heights | `capture/energov_harvest.py` (one adapter, all tenants) | per tenant |
| MyGov public portal | Wilmer, University Park, Rowlett, Lancaster | `capture/mygov_harvest.py` (address-seeded from DCAD situs) | per tenant |
| CityView portal | Carrollton (harvest not finished, not published) | `capture/cityview_harvest.py`, `capture/cityview_status_loop.sh` | `carrollton` |
| Granicus SmartGov | Sachse | `capture/smartgov_harvest.py` (anonymous parcel route) | `sachse` |
| MGO Connect | Irving (MGO), Lewisville | `capture/mgo_harvest.py` (own Chromium, signed in), `capture/mgo_watchdog.sh` | `irving-mgo`, `lewisville` |
| iWorQ | Sunnyvale, Cockrell Hill | `capture/iworq_harvest.py`, `capture/iworq_capture.py` (a person clicks Search past reCAPTCHA; the script pages) | `sunnyvale`, `cockrell-hill` |
| OpenGov location pages | Grapevine, Highland Park | `capture/opengov_capture.py`, `capture/hp_opengov_capture.py`, `capture/hp_opengov_page.js` (runs in a user Chrome tab) | `grapevine`, `highland-park` |
| CivicPlus CivicGov 4.0 | Balch Springs | `capture/civicgov_harvest.py` | `balch-springs` |
| Monthly PDF reports | Richardson | browser download (Akamai 403 to plain HTTP), `transform/richardson_parse.py` | `richardson` |

Linking (`wave_normalize.py`, `addr_std.py`): the DCAD account printed on the permit when its situs
agrees, else an exact unique standardized situs address. Ambiguous or conflicting permits stay
unlinked. Re-match passes for permits left unlinked: `transform/dallas_rematch.py` (City of Dallas,
wave 7) and `transform/city_rematch.py` (other cities, wave 8).

## Run order

Each permit wave builds on the published tables of the wave before it and keeps every published record
byte-identical (no property CID changes).

1. **Published base.** `capture/fetch_car.sh` / `capture/fetch_tables.sh` / `capture/fetch_blocks.py` pull
   the current archive, tables and blocks; `transform/published_lib.py` turns a published property back
   into its entities (`tests/test_reconstruct.py <account> <dir>` rebuilds one property from the published blocks).
2. **County (wave 1 only).** `capture/fetch_dcad.sh`, `transform/trw_levy.py`, then
   `pipeline/full_build.sh` (runs `transform/build_full.py county` and `property_improvement`, then
   `pipeline/stage1_full.sh` for both) and `pipeline/gate_full.sh`.
3. **Capture** one source with its adapter (table above). Measured pacing is in the sources catalog.
4. **Normalize and link**, one source at a time:
   `WAVE=waveN BASE_PI_TABLES=out/waveN-1/dallas-property_improvement-tables python transform/wave_normalize.py <reader>`
5. **Build:** `WAVE=waveN BASE_PI_TABLES=… BASE_PI_KEY=<previous PI schema CID> OUT_SEED_SCHEMA=<CID> OUT_PI_SCHEMA=<CID> python transform/build_wave.py property_improvement`
   (exact commands for every wave are in `docs/dallas-wave-notes.md`).
6. **Stage 1:** `pipeline/stage1_wave.sh <atlas county page>`: validate → hash (packed) → validate CAR →
   export-tables onto a copy of the Atlas page, then `pipeline/car_max_block.py`.
7. **Stage 2 (upload):** `pipeline/wave3_post_stage1.sh` builds the complete tables CAR
   (`pipeline/unixfs_car.py`) and copies both CARs to the transfer bucket; on a temporary EC2 VM
   `WAVE=waveN pipeline/vm_upload_wave.sh` (started through `pipeline/vm_ssm.sh`) uploads the archive and
   then one combined tables+archive CAR by Filebase S3 CAR import. Small groups can go from the laptop with
   `pipeline/stage2_upload.sh` / `pipeline/stage2_wave.sh` (Kubo RPC) or `pipeline/s3_import_wave2.sh`.
8. **Readback** before the Atlas PR: `pipeline/readback.py`, `pipeline/readback_wave2.sh`.
9. **Sales gap (in progress, not published):** `capture/clerk_search.mjs` (real Chrome via puppeteer,
   resumable JSONL), then `transform/clerk_resolve.py`.

## Settings

| Variable | Used by | Meaning |
|---|---|---|
| `DALLAS_WORKDIR` | almost every script | Work tree holding `captures/`, `work/`, `published/`, `out/`, `logs/`, `.venv/` and `elephant-cli-2/` |
| `ORACLE_RUNTIME_DIR` | `capture/clerk_*.mjs` | Oracle runtime checkout whose `node_modules` provides puppeteer |
| `FILEBASE_ENV_FILE` | `pipeline/stage2_*.sh`, `pipeline/s3_*.sh` | Mode-0600 env file with `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`; written by `pipeline/filebase_env.sh` |
| `FILEBASE_ACCESS_SECRET_ID`, `FILEBASE_SECRET_SECRET_ID`, `SECRETS_REGION` | `pipeline/filebase_env.sh`, `pipeline/vm_*.sh` | Secrets Manager ids of the Filebase keys |
| `FILEBASE_BUCKET`, `TRANSFER_BUCKET` | `pipeline/vm_*.sh`, `pipeline/wave3_post_stage1.sh` | Filebase bucket; S3 bucket used to move CARs to the upload VM |
| `AWS_PROFILE`, `IID` | `pipeline/vm_ssm.sh`, `pipeline/wave3_post_stage1.sh` | AWS profile and upload VM instance id |
| `WAVE`, `WORK_ROOT` | `pipeline/vm_upload_wave.sh`, `pipeline/vm_combined_tables_car.sh` | Wave name; folder on the VM (default `$HOME`) |

Python 3.11 with duckdb, pyarrow, pandas, numpy, pyyaml, requests, playwright. Elephant CLI 2 build
`94db3af`. Cap DuckDB (`memory_limit` 3–4 GB, 2 threads) and normalize one large source at a time:
a 10-source normalize run exhausted an 18 GB laptop.

## Reuse notes

- No Restate workflow of the Oracle runtime was changed for Dallas (the runtime used was kit 0.210.0,
  unmodified), so there is no `workflows/` folder.
- `capture/energov_harvest.py` and `capture/mygov_harvest.py` are tenant-agnostic: add a tenant key and run.
- `transform/addr_std.py` has a known bug: `UNIT` has no leading word boundary, so `DEMPSTER` becomes `DEMP`.
- Filebase S3 CAR import refuses a CAR whose DAG links to a block outside it. The tables root links to the
  archive root, so upload the archive first, then the tables CAR followed by the archive's blocks
  (`pipeline/vm_combined_tables_car.sh`).
- Fixtures in `fixtures/` are three records per source with owner, staff and contact fields redacted.
- One-off status, tail and kill scripts run against the upload VMs were not saved.
