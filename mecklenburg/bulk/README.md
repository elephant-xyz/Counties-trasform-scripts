# Mecklenburg County, NC (`mecklenburg-nc`): raw county layers through the per-parcel pipeline

One `elephant-cli package` run per parcel, from one input zip per parcel, built from the raw county GIS and Assessor
layers archived in Oracle prepare, plus the registered Seeds lookup of the published Atlas County group (so every
published parcel keeps its property ID and boundary; `atlas-county-group` is not used).

| File | What |
|---|---|
| `split.mjs` | Raw layer captures -> one input zip per parcel (bounded memory, no dependencies) |
| `handler.js` | Per-parcel County handler for `elephant-cli package` (self-contained ES module, about 65 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `registered-seeds.mjs` | Copy of `_shared/registered-seeds/seeds.mjs` (`node _shared/registered-seeds/sync.mjs`; never edit it here) |
| `test/*.test.mjs` | `node --test mecklenburg/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw sources

All under `s3://elephant-oracle-prepare/prepare/nc/mecklenburg/`. Each capture folder holds `receipt.json` (sha256 of
every file), `manifest.ndjson` (exact URL, time, status and sha256 of every ArcGIS query page) and
`pages/<n>.json.gz`. The split checks every file against the receipt before reading it.

| `--source` | Capture | Layer | Rows | Join key | Used for |
|---|---|---|---|---|---|
| `gis-parcels` | `gis-parcels/bulk/31f096222897d871edefea3abae07029bc217b092b2280f9147321a42c48cd83/` (2026-11-26) | `TaxParcel_camadata/FeatureServer/0`, attributes only | 450,001 (430,335 parcels; one row per building) | `parcelid` | property, lot, tax, tax_jurisdiction, structure, utility, layouts |
| `cama` | `cama/bulk/06dbdc53127f7d1e3e13fba4b67a31342acbe7957b0e1fbd2330e35646cb18f6/` (2026-11-26) | `CamaDataTables/FeatureServer/3` (`tb_allparceldata`) | 430,411 (one per parcel; 76 not in the parcel layer) | `parcelid` | Seed, current owners (3 owner lines) and mailing address, latest sale; property/tax for the 76 parcels with no parcel-layer row |
| `gis-sales` | `gis-sales/bulk/f669cf031c5b8c2f86e0a690a02860c0a9fb0153a04ca3ed53a6fb04a962ea78/` (2026-11-26) | `TaxParcelSales/FeatureServer/0` | 1,605,719 | `parcelid` | sales_history, deed, buyers (grantee) |
| `gis-master-address` | `gis-master-address/bulk/5212448d5c8f6e2ff550457283643240b0d3835c49cb6bb7ee132f12f3408a99/` (2026-11-27) | `MasterAddressPoints/FeatureServer/0` | 679,544 (4,016 with no parent parcel) | `num_parent_parcel` | ZIP code and postal city of the repaired site address |
| `taxbill` (optional) | `taxbill/properties/<parcel>/<captureId>/` | tax bill search pilot (24 parcels, HTML) | 49 pages | folder name | carried verbatim in the capture; not mapped (see gaps) |

Other captures under the prefix are not inputs: `cama/bulk/1cdcc4cd...` and `gis-sales/bulk/86d30fb8...` are layer
descriptions, `gis-sales/bulk/5350d3c3...` is a 2-page pilot of the full sales read, `gis-parcels/bulk/1a6a8734...` is
the parcel ID list, and `gis-parcels/bulk/{166b8e42,9e354150,a348565a,505de9b2}...` are small `parcelid IN (...)`
reads (two with geometry for 26 new parcels).

The sales layer repeats each transfer once per building of the parcel (same `transferid`, date, book-page, grantee,
price): those rows are one transfer. The parcel layer has some rows repeated with every attribute equal except
`objectid_1`: they are read once.

## Seed and property CIDs

**Lexicon #225 (9 Dec 2026) changes every property ID.** It removed `request_identifier` and the inline
`source_http_request` from every class, so the split writes each Seed without them (the Seed's request goes to the
input's `source_http_request.json`) and the handler links every County entity, the Seed's `parcel` and `address`
included, to the request it came from by `<class>_has_source_http_request` (one `source_http_request_<n>` entity per
distinct request). The registered Seeds below are still used: they keep each published parcel's Seed text, point and
boundaries, but their property CIDs are new ones. The counts below are from before #225.

**Every published parcel keeps its property ID (before lexicon #225).** `registered-seeds` (required) is the lookup of the Seeds the published
Atlas County group registered (`prepare/nc/mecklenburg/registered-seeds/<county group cid>/`: `receipt.json` +
`registered-seeds.ndjson.gz`, built by `_shared/registered-seeds/build.py --geometry`; every object checked against its
CID). For a parcel in it the split writes that Seed's `parcel.json` / `address.json` verbatim (`chooseSeed`), so the
property CID is the published one; `captures/registered-seeds.json` carries the lookup's provenance, the property CID
and the parcel's published geometry objects. The split refuses to run without the lookup (`--new-seeds` builds every
Seed anew, for tests only, and needs `--limit` or `--parcels`). The receipt must be `mecklenburg-nc`'s, its line
count the receipt's, every `parcel_identifier` a string in the split's own key form, and at least 95% of the lookup's
parcels in `gis-parcels` or `cama` (the whole roll, whatever `--parcels` / `--limit`); `--expect-group-cid <cid>`
pins the Atlas County group it was built from (required unless `--limit` or `--parcels` selects at most 1,000); at most `--max-not-in-raw` (default
100; 0 today) published parcels may be missing from the roll; a lookup built
without `--geometry` is refused. The handler requires the Seed of the input zip (`ctx.input.parcel` /
`ctx.input.address`, naming this parcel) and never rebuilds one. `split-summary.json` counts `seed_registered`, `seed_new`, `registered_not_in_raw`
(published parcels the raw read no longer has; listed in `registered-not-in-raw.txt`), `geometry_parcels`,
`geometry_objects`.

A parcel not in the published group gets a Seed built by `handler.js` `seedFiles` from its own rows:

- `parcel.json`: `parcel_identifier` = `parcelid`.
- `address.json`: `unnormalized_address` = the Assessor's `location_address` (as written: `"5812 FOXCREST DR MINT HILL
  NC"`), `city_name` = `municipality_name` = `locationcity` (none when `UNINC`), `state_code` `NC`, `country_code`
  `US`, `latitude`/`longitude` = `gis2`/`gis1`. Without a CAMA location address, the first parcel-layer row with an
  `address` gives the same fields (`address`, `loccity`, `xcoord`, `ycoord`).
- `source_http_request.json` cites the ArcGIS query page that row came from (GET, URL without query,
  `multiValueQueryString` with the page's `where` window), the form the published group uses.

(Why the lookup: the published Seeds cite the query pages of an earlier, unarchived read of `TaxParcel_camadata`; the
layer was renumbered since, so a Seed built from the archived read never has the published CID.)

**Whole county (archived read of 26 Nov 2026, lookup of Atlas County group `baguqeeraj2l4joz7sxbbh65b46r6iylrpjo2urv4g7fdpyjn5reyxyyywnga`):**
430,411 zips; all 430,369 published parcels keep their property CID (0 changed, 0 published parcels missing from the
read); 42 parcels are new (built Seed). All 433,980 published geometry objects are written with their published CID.
`property_has_address` links 399,645 parcels (392,171 before the two-letter suffixes and the LandParcel street-only
link: +2,605 parsed with `CR`/`BV`/`PY`/`TL`, +4,869 LandParcels with no house number); not linked: no house number
14,927 (not a LandParcel, which the lexicon requires a `street_number` for, or a LandParcel whose street would come out wrong: `"N C 73 HY"`, `"WEST BV"`), condo / apartment without a unit 14,471,
unparseable 982, schema pattern 386 (a one-letter initial that is a direction in the street name, `"W T HARRIS BV"`,
`"J N PEASE PL"`, which the lexicon's `street_name` pattern rejects) (580 words after the comma are not units: REAR,
LOT, a direction, ...). `elephant-cli package` (build 41206b9) on 1,000 random parcels: 1,000 ok (927 with
`property_has_address`), property CID equal to Atlas for 1,000 of 1,000, geometry CIDs equal to the published ones for
every parcel with published geometry; street-only LandParcel and two-letter-suffix links pass its validation.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | parcel layer (first row; CAMA for the 76 parcels without one) | `property_usage_type` from `landuse_description` (table `USAGE`); `property_type` from the description and the primary building (`propertyType`); `structure_form` from the primary building's `bldgtype` (`ApartmentUnit` only for a condo parcel: `condo_town_flag` 1 or a condominium land use); `ownership_estate_type` `Condominium` when `condo_town_flag` = 1 (`Leasehold` for `LEASEHOLD INTEREST`); `build_status` from `vacorimprov`; built / effective year of the primary building; `livable_floor_area` = `heatedarea`; `total_area` = `totalarea` (one building); `number_of_units` = sum of the buildings' `resunits`; legal description |
| address_1 (lexicon `normalized_address`) | the Seed's `unnormalized_address` (the Seed in the zip: `ctx.input.address`) | The registered texts are `"<street> <city> NC"`, `"<street>, <unit> <city> NC"` (`"17811 HALF MOON LN, A CORNELIUS NC"`) or either ending `" -<zip>"`; `siteText` gives them to the synced `_shared/address-repair` rules as `"<street> UNIT <unit> <city> NC <zip>"` with the city (the Seed's `city_name` or `UNINC`) as the hint; `UNINC` is no city. The word after the comma is a unit only when it holds a digit, or is one letter a master address point of the parcel names as its unit (`txt_addr_unit`) at that street address; `REAR`, `FRONT`, `LOT`, `BLDG`, `EXT`, directions and unconfirmed letters are dropped (counted as `address_word_after_comma_not_a_unit`). A `(n)` right after the street (`"6739 ALEXANDER RD (2) CHARLOTTE NC"`) is the county's marker for a repeated street name; the master address points never carry it and no `normalized_address` field holds it, so it is dropped from the street text, never folded into `street_name` (counted as `address_street_marker_dropped`). A unit-requiring parcel (condo unit, apartment unit) whose text has no unit takes the unit of its master address points at the same house number and street only when every such point has a unit and they all name the same one, and never when its text had a word after the comma that is no unit (`"19329 WATERMARK DR 432"`). When neither the text nor any master address point at that street address has a unit, and the text had no word after the comma, a condo that is not a `property_type` Unit keeps its address without a unit and goes without `ownership_estate_type` Condominium and the ApartmentUnit form from the `RESIDENTIAL CONDO` building type, which the lexicon ties to a unit (`condo_estate_held_no_unit`; decision of 22 Dec, as Clark and Cobb). `property_type` and usage are kept, and the legal description's unit is never taken. ZIP and postal city from those points when they all agree. Linked by `property_has_address`. A `LandParcel` whose text names only a street (`"NANTZ RD UNINC NC"`) is linked to a street address with no `street_number`, which the lexicon's `property_has_address` rule allows only for a `LandParcel` (counted as `address_repaired_land_street_only`); a zero house number (`"0 CHERYL LN"`) is treated the same way (option A, 18 Dec; counted as `address_zero_house_number_dropped`); no number or unit is ever made up. An address the rules cannot repair (no house number on anything but a `LandParcel`, condo/apartment without a unit, ...) leaves no link (counted as `property_has_address_not_linked` and `address_repair_reason_*`): since lexicon #238 `property_has_address` is required, so that County group does not validate. The Seed is never rewritten, and its address is not linked from the County group (lexicon #238 has no class for it) |
| location | none (fixed nulls) | lexicon #238 moved township / range / section / block from the address to `location`, linked by the required `property_has_location`; Mecklenburg's layers give none of them, so all four are null |
| lot | `totalac`, `landunit`, `gisacres` | `ACRE`: acres as given; `SQUARE FEET`: square feet as given; lot-style units (`LOT`, `WATERFRONT`, ...) carry a count, so the GIS polygon area `gisacres` is used |
| tax_1 | `yearid`, `totlandval`, `totalbldgval`, `totmarkval`, `totalvalue` | land, building, market, assessed values of the roll year |
| tax_jurisdiction | `taxmundist`, `taxspecdist` | The municipality (`Municipal`; not `NA` / unincorporated) and the special district (`FIRE SERVICE *` -> `Fire District`, municipal service districts -> `Special District`), linked from tax_1 |
| structure, utility | building rows | One building: `property_has_structure` / `property_has_utility`. Several: one `Building` layout per building row (number, built year, finished and total area) with its own structure and utility (`layout_has_structure`, `layout_has_utility`). Wall, foundation, interior wall, roof, frame, stories, attachment and heating tables as published |
| layout (rooms) | `bedrooms`, `fullbath`, `threequabath`, `halfbath` | Only for a building that is one dwelling (single-family, townhouse, condo unit, patio/modular/manufactured home; `resunits` <= 1); under its Building layout when the parcel has several. Apartment and commercial buildings' counts are building totals or plumbing fixtures, not rooms of one home, and give no rooms. A dwelling count above 20 (e.g. 334 bedrooms in a 2,202 sq ft house) is not turned into rooms |
| person / company (owners), mailing_address | CAMA owner lines 1-3 and billing address | Company when the line has no first name or names an organisation; person otherwise (first token first name, rest middle name, `JR`/`SR`/`II`/... suffix). Care-of lines (`C/O ...`, `ATTN ...`) are mailing attention lines, not owners. One mailing address, linked from every owner: a lexicon `normalized_address` (lexicon #238), its street line split by the synced `_shared/address-repair` rules; a line they cannot split (PO box, care-of, foreign) keeps its street parts null; city, state and ZIP from their columns when they pass the lexicon patterns; country null (no column) |
| sales_history, deed, buyers | `gis-sales` (+ the Assessor's latest sale) | One sale per transfer: date (local day), price above 0, sale type (`Qualified`/blank -> `TypicallyMotivated`, `PROBATE` -> `ProbateSale`), deed from the book-page legal reference (deed type where the description names one), grantee as buyer. The Assessor's latest sale is the transfer with its date and book-page (or date and price): the current owners are its buyers; when no transfer matches, it is written from the ownership block. Owners with no dated sale hang on an undated sale |

| geometry_N | the registered Seeds lookup | The published group's geometry objects of the parcel, verbatim but for `request_identifier` and `source_http_request` (`parcel_has_geometry` from the Seed `parcel`); none for a new parcel |

Every entity is linked by `<class>_has_source_http_request` to the query page its row came from (geometry: the request it was published with).

### Recording what was mapped

With elephant-cli's `map` (`package --embed-captures --record-work`, Transform's per-county `recordMappedWork`),
every filled field is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value it was read from in
its capture, `to` the field), linked from its entity and to the capture's `source_document`. `buildGroup` computes every
value exactly as before; each `ent()` names, per field, the `[object, key]` pairs of the parsed captures it read, and
`recordMapped` calls `ctx.map` for the fields that are filled. A field computed from several values (property type
from the land use and the primary building, lot size from `totalac` and `landunit`) is recorded from each of them; a
room layout from the count it was made from (`bedrooms`, `fullbath`, ...); `address_1`'s postal code, postal city or
unit from the master address points they were taken from. A published boundary is recorded from its `polygon` in
`registered-seeds` (one unit per vertex coordinate). Not recorded: the Seed's values (`parcel_identifier`, the street
parts of `address_1`), fixed values and nulls. Without `ctx.map` (older elephant-cli, or the tests) nothing is
recorded, and the output is the same with or without it.

## Differences from the published group (measured on 1,126 published parcels)

The published County group (Atlas PRs 122, 172, 181, 185) was converted by `prismteam-ai/county-repair-job`
(archived; not used). Compared field by field on 1,126 published parcels (650 chosen to cover every land use, building
type, wall, roof, foundation, heat, deed and sale code in the layer, every parcel with 15 or more building rows, and
about 230 at random):

- Same values: tax (1,113/1,113 on all 5 fields), lot area (1,062/1,063), structure fields and heating (100%),
  livable and total area (100%), usage type (1,099/1,101), property type (1,047/1,126), build status (1,102/1,108);
  every dated published sale (3,652) is written.
- Written here and not in the published group: tax jurisdictions, a lot for lot-unit parcels (from `gisacres`), every
  building of a multi-building parcel with its own structure and utility, `number_of_units` as the sum over buildings
  (published: one building's count), company names in source order (published: `"<first field> <last field>"`), the
  third CAMA owner line.
- Not written here and in the published group: room
  layouts from apartment / commercial building totals (published: up to 120 `Bedroom` layouts for one apartment
  building), undated empty sales for parcels whose owners have a dated sale, and lot acreage rounded to 4 decimals
  (written here as given).
- Built years and type follow the primary building (largest finished area); published used the first row of its read.
- `property_has_address` links the repaired structured `address_1` (684 of 1,126); published linked the Seed's
  unnormalized address. Not repaired: apartment / condo parcels whose text has no unit (368), no house number (56),
  unparseable (13), schema pattern (5).

## Known gaps (need a person)

- **Parcel geometry of new parcels:** the archived `TaxParcel_camadata` full read has no geometry, so geometry is the
  published polygon carried over; a parcel not yet published (42 today) gets none until the layer is re-read with
  geometry (`outSR=4326`).
- **Output limit:** 4 parcels have more output files than Transform's 512 (`01736108` 891, `01736111` 569, `10102101`
  1,539, `14505113` 793: retirement communities and apartment campuses with 50-170 buildings). Their records are valid
  (checked in slices of 12 buildings with `elephant-cli package`); nothing is trimmed. Raising the limit is a person's
  decision.
- **Tax bills:** the tax bill search was a 24-parcel pilot (`taxbill`); the pages are carried in the capture, not
  mapped (bill amounts would need a capture of every parcel, and the detail page's request is not in its receipt).
- `taxfiredist` (fire district) is not written: for municipal parcels it repeats the city.

## Run

```bash
P=s3://elephant-oracle-prepare/prepare/nc/mecklenburg
for s in gis-parcels/bulk/31f096222897d871edefea3abae07029bc217b092b2280f9147321a42c48cd83 \
         cama/bulk/06dbdc53127f7d1e3e13fba4b67a31342acbe7957b0e1fbd2330e35646cb18f6 \
         gis-sales/bulk/f669cf031c5b8c2f86e0a690a02860c0a9fb0153a04ca3ed53a6fb04a962ea78 \
         gis-master-address/bulk/5212448d5c8f6e2ff550457283643240b0d3835c49cb6bb7ee132f12f3408a99; do
  aws --profile oracle-prepare s3 cp --recursive $P/$s raw/${s%%/*}/; done
aws --profile oracle-prepare s3 cp --recursive $P/taxbill/ raw/taxbill/
aws --profile oracle-prepare s3 cp --recursive \
  $P/registered-seeds/baguqeeraj2l4joz7sxbbh65b46r6iylrpjo2urv4g7fdpyjn5reyxyyywnga/ raw/registered-seeds/
node mecklenburg/bulk/split.mjs --source gis-parcels=raw/gis-parcels --source cama=raw/cama \
  --source gis-sales=raw/gis-sales --source gis-master-address=raw/gis-master-address --source taxbill=raw/taxbill \
  --source registered-seeds=raw/registered-seeds --out zips/ [--parcels list.txt] [--limit N] [--tmp <dir>] \
  --expect-group-cid <county group cid>
elephant-cli package --input-zip zips/<parcel>.zip --handler mecklenburg/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<parcel> --json
node --test mecklenburg/bulk/test/*.test.mjs
node mecklenburg/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
node _shared/registered-seeds/sync.mjs --check      # registered-seeds.mjs is the shared copy
```

The raw captures are about 300 MB. The split reads each page once into 256 hash buckets on disk, then writes the zips
bucket by bucket: 50,000 parcels took 50 s with a peak RSS of 273 MB (394 MB of zips); the whole county is about
430,000 zips, about 3 GB.
