# Hillsborough County, FL

What was mined for Hillsborough, from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County | Florida statewide cadastral layer (DOR 2026 roll) plus 1,662 newer HCPA parcels; HCPA bulk sales and exemptions | 528,620 properties, 2,966,149 sales, 651,226 exemptions |
| Permits | HCPA permit layer (the appraiser's copy), then the issuers: Tampa and County Accela, Plant City MaintStar, the County's old Building Permit Reports site | 1,734,683 permits (2026-12-01). Old-site run still in progress |

Atlas PRs: 173 and 178 (county and permits), 203 (issuer permits), 251 (County old-site permits, part 1).

## Layout

| Folder | Holds |
|---|---|
| `scripts/` | The appraiser page transform (older work, unchanged) |
| `capture/` | Source fetchers. Raw responses are stored as gzipped pages, each with the request that produced it |
| `capture/accela-pages-job/` | A self-contained job for a second machine: Accela record pages for 90,479 permits, with its README and the prompt given to Claude there |
| `transform/` | Raw pages to lexicon records, address matching, and the County group additions |
| `pipeline/` | Build and publish runs: validate, hash, export, Filebase upload with read-back checks |
| `bulk/` | The County group from the raw HCPA sources (layer 0, owners, exemptions, allsales) with source pages: split and per-parcel handler for the county pipeline (see `bulk/README.md`) |
| `docs/` | Sources catalog and findings |
| `tests/`, `fixtures/` | A smoke test for the old-site page parser and four sample pages |

No Restate workflow of the Oracle runtime was changed for Hillsborough. These runs used the standalone scripts below, so there is no `workflows/` folder.

## Settings

Every script takes the work folder (with `raw/`, `full-v*/`, `published/`) as its first argument. Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `FILEBASE_ENV_FILE` | File with `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`, `FILEBASE_ENDPOINT`. Never commit it |
| `ELEPHANT_CLI` | Path to `elephant-cli` (default: the one on `PATH`) |
| `PERMITS_BUILD` | Build folder inside the work folder for `pipeline/build_permits.sh` and `pipeline/publish_permits.py` |
| `PREVIOUS_TABLES` | Tables of the live permits group, for the check that no published permit disappears |
| `PERMITS_VERSION` | Version suffix of the single-file archive key on Filebase |
| `ATLAS_PAGE` | The live Atlas county page (`counties/FL/hillsborough.json`) |

## Runs

County group:

1. `capture/collect_arcgis.py`: HCPA_Parcels_Daily layers (parcels, exemptions, permits), resumable, gzipped pages.
2. `transform/county_unpack.py` unpacks the published County archive; `transform/county_additions.py` adds full sales history (HCPA allsales, read with `transform/dbf.py`) and exemptions; `transform/hcpa-new-parcels.mjs` and `transform/add_new_parcels.py` add the parcels created after the DOR roll.
3. `pipeline/publish_county_and_permits.py`: survival check, upload, read back.

Permits from the HCPA copy and the issuers:

1. `capture/accela_export.py`: Accela "Download results" CSV export, one per month (Tampa and County tenants). `capture/tampa_accela.py` and `capture/accela_details.py` fetch record pages. `capture/plantcity_maintstar.py`: Plant City.
2. `transform/permits_transform.py` builds the replacement permits group: every published permit unchanged, plus new ones. `transform/issuer_permits.py` (rules in `transform/issuer_rules.py`) converts issuer permits; `transform/address_match.py` links a permit only when its address names exactly one parcel.
3. `pipeline/build_permits_v3.sh`, then `pipeline/publish_county_and_permits.py`.

County old site (permits 1995 to 2021-01-19):

1. `capture/county_legacy_streets.py`: every permit number per street. `capture/county_legacy.py` was the earlier per-folio search.
2. `capture/county_legacy_pages.py` with `capture/county_legacy_watchdog.sh`: one page per permit, two workers, adaptive pace, restarts and refetches errors.
3. `transform/county_legacy_permits.py` (parser in `transform/county_legacy_parse.py`): links by the page's folio, else by exact address.
4. `pipeline/build_permits.sh`, then `pipeline/publish_permits.py`.
5. `pipeline/legacy_progress.py` writes the Console progress file for the "Permits by source" report.

Accela record pages from the second machine: `transform/merge_2b.py` merges the returned zip into `raw/<agency>_accela/detail/`.

`pipeline/rehearsal.sh` builds and validates every parcel on the data so far, then deletes the output. `pipeline/validate_fallback.py` validates against the lexicon when `elephant-cli` is not installed.

## Reuse notes

- **Accela Citizen Access.** The portal's own "Download results" export gives every permit by month with no parcel. Record pages carry the parcel but are slow (about 4.5 s each) and blocked from VPN addresses. Fetch record pages only for permits whose address matches no single parcel.
- **Retired county permit site with a broken search.** The search form errored, but its data request answered. Listing permits per street, then fetching each permit's page, covered the whole site. Watch for site-wide outages and slow down when pages slow down.
- **Filebase since about 2026-11-30.** `dag/import` refuses a CAR that is missing blocks. `pipeline/tables_full_car.py` builds one complete CAR (tables root, every part, and the archive's blocks) and `pipeline/dag_import.py` sends it.
- **Replacing a published group.** The build re-emits every published record unchanged, and the publish step stops if any published ID is missing from the new tables.

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above. `tests/smoke_parse.sh` parses the four fixture pages and checks the fields (inspector names and notes are blanked in the fixtures). Everything else is syntax-checked only after the move.

Known quirk: when a page has no issue date, `county_legacy_parse.py` returns the next label's text. The converter accepts only a real date, so such permits are published without an issue date.

The build and publish scripts still carry Hillsborough's build folder names and schema CIDs as defaults.
