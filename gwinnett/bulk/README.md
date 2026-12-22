# Gwinnett County, GA: raw-source per-parcel transform

This builds Gwinnett's `County` data group one parcel at a time with `elephant-cli package` (Prism Transform's
`elephant` engine), straight from the county's raw tax digest files archived in Oracle prepare. It does not read the
published Atlas group (`atlas-county-group`).

| File | What |
|---|---|
| `split.mjs` | Raw capture → one package input zip per parcel (streams, bounded memory, Node 22 built-ins only) |
| `handler.js` | Per-parcel County handler (self-contained ES module, about 55 KB, no network or filesystem) |
| `test/handler.test.mjs` | `node --test gwinnett/bulk/test/*.test.mjs`: synthetic fixtures (residential, condo, vacant, commercial with several buildings, multiple sales, split) |

## Raw source

`s3://elephant-oracle-prepare/prepare/ga/gwinnett/tax-digest/bulk/d0a1b29a83fd37f16e3726781776d3ac6ec615be9df80519fa055b92d1b0560d/`
(`receipt.json`: GET `https://www.gwinnettcounty.com/content/departments/its/gis-maps/tax_assessor_property_ownership_data.zip`,
captured 2026-11-24. The Board of Assessors "Property Ownership Database" workbooks, converted to TSV without
changing any value.)

| File | Rows | Per parcel | Used for |
|---|---|---|---|
| `2026 Property Ownership.tsv` | 315,343 | exactly 1 (anchor) | Seed, property, tax, sales 1-3 with deed book/page, owners and their mailing address, lot fallback (`LEGALAC`) |
| `CamaFull_Improv.tsv` | 308,830 | 0..69 | buildings: structure, Building layouts, rooms, heating/cooling, livable area, year built |
| `CamaFull_Land.tsv` | 323,701 | 0..1 | lot size, public water/sewer, deed instrument numbers (`DocNNum`) |
| `Property Class Code List 2026.tsv`, `TAX DIGEST OWNERSHIP LAYOUT.tsv` | | | reference only (the class mapping is in `handler.js`) |

Join key: `PIN` in all three files (for example `R5138 005A`; whitespace collapsed). 3,027 improvement PINs and 8,358
land PINs are not on the 2026 roll. They have no Seed and are counted in `split-summary.json`, not written. The
published group skipped them too, and its denominator is the 315,343 roll parcels.

## Seed and property ID

The Seed is built from the roll row by `handler.js` `seedOf()`, which uses the same rules as the converter that
built the published group (`gwinnett/transform/gwinnett-ga/transform.mjs` + `engine.mjs` `propertyCore`, branch
`gwinnett-oracle-code`, Atlas #169):

- `parcel.json`: `parcel_identifier` = the PIN as the roll prints it, space included (`R1001 001`).
- `address.json`: `unnormalized_address` = `"<PROPERTYSTREET>, <CITY>, GA <zip5>"`. The city is included only when it
  is a plain name and is upper-cased. `city_name`, `state_code` GA, `country_code` US and `postal_code` are set when
  there is a street. `municipality_name` is the title-cased `DISTNUM_DESC` when `DISTNUM` ≥ 2 and the district is
  not a CID/TAD. With no street, `unnormalized_address` is null.
- `source_http_request.json` (the Seed's request) is the receipt's request (the GET of the county ZIP, empty
  `multiValueQueryString`).

Checked against the published group (`prepare/ga/gwinnett/parcels/2026-12-06/<PIN>.zip` holds each published County
record with its `property_cid`): all 460 sampled parcels have a byte-identical Seed and the same property CID (before
lexicon #225).

Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class, so every
property ID changes (intended). The Seed's request is the input's `source_http_request.json`; every County entity is
linked to the request it came from by `<class>_has_source_http_request` (one `source_http_request_<n>` entity per
distinct request, the Seed's `parcel` included).

Lexicon #238 (17 Dec 2026) replaced the County group's `address` class with `normalized_address` and moved township,
range, section and block into a new `location` class (`property_has_location`, required). The Seed's `address.json`
(an `unnormalized_address`) is no class of the County group any more, so it is not linked; the Seed's `parcel` is.

## Mapping (handler.js)

Ported from the converter above, rule for rule, so every published record is rebuilt from the raw rows:

- property: type and usage from `PROPCLAS` (table in `CLASS`), build status, legal description, zoning, condo
  ownership estate, structure form, built year and livable area (single improvement or single dwelling).
  Unimproved vacant land and common areas (a vacant or common-area class with no CAMA building and `DWLGVAL1` =
  `OTHVAL1` = 0) are `LandParcel`: lexicon #238 deprecated `VacantLand` and `ResidentialCommonElementsAreas`, and
  only a `LandParcel` may have an address with no house number. Vacancy stays in `build_status`, the use in
  `property_usage_type`; a parcel of those classes with an improvement keeps its class type.
- lot: land `SqFt`/`Acres`, else the roll's `LEGALAC`.
- tax: digest year (`ASSMNT1D`), appraised land, building + other, total, and the 40% assessed total.
- sales_history + deed: roll slots 1-3 (Excel serial dates), price > 0, book/page from `DOCnREF` (`00000 00000`
  placeholders dropped), and the instrument number from the land row when that slot carries the same reference and
  date. A slot that repeats another exactly is one sale.
- person / company: `OWNERNAME1/2` (`LAST FIRST [MIDDLE] [SUFFIX]`, organizations by keyword) linked to the most
  recent sale (an undated sale when there is none), plus their mailing address (`OWNERADDRESS1/CITY/STATE/ZIP`), a
  `normalized_address` since lexicon #238: `OWNERADDRESS1` split by the shared rules when they parse it (a PO box or a
  foreign line keeps no street part), city, state, ZIP and ZIP+4 from their own columns when the lexicon patterns take
  them, `country_code` US only with a two-letter state and a US ZIP.
  Care-of lines and strings that are neither an organization nor a clean 2-4 token name are not written, because a
  person record would have to be guessed (2,199 such names in the county).
- structure / layout / utility: one improvement gives a property structure and rooms (bedrooms; 2-fixture baths →
  half, 3/4/5-fixture → full). Several improvements give one `Building` layout per CAMA row (every row is kept,
  including identical ones), a structure and rooms under each. Heating comes from the first dwelling, central air
  from `CentrlAC`, and public water/sewer from the land flags.
- address_1: the Seed's `unnormalized_address` is split by the synced `_shared/address-repair` rules (the
  `// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===` block, identical to `bulk/handler.js`'s; do not
  edit by hand). The result is a `normalized_address` (no township/range/section/block) linked by `property_has_address`,
  and `county_name` is Gwinnett. When the rules give no address (no house number, unparseable, or a condo/unit, or a
  building whose `structure_form` is ApartmentUnit/Loft, with no unit in the address): decision of 18 Dec (option A)
  as far as the live schema allows. `property_to_normalized_address` needs a street name on every address, a street
  number unless the property is a `LandParcel`, and a unit for units and condos. So a `LandParcel` whose street is known
  without its number (`0 SAMPLE RD`) gets address_1 with `street_number` null (`address_partial` in the log); any other
  gets no address_1 and no `property_has_address` (`address_not_written_<reason>`). Nothing is invented. The Seed is
  never changed. A condo whose situs has no unit (e.g. a townhouse condo with its own house number; decision of 22 Dec,
  as Clark and Cobb) keeps address_1 without a unit and goes without the condo markers the lexicon ties to a unit:
  `ownership_estate_type` Condominium and the ApartmentUnit form derived from the CAMA building type
  (`condo_estate_held_no_unit`). `property_type` and usage stay as the roll says. A `property_type` Unit (classes
  355-357, office/retail/warehouse condos) still needs its unit: no address. The legal description's unit is never taken.
  The same holds for a condo common area typed `LandParcel` (classes 122 / 322, unimproved) whose street has no house
  number: the street-only address (option A) is written and the condo estate held.
- location: every property, linked by `property_has_location`; township, range, section and block null (the digest
  gives none of them, nor a point). It cites the Seed's request, as address_1 does.

Whole county, run in Node over all 315,343 split zips: 0 errors; 846,145 sales (the published count); 305,803
buildings. address_1 is built for 299,602 parcels (95.0%). No address_1 for 7,974 (NO_HOUSE_NUMBER), 7,013
(UNIT_REQUIRED_NOT_FOUND; before the 22 Dec condo hold, which leaves only `property_type` Unit there) and 754 (UNPARSEABLE). The largest parcel (`R7237 102`, 69 buildings) needs 296 output
files, below Transform's 512.

Recording what was mapped: with elephant-cli's `map` (`package --embed-captures --record-work`, Transform's
per-county `recordMappedWork`), every filled field is recorded as a `work` record (`stage: mapped`, `from` the JSONPath
of the value in `tax-digest`, e.g. `$.records[0].row.PROPCLAS`, `to` the field), linked from its entity and to the
capture's `source_document`. `transformParcel` computes every value exactly as before and also returns, per entity file
and field, the `[row, column]` pairs it read; `recordMapped` calls `ctx.map` for the fields that are filled. A field
computed from several values (building = `DWLGVAL1` + `OTHVAL1`, the mailing line) is recorded from each of them; a
room layout from the count it was made from. Not recorded: the Seed's values (`parcel_identifier`, `address_1`, which is
split from the Seed's address), fixed values and nulls. Without `ctx.map` (older elephant-cli, or the tests) nothing is
recorded, and the output is the same with or without it.

Not mapped (no lexicon home, or the code is ambiguous; the raw rows stay in each zip's capture): grantor names,
deed/document type codes, CAMA garage/porch/deck areas, fireplaces, outbuilding items, wall/floor cover codes, condition
codes, topography, street/site features, permits in the land file, and other improvements' heating.

## Run

```bash
# raw capture (read only)
aws --profile oracle-prepare s3 cp --recursive \
  s3://elephant-oracle-prepare/prepare/ga/gwinnett/tax-digest/bulk/d0a1b29a83fd37f16e3726781776d3ac6ec615be9df80519fa055b92d1b0560d/ src/
# all parcels (about 90 s, about 330 MB peak RSS, 1.1 GB of zips), or a sample with --parcels list.txt / --limit N
node gwinnett/bulk/split.mjs --source tax-digest=src --out zips [--parcels list.txt] [--limit 50] [--buckets 64]
elephant-cli package --input-zip "zips/R1001_001.zip" --handler gwinnett/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/R1001_001 --json
```

The split checks each file's sha256 against `receipt.json` and streams each file once into hash buckets on disk.
It then writes the zips bucket by bucket, so memory holds one bucket. Zip names are the PIN with every character
outside `[A-Za-z0-9._-]` replaced by `_` (the same names as the published `parcels/` zips).

Each zip holds `parcel.json` and `address.json` (the Seed), `source_http_request.json` (the Seed's request) and `captures.json` (`{captures: [{name: "tax-digest",
path, source}]}`). It also holds `captures/tax-digest.json`, which is `{parcel_identifier, source, records: [{table,
file, line, row}]}`: the parcel's rows as they are in the files (every column, as text). Improvement rows are in
`PropExt` order, the converter's building order. `source` is the provenance: request, capture and archive time, the
prepare key, and each file's name, sha256 and size.

## Known quirks

- Dates are Excel serials (1900 system).
- A bedroom or bath count of 100 or more is not taken as a room count and gives no rooms. This is the converter's rule.
- Commercial parcels list paving, canopies and similar items as improvement rows. Each one is a building in the
  CAMA, and so a `Building` layout here, as published.
- Published entities are content-addressed, so identical records collapse to one CID there (for example two sale
  slots with the same date and price, or identical paving rows). The handler writes one record per source row, and
  hashing collapses them the same way.

## Lexicon #238 schema (18 Dec 2026)

**Not registered in Transform**: Transform still runs the pre-#238 schema. On 25 real parcels (the local split sample;
elephant-cli v2.10.0 `transform --embed-captures` + `validate`, live schema; the test harness writes the Seed's
`parcel`): main 0/25 (transform stops on `address_has_source_http_request`), this change 23/25. The 2 left are
`missing required property 'property_has_address'`: 1 UNIT_REQUIRED_NOT_FOUND, 1 NO_HOUSE_NUMBER that is not a
`LandParcel`.
