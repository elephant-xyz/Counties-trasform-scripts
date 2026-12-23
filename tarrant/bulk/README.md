# Tarrant County, TX: raw-source per-parcel transform

Builds Tarrant's County data group, one parcel at a time, with `elephant-cli package` (Transform's `elephant`
engine). The input is the official files as archived in Oracle prepare. It never reads a published Atlas group
(`atlas-county-group`).

| File | What |
|---|---|
| `split.mjs` | raw archived captures -> one input zip per TAD account (streaming, bounded memory) |
| `handler.js` | the per-parcel County handler (self-contained ES module, no network, no filesystem, ~50 KB) |
| `zip.mjs` | the deterministic zip writer (copy of `bulk/zip.mjs`) |
| `registered-seeds.mjs` | generated copy of `_shared/registered-seeds/seeds.mjs` (`node _shared/registered-seeds/sync.mjs`) |
| `test/` | `node:test` unit tests on synthetic, sanitized fixtures (`npm test` in this folder) |

The mapping rules are the ones that built Tarrant's first County publish (Atlas pull request 160):
`tarrant/transform/tarrant-tx/transform.mjs` and the `pack` step of `tarrant/capture/tarrant-tx/fetch.mjs`, on
branch `tarrant-recovered-code` (pull request 756). They are ported unchanged. The only difference is input: the
handler reads the raw rows in the zip instead of a pre-joined `rows.ndjson.gz`, and does the join itself. See
`tarrant/docs/tarrant-county-findings.md` on that branch for the field-by-field decisions.

## Raw sources (`s3://elephant-oracle-prepare/prepare/tx/tarrant/`)

| `--source` | Archived capture | File used | Request recorded |
|---|---|---|---|
| `cama` | `cama/bulk/01dfcf12…/PropertyData.zip` (+ receipts) | member `PropertyData(Delimited).txt`: TAD "Property Data", pipe delimited with a header line, one row per account and deed instrument | `GET https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP` |
| `cama` | `cama/bulk/18729dba…/TP_All_Taxing_Units.zip` (+ receipts) | member `<date>_2026_APPRAISAL_INFO.TXT` (~14 GB, fixed width, True Prodigy Legacy 8.0 export, layout `TP_Legacy8.0.32-AppraisalExportLayout.xlsx` sheet "Property") | `GET https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip` |
| `cama` | the same `TP_All_Taxing_Units.zip` | members `<date>_2026_APPRAISAL_IMPROVEMENT_INFO.TXT` (file #7, 104 MB), `…_IMPROVEMENT_DETAIL.TXT` (#8, 1.7 GB) and `…_IMPROVEMENT_DETAIL_ATTR.TXT` (#9, 421 MB), fixed width, sheets "Improvement", "ImprovementDetail", "ImprovementDetailAttributes" | the same GET |
| `gis-parcels` | `gis-parcels/bulk/c0896b36…/` | `pages/page-NNNN.json.gz`: TAD `OD_Parcels` MapServer layer 0, 349 pages of 2,000 OBJECTIDs, each with its page receipt | each page's own ArcGIS query URL |
| `registered-seeds` | `registered-seeds/<county group cid>/` (`receipt.json` + `registered-seeds.ndjson.gz`) | the Seed and the published geometry of every property in the Atlas County group (`_shared/registered-seeds/build.py --geometry`) | the Atlas group in `receipt.source` |

A source folder may be the source's folder, its `bulk/` folder or one capture folder: the split finds every
`receipt.json` (`oracle.prepare-receipt.v1`) below it. If several captures hold the same file, the latest
`capturedAt` wins. Every archived file is checked against its capture receipt's sha256, and every ArcGIS page body
against its page receipt's sha256, before anything is read.

## Join keys

- **Parcel list:** the real-property accounts of PropertyData (`RP` = `R` or `C`), as in the County publish.
  Business personal property (`P`), minerals (`M`) and blank-`RP` rows are not parcels. 2026-12-02 file: 725,987
  accounts.
- **Parcel ID:** `Account_Num`, zero-padded to TAD's 8 digits (`03408744`). It is the `parcel_identifier` and the
  zip name.
- **True Prodigy:** `prop_id` (cols 1-12) as a number equals `Account_Num`, in APPRAISAL_INFO and the three
  improvement files. Every row of the account is kept. The
  handler takes the first row's situs. A later row with a different situs and a higher `sup_num` replaces it
  (fetch.mjs `pack`).
- **Geometry:** OD_Parcels `TAXPIN` = the first PropertyData row's `GIS_Link`. Condo units, improvement-only accounts
  and boundary splits share a polygon, so a feature can go into several zips.

## Input zip (one per account)

| Entry | Holds |
|---|---|
| `parcel.json`, `address.json` | the Seed: the registered Seed for a published account, else the handler's own `seedFor()`; without `request_identifier` and `source_http_request` (lexicon #225) |
| `source_http_request.json` | the Seed's request (its parcel's: the PropertyData GET) |
| `captures.json` | `{captures: [{name, path, provenance}], seed: {registered, property_cid, source, address_request?}}` (`address_request`: the Seed address's own request when it is not the parcel's, e.g. the True Prodigy GET): per source, the request, capture id and time, Oracle prepare key, sha256, zip member, Last-Modified; `seed.source` is the lookup's `receipt.source` and sha256 |
| `captures/cama.json` | `{parcel_identifier, source, records: {property_data: {header, rows}, appraisal_info: {rows}, improvement_info: {rows}, improvement_detail: {rows}, improvement_detail_attr: {rows}}}`: the account's verbatim lines (a zip split before 22 Dec 2026 has no improvement records and gets no structure, utility or layout) |
| `captures/gis-parcels.json` | `{parcel_identifier, source, records: [{page, request, response_sha256, attributes, geometry}]}`: the verbatim features |
| `captures/registered-geometry.json` | `{parcel_identifier, property_cid, source, geometry: [object]}`: the property's published geometry objects (registered Seed with published geometry only) |

## Lexicon #225: requests are entities

Since lexicon #225 (elephant-cli v2 #273) no entity carries `request_identifier` or `source_http_request`, and the CLI
no longer passes `ctx.input.request_identifier`: the handler takes the parcel ID from `ctx.input.parcel`. Each
distinct request is written once as `source_http_request_<n>` and linked from every entity that cites it with
`<class>_has_source_http_request`. The Seed's `parcel.json`/`address.json` carry neither field (a registered Seed too, so every property CID is new;
its address text, point and boundaries are still the registered ones); the split writes the parcel's request as
`source_http_request.json` (`ctx.input.source_http_request`) and, when the Seed address cites another one (the True
Prodigy GET), that one as `captures.json` `seed.address_request`. The handler links the Seed's `parcel` to its request
(since lexicon #238 the Seed's `address` is no class of the County group, so it is not linked; it stays in the Seed); a registered geometry object loses the two fields and is linked to its published request.
Every property CID is new (the Seed changed), as intended.

## Seed and property CIDs

Before lexicon #225 a property's ID was the CID of its Seed, as published (below); since #225 every Seed changed, so
every property CID is new. A property's ID is the CID of its Seed. Every account already in the published County group keeps it: the split
writes the **registered** Seed (`--source registered-seeds`, required) byte for byte, and builds a Seed only for an
account the group does not have. The split refuses a lookup that is not Tarrant's (`receipt.county` must be
`tarrant-tx`), was built without `--geometry`, is not of the group given with `--expect-group-cid` (checked against
`receipt.source.cid`), has a line count other than `receipt.properties`, a `parcel_identifier` that is not an 8-digit
TAD account, or fewer than 95% of its accounts in PropertyData. `--new-seeds` (build every Seed anew) is for tests
and needs `--limit` or `--parcels`. `split-summary.json` counts `lookup_entries`, `lookup_in_raw`, `seed_registered`,
`seed_new`, `registered_not_in_raw` (listed in `registered-not-in-raw.txt`) and `seed_address_not_current_roll`
(listed in `seed-address-not-current-roll.txt`).

**address_1 follows the roll.** The Seed is never changed (the property ID is its CID). `address_1` is not the Seed's
address object: it is a separate structured address the handler splits out of a site address. The handler takes that
site address from the current roll (`seedFor(caps, pid).address`), not from the registered Seed, so for an account
whose situs changed since the publish the County group still shows the roll's address, while the Seed keeps the
registered one. For every other account the two are equal and nothing changes.

**Boundaries carry over.** The lookup holds each property's published `geometry` objects; the split puts them in
`captures/registered-geometry.json` and the handler writes them verbatim, so the geometry CIDs and the
`parcel_has_geometry` relationship CIDs stay the published ones. An account the group has no geometry for falls back
to its OD_Parcels polygons (`geometry_from_gis` in the summary; `geometry_none` when OD_Parcels has none either).

Why it matters: the rebuild from the Dec 2 roll published 34 property IDs the Nov 13 publish did not have, and lost
35 (14 of them with permits). 11 are accounts whose True Prodigy situs row appeared or disappeared between the rolls,
so the built Seed address switched between `"<situs>, <CITY>, TX <zip>"` and `"<Situs_Address>, TX"`; the lookup
keeps their IDs. The other 24 published accounts are no longer in PropertyData (TAD retired them; 23 new accounts
appeared): the split cannot write them and lists them in `registered-not-in-raw.txt`.

Whole county (Dec 2 roll, Atlas group `baguqeerahsndtre…`, lookup built with `--geometry`, sha256 `0a3576eb…`):
725,964 of the 725,988 published accounts are in PropertyData (99.997%) and get their registered Seed; 24 are not;
23 accounts are new. 717,458 of the registered accounts carry their published geometry (724,199 objects); the other
8,506 have none in the group and fall back to OD_Parcels. Of the 11 accounts whose registered Seed address is not
the roll's, `address_1` changes on 9 (the other 2 have no repairable address either way).

`package` (elephant-cli build-7b80b9b) on 2,034 accounts (2,000 random, the 11 above, the 23 new): 2,034 ok; property
CID equal to Atlas on 2,011/2,011 published accounts; geometry and `parcel_has_geometry` CIDs equal to Atlas on
1,985/1,985 accounts with published geometry. The first 96,563 zips of a whole-county split all give their published
property CID (2 new).

A new Seed is built exactly as the publish built it:

- `parcel.json`: `{parcel_identifier}` (before #225 also `request_identifier` and `source_http_request`), citing the
  PropertyData GET.
- `address.json`: when a True Prodigy situs exists, `"<num> <prefix> <street> <suffix>[ #unit], <CITY>, TX <zip5>"`
  with `city_name`, `postal_code`, `unit_identifier`, `state_code`, `country_code` and `municipality_name` (from the
  TAD city code in `entities`), citing the True Prodigy GET.
- Otherwise `"<Situs_Address>, TX"`, citing the PropertyData GET, or `unnormalized_address: null` when neither
  source has a site address.

Sample checks against the published groups (the published group of each parcel, from
`prepare/tx/tarrant/parcels/2026-12-06/<account>.zip`):

| Sample | Package | Property CID = published |
|---|---|---|
| 66 diverse accounts | 66/66 pass, 0 findings | 66/66 |
| 1,000 random accounts | 1,000/1,000 pass, 0 findings | 1,000/1,000 |
| first 60,000 accounts of PropertyData (`--limit 60000`) | 60,000/60,000 pass, 0 findings | (not compared) |

The 66 diverse accounts cover every class, condos, multi-instrument rows, shared GIS links, no-geometry, ag value,
14-digit volume/page instruments, blank class and no situs.

## County group

`property`, `parcel` (Seed), the repaired `address_1`, `location`, `lot`, `tax` (2026 market, land,
improvement, appraised, ag), `sales_history` (the current owner's recorded deed date; Texas is non-disclosure, so
there is no price), one `deed` per distinct instrument, the owners as `person` or `company`, the owner mailing
address, and one `geometry` per outer polygon ring. Then the shared `_shared/address-repair` rules (the generated
block, identical to `bulk/handler.js`'s; `test/split.test.mjs` fails if it goes stale) split the current
roll's site address into `address_1`, linked by `property_has_address`. The Seed stays unchanged.

**Lexicon #238 (17 Dec 2026).** `address_1` and the owner mailing address are `normalized_address` (street parts,
city, state, ZIP; no unnormalized text, no township/range/section/block). The County group requires
`property_has_address` and `property_has_location`: `location_1` has township, range, section and block null (TAD
gives none). The mailing address is `Owner_Address` split by the shared rules, with the city and state of
`Owner_CityState` and `Owner_Zip(+4)`; a PO box, a foreign or unusable city/state or a line the rules cannot parse
is not written (counted as `mailing_address_not_written_*`). Option A (18 Dec 2026): a `LandParcel` situs with a
street but no house number keeps `address_1` with `street_number` null. An unimproved vacant account (class C1,
C1C or O1 with no improvement value) is a `LandParcel` (lexicon #238 deprecates `VacantLand` as a property type; as
Harris #1013, Collin, Denton and Dallas), with `build_status` `VacantLand` and its usage kept, so a vacant lot whose
situs is `0 <street>` keeps its street; an improved vacant account keeps `VacantLand`. A condo (class A3, or class A with CONDO in
the legal description) whose situs has no unit keeps `address_1` without a unit, and its `ownership_estate_type` is
not written (decision of 22 Dec, as Clark #997 and Cobb #1009; counted `condo_estate_held_no_unit`). `property_type`
and usage stay as the class says, and the legal description's unit is never used. The lexicon accepts no other incomplete
address (it needs a street name, a number unless the property is a `LandParcel`, and a unit for condos), so every
other unrepairable address stays unlinked with its reason in the stats, and that group does not validate.

Compared with the published groups (1,000 random accounts):

- Every entity class has the same count. The exception is one deed more: a new instrument in the newer roll.
- Every entity is identical except:
  - The site address: `address_1` is repaired on 966 of 1,000 accounts. 34 are left unrepaired under the shared
    rules: house number `0`, an unparseable situs, or an apartment complex or condo with no unit in the source.
  - Records whose source rows changed between the Nov 13 roll behind the publish and the Dec 2 archived roll:
    13 tax rows, 4 deed dates and 3 instruments.
  - Geometry `source_http_request`: the OD_Parcels re-download moved the OBJECTID page windows. The polygons are
    identical.
- When the property address is not repaired (and option A does not apply), or no source has a site address, the
  property is not linked to an address. The lexicon rejects a linked address with no street parts, and the Seed still
  links the address to the parcel. Published groups linked it.

### Structure, utility and layouts (22 Dec 2026)

From the True Prodigy improvement files, rows of the roll year only (`prop_val_yr` = `Appraisal_Year`), citing the
True Prodigy export's request:

- `structure_1` (`property_has_structure`): from the feature rows (file #9, `imprv_attr_desc|imprv_attr_cd`) whose code
  names a lexicon value outright: `ExtWall` Brick / Stone / StuccoSidi / StucMasonr / VinylSidin / WoodSiding /
  ConcFbSidi / ConcreteBl / Metal / CorrPanel / Glass / Log and `ExtCover` ConcreteBl / Metal / Log ->
  `exterior_wall_material_primary`; `FloorType` Carpet / Hardwood / Linoleum -> `flooring_material_primary`;
  `Foundation` ConcSlab -> Slab on Grade + Poured Concrete, PierBeamJo -> Pier and Beam; `IntWall` SheetRock / Plaster /
  WoodPanel / Metal -> `interior_wall_surface_material_primary`, Painted -> `interior_wall_finish_primary`, WallPaper ->
  `interior_wall_finish_secondary`; `RoofMaterial` BuiltUp / WoodShake -> `roof_covering_material`, Comp / Metal / Tile /
  WoodShake -> `roof_material_type`; `RoofType` Flat / Gable / Hip / Mansard / Gambrel / Shed -> `roof_design_type`;
  improvement type `ResSFAttac` -> `attachment_type` Attached. A field is written only when every mapped row of the
  account agrees (`structure_conflict_<field>` otherwise). Not mapped (no exact lexicon value): residential `ExtCover`
  Masonry / Frame / MultiMat (most houses), `FloorType` TileTerraz / Vinyl / Concrete, default and Unassigned codes.
- `utility_1` (`property_has_utility`): `CentralHeatAir` CentralHea -> `heating_system_type` Central, CentralAir ->
  `cooling_system_type` CentralAir; `HeatCool` PackageUni -> `hvac_system_configuration` PackagedUnit.
- `layout_<n>` (`property_has_layout`), one per detail row (file #8) of a mapped type, with its area
  (`size_square_feet`; `livable_area_sq_ft` for the living area) and `built_year`: ResMain / ResMH Living Area, ResG
  Attached Garage, ResDG / DetachGar Detached Garage, ResCP Carport, ResP Porch, ResEP Enclosed Porch, PorchScree
  Screened Porch, ResSW / SwimPool Pool Area, ResSS Shed, ResSR Storage Room, ResGH Greenhouse, ResB / BasementUn
  Basement, AtticUnfin Attic. Other detail types (additions, converted garages, commercial segments, fences, paving)
  have no lexicon space type and are counted (`layout_detail_not_mapped_<code>`).
- TAD exports `Rooms: Bedrooms`, `Rooms: Bathrooms` and `NoOfUnits` rows without a count (the code is the attribute's
  name), and PropertyData's room columns are blank: bedroom and bathroom counts are in no TAD bulk file.

### History: earlier certified rolls (`--source cama-history`, 22 Dec 2026)

`s3://elephant-oracle-prepare/prepare/tx/tarrant/cama-history/bulk/<sha256 of the file>/`: one capture per TAD
download, `GET https://www.tad.org/content/data-download/<file>`, archived 22 Dec 2026 with the same receipts as `cama`:
`PropertyData_<YYYY>(Certified).ZIP` for 2014-2025 (71-83 MB zipped, the PropertyData layout with 56 columns) and
`PropertyDataSupplemental_<R|C|P|M>_<YYYY>(Certified).ZIP` for 2020-2025. The split puts each parcel account's R/C rows
of each year, and its rows of the latest year's R and C supplemental files, verbatim in `captures/cama-history.json`.

- `tax_<n>`: one per earlier roll year (2014-2025) from the account's first row, the same fields as the current `tax_1`,
  citing that year's file.
- `sales_history_<n>` + `deed_<n>`: every earlier recorded deed: a `Deed_Date` / instrument set no later roll carries
  as the current owner's (`Deed_Date` 1900 is none). Its deeds are that roll's instruments; its buyer is the owner of
  the earliest roll carrying it (person/company by the same name rules, no mailing address). An owner-name change
  without a new deed is not a transfer and writes nothing. A sale and resale between two certified rolls is not
  visible (TAD publishes no deed chain; the County Clerk does).
- `structure_1.number_of_stories`: the latest supplemental row's `NumberofStories` (1-10) of an improved account.

## Mapped work (`package --record-work`)

The handler tells elephant-cli where each written field was read (`ctx.map(capture, keys, {entity, field})`), so
`package --embed-captures --record-work` writes one `work` record (stage `mapped`) per source unit and field.
Without `--record-work` nothing is recorded and the output is byte-identical.

- A PropertyData row and a True Prodigy row are each one source unit (the whole line, `$.records.property_data.rows[i]`,
  `$.records.appraisal_info.rows[i]`), so every field read from a row maps to that row: property, lot, tax, sale,
  owners, mailing address from the account's first row; each deed from the row that holds its instrument; address_1
  from the situs row (or the PropertyData row when the situs comes from `Situs_Address`).
- OD_Parcels polygons map to the feature's `geometry.rings`.
- Not mapped: fixed values (`country_code`, `state_code`), the Seed (`parcel_identifier`, parcel, address), the
  published boundaries from `registered-geometry` (the registered Seeds lookup, not the county's files) and the
  `source_http_request` entities (the lexicon has no `source_http_request_has_work`).

## Run

```bash
# local copies of the archived captures (read only)
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/tarrant/cama/bulk/ raw/cama/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/tarrant/gis-parcels/bulk/ raw/gis/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/tarrant/registered-seeds/<county group cid>/ raw/registered-seeds/
node tarrant/bulk/split.mjs --source cama=raw/cama --source gis-parcels=raw/gis --source registered-seeds=raw/registered-seeds \
  --expect-group-cid <county group cid> --out zips/ [--parcels list.txt] [--limit N]
elephant-cli package --input-zip zips/<account>.zip --handler tarrant/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<account> --json
```

Measured on 4 aarch64 cores: 60,000 accounts split in 64 s with a peak RSS of 334 MB (290 MB of zips). The 14 GB
APPRAISAL_INFO member streams in about 30 s. A full county (~726k accounts) needs about 3.5 GB for zips and about
1 GB for the gzip buckets (`--tmp` moves them). `package` takes about 0.05 s per parcel.

## Known gaps and quirks

- **Not mapped yet:** the True Prodigy land-detail, sketch and taxing-unit (`APPRAISAL_ENTITY_INFO`, 25 GB) files
  (`tax_jurisdiction`, lot front/depth). The improvement files are mapped since 22 Dec 2026 (above).
- PropertyData's bedroom, bathroom, garage, heat/air and structure-count columns are empty on R/C rows (layout: "no
  longer used"). `Swimming_Pool_Ind` has no home in the classes written.
- Unparsed owner names are not written: ETAL, four or more tokens, or mixed `&` and "and" (~5% of accounts; see
  the findings file). Nothing is guessed.
- One PropertyData line (a personal-property account) has an extra `|`. It is not a parcel row.
- Wiring into System (`config/transforms.json` in `county-pipeline-configuration`) and a Transform registration are
  a person's decision after review.
