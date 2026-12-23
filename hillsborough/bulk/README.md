# Hillsborough County, FL (`hillsborough-fl`): raw HCPA sources through the per-parcel pipeline

One `elephant-cli package` run per parcel, from one input zip per parcel, built from the Hillsborough County Property
Appraiser (HCPA) sources archived in Oracle prepare. Every archived page a parcel has rows in goes into its zip as a
capture, so with `--embed-captures` the County group carries those pages as `source_document`s, each linked from the
request that fetched it. Two things come from what is already published, by design: the Seed and the parcel boundaries
(see "Seed and IDs"); everything else is mapped from the HCPA sources.

Until now Hillsborough ran the generic `bulk/handler.js` on the Atlas re-emission zips (`prepare/fl/hillsborough/parcels/2026-12-06/`),
whose only captures are copies of the published group: the Florida DOR statewide roll it was built from was never
archived. This folder replaces that path.

| File | What |
|---|---|
| `split.mjs` | Archived sources -> one input zip per parcel (hash buckets on disk: no source is sorted by parcel) |
| `handler.js` | Per-parcel County handler for `elephant-cli package` (self-contained ES module) |
| `registered-seeds.mjs` | GENERATED copy of `_shared/registered-seeds/seeds.mjs` (`node _shared/registered-seeds/sync.mjs`) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/` | `node --test hillsborough/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw sources

All under `s3://elephant-oracle-prepare/prepare/fl/hillsborough/` (us-east-1). `split.mjs` takes one
`--source <name>=<dir>` per row, each a local copy of the prefix (the capture folder or the folder holding it).

| Source | Capture | What | Rows |
|---|---|---|---|
| `hcpa-parcels` | `bulk/f27bb949…` | [HCPA_Parcels_Daily](https://services.arcgis.com/apTfC6SUmnNfnxuF/arcgis/rest/services/HCPA_Parcels_Daily/FeatureServer) layer 0 (Parcels), `outFields=*`, no geometry, 266 OBJECTID pages of 2,000 (11 Dec 2026) | 531,616 |
| `hcpa-owners` | `bulk/95374796…` | layer 5 (Owners): FOLIO, OWNER_NUM, OWNER_NAME, 423 pages (11 Dec 2026) | 844,844 |
| `hcpa-exemptions` | `bulk/3daa79c2…` | layer 3 (Exemptions), 327 pages (26 Nov 2026) | 651,230 |
| `hcpa-sales` | `bulk/faf08e81…` | `allsales_09_18_2026.zip` from the HCPA downloads page: `allsales.dbf`, every recorded sale | 2,453,187 |
| `hcpa-roll-<YYYY>` | `hcpa-roll-<YYYY>/bulk/<sha256 of the zip>/`, all 22 years 2004–2025 archived 22 Dec 2026 (3.6 GB; see "Prior roll years") | `<YYYY>_10_parcels.zip` from the downloads page's `_shapefile_archives` folder: the October parcel archive of roll year YYYY (2004–2025, 95–203 MB each), its `<YYYY>_10_parcel[_4_public].dbf` | ~470,000–528,000 per year |
| `hcpa-roll-history` | `hcpa-roll-history/bulk/80660da3…beec2e/` (22 Dec 2026) | The 22 `hcpa-roll-<YYYY>` captures above, each copied unchanged into its own `hcpa-roll-<YYYY>/` folder, plus a receipt listing every year's `receipt.json` with its sha256: one source for a Transform split, which takes at most 20 sources | 22 archives |
| `registered-seeds` | `registered-seeds/baguqeerawjou…w7h7rcua/` | The Seeds and boundaries of the published County group (Atlas #330), built by `_shared/registered-seeds/build.py --geometry --requests` | 528,620 |

The ArcGIS captures are `collect_arcgis.py` page archives (`hillsborough/capture/collect_arcgis.py`): each
`pages/oid_<start>_<end>.json.gz` is the raw response, `manifest.jsonl` records each page's exact request
(`source_http_request`), row count and response sha256. The split checks every file against its receipt and every page
body against its manifest line. Row counts were checked against the service (`returnCountOnly`) on the day of the pull.
Layer 1 (Land) and layer 2 (Extra features) are not used by any rule here and are not archived.

### Prior roll years (`hcpa-roll-<YYYY>`)

Layer 0 holds one roll year (`--tax-year`, 2026). HCPA publishes every earlier October roll since 2004 as a parcel
shapefile on its downloads page (`https://downloads.hcpafl.org/?subfolder=_shapefile_archives`; "archived in the Fall
so they best reflect tax values after TRIM notices, corrections and appeals", `READ_ME_shapefile_archives.docx`).
Each archive is one source, `--source hcpa-roll-<YYYY>=<dir>`, any number of them, all of a year before `--tax-year`.
Several archives can also come as one source, `--source hcpa-roll-history=<dir>` (a Transform split takes at most 20
sources): its receipt lists each `hcpa-roll-<YYYY>/receipt.json` with its sha256, a folder it does not list is refused,
and each year folder is then read and checked exactly as the `hcpa-roll-<YYYY>` source it holds (same captures, same
`prepare_prefix`, the year's own capture). A year may not be given both ways.
Its capture folder holds `<YYYY>_10_parcels.zip` and a receipt whose `request` is the download postback (the split
refuses anything else; it becomes the capture's request):

```json
{"method": "POST", "url": "https://downloads.hcpafl.org/?subfolder=_shapefile_archives",
 "headers": {"content-type": "application/x-www-form-urlencoded"},
 "body": "__EVENTTARGET=grdFiles%24ctl00%24ctl46%24ctl00&__EVENTARGUMENT="}
```

(`ctl46` is `2025_10_parcels.zip` on 22 Dec 2026: the target is the file's row on the page, `ctl04` for 2004 up in
steps of 2.) Rows are joined by `STRAP`; rows whose STRAP is not in layer 0 are counted
(`hcpa-roll-<YYYY>_records_without_parcel`). The split reads only the parcel table (some archives also hold
`<YYYY>_10_historic.dbf`). The value columns, checked in every archive (22 Dec 2026, all 22 archived):

| Roll years | Parcel table | Value columns | Layout (`ROLL_LAYOUTS`) |
|---|---|---|---|
| 2004–2007 | `<YYYY>_10_parcel_4_public.dbf` | `MARKET_VAL`, `TAX_VALUE` only (no assessed, land or building value) | `early` |
| 2008 | `2008_10_parcel_4_public.dbf` | `JUST`, `TAX_VAL`, `LAND`, `BLDG`, `EXF`; no `ASD_VAL` | `current` |
| 2009–2025 | `<YYYY>_10_parcel_4_public.dbf` (2009–2020), `2021_10_parcels_4_public.dbf` (in `2021_10_parcels.ZIP`), `2022_10 parcels_4_GOV.dbf` (with a space), `<YYYY>_10_parcels.dbf` (2023, 2024), `2025_10_parcel.dbf` | `JUST`, `ASD_VAL`, `TAX_VAL`, `LAND`, `BLDG`, `EXF` | `current` |

The layout is decided by the row's columns, not the year. The split refuses an archive whose first row has neither
`JUST` nor `MARKET_VAL` (or no `STRAP`), and records each archive's layout (`hcpa-roll-<YYYY>_layout`). A column an
archive does not have gives a null value and no mapped work. Older archives store values as dBASE floats
(`4.62860400000e+006`), rounded to cents by the handler.

### Join keys

A parcel is a STRAP of layer 0 (`153323ZZZ000000000200A`: range, township, section, subdivision, block, lot, …), the
`parcel_identifier` Atlas uses. Owners and `allsales.dbf` are keyed by FOLIO and joined through layer 0's FOLIO ->
STRAP; exemptions carry the STRAP. Records whose key is not in layer 0 are counted in `split-summary.json`, not written
(11 Dec: 24,483 owner rows, e.g. plat reference records; 8 exemption rows; 12,503 sales records of retired folios).
3,124 layer 0 rows have a blank STRAP: every one is a confidential parcel (`OWNER = ** CONFIDENTIAL **`, no PIN, no
site address); they are counted and get no zip.

### Coverage against Atlas #330 (528,620 parcels)

528,477 published STRAPs are in layer 0 (11 Dec). 143 are not: 132 were already absent from the 26 Nov ID pull (parcels
of the DOR roll HCPA had retired), 6 became confidential (blank STRAP), 2 have a new STRAP, 3 are gone. A republish from
these sources drops those 143 properties. 15 STRAPs are new since 26 Nov and get new Seeds (new properties).

## Seed and IDs

A property's ID is the CID of its Seed (`parcel.json` + `address.json`). The published Seeds came from the statewide
layer, which is not archived, so the split writes the **registered** Seed, byte for byte, for every STRAP the published
group has (`_shared/registered-seeds`), and builds a Seed from layer 0 only for a STRAP it does not have
(`seedFiles()`: STRAP; `<street>, <CITY>, FL <ZIP>`; section / township / range from the STRAP). The Seed's request
(`source_http_request.json`) is the layer 0 page holding the parcel's row: it states the same STRAP and site address.

Boundaries: the HCPA layers are read without geometry. Each published geometry object is written verbatim from the
lookup (same geometry CID, same `parcel_has_geometry`), linked to the request it was published with (the statewide
cadastral page, or for parcels added in November the HCPA `objectIds` query). Those requests have no archived page.

## County group (`handler.js`)

The statewide rules (property-use classes, owner names, lot, tax) are applied to layer 0's own columns; sales and
exemptions follow the HCPA overlays of `bulk/handler.js`.

| Class | From | Rule |
|---|---|---|
| property | layer 0 | DOR class of `DOR_C` (4 digits; the first 2 are the DOR code): `property_type` (unimproved vacant land, DOR 00/10/40/70, and residential common areas, DOR 09, are `LandParcel`: lexicon #238 deprecated `VacantLand` and `ResidentialCommonElementsAreas`; unimproved = no `tBLDGS`, `ACT`, `BLDG` or `EXF`; vacancy stays in `build_status`, the use in `property_usage_type`; with an improvement the class type is kept), `property_usage_type`, `ownership_estate_type`, `build_status`; `ACT` / `EFF` built years; `livable_floor_area` = `HEAT_AR`; `number_of_units` = `tUNITS`; legal = `LEGAL1`–`LEGAL4`; `subdivision` = `SUB_DSC`; `zoning` = `ZONING` |
| address_1 (lexicon `normalized_address`) | layer 0 | `SITE_ADDR` (a house number of 0 dropped) split by the shared address-repair rules with `SITE_CITY` / `SITE_ZIP`; written only when the split keeps the source's house number and street, and with a unit for a condo-like property or a street address shared by 2 or more homes (counted county-wide by the split). A `LandParcel` whose `SITE_ADDR` names a street but no house number is written with `street_number` null, which the lexicon allows only for a `LandParcel` (option A, 18 Dec; `address_repaired_land_street_only`). Otherwise an unrepairable address is not written (`address_repair_reason_*`, `property_has_address_not_linked`): since lexicon #238 `property_has_address` is required, so that County group does not validate. A condo (DOR 04 / 05) whose `SITE_ADDR` has no unit and whose street address is not shared by 2 or more homes keeps address_1 without a unit and goes without `ownership_estate_type` Condominium / Cooperative, which the lexicon ties to a unit (`condo_estate_held_no_unit`; decision of 22 Dec, as Clark and Cobb); `property_type` and usage are kept, and the legal description's unit is never taken. The Seed's address is not linked from the County group (lexicon #238 has no class for it) |
| location | layer 0 | township / range / section from the `STRAP` (lexicon #238 moved them off the address); `block` null |
| lot | layer 0 | `ACREAGE` -> `lot_area_sqft`, `lot_size_acre`, `lot_type` |
| tax | layer 0 | tax year 2026 (`--tax-year`): market `JUST`, assessed `ASD_VAL`, taxable `TAX_VAL`, exemption `EXF` (`ASD_VAL - EXF = TAX_VAL` on every row), land `LAND`, building `BLDG` |
| tax (prior years) | `hcpa-roll-<YYYY>` | one tax per archive, tax year YYYY, newest first: market `JUST`, assessed `ASD_VAL`, taxable `TAX_VAL`, land `LAND`, building `BLDG` (2004–2007: market `MARKET_VAL`, taxable `TAX_VALUE`, the rest null; 2008: no assessed value). No exemption amount: the archives' `EXF` is the extra-features value (`JUST = LAND + BLDG + EXF`), not layer 0's exemption total |
| tax_jurisdiction + tax_exemption | layer 3 | one county jurisdiction on the tax row; one exemption per row (`EX_CODE` -> type as `bulk/sources/hcpa-exemptions-arcgis.json`, `EX_VALUE`) |
| sales_history + deed | allsales.dbf, layer 0 | every dated record of the file (`S_DATE`, `S_AMT`, `QU` / `REA_CD` -> `sale_type`, `S_TYPE` -> `deed_type`, book / page / `DOC_NUM`), plus layer 0's `SALE1`–`SALE3` that the file (cut 18 Sep 2026) does not have; book `0` dropped |
| person / company + mailing_address | layer 5, layer 0 | every owner name of layer 5 (`OWNER_NUM` order; layer 0 `OWNER` when layer 5 has none) through the statewide `owner()` with the county's measured name style; linked to the newest dated sale (or to one undated sale when there is none); mailing address (a lexicon `normalized_address`) from `ADDR_1`, `ADDR_2`, `CITY`, `STATE`, `ZIP`, `COUNTRY`: the street line split by the shared address-repair rules (street parts null for a PO box, care-of line or foreign address), city / state / ZIP from their columns when they pass the lexicon patterns (a foreign address keeps only its city). None for a masked (confidential) owner |
| structure | layer 0 | `number_of_buildings` = `tBLDGS`, `number_of_stories` = `tSTORIES`; one building: `exterior_wall_material_primary` from `B1_EXT_DSC` (Masonry / Wd-Mtl Frm: Stucco -> Stucco, Concrete Block, Brick, Metal -> Metal Siding, Precast Panel -> Precast Concrete; Wood/Masonry, Alum/Vinyl and Asbestos Siding name no one lexicon material: null). A condominium unit or townhouse (`tBLDGS` 0, its building in `B1_`) gets the structure for its wall, without a building count |
| layout | layer 0 | the first three buildings (`B1_`–`B3_`). Rooms: `Bedroom` x `B<k>_BEDS`, `Full Bathroom` x whole `B<k>_BATHS`, one `Half Bathroom / Powder Room` for a .5 (HCPA counts a half bath as 0.5); a count of 100 or more gives no rooms. One building: rooms off the property (`space_type_index` 1, 2, …). Several: one `Building` layout each (`building_number`, `built_year` `B<k>_YRBUILT`, `livable_area_sq_ft` `B<k>_HEATSF`, `total_area_sq_ft` `B<k>_GROSSSF`), its rooms under it (`k.1`, `k.2`, …) and its exterior wall as its own structure (`layout_has_structure`) |
| geometry | registered-seeds | the published boundaries, verbatim (see above) |

Every entity is linked to the request it was read from (`<class>_has_source_http_request`, one `source_http_request_<n>`
per distinct request), and each request to the `source_document` of each page it fetched
(`source_http_request_has_source_document`, written by the handler: elephant-cli would otherwise link every request
to every page).

## Mapped work (`package --record-work`)

The handler tells elephant-cli where each written field was read (`ctx.map(capture, keys, {entity, field})`), so
`package --embed-captures --record-work` writes one `work` record (stage `mapped`) per source unit and field.
Without `--record-work` nothing is recorded and the output is byte-identical.

- Every field maps to the row columns it is computed from, e.g. `property_type` from `$.rows[0].DOR_C`, `address_1`
  street parts from `SITE_ADDR`, the location's section / township / range from `STRAP`, a sale from the allsales.dbf row (or
  the layer 0 `SALE<k>_*` columns for a sale only layer 0 has), an owner from layer 5 `OWNER_NAME` (or layer 0 `OWNER`).
- Not mapped: fixed values (`county_name`, `state_code` of address_1, `country_code`, the tax jurisdiction), what
  comes from `captures.json` (the tax year, the registered boundaries), the Seed and the `source_http_request`
  entities (the lexicon has no `source_http_request_has_work`).

## Run

```bash
P=s3://elephant-oracle-prepare/prepare/fl/hillsborough
aws s3 cp --recursive $P/hcpa-parcels/bulk/ raw/hcpa-parcels/
aws s3 cp --recursive $P/hcpa-owners/bulk/ raw/hcpa-owners/
aws s3 cp --recursive $P/hcpa-exemptions/bulk/ raw/hcpa-exemptions/
aws s3 cp --recursive $P/hcpa-sales/bulk/ raw/hcpa-sales/
aws s3 cp --recursive $P/registered-seeds/baguqeerawjoumtbqv6ibsekda5qds4w2qotgk2a3rys2iim4k5k3w7h7rcua/ raw/registered-seeds/
node hillsborough/bulk/split.mjs --source hcpa-parcels=raw/hcpa-parcels --source hcpa-owners=raw/hcpa-owners \
  --source hcpa-exemptions=raw/hcpa-exemptions --source hcpa-sales=raw/hcpa-sales --source registered-seeds=raw/registered-seeds \
  --expect-group-cid baguqeerawjoumtbqv6ibsekda5qds4w2qotgk2a3rys2iim4k5k3w7h7rcua --out zips/ [--parcels list.txt] [--shard i/n] [--limit N]
elephant-cli package --input-zip zips/<STRAP>.zip --handler hillsborough/bulk/handler.js --data-group County \
  --embed-captures --timeout-ms 120000 --output-dir out/<STRAP> --json
node --test hillsborough/bulk/test/*.test.mjs
node hillsborough/bulk/sync-address.mjs --check
```

Node 22. Reading every source takes about 80 s on a laptop (the 680 MB `allsales.dbf` is streamed from its zip); the
zips average about 6 KB (about 3.3 GB for the county), with about 4 captures each.

### County pipeline (Transform split)

```json
"split": {
  "county": "hillsborough-fl",
  "sources": {
    "hcpa-parcels": "s3://elephant-oracle-prepare/prepare/fl/hillsborough/hcpa-parcels/bulk/f27bb949b3edf8a1bd302366fda31fb08cc31465218d7c76be309ef87a89b5a5/",
    "hcpa-owners": "s3://elephant-oracle-prepare/prepare/fl/hillsborough/hcpa-owners/bulk/95374796f6dc1180ad97017efb33a4e897903eb2b67418e4c9ca67abd7d0a72e/",
    "hcpa-exemptions": "s3://elephant-oracle-prepare/prepare/fl/hillsborough/hcpa-exemptions/bulk/3daa79c2f54fb53bbc21eb0e8971b440c1a0d9479ea92d2f290a7e993a2a7cf0/",
    "hcpa-sales": "s3://elephant-oracle-prepare/prepare/fl/hillsborough/hcpa-sales/bulk/faf08e81b495be273be85171c7c9eab41f2e6b7db1b262c6926126589d080d68/",
    "registered-seeds": "s3://elephant-oracle-prepare/prepare/fl/hillsborough/registered-seeds/baguqeerawjoumtbqv6ibsekda5qds4w2qotgk2a3rys2iim4k5k3w7h7rcua/"
  },
  "splitter": { "type": "github", "repository": "elephant-xyz/Counties-trasform-scripts", "ref": "<merged commit>", "dir": "hillsborough/bulk" },
  "extra_args": ["--expect-group-cid", "baguqeerawjoumtbqv6ibsekda5qds4w2qotgk2a3rys2iim4k5k3w7h7rcua"],
  "upload_concurrency": 64,
  "timeout_minutes": 360
}
```

The zips use the `county-archive-hillsborough-fl-to-elephant-county` mapping, whose next version must be registered with `hillsborough/bulk/handler.js` (today it runs the generic `bulk/handler.js`).Each source is one capture (the split refuses a folder of several). After the next County
publish, rebuild the lookup from the new group before the run after it.

## Validation (22 Dec 2026: layout, exterior wall, prior roll years; elephant-cli v2.10.0, lexicon #238 County)

200 seeded-random STRAPs of the 13 Dec split (`spl-b198de91…`), split again from the archived sources plus local
copies of the 2025, 2020 and 2010 October archives (receipts as above), then `transform --embed-captures` + `validate`
(offline, County `bafkreia2wflsvhxbz55aqzk6o6bz224376jpafrhajofjrhh5capx5neim`). Every capture the split wrote
before is byte for byte the same; each parcel gains one `hcpa-roll-<YYYY>` capture per archive that has it.

| | before (main) | after |
|---|---|---|
| layout | 0 | 948 on 172 parcels (10 Building layouts) |
| structure | 157 on 157 parcels | 192 on 184 parcels (165 with an exterior wall) |
| tax | 200 (2026) | 754: 2026 x 200, 2025 x 200, 2020 x 189, 2010 x 165 |
| valid | 184 / 200 | 184 / 200 (the same 16 fail on `property_has_address`, as before) |

Every other class is unchanged.

## Validation (11 Dec 2026, elephant-cli build-b0647e9, `package --embed-captures --offline`, lexicon #225 schemas)

305 parcels (every 1,762nd published STRAP present in layer 0, plus 5 new STRAPs): 305/305 package; 300/300
registered parcels have the published property CID and the published geometry CIDs; the 5 new STRAPs get new
property CIDs. 1,251 captures became 1,251 `source_document`s, each linked from exactly its own request (checked by
decoding each document); the only requests without a page are the 301 published boundary requests.

## Known gaps

- **Boundaries are carried over** from the published group (statewide layer / HCPA `objectIds` queries, not archived).
  The 15 new STRAPs have none.
- **143 published parcels are not in today's layer 0** (see "Coverage") and get no zip.
- **Confidential parcels** (3,124 blank STRAPs) are not written; Atlas never had them under a STRAP either.
- **Not mapped**: grantor / grantee of `allsales.dbf`, layer 0's building value, condition and quality class
  (`B<k>_VALUE`, `B<k>_COND`, `B<k>_QUALITY`: no lexicon field), buildings after the third (layer 0 has 3 slots), land
  lines (layer 1) and extra features (layer 2).
- **No utility**: heating / cooling is an HCPA structural element (`Heat/Ac`, e.g. "Central") that no free bulk file
  carries: not layer 0, not the downloads page files, not the October archives. It is on the per-parcel property
  search API (`https://gis.hcpafl.org/CommonServices/property/search/ParcelData?pin=<STRAP>`, `buildings[].constructionInfo`,
  about 7 KB a parcel, with roof, interior walls, flooring and sub-areas) and in the paid CAMA extract (MAF CD, $125).
  Mapping it needs that capture first.
