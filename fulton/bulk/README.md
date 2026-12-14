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
distinct request, the Seed's `parcel` and `address` included).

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
| `address_1` | Seed text + address points + boundary | the Seed's `unnormalized_address` split by the generated `_shared/address-repair` block (`parseAddress`); `city_name` (USPS `PrefCity`), `postal_code`, `municipality_name` (`City`) when the parcel's active in-county address points agree on one value; `latitude`/`longitude` when it has exactly one; `county_name` from the boundary. Linked by `property_has_address`; an address the rules cannot split gets no link (reason code in the log). The Seed's `address.json` is never rewritten |

Relationships: `property_has_parcel` (to the Seed parcel), `property_has_address`, `property_has_structure`,
`property_has_utility`, `property_has_layout`, `property_has_sales_history`, `sales_history_has_deed`.

Seller names (`OldOwner`) are not written: they are the previous owner, not a buyer, and the published group did
not carry them either.

## Gaps (data the published group has that the archive does not)

The published County group also read sources that are **not** in the prepare archive. They are not invented here,
so a group from this handler lacks:

| Published | Rows | Its source (not archived) |
|---|---|---|
| `tax` (2000–2026 values per parcel) | 5,966,575 | `services1.arcgis.com/…/Sync_GlobalSearch_view/FeatureServer/2` and `Tax_Parcels_2026/FeatureServer/1` |
| `geometry` (parcel polygon), `lot.lot_size_acre` | 373,793 / 371,644 | Tax_Parcels layer 0 with geometry and `LandAcres` |
| `property_type` (SingleFamily, Condominium, Townhouse, …), `property_usage_type`, `number_of_units` (`LivUnits`), `subdivision` | 373,793 / 361,664 / 366,801 / 10,911 | Tax_Parcels layer 0 fields `LUCode`, `ClassCode`, `LivUnits`, `Subdiv` |

The archived `taxparcels.jsonl` was dumped with only the address and tax-district fields. Archiving a full
Tax_Parcels dump (all fields, with geometry) and the tax-history layers would let this handler carry those
entities; until then `property_type` is only `Building`/`LandParcel`.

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
  handler takes a value only when they all agree), its point from `_y`/`_x`, its county from the boundary's `NAME`.
- Not mapped: the Seed (parcel ID, the street parts split from its address text, `state_code`, `country_code`), fixed
  values (`is_finished`, `is_exterior`) and counters (`space_type_index`).
- At most `MAP_LIMIT` (1,000) source values a parcel: elephant-cli writes one `work` record per value, about 30 ms
  CPU each. An entity that would go over is not recorded (`work_not_recorded_over_map_limit` in the log); only
  parcels with hundreds of sales reach it.

## Run

```bash
# local copies of the four capture folders (receipt.json and its files), read only
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/ga/fulton/cama/bulk/db892220ec5ce9f2daf21b69d65f8a8a3014f79828e476fcb0c21de825fc7b5c/ raw/cama/
# … the same for gis-parcels/1bb05d3a…, gis-address-points/80c86f0b…, gis-county-boundary/ceced0c0…
node fulton/bulk/split.mjs --source cama=raw/cama --source gis-parcels=raw/gis-parcels \
  --source gis-address-points=raw/gis-address-points --source gis-county-boundary=raw/gis-county-boundary \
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
