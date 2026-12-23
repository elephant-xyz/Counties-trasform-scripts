# Harris County, TX (`harris-tx`): raw HCAD files through the per-parcel pipeline

One `elephant-cli package` run per real property account, from one input zip per account, built from the raw Harris
Central Appraisal District (HCAD) files and GIS parcel shapes archived in Oracle prepare. Nothing here reads a published Atlas group.

| File | What |
|---|---|
| `split.mjs` | Raw HCAD captures -> one input zip per account (streaming, bounded memory, no dependencies) |
| `prepare_parcels.py` | HCAD `Parcels.gdb` -> `parcels.ndjson.gz` in WGS84 (pyogrio, shapely, pyproj); the copy archived beside the shapes capture |
| `handler.js` | Per-account County handler for `elephant-cli package` (self-contained ES module, about 60 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/handler.test.mjs`, `test/owners-deeds.test.mjs`, `test/shapes.test.mjs`, `test/exemptions.test.mjs`, `test/buildings.test.mjs` | `node --test harris/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw source

`s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/9703b77b16e63213ff1e67b27b6265714b13f49492a89afd56bd80048786211a/`
(`receipt.json`: captured 2026-12-18 from `GET https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip`, the
2026 roll as HCAD served it on 18 Dec (Last-Modified 13 Dec 2026); the whole zip is kept beside its gzipped members, and
`Real_acct_owner.zip.receipt.json` holds the zip's own sha256 and Last-Modified).

| Member | Rows | Join key | Used for |
|---|---|---|---|
| `real_acct.txt.gz` | 1,628,427 accounts, 71 tab-separated columns, latin1 | `acct` (13 digits, space padded) | Seed, property, lot, tax (2026 and prior year), jurisdictions |
| `hcad-permits.txt.gz` (`permits.txt`) | 1,300,096 | `acct` | property_improvement |
| `parcel_tieback.txt.gz` | 288,604 | `acct` and `related_acct` | kept in the capture only (no lexicon home) |
| `owners.txt.gz` | 1,913,758 owner lines (`acct ln_num name aka pct_own`), latin1 | `acct` | person / company on the latest sales_history |
| `deeds.txt.gz` | 2,559,618 transfers (`acct dos clerk_yr clerk_id deed_id`), latin1 | `acct` | dated sales_history + deed |
| `desc_r_12_real_jurisdictions.txt` | 850 codes | `Code` = the codes in `jurs` and permits `agency_id` | tax_jurisdiction names, permit agency check (copied from the 13 Nov capture) |

### Parcel shapes (`hcad-parcels`, optional)

`s3://elephant-oracle-prepare/prepare/tx/harris/hcad-parcels/bulk/19c94ec211ccfd834012ba05f2001175dd04a0b88d5a0331f653de04c516225e/`
(`receipt.json`: captured 2026-12-18 from `GET https://download.hcad.org/data/GIS/Parcels.zip`, Last-Modified 5 Oct
2026; `Parcels.zip.receipt.json` has the headers). `Parcels.zip` holds `Parcels.gdb`, an Esri file geodatabase: layer
`Parcels`, EPSG:2278 (Texas South Central, US feet), key `HCAD_NUM_1` = the 13-digit account, 1,546,850 features.
Node cannot read a file geodatabase, so `derived/prepare_parcels.py` (this folder's `prepare_parcels.py`) wrote
`derived/parcels.ndjson.gz` from it: one line per feature `{fid, hcad_num, polygons}`, every outer ring as
`[[lon, lat], ...]` in EPSG:4326 (9 decimals, Z and holes dropped), plus `derived/parcels.summary.json` (the
`Parcels.zip` sha256 it was read from, feature count, GDAL/PROJ versions). The split checks the receipt's files, that the
summary names the receipt's `Parcels.zip`, and that it reads the summary's feature count; each zip's
`captures/hcad-parcels.json` records the prepared file's sha256.

| | Features | Outer rings |
|---|---|---|
| In `Parcels.gdb` | 1,546,850 | 1,554,943 |
| No `HCAD_NUM_1` (not an account: not written) | 10,793 | 11,829 |
| Account not in the 2026 roll (not written) | 57 | 63 |
| Joined to a roll account | 1,536,000 | 1,543,051 |

### Exemptions (`hcad-jur-exempt`, optional)

`s3://elephant-oracle-prepare/prepare/tx/harris/hcad-jur-exempt/bulk/21b2927f5f29bb035b8d567d6358132e2fe71be8c2f4dcc94ec5af0afe0bcd83/`
(`receipt.json`: captured 2026-12-22 from `GET https://download.hcad.org/data/CAMA/2026/Real_jur_exempt.zip`, 114,435,331
bytes, Last-Modified 20 Dec 2026; `Real_jur_exempt.zip.receipt.json` has the headers). The whole zip is kept beside the
members the split reads:

| Member | Rows | Used for |
|---|---|---|
| `jur_exempt.txt.gz` | 14,728,185 (`acct tax_district exempt_cat exempt_val`), one per account, taxing unit and exemption category; `NONE` = the unit gives the account no exemption | tax_exemption |
| `jur_value.txt.gz` | 14,243,185: per account and taxing unit, `appraised_val` and `taxable_val` | `taxable_value_amount` |
| `jur_tax_dist_exempt_value_rate.txt` | 44,863: per taxing unit and category, the unit's proposed (`prop`) and current (`curr`) rate per $100 | `tax_rate` (`curr`, the same on every row of a unit) |
| `jur_exemption_dscr.txt` | 50 category codes and names | the `exemption_type` table in `handler.js` (`EXEMPTION_TYPE`) |

`jur_exempt_cd.txt` (one line per account listing its categories) and `jur_value`'s split per unit are only in the zip.
HCAD served this file a week after `Real_acct_owner.zip` (13 Dec); both are the 2026 roll, joined on `acct` and the `jurs`
unit codes. Each account with `jur_exempt` rows gets `captures/hcad-jur-exempt.json` (its `jur_exempt` and `jur_value`
rows, and for each of its units the rate rows of its own categories, or the unit's first row when none is listed).

### Buildings (`hcad-building-land`, optional)

`s3://elephant-oracle-prepare/prepare/tx/harris/hcad-building-land/bulk/64bf3f53eab44f79fbd871299e283de0191b71775e667c928bf0751acc4d5ba4/`
(`receipt.json`: captured 2026-12-22 from `GET https://download.hcad.org/data/CAMA/2026/Real_building_land.zip`, 234,690,916
bytes, Last-Modified 20 Dec 2026, kept whole with `Real_building_land.zip.receipt.json`; HCAD's code tables
`Code_description_real.zip` from the same folder kept beside it). The split reads these members:

| Member | Rows | Used for |
|---|---|---|
| `building_res.txt.gz` | 1,318,782: one per residential building (`bld_num`, `date_erected`, `heat_ar` ...) | Building layouts (several buildings) |
| `building_other.txt.gz` | 162,395: one per other building | same |
| `structural_elem1.txt.gz` | 8,885,428: residential elements (`type` + `category_dscr`: FND, XWR, HAC, CDU, GRD ...) | structure, utility |
| `structural_elem2.txt.gz` | 1,613,086: other buildings' elements (XWC, CLG, HTG, CON ...) | structure, utility |
| `fixtures.txt.gz` | 8,141,629: per building (`type`, `units`: RMB bedrooms, RMF / RMH baths, STC stories ...) | room layouts, stories |
| `extra_features.txt.gz` | 1,313,720: site features (`cd`; one row per feature) | site layouts, solar |

`extra_features.txt` has 198 rows cut by a line break inside `l_dscr`; the split rejoins each with that break (two
pieces that make exactly one row). `exterior.txt`, `extra_features_detail1/2.txt`, `land.txt` and `land_ag.txt` are only
in the zip.

The earlier capture `01fc4b0c8ffa1b1bc65c5edf7ee7adde73d97cdf568c934a2cabd92913fa3d0b/` (13 Nov, without `owners.txt`
and `deeds.txt`) still splits: the split logs the missing members, lists them in `split-summary.json`
(`missing_members`) and the zips carry no owners or deeds, so the group has no sales_history, deed, person or company.

One `real_acct.txt` row has a tab inside `mailto` (72 fields); the split rejoins those two fields, as the published
conversion did.

## Lexicon #225: requests are entities

Since lexicon #225 (elephant-cli v2 #273) no entity carries `request_identifier` or `source_http_request`, and the CLI
no longer passes `ctx.input.request_identifier`: the handler takes the parcel ID from `ctx.input.parcel`. Each
distinct request is written once as `source_http_request_<n>` and linked from every entity that cites it with
`<class>_has_source_http_request`. The Seed's `parcel.json`/`address.json` carry neither field; the split writes the Seed's request as
`source_http_request.json` (the CLI passes it as `ctx.input.source_http_request`) and the handler links the Seed's
`parcel` and `address` to it.
Every property CID is new (the Seed changed), as intended.

## Seed and property CIDs

The Seed is built by `handler.js` `seedFiles` from the account's `real_acct` row, as the published
conversion (`harris/transform/harris-tx/transform.mjs` + `engine.mjs` `propertyCore`, branch `harris-oracle-code`;
Atlas County PRs 161/189) wrote it:

- `parcel.json`: `parcel_identifier` = trimmed `acct`. `source_http_request.json`: the receipt's GET.
- `address.json`: when HCAD gives a street number (`str_num` not blank/`0`, `site_addr_1` not `0 ...`):
  `unnormalized_address` = `"<site_addr_1>, <site_addr_2>, TX <site_addr_3>"` (ZIP only when 5 digits), plus
  `city_name` (letters only), `postal_code`, `state_code` `TX`, `country_code` `US`, and `unit_identifier` = `str_unit`
  when present. Otherwise `unnormalized_address: null`.

Before lexicon #225 (with `request_identifier` and `source_http_request` in the Seed), checked on 109 sample accounts
against the published County group (`prepare/tx/harris/parcels/2026-12-06/<acct>.zip`, which carries the published
`property_cid`): 109/109 property CIDs equal. Since #225 every property CID is new.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | `state_class`, `lgl_1..4`, `yr_impr`, `bld_ar`, `bld_val` | Published state-class table; `area_under_air` (and `livable_floor_area` for residential classes) from `bld_ar` >= 10; built year 1700..2100 |
| address_1 (`normalized_address`) | the Seed's `unnormalized_address`; for a LandParcel with no situs number, `site_addr_1..3` | Synced `_shared/address-repair` rules; linked from `property_has_address` (required since lexicon #238). The live rule needs a street name, a street number unless the property is a LandParcel, and a unit for condo estates. A LandParcel whose situs is `0 STREET` gets the street split by the same rules with `street_number` null (option A, 18 Dec); a numbered street name (`0 5TH ST`) is the street, any other leading number is never taken as one. A condo whose situs has no unit (and `str_unit` blank) gets its address without a unit, and its `ownership_estate_type` and the ApartmentUnit form its class gives (Z4, Z5) are not written (decision of 22 Dec, as Clark #997 and Cobb #1009; counted `condo_estate_held_no_unit`); `property_type` and usage stay as the class says, and the legal description's unit is never used. Any other address the rules cannot repair (no situs number on a non-LandParcel, unparseable) leaves no `property_has_address` link, so that group does not validate; the Seed is never rewritten |
| location | none | `property_has_location` (required since #238): township, range, section and block null; HCAD gives none |
| lot | `land_ar`, `acreage` | As published |
| tax_1 | `yr`, `land_val`, `bld_val`, `tot_mkt_val`, `assessed_val`, `ag_val`, `tot_rcn_val` | As published |
| tax_2 | `prior_land_val`, `prior_bld_val`, `prior_tot_mkt_val`, `prior_ag_val` | Year `yr - 1`; written only when a prior land, building or market value is above 0 (an account new on the roll carries zeros). No prior assessed value exists in the file, so none is written |
| tax_jurisdiction | `jurs` codes named in `desc_r_12` | Linked from tax_1 (`tax_has_tax_jurisdiction`); `jurisdiction_type` only where the HCAD name states it (ISD, city/village, county, hospital district, port authority, college, MUD/UD, WCID/FWSD, improvement/management district), otherwise null |
| sales_history, deed | `deeds.txt` | Rules of the published converter (`harris/transform/harris-tx/transform.mjs` `readDeeds`): one dated sales_history (`ownership_transfer_date` = `dos`) and, when `clerk_id` is not blank, one deed (`instrument_number` = `clerk_id`, the County Clerk's instrument / film code) per distinct (`dos`, `clerk_id`), oldest first (then by `deed_id`). Not written: an unparseable date (or before 1800), a date after the capture day (`captured_at`), an exact duplicate. No price: Texas is a non-disclosure state. HCAD's 12/30/1899 is kept as a date, as published |
| person, company | `owners.txt` | Every owner line in `ln_num` order through `harrisOwner` (same file; it uses fl-statewide `owner`/`isMask`, inlined in the handler): Texas organisation words and the Florida list make a company (name as written), otherwise a person from the first owner of the line ("LAST FIRST MIDDLE"); the same parsed owner once. Not written: confidentiality masks, placeholders (`CURRENT OWNER`, `UNKNOWN` ...), non-names. `pct_own` and `aka` have no lexicon home. Linked from the latest dated sales_history (`sales_history_has_person` / `sales_history_has_company`); an account with owners but no usable deed gets one undated sales_history carrying them |
| geometry | `hcad-parcels` | One geometry per outer ring of every GIS feature whose `HCAD_NUM_1` is the account (fid order, then ring order), `polygon` = the ring as `{latitude, longitude}` points, closed as written; linked from the Seed's `parcel` (`parcel_has_geometry`), citing `GET .../GIS/Parcels.zip` (`geometry_has_source_http_request`). As published before 9 Dec (`harris/transform/harris-tx/transform.mjs`). Holes have no lexicon home and are dropped; a ring of fewer than 4 points (1 in the county) and the same ring twice on one account (7) are not written. No `latitude`/`longitude`: those are a point, and HCAD gives none |
| tax_exemption | `hcad-jur-exempt` | One per `jur_exempt.txt` row (unit, category) of the account, linked from that unit's tax_jurisdiction (`tax_jurisdiction_has_tax_exemption`), citing `GET .../CAMA/2026/Real_jur_exempt.zip`. `tax_year` = the roll year (`yr`), `exemption_value` = `exempt_val`, `taxable_value_amount` = the unit's `taxable_val` (`jur_value.txt`), `tax_rate` = the unit's `curr` (rate per $100 of value, which is a percent). `exemption_type` only where the HCAD category is a lexicon type: residential homestead (RES, PAR, APR, FIR) `Homestead`; over-65 (OVR, POV, APO, SUR) `Senior`; disability, disabled veterans and surviving spouses (DIS, PDS, APD, V11..V24, VS1..VS4, VTX, VCH, SSA, SSD, SSP, SST, STT, STX) `Wid/Vet/Dis`; LIH `Affordable Housing`; any other category (TOT, SOL, UND, POL, PRO, CCF, HIS ...) null with its value. Not written: `NONE` rows, an exact duplicate row, a unit that is not one of the account's `jurs` codes (`exemption_unit_not_in_jurs`), or an account with no 2026 tax row (no jurisdictions) |
| structure, utility, layout | `hcad-building-land` | Only values HCAD states exactly; every other lexicon field null. **structure** (per building): `foundation_type` from FND (Slab `Slab on Grade`, Crawl Space, Partial / Full Basement, Piers 8 ft or greater `Pier and Beam`); `exterior_wall_material_primary` from XWR (Brick / Veneer, Brick / Masonry `Brick`; Stucco) and XWC (Concr Block `Concrete Block`; Metal, Light / Metal, Sandwich / Aluminum Siding `Metal Siding`; Native Stone `Natural Stone`), mixed or unnamed walls (Frame / Concrete Blk, Aluminum / Vinyl, Stone, Shake Shingle, Brick / Stone ...) null; `number_of_stories` from STC. HCAD gives no roof, floor, window or framing material. **utility**: HAC Central Heat/AC `heating_system_type` Central + `cooling_system_type` CentralAir, Central Heat `Central`; CLG Central / Forced `CentralAir`; A/C Only, None, HTG null; a solar panel (RSP1, CSP*) `solar_panel_present` true, `solar_panel_type` Photovoltaic. **layout**: one per bedroom (RMB `Bedroom`), full bath (RMF `Full Bathroom`) and half bath (RMH `Half Bathroom / Powder Room`) unit (whole numbers up to 30); site features by code (pools `Outdoor Pool` with `pool_type` where the code names it, RRP9 `Hot Tub / Spa Area`, detached / attached garages, carports, sheds, barns, open / enclosed / screened porches, decks), one per `extra_features` row (HCAD's `count` is the account's number of `extra_features` rows, the same on each of its rows, so it is not a count of the feature), `is_exterior` false only for attached garages and enclosed porches, `is_finished` false for site features and true for buildings and rooms (the lexicon needs a boolean; HCAD does not say). One building: property -> structure (`number_of_buildings` 1), utility and room layouts. Several: property -> `Building` layout per building (`building_number`, `built_year` = `date_erected`, `heated_area_sq_ft` = `heat_ar`) -> its structure, utility and room layouts (`layout_has_*`); a solar panel then on a property utility. Site layouts hang on the property. Each cites `GET .../CAMA/2026/Real_building_land.zip` |
| property_improvement | `permits.txt` | Permits v1 rules (`harris/transform/harris-tx-permits/transform.mjs`, Atlas 165): only rows with an issuing agency in `desc_r_12`; HCAD field checks (`000`/blank agency) and categories 09, 39, 16, 35, 50, 60 are not permits. `permit_number` when `id` has 6+ digits, `improvement_type`/`action` from the category, `permit_issue_date` (12/30/1899 = none) |

Every entity links (`<class>_has_source_http_request`) to the `source_http_request` entity it was read from: the
receipt's GET of `Real_acct_owner.zip`, or of `Parcels.zip` for geometry. Each `captures.json` entry names its own
`request`, so `--embed-captures` links each source_document to its own request only.

### Shapes coverage (whole county, 18 Dec captures)

1,535,937 of 1,628,427 roll accounts (94.32%) get a shape, 1,543,043 geometries in all (the group published before 9 Dec
had 1,543,047). 4,806 accounts have more than one ring in the file (60 of them more than one feature; at most 39 rings, account
1127780010009). The other 92,490 accounts have no GIS feature of their own: mostly condo units and other accounts
stacked on one parcel, mobile homes on land owned by others, minerals and utilities. They are left without geometry; a
shared parent shape is not copied to them.

### Recording what was mapped

With elephant-cli's `map` (`package --record-work`, Transform's per-county `recordMappedWork`), every written field
read from the capture is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value it was read
from, e.g. `$.records.real_acct[0].tot_mkt_val`, `to` the field), linked from its entity and to the capture's
`source_document`. `buildGroup` computes every value exactly as before; each entity names, per field, the
`[row, column]` pairs it read, and `recorder` calls `ctx.map` for the fields that have a value. A field computed from
several columns (`build_status` from `state_class`, `bld_val` and `bld_ar`; a legal description from `lgl_1`..`lgl_4`;
a jurisdiction from `jurs` and its `desc_r_12` row) is recorded from each of them; blank columns are not. Not recorded:
constants (`permit_required`), the address repaired from the Seed (`address_1`) and the Seed itself. Without
`ctx.map` (older elephant-cli, or the tests) nothing is recorded.

## Known gaps (need a person)

- **Shapes need both captures:** without `--source hcad-parcels` the zips carry no shapes and the group has no
  geometry, as before. Each ring adds 3 output files (geometry, `parcel_has_geometry`, its request link).
- **Same-day transfers:** two instruments recorded on the same day are two sales_history entities with the same
  content (`ownership_transfer_date` only), so they get one CID, as in the group published before 9 Dec (one sales row
  per distinct account and date). Each keeps its own deed link.
- **Output limit:** about 35-44 of 1.63M accounts carry more permits than fit in Transform's 512 output files (largest:
  667 permit rows). Their records are valid (checked in 200-permit slices); raising the limit is a person's decision.
  Nothing is trimmed.
- **Overlap with the Permits group:** Harris permits are also published as a separate Permits group (v7b, 20+ sources).
  This County handler writes HCAD's own permit copy as `property_improvement`; review whether County should carry it.
- Accounts with no 2026 values have no tax_1, so their `jurs` codes are not written (counted as
  `jurisdiction_without_tax_row`). `parcel_tieback.txt` (undivided-interest and other account ties) has no lexicon home.

## Run

```bash
aws --profile oracle-prepare s3 cp --recursive \
  s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/ raw/hcad/
aws --profile oracle-prepare s3 cp --recursive \
  s3://elephant-oracle-prepare/prepare/tx/harris/hcad-parcels/bulk/19c94ec211ccfd834012ba05f2001175dd04a0b88d5a0331f653de04c516225e/ raw/hcad-parcels/
aws --profile oracle-prepare s3 cp --recursive \
  s3://elephant-oracle-prepare/prepare/tx/harris/hcad-building-land/bulk/64bf3f53eab44f79fbd871299e283de0191b71775e667c928bf0751acc4d5ba4/ raw/hcad-building-land/
aws --profile oracle-prepare s3 cp --recursive \
  s3://elephant-oracle-prepare/prepare/tx/harris/hcad-jur-exempt/bulk/21b2927f5f29bb035b8d567d6358132e2fe71be8c2f4dcc94ec5af0afe0bcd83/ raw/hcad-jur-exempt/
node harris/bulk/split.mjs --source hcad-real-acct-owner=raw/hcad --source hcad-parcels=raw/hcad-parcels \
  --source hcad-jur-exempt=raw/hcad-jur-exempt --source hcad-building-land=raw/hcad-building-land --out zips/ \
  [--parcels list.txt] [--limit N] [--tmp <dir>]
elephant-cli package --input-zip zips/<acct>.zip --handler harris/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<acct> --json
node --test harris/bulk/test/*.test.mjs
node harris/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

The split checks every file against `receipt.json`'s sha256, streams each member once into 256 hash buckets on disk
(roughly 4 GB of temp files for the whole county before owners and deeds, more with them: point `--tmp` at a disk with room), then writes the zips bucket by bucket: 50,000 accounts took 54 s
with a peak RSS of 172 MB. The whole county is about 1.63M zips, about 5 GB.
