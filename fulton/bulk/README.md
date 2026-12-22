# Fulton County, GA: raw-source per-parcel transform

`split.mjs` turns Fulton's raw official files, as archived in the Oracle prepare bucket, into one
`elephant-cli package` input zip per parcel; `handler.js` turns one zip into the parcel's `County` data group.
Nothing here reads a published Atlas group: every record comes from the raw rows in the zip.

## Sources

All under `s3://elephant-oracle-prepare/prepare/ga/fulton/`. Each capture folder holds a `receipt.json` (request,
capture time, sha256 per file); the splitter checks every file against it before reading.

| `--source` | Capture folder | File | What it gives |
|---|---|---|---|
| `cama` | `cama/bulk/db892220ec5ce9f2daf21b69d65f8a8a3014f79828e476fcb0c21de825fc7b5c/` | `Tax_CAMAInfo.zip` (60 MiB; 5 tab-separated members, files dated 2026-02-26) | structure, utility, rooms, sales, deeds, built year, living area, apartment units |
| `gis-parcels` | `gis-parcels/bulk/1bb05d3a2d48156fbe96ae389ac82682c8c324a8896930d96f244dfbb66f0d25/` | `taxparcels.jsonl` (95 MiB, 373,878 rows; Tax_Parcels layer 0, attributes `ParcelID`, `Address*`, `TaxDist` only) | the Seed (parcel ID, site address text, page offset) |
| `gis-address-points` | `gis-address-points/bulk/80c86f0bedc62afcdba3b3e0de1a190fdf15a2ad796ba3deb99f354c32d8bd84/` | `addrpoints.jsonl` (193 MiB, 490,319 rows) | city, ZIP, municipality and point of the site address |
| `gis-county-boundary` | `gis-county-boundary/bulk/ceced0c03444b453c02f1113265ae081359826e2cec57b8dc1996c271c643b0a/` | `counties.json` (GEOID 13121) | county name; address points outside the polygon are not used |
| `gis-tax-2026` | `gis-tax-2026/bulk/186a4ce2f7eec0f9f9864aec57a0978b5cd6fa24c586593e76f77c82ed967a5c/` | `features.jsonl.gz` (373,306 rows) + `requests.jsonl` (187 pages); `Tax_Parcels_2026/FeatureServer/1`, read 18 Dec 2026 | tax year 2026: appraised and assessed values |
| `gis-tax-history` | `gis-tax-history/bulk/80803b880f1007def6c0d5106ad9679d7ecc14b8a417ab2d3912d92692009d83/` | `features.jsonl.gz` (6,035,800 rows) + `requests.jsonl` (3,018 pages); `Sync_GlobalSearch_view/FeatureServer/2` (`Tax_HistoricParcelInfo`), read 18 Dec 2026 | tax years 2000–2025: appraised and assessed values |
| `gis-parcel-geometry` (optional) | not archived yet | `features.jsonl.gz` + `requests.jsonl`, the same paged form; Tax_Parcels `MapServer/0/query` read exactly as the Seed's request (`outFields=*`, `outSR=4326`, `returnGeometry=true`, `orderByFields=OBJECTID`, 2000 a page), each line a feature's attributes plus its `geometry` | the parcel polygon |

The two tax captures are paged ArcGIS reads (`where=1=1`, `outFields=*`, `returnGeometry=false`, `f=json`,
`resultRecordCount=2000`, `resultOffset` paging ordered by `OBJECTID` / `ID`, one request at a time):
`features.jsonl.gz` holds one feature's attributes per line in the order served, `requests.jsonl` one line per page with
the exact request sent (`method`, `url`, `multiValueQueryString`) and the lines it returned (`firstLine`, `lineCount`).
The split checks that the pages cover the file line by line and gives every row the request of its page.

Not used: `gis-parcels/bulk/fbf8e913…/` (six first-day probe queries of a few parcels each, with every layer field;
using them would give 30 parcels fields no other parcel has) and `parcels/<date>/` (page-capture zips of another
pipeline).

## Join keys

Every source is keyed by `ParcelID`, **exactly as written** (52,213 IDs hold two spaces, e.g. `17 0047  LL1149`;
collapsing them would change those properties' IDs). The anchor is `gis-parcels`: a parcel gets a zip when it has a
Tax_Parcels row. CAMA rows of the 29,432 IDs that are not in the layer (retired parcels) and 3,446 address-point
IDs not in the layer get no zip; `split-summary.json` counts them.

## Seed (property ID)

The Seed is the published County group's convention (property CIDs stayed what Atlas has until lexicon #225, below):

- `parcel.json`: `parcel_identifier` = `ParcelID`
- `address.json`: `unnormalized_address` = the layer's `Address` (the one parcel with an empty `Address` carries
  its parcel ID, as published), `state_code` `GA`, `country_code` `US`
- `source_http_request.json` (the Seed's request) = the Tax_Parcels `MapServer/0/query` page holding the parcel when the layer is read
  in `OBJECTID` order, 2000 rows a page (`resultOffset` = ⌊rank / 2000⌋ × 2000, rank = position by `OBJECTID` in
  `taxparcels.jsonl`), `outFields=*`, `outSR=4326`, `returnGeometry=true`, `where=1=1`.

Against the published group (Atlas `counties/GA/fulton.json`, county `baguqeera7qlxn…`, tables `baguqeerazmum4…`):
**373,702 of 373,793 published Seeds are reproduced (99.98%)**. The other 91: 85 parcels at ranks 372,000–372,084
whose page moved because 85 parcels (OBJECTID 374,998–375,083) were added to the layer between the published read
and this capture, and 6 whose site address changed in the layer. Those get a new property ID; 85 parcels new in the
layer get one as well.

Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class, so every
property ID changes (intended). The Seed's request is the input's `source_http_request.json`; every County entity is
linked to the request it came from by `<class>_has_source_http_request` (one `source_http_request_<n>` entity per
distinct request, the Seed's `parcel` included).

Lexicon #238 (17 Dec 2026) replaced the County group's `address` class with `normalized_address` and moved township,
range, section and block into a new `location` class (`property_has_location`, required). The Seed's `address.json`
(an `unnormalized_address`) is no class of the County group any more, so it is not linked; the Seed's `parcel` is.

## Mapping (rules of the published group, read back from its tables)

Every CAMA-derived entity is linked (`<class>_has_source_http_request`) to the CAMA zip's request (`GET …/Tax_CAMAInfo.zip`).
"Card 1" is the parcel's lowest `Card` (numeric).

| Entity | From | Rules |
|---|---|---|
| `property` | CAMA | `livable_floor_area` = card 1 `AreaSF` (residential card first, else commercial; ≥ 10, the lexicon pattern), `property_structure_built_year` = card 1 `YrBlt`, `number_of_units` = Σ `Units` of the apartment rows, `property_type` = `Building` when the parcel has a residential, commercial or apartment card, else `LandParcel`; `property_legal_description_text` null (not in the archive) |
| `structure` | CAMA residential/commercial | one per parcel with cards: `number_of_buildings` = residential + commercial cards; from residential card 1: `number_of_stories` = `Stories`, `exterior_wall_material_primary` (Block→Concrete Block, Brick, Stone→Natural Stone, Stucco; Frame, Concrete, Masonry & Frame, Aluminum/Vinyl, Asbestos → null), `foundation_type` (Basement Full→Full Basement, Partial→Partial Basement) |
| `utility` | CAMA residential card 1 + ParcelSupplement | `heating_system_type` (Central/Central with A/C → Central, or HeatPump with a heat pump; otherwise Elec→Electric, Heat pump→HeatPump), `cooling_system_type` = CentralAir for "Central with A/C", `heating_fuel_type` (Gas→NaturalGas, Elec→Electric, Oil, Solar, Coal/Wood→Other); `water_source_type`/`sewer_type` from the supplement's utility list (its `Water` and `Sewer` columns both hold it): Public water/All public→Public, Well→Well; Septic→Septic (wins over a public listing), Public sewer/All public→Public |
| `layout` | CAMA residential | per card: `TotBed` × Bedroom, `FixBath` × Full Bathroom, `FixHalf` × Half Bathroom / Powder Room; `space_type_index` 1…n across the parcel; `is_finished` true, `is_exterior` false; `building_number` = card when the parcel has more than one card |
| `sales_history` | CAMA Sales | one per distinct (date, price), `purchase_price_amount` = `Price` (0 kept: the county records it), `ownership_transfer_date` = `SaleDate`, null when it is not a calendar date between 1800 and the file date |
| `deed` | CAMA Sales | one per distinct (Book, Page, deed type) within a sale, linked by `sales_history_has_deed`; `deed_type` from `InstrType` where the name is a lexicon type (Warranty, Quit Claim→Quitclaim, Special Warranty, Executor/Executrix→Personal Representative, Tax, Corrective Warranty→Correction, Administrators→Administrator's, Sheriff's, Deed in Lieu of Foreclosure, Guardianship→Guardian's); other instruments: book and page only |
| `person`, `company` | Tax_Parcels_2026 `Owner` | the digest writes one owner string. An organization (LLC, INC, TRUST, CHURCH, CITY, …) is one `company` with the name as written. People are written `LAST FIRST [MIDDLE] [SUFFIX]`: the first owner is a `person` (surname with its particle, `MC KINNEY`; 1–3 given names; `MR`/`MRS`/`MS`/`DR` the prefix, `JR`/`SR`/`II`/`III`/`IV` the suffix; `ET AL` dropped). A further owner with the first owner's surname written out is that person (`SMITH JOHN & SMITH MARY`, also `SMITH JOHN SMITH MARY`). Any other further owner after `&` is read in one of the digest's two forms, told apart by the county's given names (`GIVEN_NAMES`: the 1,562 words the digest writes as a first given name at least 10 times and in at least 97% of their uses): a given name followed only by given names and initials takes the first owner's surname (`SMITH JOHN & MARY B` → Mary B Smith; one word, `& MARY`, too); a word that is not a given name followed by a given name and only given names and initials is its own surname (`SMITH JOHN & JONES MARY` → Mary Jones). Anything else (`& TAMMY CHEELY`, `& JAMES STEWART MARCELLA`: which word is the surname?) is not written (`owner_co_owner_order_unclear`), nor is a name that does not have the person shape (`owner_<reason>` in the log). They are the buyers of the newest dated sale (`sales_history_has_person` / `_company`), or of one undated `sales_history` written for them when the parcel has no dated sale. Linked to the digest row's page request |
| `mailing_address_1` (`normalized_address`) | Tax_Parcels_2026 `OwnerAddr1`, `OwnerAddr2` | `OwnerAddr1` split by the shared address rules (street parts null when they cannot split it, e.g. a PO box), `OwnerAddr2` `CITY ST 12345[-6789]` → city, state, ZIP, plus-four, country `US`. Written only when `OwnerAddr2` has that form (foreign and empty lines: `mailing_address_not_us_form`). Linked from every owner (`person_has_mailing_address`, `company_has_mailing_address`) |
| `lot` | Tax_Parcels_2026 `LandAcres` | `lot_size_acre` = `LandAcres` as served, `lot_area_sqft` = acres × 43,560 rounded, `lot_type` the quarter-acre class; no lot when the acreage is null or 0 |
| `property.subdivision`, `property.number_of_units` | Tax_Parcels_2026 `Subdiv`, `LivUnits` | subdivision as written; units: the apartment rows' sum when the CAMA has them (unchanged), else `LivUnits` as served (0 for land). The property is then linked to the digest page request too |
| `location.lot`, `location.block` | Tax_Parcels_2026 `SubdivLot`, `SubdivBlck` | the plat lot and block as written; the location is then linked to the digest page request too |
| `geometry` | `gis-parcel-geometry` (optional) | one `geometry` per outer ring of the parcel's polygon (ArcGIS outer rings run clockwise; holes are not written), points as served (WGS84), linked by `parcel_has_geometry`. Its page request is the Seed's request, so both share one `source_http_request` |
| `tax` | Tax_Parcels_2026 + Tax_HistoricParcelInfo | one record per row of the parcel in either layer (2026 from `Tax_Parcels_2026`, 2000–2025 from the history layer), `tax_year` = `TaxYear`; 2026: `property_market_value_amount` = `TotAppr`, `property_land_amount` = `LandAppr`, `property_building_amount` = `ImprAppr`, `property_assessed_value_amount` = `TotAssess`; history: `ApprValue`, `ApprLand`, `ApprImpr`, `Assessed` in the same order. One record a tax year: the history layer repeats 2,146 (parcel, year) pairs of 2013–2014 (always with the same values), and the last row in layer order is kept, as published. Values as served (0 kept); a null or negative value is not written (`property_building_amount`, required, stays null; one negative assessed value in the county). No exemption, taxable value or bill: neither layer has them. Each record is linked to the request of the page its row came from. Records `tax_1…n` oldest year first |
| `address_1` (`normalized_address`) | Seed text + Tax_Parcels split + address points + boundary | the Seed's `unnormalized_address` split by the generated `_shared/address-repair` block (`parseAddress`), at the county's own split (`AddrNumber` … `AddrUnit` of the Tax_Parcels row) when the row's parts joined are that text: the unit is `AddrUnit` (`3694 … RD NE B 3`: unit `B 3`), and a street the rules cannot read is taken at the county's field boundaries (`CAULEY CREEK OVERLOOK`), normalized by the same rules (`countyStreetParts`, counted as `address_from_county_fields`, else `address_from_text`); a unit the rules do not read is taken from `AddrUnit` as written when it is a slash pair (`52/22`, `101/1`) or a pair around a spaced hyphen with a letter on one side (`70 - D` → `70-D`); fractions (`1/2`), ranges (`100 - 200`) and lists (`A & B`) stay unread (`writtenUnit`); `city_name` (USPS `PrefCity`), `postal_code`, `municipality_name` (`City`) when the parcel's active in-county address points agree on one value; `county_name` from the boundary. Linked by `property_has_address` and `normalized_address_has_source_http_request` (the Seed's request). An address the rules cannot split (reason code in the log): decision of 18 Dec (option A) as far as the live schema allows. `property_to_normalized_address` needs a street name on every address and a street number unless the property is a `LandParcel`, so a `LandParcel` whose street is known without its number (`0 SAMPLE RD`) is written with `street_number` null (`address_partial`); when the text alone gives no street (`0 OLD JONESBORO RD CA`), the street is the county's split behind the zero (`address_land_street_only_from_county_fields`); any other gets no address and no link (`address_not_written_<reason>`). Nothing is invented. The Seed's `address.json` is never rewritten |
| `location` | address points | `township`, `range`, `section`, `block` null (no Fulton source gives them); `latitude`/`longitude` of the parcel's address point when it has exactly one active in-county point. Linked by `property_has_location` and `location_has_source_http_request` (the Seed's request) on every parcel |

Relationships: `property_has_parcel` (to the Seed parcel), `property_has_address`, `property_has_location`, `property_has_structure`,
`property_has_utility`, `property_has_layout`, `property_has_sales_history`, `sales_history_has_deed`, `property_has_tax`,
`property_has_lot`, `sales_history_has_person`, `sales_history_has_company`, `person_has_mailing_address`,
`company_has_mailing_address`, `parcel_has_geometry`.

Seller names (`OldOwner`, the grantor) are not written: the County schema has no grantor. `sales_history_has_person`
has no role and the group uses it for the buyers, so a seller linked there would read as a buyer; `deed` has no party
fields. `property_legal_description_text` stays null: no Fulton source has a legal description (not the CAMA export,
not Tax_Parcels layer 0, Tax_Parcels_2026, Tax_HistoricParcelInfo or PropertyProfile).

## Gaps (data the published group has that the archive does not)

The published County group also read sources that are **not** in the prepare archive. They are not invented here,
so a group from this handler lacks:

| Published | Rows | Its source |
|---|---|---|
| `geometry` (parcel polygon) | 373,793 | Tax_Parcels layer 0 with geometry: not archived. The handler writes it when the zip holds `gis-parcel-geometry` (above); about 187 pages, ~360 MB of JSON |
| `property_type` (SingleFamily, Condominium, Townhouse, …), `property_usage_type` | 373,793 / 361,664 | `LUCode`, `ClassCode` of the archived Tax_Parcels_2026 rows: not mapped (the published code table is not in this repository) |

`lot`, `subdivision`, `number_of_units` (`LivUnits`), the owners and their mailing address come from the archived
Tax_Parcels_2026 rows since 22 Dec 2026 (see Mapping). Until the code table is mapped, `property_type` is only
`Building`/`LandParcel`. (The tax rows were a gap until 18 Dec 2026: the two tax layers are now archived, see "Tax"
below.)

## Changes against the published group (sample of 2,572 parcels)

- `foundation_type` from `Basement` (742 of 2,284 structures), `layout` for every residential card (the published
  group took card 1 only), `deed_type` for Sheriff's, Deed in Lieu of Foreclosure and Guardianship deeds.
- Sales whose date is not a date are kept with a null date (the published group dropped them: 4 in the sample).
- Structured site address (`address_1`) with city, ZIP, municipality and point.
- Unchanged: utility (2,172/2,172 identical), sales (19,966/19,966 identical), deeds (every published book/page
  reproduced; 123 now carry a deed type the published group left empty), structures other than `foundation_type`, single-card layouts.

### Recording what was mapped

With elephant-cli's `map` (`package --embed-captures --record-work`, Transform's per-county `recordMappedWork`),
every written field read from a capture is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of its
source value, as `elephant-cli units` lists it, `to` the field), linked from its entity and to the capture's
`source_document`. `buildCounty` computes every value exactly as before: each entity names, per field, the
`[capture, keys]` it was read from, and `recordMapped` calls `ctx.map` for the fields that are written.

- A field computed from several values is recorded from each: `number_of_buildings` from every card's `Card`,
  `number_of_units` from each apartment row's `Units`, `property_type` from the first card of each table, water and
  sewer from the supplement's `Water` and `Sewer`, a sale's date and price from every Sales row it groups, a deed from
  its rows' `Book`, `Page`, `InstrType`.
- The site address's city, ZIP and municipality are recorded from every active address point holding them (the
  handler takes a value only when they all agree), its county from the boundary's `NAME`; the location's point from `_y`/`_x`.
- The site address's street parts, when taken at the county's split, from the Tax_Parcels row's `Addr*` fields.
- Not mapped: the Seed (parcel ID, the street parts split from its address text, `state_code`, `country_code`), fixed
  values (`is_finished`, `is_exterior`) and counters (`space_type_index`).
- Tax: each written value from its layer row (`TaxYear`, `TotAppr`/`ApprValue`, …); tax records come last, so a
  parcel near the limit loses tax work records before sales.
- At most `MAP_LIMIT` (1,000) source values a parcel: elephant-cli writes one `work` record per value, about 30 ms
  CPU each. An entity that would go over is not recorded (`work_not_recorded_over_map_limit` in the log); only
  parcels with hundreds of sales reach it.

## Run

```bash
# local copies of the four capture folders (receipt.json and its files), read only
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/ga/fulton/cama/bulk/db892220ec5ce9f2daf21b69d65f8a8a3014f79828e476fcb0c21de825fc7b5c/ raw/cama/
# … the same for gis-parcels/1bb05d3a…, gis-address-points/80c86f0b…, gis-county-boundary/ceced0c0…,
# gis-tax-2026/186a4ce2…, gis-tax-history/80803b88… (and, once archived, gis-parcel-geometry: --source gis-parcel-geometry=raw/…)
node fulton/bulk/split.mjs --source cama=raw/cama --source gis-parcels=raw/gis-parcels \
  --source gis-address-points=raw/gis-address-points --source gis-county-boundary=raw/gis-county-boundary \
  --source gis-tax-2026=raw/gis-tax-2026 --source gis-tax-history=raw/gis-tax-history \
  --out zips/ [--parcels list.txt] [--limit N] [--buckets 64]
elephant-cli package --input-zip "zips/<ParcelID with unsafe characters as _>.zip" --handler fulton/bulk/handler.js \
  --data-group County --timeout-ms 120000 --output-dir out/ --json
```

The whole county splits in about 80 s (one pass per source into hash buckets on disk, then bucket by bucket; memory
holds one bucket). Same inputs give the same zip bytes, whatever `--buckets` is.

Tests (synthetic fixtures, no real names or addresses): `node --test fulton/bulk/test/*.test.mjs`.

The `_shared/address-repair` block in `handler.js` is generated: `node fulton/bulk/embed-address.mjs` writes it from
`_shared/address-repair/sync.mjs`'s `buildEmbedded()`, `--check` fails when it differs (the tests check it too).
Never edit it by hand.

## Verification (2026-12-07, elephant-cli `build-04d3bada9df4e9d2954efdef870373bb284bdb00`)

- `package --offline` on 2,572 real parcels (2,500 random + 72 chosen: multi-card residential, condos, vacant land,
  townhouses, multi-card commercial, apartments, the most-sold parcels, two-space IDs, page-shifted and
  address-changed parcels, bad sale dates, residential + commercial): **2,570 pass with 0 validation findings**.
- The other 2 are over Transform's 512-file output limit with every record kept: `14 007800070969` (8,892 sales,
  40,025 files) and `14 007800070985` (618 sales, 2,487 files). Written uncapped to a property directory, both pass
  `elephant-cli validate` with 0 errors. They are the only two parcels in the county over the limit; raising the
  limit is a person's decision.
- Property CID from `package` = published property CID for 2,560 of 2,568 published sample parcels; all 2,500
  random parcels match. The 8 others are the page-shifted and address-changed parcels chosen on purpose.
- Address repair (sample): 2,367 repaired, 160 NO_HOUSE_NUMBER (mostly "0 …" vacant lots), 35 UNPARSEABLE,
  7 SCHEMA_PATTERN_FAIL, 1 UNIT_REQUIRED_NOT_FOUND (two homes share its street address: the county-wide unit rule
  cannot run per parcel, so the handler writes the parcel-local result). `repair-county.mjs` + `check-county.mjs`:
  all 4 checks PASS; the handler's street fields equal the shared pass for all 2,367. City/ZIP on 1,732, point on
  1,662.
- Determinism: a second split (other bucket count) gives byte-identical zips; `package` twice gives identical
  `hash-results.csv`.
- `handler.js` is 36 KB.

## Tax (restored 18 Dec 2026)

The County group published on 26 Nov 2026 (Atlas PR 183) had 5,966,575 tax rows; the groups rebuilt from this handler
(Atlas PRs 305, 336, 345) had none, because the two tax layers were not archived. They are now (`gis-tax-2026`,
`gis-tax-history`), and the handler writes the tax records again.

The converter that built the 26 Nov tax rows is not in this repository (only the permit scripts of PR 747 are), so the
rule above was read back from the published tax table (`tax` parquet of the 26 Nov tables root) against the new
captures, field by field:

- 2026: `TotAppr`, `LandAppr`, `ImprAppr`, `TotAssess` equal the published market, land, building and assessed
  values on all 373,121 published 2026 rows (nulls included). The 185 layer rows not published are parcels with no
  Tax_Parcels (layer 0) row, so they get no zip.
- History: `ApprValue`, `ApprLand`, `ApprImpr`, `Assessed` equal the published values, and every published row cites
  the same page (`resultOffset`, `orderByFields=ID`) its row is on in this capture. The layer has not changed since
  the published read (`dataLastEditDate` 2026-05-20).
- Two rules the table shows, kept: one record per (parcel, tax year), the last row in layer order (the history layer
  repeats 2,146 pairs in 2013–2014, always with identical values); a negative amount is not written (one row,
  `14 002200050208` 2000, assessed −45,520).

Whole county (split of all six captures, `buildCounty` on all 373,878 zips, compared with the published table):
**5,966,575 tax records, 5,966,575 published rows, 0 differences** in tax year, the four values or the page request.
373,122 parcels have tax (as published); the other 756 parcels have no row in either layer. The 200-parcel sample
(40 with 23–26 years, 25 with three or more zero assessments, 10 with a zero 2026 value, 6 with null values, 1
without 2026, 10 with 2026 only, 15 two-space IDs, 20 without tax, 68 random): 2,878 of 2,878 rows identical.

Output size: tax adds up to 100 files to a parcel (median 55 → 118 handler files). The parcels over Transform's 512
are still only `14 007800070969` and `14 007800070985`.

elephant-cli on the 200 parcels (18 Dec 2026):

| CLI and schema | This branch | main |
|---|---|---|
| v2.3.0 `package --embed-captures --record-work --property-seed --seed-evidence`, Transform's pinned offline schema cache | 200/200 valid | 200/200 valid |
| v2.3.0 `package`, live schema (lexicon #238) | 0/200: only `address_has_source_http_request` (200), `address_has_work` (167) | same |
| v2.10.0 `transform --embed-captures` + `validate`, live schema | 0/200: transform stops on `address_has_source_http_request` | same |

The live-schema failures are the County schema change of 17 Dec (`address` → `normalized_address` + `location`),
not tax; that move is a separate change (Harris PR 970). With the site address left out (an experiment only, not in
this branch), v2.10.0 `validate` finds only `property_has_address` and `property_has_location` missing on all 200: no
finding on any `tax`, `property_has_tax` or `tax_has_source_http_request`.

## Lexicon #238 schema (18 Dec 2026)

`address_1` is a `normalized_address` and every parcel has a `location` (see Mapping). **Not registered in Transform**:
Transform still runs the pre-#238 schema, where `property_has_location` and `normalized_address` are not valid.

The same 200 parcels, elephant-cli v2.10.0 `transform --embed-captures` + `validate`, live schema (the test harness
writes the Seed's `parcel`, which v2.10 `transform` does not):

| | valid |
|---|---|
| main | 0/200 (transform stops on `address_has_source_http_request`) |
| the tax branch (PR 972) | 0/200 (same) |
| this branch | 192/200 |

Address results on the 200: 167 repaired, 25 written with `street_number` null (`LandParcel`, `0 <street>`), 8 not
written, the only findings (`missing required property 'property_has_address'`): 4 UNPARSEABLE (buildings with a
unit the rules do not split, e.g. `… NE B 209`, `… CONDO 123`), 3 `LandParcel` `0 <street> REAR` (no street the
rules can split), 1 building with house number 0.

## Owners, mailing address, lot, plat lot and block, geometry (22 Dec 2026)

The 2026 digest rows (`gis-tax-2026`, already in every zip) hold the owner, the mailing address, the acreage, the
subdivision with its plat lot and block, and the living units; the handler now writes them (see Mapping). Nothing in
`split.mjs` changes for them. `split.mjs` takes an optional `gis-parcel-geometry` capture for the parcel polygon.

Whole county, the owner rule over the 373,306 digest rows: 275,382 with a person first (22,757 of them with a
second owner of the same written surname), 96,442 companies, 1,386 names not written, 96 empty; 96,360 further owners
not written (surname not written out). 371,049 rows have an acreage (a lot), 371,523 a US mailing line.

200 random parcels of split `spl-7819b001…` (seed 20261222), main vs this change:

| | main | this change |
|---|---|---|
| parcels with `person` / `company` | 0 / 0 | 157 / 43 (172 people, 43 companies; 60 further owners not written) |
| `mailing_address_1` | 0 | 200 (192 with the street split) |
| `lot` | 0 | 200 |
| `property.subdivision` / `property.number_of_units` | 0 / 0 | 3 / 199 |
| `location.lot` / `location.block` | 0 / 0 | 20 / 3 |
| `sales_history` (one undated for owners without a dated sale) | 841 | 850 |
| `tax` (every parcel-year 2000–2026 in the captures) | 3,324 | 3,324 |
| every other class and field | | unchanged |
| elephant-cli v2.10.0 `transform --embed-captures` + `validate`, live schema (the harness writes the Seed `parcel`) | 198/200 | 198/200 |

The same 2 fail in both, `missing required property 'property_has_address'` (address text the rules cannot split).

Geometry, 40 parcels of one real Tax_Parcels page (`resultOffset=100000`, read 22 Dec 2026 as the Seed's request),
put in the zips as `gis-parcel-geometry`: 41 polygons on 40 parcels, the geometry's request equals the Seed's request on
all 40; v2.10.0 `validate` 39/40, as without the geometry (the same `property_has_address` failure).

## Co-owners (22 Dec 2026)

Further owners after `&` are now read in both of the digest's forms (see Mapping, `person`). Over the 373,306 owner
strings of Tax_Parcels_2026: co-owners written 22,758 → 81,031, not written 96,360 → 38,084 (order unclear); first
owners, companies and unparsed names unchanged. The given-name test was checked on the other half of the strings
(names counted from one half): of the first owners' words, which are always surname first, 0.3% would be read as given
name first; the others are read surname first or left unclear.
