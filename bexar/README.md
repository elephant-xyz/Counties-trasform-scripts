# Bexar County, TX

What was mined for Bexar from 2026-11-26 to 2026-12-02, from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County | Bexar Appraisal District (BCAD) public portal, all accounts, tax years 2021-2026 | 751,360 of 752,257 properties (99.88%) |
| Sales | BCAD deed history, replaced by the County Clerk deed index where they match; TDHCA manufactured-home transfers | 710,396 properties with a sale (94.44% by the published tables) |
| Tax | BCAD 2021-2026 values and levies, Bexar County Tax Office 2003-2020 | 751,358 properties with tax |
| Permits | 30+ sources: San Antonio, suburbs, county and state (see below) | 2,149,629 permits on 398,716 properties (53.00%) |

The denominator is BCAD's 2026 roll (752,257 real and manufactured-home accounts). Exact counts, the gaps and
what was not obtained are in [`docs/bexar-county-findings.md`](docs/bexar-county-findings.md); every source,
its vendor and its access notes are in [`docs/bexar-sources.yaml`](docs/bexar-sources.yaml).

Atlas PRs: County 187, 190, 197, 215; Permits 188, 196, 199, 202, 214, 236, 257 (replacing 249), 263.

## Layout

| Folder | Holds |
|---|---|
| `scripts/` | The BCAD appraiser page transform (`data_extractor.js` and the mapping stubs) as used for the County build, with its test and change log. The converter packs this folder (`transform/county/patch_light.py`) |
| `capture/` | Source fetchers, one folder per source. Raw responses are stored byte for byte with a receipt per request |
| `transform/` | The converter (`transform/converter/`, see [its README](transform/converter/README.md)), and linkers and stagers per source (see Transform below) |
| `pipeline/` | Build and upload recipes of the final builds: `county/` (County Atlas 197 and the Sales/Tax gap fill, Atlas 215), `permits/` (the last permits build, Atlas 263) |
| `workflows/` | No Restate runtime file was changed for Bexar. The README there says how that was checked |
| `docs/` | `bexar-sources.yaml` (every source, vendor and access notes) and `bexar-county-findings.md` (counts, gaps, per-source facts, publishing steps, which numbers came from one-off checks) |
| `tests/`, `fixtures/` | `tests/run_tests.sh`, the unit tests, and the fixtures the tests read (one BCAD account, one Clerk account) |

## Settings

The scripts read their locations from the environment. Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `BEXAR_DATA_DIR` | Main work folder: `bcad/`, `clerk/`, `tax-office/`, `sa-permits/`, `city-permits/`, `mgo/`, `converted*/`, `atlas/` (downloaded published tables), `bin/elephant-cli`, `venv/` |
| `BEXAR_IN_DIR` | Folder of staged inputs handed between machines (`next/`, `part5/`, links and snapshots per source) |
| `BEXAR_WORK_DIR` | Scratch folder of the cloud machines (orb scripts' working files, `relink/`, `bcad-missing/`, `sa/`, `cosa-share/`) |
| `BEXAR_CONVERT_DIR` | Path of `transform/converter` (or a newer converter bundle) |
| `BEXAR_NODE_MODULES` | `node_modules` holding `playwright` / `playwright-core` for the browser collectors (default: next to the script) |
| `FILEBASE_ENV_FILE` | File that exports `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`. Mode 0600, never commit it |
| `ATLAS_DIR` | Checkout of `elephant-xyz/atlas` (its `node_modules` and verify scripts) |
| `ATLAS_FORK_OWNER` | GitHub account whose fork of `elephant-xyz/atlas` the PR scripts push to |
| `ELEPHANT_CLI` | Path to `elephant-cli` (default `$BEXAR_DATA_DIR/bin/elephant-cli`; Elephant CLI 2 build 94db3af) |
| `PYTHON` | Python with `pyarrow`, `duckdb`, `shapely`, `pdfplumber`, `pymupdf` (default `$BEXAR_DATA_DIR/venv/bin/python3`) |
| `BEXAR_ATLAS_DIR`, `BEXAR_SEEDS`, `BEXAR_SITUS_TSV`, `BEXAR_PUBLISHED_PI_DIR`, `BEXAR_SCHEMA_CACHE`, `BEXAR_SEED_CID` | Per-build inputs of the permit tracks: published County tables, published seeds, BCAD situs index, the published permits group appended to, the lexicon schema cache, and the Seed data-group CID |
| `CAPTURE_PROXIES` | Optional egress proxies for the collectors: a comma list of `socks5h://host:port` URLs; empty or unset means direct. The Tax Office, Clerk and SmartGov collectors name them `proxy1`, `proxy2`, ... and check each with an IP-echo request (`https://api.ipify.org?format=json`) before use |
| `LPDP_PROXY`, `SG_PROXY` | One proxy URL for a single browser run (SA legacy portal, SmartGov detail browser); `smartgov/smartgov.py full` sets `SG_PROXY` from `CAPTURE_PROXIES` |

## Runs

County, Sales and Tax:

1. `capture/bcad/account_list.py`: the account list from BCAD's advanced search, one call per neighbourhood code.
2. `capture/bcad/capture_http.py` (with `capture.py`, the request definitions): every account, 2021-2026 detail, taxing units and deed history. `missing_ids.py probe` tries account numbers outside the list and `missing_ids.py capture-found` captures the hits.
3. `capture/tax-office/full_capture.py`: the Tax Office "jurisdiction detail" page per account (2003-2026 levies).
4. `capture/clerk/capture-days.mjs`: the County Clerk deed index, one recording day at a time.
5. `transform/converter/runner/convert.py`: BCAD and Tax Office conversion (`transform/county/patch_light.py` packs `scripts/` and attaches the Tax Office levy text). The Clerk track (`transform/converter/tracks/clerk/`) joins Clerk deeds to BCAD deed history by instrument number (or volume and page).
6. `pipeline/county/stream_pr2b.py`: Atlas 197, merge, validate, hash, export tables and upload in chunks (the CAR is never whole on disk).
   It calls `upload.py range-get`, `unpack.py merge`, `car.mjs parts`, `build.py merge-tables`, `car.mjs tables` and `upload.py readback` in the same folder.
7. Sales and Tax gap fill (Atlas 215): `transform/sales/sales.py` stages the gap sales (`gapfill_classify.mjs` sorts them), then `pipeline/county/build.py gapfill-fetch`, `transform/sales/sales.py gapfill-merge`, `pipeline/county/build.py gapfill-shards`, `build.py gapfill-tables`, `car.mjs gapfill-tables` and `upload.py gap-upload`.

Seed, property CIDs and parcel boundaries (county-pipeline re-runs). A property's ID is the CID of its Seed
(`parcel.json` + `address.json`), and `elephant-cli package` takes the Seed from the input zip as it is; the scripts
cannot change it. The published Seeds come from the County GIS parcel layer (`maps.bexar.org` query page; address
`"<street>, <city>, TX <zip>"` with `city_name`, `postal_code`, `state_code`). Most Seeds Oracle prepared on 2026-12-06
come from BCAD's advanced search instead, so a re-run on those zips gives 709,958 of 748,606 parcels a new property ID
(the 397,303 permits and the HOA records stay on the old ones). The published boundaries (709,970 parcels, 710,319
`geometry` records, from the same GIS layer) are not on the BCAD pages, so such a run also drops them. Before a re-run,
rewrite each prepared zip with `registered-seeds/`: the registered Seed, and the parcel's published geometry
added to the page (`captures/page.json`) under `registered_geometry`. `scripts/data_extractor.js` writes each geometry
record as published (`geometry_<n>`, linked by `parcel_has_geometry` from the Seed parcel).

Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class, so every
property ID changes. `registered-seeds/reseed.mjs` writes the Seed without them and the Seed's request as
`source_http_request.json`; `scripts/data_extractor.js` writes no request on any entity (geometry records included,
so their CIDs change too). The lexicon now links an entity to its request by `<class>_has_source_http_request`, but
scripts mode (elephant-cli `transform` and Transform's glued handler) files none of those relationships yet, so the
Bexar County group carries no per-entity request until it does.

Lexicon #238 (17 Dec 2026) made the County group's addresses `normalized_address` and requires a `location` on every
property (`property_has_location`). `scripts/data_extractor.js` no longer writes the Seed's address to `data/`, writes
the site `address_1` and the owners' `mailing_address` as `normalized_address`, and writes `location.json` (see
`scripts/CHANGES.md`). The glued handler (county-pipeline-configuration `scripts/county-handler-runtime.js`) must file
`relationship_property_location` under `property_has_location` before Bexar validates on #238.

```bash
# lookup from the County group in counties/TX/bexar.json: the parcel, address, address_has_parcel, geometry and
# parcel_has_geometry table parts (Seeds and boundaries in one file)
python3 bexar/registered-seeds/build.py --tables <tables dir> --atlas bexar.json --out <lookup dir> --geometry
aws s3 cp --recursive <lookup dir>/ \
  s3://elephant-oracle-prepare/prepare/tx/bexar/registered-seeds/baguqeeraov2niad7imguqfblf7jbogtbzyqsmudrrz6spwdfddvn6o4vawda/
node bexar/registered-seeds/reseed.mjs --source parcels=<prepared zips> --source registered-seeds=<lookup dir> \
  --out <dir> --geometry registered_geometry
node --test bexar/registered-seeds/test/*.test.mjs
```

`build.py` rebuilds every object from its table row and keeps it only when its CID is the row's; the Seed must give
the row's `property_cid`. A parcel not in the lookup keeps its prepared Seed and gets no geometry. The run stops on a
zip whose `parcel.json` names another parcel or another request than the published Seed (the only accepted difference:
11 GIS Seeds registered as `BCAD<account>-OID<n>`), on more new parcels than `--max-new` (2026-12-06: 1, `633905`),
and on a published parcel with no prepared zip unless `--allow-missing` lists it.

**Published parcels with no prepared zip (a person's decision).** 2,747 of the 751,360 published accounts are not in
the 2026-12-06 prepare (`registered-seeds/allow-missing-2026-12-06.txt`); 5 of them carry a published boundary
(1091497, 1251282, 1253767, 1312636, 1465534: BCAD answers 204 for 2026, so they are retired). A random 30 of the
2,747: 12 are deleted or merged for 2026 per their BCAD comment, 18 still answer for 2026 with no such note (missing
from the advanced-search account list). A run with `--allow-missing allow-missing-2026-12-06.txt` drops all of them
from the County group; preparing them first keeps them. The other 7 published boundaries not carried by run cf066ce5
belong to parcels that run excluded (`ADDRESS_CONFIDENTIAL`); their zips carry the boundary, so it is written if a
re-run gets them through. As a
county-pipeline split (the zips land under `runs/elephant-splits/` and use the `county-archive-bexar-tx` mapping, as
there is no `-bulk` one):

```json
"split": {
  "county": "bexar-tx",
  "sources": {
    "parcels": "s3://elephant-oracle-prepare/prepare/tx/bexar/parcels/2026-12-06/",
    "registered-seeds": "s3://elephant-oracle-prepare/prepare/tx/bexar/registered-seeds/baguqeeraov2niad7imguqfblf7jbogtbzyqsmudrrz6spwdfddvn6o4vawda/"
  },
  "splitter": { "type": "github", "repository": "elephant-xyz/Counties-trasform-scripts", "ref": "<merged commit>", "dir": "bexar/registered-seeds", "entry": "reseed.mjs" },
  "extra_args": ["--geometry", "registered_geometry", "--max-new", "1"],
  "upload_concurrency": 64,
  "timeout_minutes": 720
}
```

Permits, last build (Atlas 263):

1. Capture per source with `capture/permits/<source>/`.
2. Link and stage per source with `transform/permits/<source>/`. Each linker writes a staged link file.
3. `pipeline/permits/build.py sources`: the staged-sources configuration over the published group (`build.py schema-cache` builds the lexicon schema cache).
4. `pipeline/permits/p8.sh rekey`, `build.py pub-tables`: re-key the published group to the live lexicon and apply removals.
5. `pipeline/permits/p8.sh final`: convert (`build.py drive`), finalize (`converter/publish/finalize_pi.py`).
6. `pipeline/permits/p8.sh upload`: build the tables CAR (`car.mjs part-cars`, `car.mjs full-tables`) and upload to Filebase.

## Permit sources

| Source | Capture | Transform / link |
|---|---|---|
| San Antonio legacy permit portal, issued 1998-2020 | `capture/permits/sa-legacy/` | `converter/tracks/sa-permits`, `transform/permits/sa-legacy/` |
| San Antonio legal-description relink (legacy detail pages) | `capture/permits/sa-legal-relink/` | `transform/permits/sa-legal-relink/` |
| BuildSA (Accela Citizen Access, 2020 on) | `capture/permits/buildsa-accela/` | `converter/tracks/buildsa-permits` |
| SA open data and ArcGIS (Demo_Permits, ROW, Permits_Issued) | `capture/permits/sa-arcgis/` | `transform/permits/sa-arcgis/` |
| Bexar County address points (BxCoMAT) relink | `capture/permits/bexar-gis/` | `transform/permits/bxcomat/` |
| Universal City and Converse SmartGov | `capture/permits/smartgov/` | `converter/tracks/city-permits`, `transform/permits/smartgov/` |
| MGO Connect cities (Live Oak, Alamo Heights, Terrell Hills, Windcrest, Shavano Park, Olmos Park, Hill Country Village, Leon Valley, Cibolo, Helotes) | `capture/permits/mgo-connect/` | `transform/permits/mgo-connect/` |
| Leon Valley monthly permit reports | `capture/permits/leon-valley/` | `transform/permits/leon-valley/` |
| Balcones Heights, Olmos Park, China Grove, Hollywood Park council packets | `capture/permits/council-packets/` | `transform/permits/council-packets/` |
| Fair Oaks Ranch project master reports | `capture/permits/fair-oaks-ranch/` | `transform/permits/fair-oaks-ranch/` |
| Lytle CivicGov | `capture/permits/lytle-civicgov/` | `transform/permits/lytle-civicgov/` |
| County OSSF septic (GovPilot layer) | `capture/permits/county-ossf-govpilot/` | `transform/permits/county-ossf-govpilot/` |
| County stormwater (SWQ) | `capture/permits/county-stormwater/` | `transform/permits/county-stormwater/` |
| County Fire Marshal occupancies | `capture/permits/county-fire-marshal/` | the same file (`fire_marshal.py stage`) |
| TDHCA manufactured homes, TWDB wells, RRC wells, Trinity Glen Rose GCD wells | `capture/permits/state/` | `transform/permits/state/` |
| TCEQ PST (data.texas.gov download) | none (one CSV download) | `transform/permits/sa-arcgis/sa_arcgis.py pst-link`, `stage-demo-pst` |

Every staged source ends in `converter/tracks/staged-sources` (`lib/sources.py` has one loader per source).

## Transform

Raw captures to lexicon records, and the linking of permits to BCAD properties.

| Folder | Holds |
|---|---|
| `transform/converter/` | The Bexar converter as used for the last permits build (Atlas PR 263, "part 8"), plus the County build and the Clerk deed track. One self-contained folder; its README has the layout, how to swap in a newer converter, and one section per track |
| `transform/county/` | County-group helpers: Tax Office levy index, the patch that packs `scripts/` into the converter and attaches the levy text |
| `transform/sales/` | Sales gap levers: Clerk deeds joined by legal description or grantee name, TDHCA manufactured-home transfers, the merge into published properties |
| `transform/permits/<source>/` | The final linker and stager per permit source. Their output is a staged link file that `converter/tracks/staged-sources` (or the SA tracks) turns into records |
| `transform/permits/common/` | `addrmatch.py`, the unique number-and-street matcher shared by the OSSF, Fair Oaks Ranch and TCEQ PST linkers |
| `transform/permits/rulings/` | The cross-method conflict sweep and the shared-campus removal applied before the last build |

Scripts outside the converter reach it through `BEXAR_CONVERT_DIR`, which must point at `transform/converter`
(or at a newer copy of it).

### Mapped work (`package --record-work`)

`scripts/data_extractor.js` hands every field it reads from the page to elephant-cli's `map` when the glued
handler (prismteam-ai/county-pipeline-configuration) offers it as `require("elephant-map")`, bound to the page
capture: `map(keys, {entity, field, class?})`, keys from the page's root (`["detail_2026", "response", "Values",
"Market"]`). `package --embed-captures --record-work` then writes one `work` record (stage `mapped`) per source unit
and field. Without the map (scripts mode, node, or no `--record-work`) nothing is recorded and every file is
byte-identical. Not mapped: fixed values, the Seed (parcel, address, `parcel_identifier`), the published boundaries
(`registered_geometry`), computed counters (layout indexes, building numbers, tax periods and years) and address_1
when its text is the Seed's rather than the page's situs lines. Test: `BEXAR_BCAD_FIXTURE=bexar/fixtures/bcad node
--test bexar/scripts/data_extractor.test.js`.

## Combined modules

Each source keeps one capture file and one transform file (two when it has a Python and a JavaScript part).
The scripts that ran as separate files are subcommands now, with the same arguments and outputs:
`python3 <file> <subcommand> <args>` or `node <file> <subcommand> <args>`. Run a file with `--help` for its
subcommands; each section in the file starts with `# ---- <subcommand>: was <old file name>`.

## Pacing that held

| Source | Setting | Measured |
|---|---|---|
| BCAD portal API | Adaptive workers, back off on 502 | Cap raised past 96 workers on the direct line while it kept getting faster; one VPN exit fell to about 280 accounts/h |
| Tax Office | About 4 workers, one connection | Estimated 85 h for the full run |
| County Clerk | 1 worker, laptop line only (Cloudflare challenge from cloud and VPN exits) | About 600 pages/h alone, 144 pages/h while BCAD ran at 48 workers |
| BuildSA | 1 worker | 4 workers hit HTTP 429 after 19 windows |
| SmartGov details | 1 worker, 1,000 ms gap | HTTP 405 at a 300 ms gap; about 2,500/h at 1,000 ms |
| MGO Connect | 1 worker, 35-day windows, at least 20 s apart | 34-48 s per window |
| SA legacy detail pages (legal relink) | 1 worker per machine, 3 machines | Median 6.6-6.8 s per lookup, about 414/h per machine |
| TDHCA ownership downloads | 1 worker | 90 half-year windows in 31.3 min |

## Reuse notes

- **MGO Connect "Change Jurisdiction".** A city whose search seems to need a contractor licence (Helotes) was only showing the previous city's session. Switch with Home > Change Jurisdiction (`node capture/permits/mgo-connect/mgo_connect.mjs set-juris <city>`), then search.
- **Seed blocks re-emitted unchanged.** Every track writes the published Seed group byte for byte, so new records attach to the published property CIDs. Re-key the published group when the lexicon manifest changes (`pipeline/permits/p8.sh rekey`) and never mix keys in one build.
- **Large County archives.** The County CAR was about 45 GB; `pipeline/county/stream_pr2b.py` streams it as an S3 multipart upload chunk by chunk, and merges table parts to at most 1 GB.
- **Linking rules.** Every link rule was measured on a holdout of rows with a known link before use, and a permit linked to different parcels by two methods is dropped from both (`transform/permits/rulings/rulings.py cross-method-sweep`).

## State of these scripts

They are the scripts as they ran, with machine paths replaced by the settings above and imports pointed at
the files saved here. `tests/run_tests.sh` replays the fixtures:

| Test | Fixture | Result (2026-12-02) |
|---|---|---|
| `scripts/data_extractor.test.js` (BCAD) | `fixtures/bcad` (one account, all years, deed history, published geometry) | 10 of 10 pass (2026-12-09) |
| `registered-seeds/test/*.test.mjs` | synthetic | 10 of 10 pass (2026-12-09) |
| `tests/clerk_handler.test.js` (Clerk deed handler) | `fixtures/clerk/426080` | 7 of 7 pass |
| `tests/test_permit_rid.py`, `tests/test_merge_county.py` | built into the tests, `fixtures/bcad` | 14 run, 2 skipped (they need `ELEPHANT_CLI`) |

Owner and party names in the fixtures and the BCAD name tests were replaced by stand-in names; the tests
check name parsing, not the names.

Not run again, syntax-checked only: the capture scripts, the linkers and stagers, and everything in
`pipeline/`. The recipes in `pipeline/permits/` and `pipeline/county/` still carry the snapshot folders,
lexicon keys and CIDs of the build they ran.
