# Collin County, TX (`collin-tx`): raw Collin CAD files through the per-parcel pipeline

One `elephant-cli package` run per real-property account, from one input zip per account, built from the raw Collin
Central Appraisal District (CCAD) captures archived in Oracle prepare. Nothing here reads a published Atlas group.

| File | What |
|---|---|
| `split.mjs` | Raw CCAD captures -> one input zip per account (streaming page by page, bounded memory, no dependencies) |
| `handler.js` | Per-account County handler for `elephant-cli package` (self-contained ES module, about 48 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/handler.test.mjs` | `node --test collin/bulk/test/*.test.mjs`: synthetic fixtures only |

The rules are ported from the published conversion (branch `collin-tx-scripts`, PR #750: `collin/adapter/transform.mjs`,
`geometry.mjs`, `run/process-chunks.mjs`; Atlas `TX/collin`).

## Raw sources

| Source | Prepare folder | What | Rows |
|---|---|---|---|
| `cama` | `s3://elephant-oracle-prepare/prepare/tx/collin/cama/bulk/1fc4143930661d1d86ba4c6e59d95925f12054e407ffe703b13fbe69262e04d6/` | Collin CAD 2026 roll on data.texas.gov (Socrata `5tkr-3759`), 101 pages of 5,000 rows ordered by `propid`, captured 2026-11-25 | 502,669 accounts (461,216 Real, 2,593 Mobile Home, 38,855 Personal, 5 Mineral), one row each |
| `gis-parcels` | `s3://elephant-oracle-prepare/prepare/tx/collin/gis-parcels/bulk/a19d0af9004e2e3729ca981d424afb4fddfa9643def7078d7b4925c51e2a2286/` | CCAD ArcGIS `CCAD_Parcel_Feature_Set/FeatureServer/4`, 221 pages of 2,000 features (`OBJECTID`, `propID`, WGS84 rings) | 441,838 features (6,669 without `propID`) |

Each capture folder holds `receipt.json` (sha256 of every archived file), `receipts.jsonl` (one line per page: the
exact GET, fetch time and the sha256 of the response body) and `pages/NNNNN.json.gz`. The split checks both: each file
against `receipt.json`, each gunzipped page against its `receipts.jsonl` line.

Join key: the roll's `propid` = the GIS feature's `propID` (string, never digit-normalized). An account may have
several GIS features; each outer ring becomes one geometry.

## Lexicon #225: requests are entities

Since lexicon #225 (elephant-cli v2 #273) no entity carries `request_identifier` or `source_http_request`, and the CLI
no longer passes `ctx.input.request_identifier`: the handler takes the parcel ID from `ctx.input.parcel`. Each
distinct request is written once as `source_http_request_<n>` and linked from every entity that cites it with
`<class>_has_source_http_request`. The Seed's `parcel.json`/`address.json` carry neither field; the split writes the Seed's request (the roll page
GET) as `source_http_request.json` (the CLI passes it as `ctx.input.source_http_request`) and the handler links the
Seed's `parcel` to it.

## Lexicon #238: normalized_address and location

Since lexicon #238 (17 Dec 2026) the County group's addresses are `normalized_address` (street parts only, no
one-line text, no township/range/section/block) and every property needs a `location` (`property_has_location`). The
Seed's `address` is no class of the County group, so it is no longer linked (it stays in the Seed). The site address is
always `address_1`, linked with `normalized_address_has_source_http_request`; `location` holds the legal block and lot
(`legalabssubblock`, `legalabssublot`; township, range and section null) and is linked with
`location_has_source_http_request`. Owner mailing addresses are `normalized_address` too (see the table).
Every property CID is new (the Seed changed), as intended.

## Seed and property CIDs

`handler.js` `seedFiles` (used by the split) writes the Seed as the published conversion did:

- `parcel.json`: `parcel_identifier` = `propid`. `source_http_request.json`: the roll page GET whose stored response
  holds the row (from `receipts.jsonl`, e.g. `$order=propid&$limit=5000&$where=propid > '534595'`).
- `address.json`: structured (`street_number`, `street_name`, `street_pre_directional_text`, `street_suffix_type`,
  `unit_identifier`, `city_name`, `postal_code`, `plus_four_postal_code`, `state_code` TX, `county_name` Collin,
  `country_code` US, `block`/`lot` from the legal) when every situs part maps to the lexicon (house number present, no
  direction inside the street name, prefix a direction, suffix an exact USPS abbreviation, city and ZIP present);
  otherwise the same common fields plus `unnormalized_address` = the roll's `situsconcat` (null when the roll has none).

Personal (BPP) and Mineral accounts are not parcels and get no zip (the published group has 463,809 = 461,216 Real +
2,593 Mobile Home).

**Checked (before lexicon #225; since #225 every property CID is new):** 72 sample accounts (every state category present, condo/UDI units, vacant land, commercial/industrial,
mobile homes, utilities, accounts without a deed, without GIS, with several GIS features, foreign mailing addresses,
unmapped suffixes, directions inside street names) packaged with `elephant-cli package`: 72/72 pass with 0 findings and
72/72 property CIDs equal the published ones (`prepare/tx/collin/parcels/2026-12-06/<propid>.zip`, which carries the
published `property_cid`).

## County group (`handler.js`)

Every record links to its `source_http_request` entity: the roll page GET (geometry: the GIS page GET; jurisdictions:
the entity-list GET filtered to the code and year, as published).

| Class | From | Rule |
|---|---|---|
| property | `propcategorycode`, `propsubtype`, `currvalimprv`, `legaldescription`, `legalabssubname`, `imprvyearbuilt`, `imprvmainarea`, `imprvunits` | Published state-category table (A -> SingleFamily, including undivided-interest (UDI) accounts, which are shares of a whole house, not units; B MultipleFamily, C VacantLand, D LandParcel Agricultural, F1/F2 Building or LandParcel, J Utility, M MobileHome, ...); `build_status` from improvement value; built year 1700..2100; `livable_floor_area` from main area >= 10 |
| address (`address_1`, normalized_address) | Seed | Structured Seed: its parts copied into `address_1`. One-line Seed: split by the synced `_shared/address-repair` rules into `address_1`, written only when the split agrees with the roll's own number / street name / unit. Option A: a LandParcel whose situs has a street but no house number keeps it with `street_number` null. See "Address" below |
| location | `legalabssubblock`, `legalabssublot` | Block and lot of the legal description; township, range, section null (the roll has none) |
| lot | `landsizesqft`, `landsizeacres` | As published |
| geometry | GIS features | One per outer (clockwise) ring, closed, `{latitude, longitude}` points; holes counted, not written |
| tax | `currval*`, `prevval*` | One per year (`tax_year`, land, building, market, assessed, homestead cap loss, calendar period) |
| tax_jurisdiction | `entitycodes` x CCAD entity list | Current roll year; `jurisdiction_type` from the entity type (ISD / school, city, county, college, MUD, WCID, water, special) |
| tax_exemption | `exemptcodes` | HS, OV65(S), DP, DV1-4, DVHS, linked to each jurisdiction whose entity-list `exemptionsoffered` names the code (as published) |
| sales_history + deed | `deedeffdate` (else `deedfiledate`), `deedtypecd`, `deednum`, `deedbook`, `deedpage` | The latest recorded deed (the roll carries one); no price (Texas is a non-disclosure state) |
| company / person (+ mailing address) | `ownername`, `ownernameaddtl`, `owneraddr*` | Owners as the deed's buyers (`sales_history_has_person` / `_company`); an account without a deed links them to the property (`person_has_property` / `company_has_property`). Company by name keywords. Persons: one `LAST FIRST [MIDDLE]`, or two owners when the order of the second name is certain: `LAST FIRST [M] & FIRST2 [M2]` (M2 a single letter), `... & FIRST2 [M2] LAST`, or `LAST FIRST [M] &` with `ownernameaddtl` ending (`FIRST2 [M2] LAST`) or starting (`LAST FIRST2`) with the first owner's surname; suffixes JR/SR/II/III/IV kept. Not guessed: two full words after `&` (`DOE JOHN & JANE ROE`), an `ownernameaddtl` without the surname, `ETAL`, `- LE`, `%`, `/`, c/o lines, three owners (`joint_name_ambiguous`, `joint_or_complex_name`). Mailing address: one street line (`owneraddrline1` or `owneraddrline2`) split by the shared rules with `owneraddrcity`/`state`/`zip`, linked from every owner; a foreign country, two lines, a PO box or an unparseable line is not written (`mailing_address_not_written_<reason>`) |
| layout | `imprvmainarea`, `imprvyearbuilt`, `imprvpoolflag` | A residential improved account's main area as `Living Area` (`size_square_feet`, `livable_area_sq_ft`, `built_year`); `imprvpoolflag` true as `Pool Area`. The roll has no other improvement detail |

Compared with the published groups of the 72 sample accounts: every relationship count is equal (tax 129, jurisdiction
282, exemption links 45, sales/deed 60, owners 45 + mailing, geometry 56, lot, parcel) except `property_has_address`
(see below). Identical exemption records shared by several jurisdictions are one entity after hashing (as on Atlas).

### Address

Whole county (463,809 accounts, `buildGroup` over the full roll, 0 errors):

| Outcome | Accounts |
|---|---|
| Structured Seed linked | 418,822 |
| One-line Seed repaired into `address_1` | 268 |
| No house number on the roll (`NO_HOUSE_NUMBER`: county roads, FM roads, street-only situs) | 24,103 |
| No situs on the roll (`NO_ADDRESS_TEXT`) | 11,583 |
| Condo/UDI unit without a unit number (`UNIT_REQUIRED_NOT_FOUND`; UDI accounts are SingleFamily since 21 Dec 2026, so they no longer need a unit) | 8,401 |
| Split disagrees with the roll's parts (e.g. Plano's lettered `E AVE`, street `E`, read as a direction) | 544 |
| `SCHEMA_PATTERN_FAIL` / `UNPARSEABLE` | 67 / 21 |

The published County groups linked every Seed address from `property_has_address`; the current County schema accepts
only a structured address there (and a unit for condo-like properties), so the 44,719 accounts in the lower rows keep
their Seed address (in the Seed group, unchanged) but have no `property_has_address`. Nothing is invented to fill them.
(Counts before lexicon #238.) Since #238 `property_has_address` is required, and its schema takes an address without a
house number on a LandParcel only: those (option A, `address_option_a_land_no_house_number`) are now written with
`street_number` null; the other rows above still have no `property_has_address`, so their County group does not
validate. On the 200 real-property accounts of `collin/fixtures/roll`: 179 valid, 16 of them by option A; 21 without
an address (13 `NO_ADDRESS_TEXT`, 3 `NO_HOUSE_NUMBER` not a LandParcel, 3 `UNIT_REQUIRED_NOT_FOUND`, 2 split disagrees
with the roll's parts).

### Recording what was mapped

With elephant-cli's `map` (`package --embed-captures --record-work`, Transform's per-county `recordMappedWork`),
every written field read from a capture is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of its
source value, as `elephant-cli units` lists it, `to` the field), linked from its entity and to the capture's
`source_document`. `buildGroup` computes every value exactly as before: each entity names, per field, the roll
columns (or GIS ring) it was read from, and `recordMapped` calls `ctx.map` for the fields that are written.

- A field computed from several values is recorded from each: `property_type`, `property_usage_type` and
  `structure_form` from the columns the state-category table read (`proptype`, `propcategorycode`, and
  `propsubtype` or `currvalimprv` where the code uses them), a tax year's period dates from its year, a mailing
  address's street parts from its street line.
- A jurisdiction's name and type come from the embedded entity list: they are recorded from the roll's `entitycodes`
  that selected it; an exemption from `exemptcodes`.
- A polygon is recorded from its GIS ring (every point). An account whose polygons have more than
  `MAP_POLYGON_POINTS` (200) points does not record them (`work_polygon_points_over_limit_not_recorded`): each point is
  two source values and elephant-cli writes one `work` record per value, about 30 ms CPU each (a 2,600-point parcel
  took 210 s).
- `address_1` is recorded from the roll's situs columns (`situsbldgnum`, `situsstreetname`, ...) when it is the
  structured Seed's parts, and from `situsconcat` when it was split from it (a city or ZIP the split lacks from
  `situscity`/`situszip`); `location`'s block and lot from `legalabssubblock`/`legalabssublot`.
- Not mapped: the Seed's `parcel` and `address`, and fixed values (`county_name`, `country_code`).

## Known gaps (need a person)

- **Entity list not archived:** the jurisdiction names, types and offered exemptions come from the CCAD entity list
  (data.texas.gov `6jr2-fr7b`, `?year=2026&$limit=1000`, 89 entities, sha256 `a0e76631...`), which is not in Oracle
  prepare. `handler.js` embeds it as the `ENTITIES` table (copied from the published conversion's fixture, with its
  receipt). Archive it under `prepare/tx/collin/` and turn it into a third source when the roll year changes; for
  another year the handler writes no jurisdictions (`jurisdictions_not_written_entity_year_mismatch`).
- **Entity codes not in the list:** 55 codes on the roll are not in the 2026 entity list: TIF / reinvestment-zone
  codes (`T*`, up to 3,191 accounts per code) and six small `W*` districts (29 accounts). They are counted, not written.
- **Owners not mapped:** joint names whose second name's order is not certain (88,804 accounts, e.g. `DOE JOHN & JANE
  ROE`: first-last or last-first cannot be told), complex names (`ETAL`, `- LE`, `%`, `/`, c/o, three owners: 13,512 +
  5,917), and single names that do not parse as one person (7,681). Whole roll (463,809 accounts): an owner entity on
  347,895 accounts (75.0%; 51.7% before 22 Dec 2026, when joint names and accounts without a deed were not mapped).
- **Deed book/page:** 73,247 of the roll's 449,409 deeds carry `deedbook`/`deedpage` (older recordings); the others are
  recorded by instrument number only (`deednum`, on 417,902), which is written as `instrument_number`.
- **Structure / utility:** the roll has no wall, roof, foundation, HVAC, room or story detail, and CCAD publishes none on
  data.texas.gov. Its legacy Access export (`LiteDatabaseCurrent.zip`, below) has beds, baths and stories only.
- **Exemptions not linked (as published):** codes with no lexicon value (`EX-XV`, `145B`, `SO`, `HT`, `DVHSS`, ...) and
  state exemptions (DVHS, DV1-4) whose entity-list `exemptionsoffered` does not name them.
- **Deed types without a lexicon mapping** (PLAT, DNL, OT, IS, AFF, DEED, PRB, ...): the deed is written without
  `deed_type`.
- **History:** tax history from the yearly rolls (below). Sales: only the latest deed; the yearly rolls carry no
  earlier deeds and no CCAD file holds a deed chain (the County Clerk's records do). The notice-of-value columns (`noticeval*`) and agricultural/non-homestead cap columns have no
  lexicon field.
- Polygon holes are not written (the lexicon polygon has no hole notation).

## Earlier rolls and the legacy export (22 Dec 2026)

| Source | Prepare folder | What |
|---|---|---|
| `cama-history` | `s3://elephant-oracle-prepare/prepare/tx/collin/cama-history/bulk/` (one capture per year) | the yearly rolls on data.texas.gov, same layout and paging as `cama`: 2025 `vffy-snc6`, 2024 `6dqt-e958`, 2023 `khef-anha`, 2022 `vtby-uz4n`, 2021 `cwex-zmku`, 2020 `hkzz-rrn8` |
| `legacy-export` | `s3://elephant-oracle-prepare/prepare/tx/collin/legacy-export-extract/bulk/<captureId>/` | `ad_public.ndjson.gz`: the `AD_Public` table of CCAD's legacy Access export (`legacy-export/bulk/<captureId>/LiteDatabaseCurrent.zip`, `GET https://link.collincad.org/public/folder/1j1vp-rhx06rqkh3vz2ipw/AppraisalData/LiteDatabaseCurrent.zip`), selected columns, written by `legacy-extract.mjs` (`derivedFrom` in its receipt) so the split needs no Access reader |

The split puts the account's row of each earlier roll in `captures/cama-history.json` and its legacy line in
`captures/legacy-export.json`. The handler adds:

- `tax_<n>`: every year the current roll does not carry: each earlier roll's own year (`currval*`) and the earliest
  roll's previous year (`prevval*`), so 2019-2024 beside 2025-2026; a year's own roll wins over the next roll's
  previous-year values.
- No earlier deeds: data.texas.gov refreshes the yearly rolls' deed columns with the current deed (on the 200-account
  sample, 173 of 991 earlier-roll rows carry a deed dated after their roll year and none differs from the current
  roll's), so they hold no deed history; their owner names change without a deed, which is no transfer.
- From the legacy export, for an improved residential account: `structure.number_of_stories` (`stories` 1-10), one
  `Bedroom` layout per bed (`beds` a whole number) and one `Full Bathroom` per whole bath plus a `Half Bathroom /
  Powder Room` for `.5` (`baths` `N` or `N.5`). Other values (`2.5` beds, `4.5.5` baths) are counted, not read.

## Run

```bash
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/collin/cama/bulk/ raw/cama/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/collin/gis-parcels/bulk/ raw/gis/
node collin/bulk/split.mjs --source cama=raw/cama --source gis-parcels=raw/gis --out zips/ [--parcels list.txt] [--limit N] [--tmp <dir>]
elephant-cli package --input-zip zips/<propid>.zip --handler collin/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<propid> --json
node --test collin/bulk/test/*.test.mjs
node collin/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

The two captures are about 135 MB compressed. The split parses one page at a time into 64 hash buckets on disk, then
writes the zips bucket by bucket: 50,000 accounts took 30 s with a peak RSS of 418 MB. The whole county is 463,809 zips,
about 1.9 GB.
