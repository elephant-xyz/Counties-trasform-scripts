# Maricopa County, AZ (`maricopa-az`): raw Assessor files through the per-parcel pipeline

One `elephant-cli package` run per parcel, from one input zip per parcel, built from the Maricopa County Assessor's
raw files archived in Oracle prepare. Nothing here reads a published Atlas group.

| File | What |
|---|---|
| `split.mjs` | Raw captures -> one input zip per parcel (streaming, bounded memory, no dependencies) |
| `handler.js` | Per-parcel County handler for `elephant-cli package` (self-contained ES module, about 56 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `name-tables.mjs` | Writes the GENERATED name tables block in `handler.js` from `Secured_Master.zip` (co-owner name order, below) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) plus a small zip reader for the split |
| `test/handler.test.mjs` | `node --test maricopa/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw sources

All under `s3://elephant-oracle-prepare/prepare/az/maricopa-az/` (note the `-az` suffix). Each capture folder has a
`receipt.json` (request, capture time, sha256 of every file); the split checks every file against it.

| Source | Capture | File(s) | Rows | Join key |
|---|---|---|---|---|
| `cama` | `cama/bulk/bac64303.../` | `Secured_Master.zip`: `Data/Secured_Master_BK{100..500}.txt`, pipe, header | 1,762,181 rows, 1,762,180 parcels | `FolioKey` (the APN, e.g. `10101001C`) |
| `cama` | `cama/bulk/1f15be09.../` | `Residential_Master.zip`: `Data/Residential_Master.txt` | 1,426,751 | `ParcelNumber` |
| `cama` | `cama/bulk/469e596d.../` | `Commercial_Master.zip`: `Data/Commercial_Master.txt`, no header, 32 + 120 x 12 columns | 301,538 improvements | Parcel Book + Map + Item + Split Letter |
| `cama` | `cama/bulk/b668dd3b.../` | `Apartment_Master.zip`: `Data/Apartment_Master.txt` | 3,329 complexes | `LeadParcel` |
| `sales-affidavits` | `sales-affidavits/bulk/c9010adb.../` | `Sales_Affidavits.zip` holding `Sales_Affidavits.zip` holding `Data/Sales_Affidavits.txt` | 897,490 (one per parcel: the last affidavit) | `PARCELNUMBER` |
| `gis-parcels` | `gis-parcels/bulk/ad22e46d.../` | `Parcels.zip`: `Parcels_All.shp/.dbf` (PolygonZ, NAD83 HARN Arizona Central, intl feet) | 1,763,231 features | `APN` |
| `gis-parcel-values` | `gis-parcel-values/bulk/d6626138.../` | `pages/p-NNNNN.json.gz` + `.receipt.json` (Parcel_Data_View layer, 2026 values) | 1,742,671 | `APN` |
| `gis-address-points` | `gis-address-points/bulk/aaf3285d.../` | `pages/NNNN.json` + `receipts.ndjson` (county address points) | 1,560,866 | situs address (no APN in the layer) |
| `land-components` | **not archived yet** (optional source) | `Land_Components.zip`: `Data/Land_Components.txt`, pipe, header (ArcGIS item `efa5c41c405e432e9162459ad2589d16`, 13.6 MB, public) | one per parcel | `PARCELNUMBER` |

The four CAMA files and the sales file are the ArcGIS item downloads the published County group cites
(`https://www.arcgis.com/sharing/rest/content/items/<item>/data`); every entity cites the GET of the file its fields
came from, and a 2026 tax row or an address point cites the GET of its layer page (query string as
`multiValueQueryString`).

Source quirks the split handles (and counts in `split-summary.json`):

- A record broken by a line break inside a field (one Secured Master row, one sales affidavit, one apartment row)
  arrives as two physical lines; lines are joined while the field count is short, the line break kept in the field
  (the published prepare step joined them the same way). Any other wrong width stops the split.
- The Commercial Master's spec says "no header row", but this copy starts with a `Column 0|Column 1|...` placeholder
  line; it is skipped. Its rows are named by the file spec (`File Spec/Commercial_Master.pdf`); blank component
  slots are left out.
- One Apartment Master complex name holds a literal `|`; a row one field too wide whose 5th field is a 4-digit PUC
  and 4th is not is rejoined into the name.
- `Secured_Master` and `Residential_Master` each list one parcel number twice: both rows go into the capture, the
  handler uses the first (as the published conversion did) and counts it.

## Lexicon #225: requests are entities

Since lexicon #225 (elephant-cli v2 #273) no entity carries `request_identifier` or `source_http_request`, and the CLI
no longer passes `ctx.input.request_identifier`: the handler takes the parcel ID from `ctx.input.parcel`. Each
distinct request is written once as `source_http_request_<n>` and linked from every entity that cites it with
`<class>_has_source_http_request`. The Seed's `parcel.json`/`address.json` carry neither field; the split writes the Seed's request (GET of
`Secured_Master.zip`) as `source_http_request.json` (the CLI passes it as `ctx.input.source_http_request`) and the
handler links the Seed's `parcel` to it (the Seed's `address` is no class of the County group since lexicon #238). `address_1` (unless taken from the Residential Master, see below) and `location` cite the same request.
Every property CID is new (the Seed changed), as intended.

## Seed and property CIDs

The Seed is built by `handler.js` `seedFiles` from the parcel's Secured Master row, as the published conversion
(`maricopa/transform/maricopa-az/transform.mjs` + `engine.mjs` `propertyCore`, branch `maricopa-oracle-code`; Atlas
County PRs 171 and 209) wrote it:

- `parcel.json`: `parcel_identifier` = `FolioKey`. `source_http_request.json`: GET of `Secured_Master.zip`.
- `address.json`: with a `SitusAddress`, `unnormalized_address` = `"<SitusAddress>[ #<unit>], <CITY>, AZ[ <zip5>]"` plus
  `state_code`, `country_code`, `city_name` (letters only), `postal_code`, `unit_identifier`; without one,
  `unnormalized_address: null`. A situs field that is `N/A` (some Secured Master rows) counts as empty. `lot` (`Lot`) and
  `block` (`Parcel_Block`) whenever present.

Before lexicon #225, checked against the published per-parcel archive (`prepare/az/maricopa-az/parcels/2026-12-0{5,6}/<APN>.zip`, which
carries each published `property_cid` and the published entities): 280 of 280 sample parcels give the published
property CID, and the Seed `parcel.json` / `address.json` are equal on all 253 compared. Since #225 every property CID
is new.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | Secured Master `PUC`, `PropertyType`, `ConstrYear`, `LivingArea`, `NumUnits`, `MCR_Name`, `ImprovementValue` | As published (ADOR Property Use Code table) |
| address_1 (`normalized_address`) | the Seed's `unnormalized_address`; without a Secured Master situs street (blank or `N/A`), the Residential Master row's `SitusStreetNum`/`Dir`/`Name`/`Type`/`PostDir`, `SitusSuite`, `SitusCity`, `SitusZipCode` (address_1 then cites Residential_Master.zip) | Synced `_shared/address-repair` rules, linked from `property_has_address` (required since lexicon #238), plus `county_name`. The live rule needs a street name, a street number unless the property is a LandParcel, and a unit for condo estates: a LandParcel whose situs has a street but no house number gets its address with `street_number` null (option A, 18 Dec); a numbered street name (`0 5TH ST`) is the street, any other leading number is never taken as one. A condo (or cooperative, timeshare) whose situs has no unit, with none on the address point either, gets its address without a unit and no `ownership_estate_type` (decision of 22 Dec, as Clark #997 and Cobb #1009; counted `condo_estate_held_no_unit`); `property_type` and usage stay as the use code says, and the legal description's unit is never used. Any other address the rules cannot repair leaves no `property_has_address` link, so that group does not validate; the Seed is never rewritten |
| location | Secured Master `Lot`/`Parcel_Block`, parcel layer `STR`, county address point | `property_has_location` (required since #238), every parcel: `lot`/`block`, `section`/`township`/`range`, and `latitude`/`longitude` of the county address point at the same street, city and ZIP when all matching points share one location; null where the county gives none. Cites the Seed's request |
| geometry | `Parcels_All` polygons | Outer rings of every feature of the APN (identical rings once), as published: EPSG:2868 inverse Transverse Mercator, then the NAD83(HARN) -> WGS 84 7-parameter Helmert PROJ applied to the published polygons (matched to 7 decimals on 975 vertices) |
| tax_1 | Secured Master `LandValue`, `ImprovementValue`, `FCV`, `AssessedLPV` | Tax year 2027, as published |
| tax_2 | Parcel_Data_View `ParcelValuationYear`, `LandFullCashValue`, `ImprovementFullCashValue`, `FullCashValue`, `AssessedLimitedPropertyValue` | New: the 2026 values (built by the published transform but not published) |
| lot | Secured Master `TotalSqFt` | As published |
| structure | Residential Master wall, roof, stories | As published, plus `finished_base_area` (1st floor) and `finished_upper_story_area` (2nd + 3rd floor) |
| structure (no residential row) | Commercial Master | New: `number_of_buildings`; `number_of_stories` and `primary_framing_material` (Marshall & Swift class A/S steel, B concrete, C masonry, D wood) only when every building has the same |
| utility | Residential Master `BathroomFixtures`; Land Components `SEWERUTILITY`/`SEPTICUTILITY`, `WATERUTILITY`/`WELLUTILITY` | `plumbing_fixture_count`; `sewer_type` Public/Septic and `water_source_type` Public/Well when exactly one flag of the pair is set. One utility per property (the link is single), citing each file it was read from |
| property `zoning` | Land Components `CITYZONE1..4` | The zone when the parcel lies in one zone (none when split between zones); the property then also cites Land_Components.zip |
| layout | Residential Master `ParkCode`, `Patios`, `PoolSqFt` | New: `Carport`, `Patio` (covered and uncovered), `Pool Area`, each with its square footage |
| layout (Building) | Commercial Master, one per improvement with floor area | New: `building_number`, `built_year`, `total_area_sq_ft`, `size_square_feet` (ground floor), `is_finished` (completion 100%) |
| sales_history, deed | Sales affidavit + Secured Master last deed | As published: the affidavit; the roll deed too when it is a later, different transfer (plats `PL` skipped; the roll sale price only when its month is the deed's: the roll's `SaleDate` is `YYYY-MM-DD` in the file, `MMYYYY` in its spec, both read); deed type for WD/SD/QD/QC/TD only. `sale_type` `TypicallyMotivated` for affidavit `ASSESSORCODE` `X` (no reject, warning or exempt code); other codes name no lexicon sale type |
| person, company (buyers), mailing_address | Secured Master `OwnerName`, `Mailing*`; affidavit `GRANTEEOWNERNAME` | The roll's owners are the buyers of the roll's last deed (the roll deed's sale, or the affidavit when it is the same transfer), each linked to the owners' mailing address; any other affidavit's buyers are its grantees (a grantee filling the 45-character column may be cut: its last part is not written). Owners whose deed is not written (no valid date, a plat) are not written: every owner hangs on a sale (person/company -> property is deprecated). Names (`ownersOf`): see below |

Measured on the 253-parcel sample against the published groups: every published property, geometry, tax, lot,
sales_history, deed, company and structure entity is reproduced with the same field values (published -> ours:
geometry 262/262, tax 253/493, sales 246/246, deeds 246/246, companies 154/154, structures 68/147, plus 954 layouts,
68 utilities and 188 structured addresses that the published group did not have). Address repair: 188 of the 192
sample parcels with a situs address (2 condos without a unit, 2 without a house number).

### Owner and buyer names

The Assessor writes `LAST FIRST [MIDDLE] [SUFFIX]`, co-owners after `/` and, in older rows, spouses after `&`
(`HERNANDEZ DONALD M/RITA C`, `AGUILAR GABRIEL/MORENO CARLA`, `VERA DAVID R & FRANCES M`).

- **Company** when the part names an organisation or a trust (LLC, INC, TRUST, FAMILY, REV, LIVING, ASSOCIATION,
  DISTRICT, ...) or holds a digit, `_` or a joined `C&M`; a one-word owner is a company. The name is the part as written.
- **Person** otherwise: last name (with particles: `PEREZ DE LOPEZ`, `DI PUORTO`), first name, the rest middle, a
  `JR`/`SR`/`II`/`III`/`IV`/... suffix; title-cased to the lexicon pattern. A trailing `TR`/`TRS`/`TRUSTEE` marks the
  person as trustee: the person is the owner of record. `ETAL` names nobody and is dropped.
- **Co-owner order.** One word (`/ADELA`) or a first name and an initial (`/RITA C`) keeps the previous last name.
  Two or more full words may be `LAST FIRST` (`/MORENO CARLA`) or `FIRST MIDDLE` (`/CLARE MARIE`). The Assessor's
  first owner of a parcel is always `LAST FIRST`, so its 1.1 million person names show how this county uses each word:
  `name-tables.mjs` keeps the words seen at least 20 times, 90% of them in one role (2,271 first names, 5,087 last
  names). A co-owner starting with a first name is `FIRST MIDDLE` with the previous last name; one starting with a last
  name, a particle or the previous last name is `LAST FIRST`; any other is not written, nor a co-owner after it that
  would share its last name (counted as `owner_not_written_co_owner_name_order_unknown`).
- Natural-order text (`JOHN AND MARY SMITH`) is not written (counted). No name is made up.

The owners' mailing address is a lexicon `normalized_address`: the street line split by the synced address-repair
rules (null street parts for a PO box or care-of line), city, state, ZIP and ZIP+4 from their columns when they pass
the lexicon patterns, `country_code` US. A foreign mailing address is not written (counted).

### Recording what was mapped

With elephant-cli's `map` (`package --record-work`, Transform's per-county `recordMappedWork`), every filled field read
from a capture is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value in its capture, `to`
the field), linked from its entity and to the capture's `source_document`. `buildGroup` computes every value exactly as
before; each entity names, per field, the `[object, key]` pairs it read, and `mappedRecorder` calls `ctx.map` for the
fields that are filled. A field computed from several values (property type from `PUC` and `PropertyType`, the upper
story area from the 2nd and 3rd floors, a building count) is recorded from each of them. A polygon is recorded from its
ring's entry in the shape's `parts` (where the ring's points start), not from every vertex: elephant-cli build-b69fc85
spends about 20-40 ms of CPU per recorded value of a 0.3-0.6 MB parcel layer capture, so the 5,000-15,000 vertices of
the largest parcels would take minutes (one-leaf-per-ring: under 2.1 s). Not recorded: constants (`tax_1.tax_year`, `is_exterior`, null fields) and address_1's street,
city, ZIP and unit (the Seed's address); location's `lot`/`block` (Secured Master), `section`/`township`/`range`
(parcel layer `STR`) and `latitude`/`longitude` (address point) are. Without `ctx.map` (older elephant-cli, or the tests) nothing is indexed or
recorded.

## Known gaps and parcel blockers (need a person)

- **Output limit:** 5 parcels have more commercial buildings (262 to 807) than fit in Transform's 512 output files:
  `50152001X`, `30450003N`, `50152007`, `10218981`, `10216846`. Their records are valid (packaged in 200-building
  slices: 14 of 14 pass, published property CID). Nothing is trimmed; raising the limit is a person's decision.
- **Not written, kept in the captures:** garages (`ParkCode` `G`: the file does not say attached or detached, and the
  lexicon has only those two), golf cart, porte cochere and RV parking; residential air conditioning and heating
  (no certain lexicon value); basement area (finished or not is not stated); commercial components (no code table);
  the Apartment Master (one row per complex on its lead parcel: unit mix and rents have no lexicon home); affidavit
  financing and partial-interest codes and validation codes other than `X`; grantors (sellers: the County group has no
  seller link); tax area and legal class codes (no names in these files); most deed type codes (no published code
  table, as published); Land Components flood codes (NFI/FWI/FPI/FFI are the Assessor's flood influence, not FEMA
  zones, and the lexicon's flood record needs `flood_insurance_required`) and location factors (no lexicon field).
- **Not in any free Assessor file:** the legal description (the Data Downloads page lists it for the Secured Master,
  but the file has no such column; its spec has 39 columns) and the price of a transfer recorded without a sales
  affidavit (exempt transfers: the roll's `SalePrice`/`SaleDate` come from the affidavit). On a 200-parcel sample
  94 of 197 sales have no price: 90 roll deeds with no affidavit, 4 affidavits without a price.
- **Land Components needs archiving:** `land-components` (zoning, sewer, water) is read by the split and the handler
  but is not in Oracle prepare yet; until it is, groups have no `zoning`, `sewer_type` or `water_source_type`.
- A commercial improvement without floor area (yard items) is not a building and gets no layout (counted).

## Run

```bash
for s in cama sales-affidavits gis-parcels gis-parcel-values gis-address-points; do
  aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/az/maricopa-az/$s/bulk/ raw/$s/
done   # about 1.3 GB
node maricopa/bulk/split.mjs --source cama=raw/cama --source sales-affidavits=raw/sales-affidavits \
  --source gis-parcels=raw/gis-parcels --source gis-parcel-values=raw/gis-parcel-values \
  --source gis-address-points=raw/gis-address-points [--source land-components=raw/land-components] \
  --out zips/ [--parcels list.txt] [--limit N] [--tmp <dir>]
elephant-cli package --input-zip zips/<APN>.zip --handler maricopa/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<APN> --json
node --test maricopa/bulk/test/*.test.mjs
node maricopa/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
node maricopa/bulk/name-tables.mjs raw/cama/bac64303.../Secured_Master.zip   # after a new Secured Master
```

The split streams every file once (about 70 s for all sources on the sandbox, peak RSS about 225 MB for a 253-parcel
allowlist) into 256 hash buckets on disk, then writes the zips bucket by bucket. For the whole county point `--tmp` at
a disk with room for the buckets (several GB, mostly polygons and commercial rows); the address-point join keeps one
situs key per parcel in memory (about 1.7M keys). The zips are byte-identical between runs.
