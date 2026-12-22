# Cobb County, GA transform (qPublic AppID 1051)

Appraisal transform for Cobb County, Georgia (FIPS 13067, county key `cobb`). It turns one
Schneider qPublic parcel report into the `County` data group (with the `Seed` group the
CLI adds) of the Elephant lexicon.

## Source

- Report: `GET https://qpublic.schneidercorp.com/Application.aspx` with
  `AppID=1051&LayerID=23951&PageTypeID=4&PageID=9969&KeyValue=<PARID>`.
- Key: the 11-digit tax account PARID as text (leading zeros matter).
- Since lexicon #225 (9 Dec 2026) no entity carries `request_identifier` or `source_http_request`: the request is
  its own class, linked by `<class>_has_source_http_request`, and scripts mode (elephant-cli `transform` and
  Transform's glued handler) files none of those relationships yet, so Cobb's entities are not linked to the report
  request until it does.
- qPublic sits behind a Cloudflare challenge that `elephant-cli prepare` (1.x and 2) does
  not pass. Reports are captured by a separate headless-browser runner that saves
  `<PARID>.html`; `transform/appraiser/build_prepared_inputs.py` packs each capture with the seed files
  into the ZIP `prepare` would have written (seed files at the root plus
  `<PARID>.html`). Captures are not stored in this repository.
- The Oracle runtime's capture plug-in stores `<PARID>.html` trimmed to
  `<!doctype html><html><head><title>…</title></head><body>` + `main#maincontent` +
  `</body></html>` (title and main copied verbatim from the page; about 35% of its
  bytes) and keeps the full page beside the ZIP as `page.full.html.gz`.

## Runtime

Scripts mode (same five-script interface as `clay/`). Runs on the engine inside Elephant
CLI 2 (`fs`, `path`, `cheerio` and relative `require` only) and on Elephant CLI 1.x. No
`package.json` is needed for the transform itself.

**Parse once.** `data_extractor.js` parses the page a single time with htmlparser2
(`cheerio.load(html, { xml: { xmlMode: false, decodeEntities: true } })`) and runs the
owner, structure, layout and utility mappings on that one document by requiring the
other four scripts as modules. The CLI still runs those four first (scripts mode
requires them); run that way they only define their functions. Output is byte-identical
to the five-parse parse5 bundle (tag `cobb-scripts-baseline`, `e0d741a`) on every
capture, at about a tenth of the time; see `../docs/cobb-county-findings.md`.

**Input.** `input.html` may be the full report page or the trimmed capture the Oracle
runtime stores (`<title>` + `main#maincontent`, see below); both give the same output.
Report modules are looked up inside `main#maincontent` when the page has it.

```bash
# scripts ZIP: exactly the five scripts, at the ZIP root
cd cobb/scripts && python3 -c "import zipfile;z=zipfile.ZipFile('../cobb-scripts.zip','w');[z.write(f) for f in ['ownerMapping.js','structureMapping.js','layoutMapping.js','utilityMapping.js','data_extractor.js']]"

# prepare-shaped inputs from captures + the county seed
python3 -I cobb/transform/appraiser/build_prepared_inputs.py --seed cobb.csv --captures <captures-dir> \
  --parcels parcels.txt --cli elephant-cli --out prepared/

# transform, then validate against the live lexicon
elephant-cli transform --input-zip prepared/<PARID>.zip --scripts-zip cobb/cobb-scripts.zip --output-zip out/<PARID>.zip
elephant-cli validate out/ --output-csv errors.csv
```

Inputs in the working directory: `input.html`, `property_seed.json`,
`unnormalized_address.json` (the CLI stages them from the prepared ZIP), and, when the split added it,
`captures/gis-taxassessorsdaily.json`.

## Assessor parcel layer (lot number, block, missing acreage)

The report has no lot number or block, and prints `Acres` as 0 on most subdivision lots. The Tax
Assessor's daily parcel layer (`https://gis.cobbcounty.gov/gisserver/rest/services/tax/taxassessorsdaily/MapServer/0`,
`CobbParcels`) has the lot number, the block and the acreage. It is captured whole, attributes only (`s3://elephant-oracle-prepare/prepare/ga/cobb/
gis-taxassessorsdaily/bulk/<capture id>/`: `raw/NNNNN.json.gz` as served, `receipts.ndjson`, `receipt.json`), and the
split (`../registered-seeds/reseed.mjs --source gis-taxassessorsdaily=<capture>`) adds each parcel's rows (matched on
`PARID`, qPublic's KeyValue) to its zip as a second capture, `captures/gis-taxassessorsdaily.json`. The glued handler
stages every further capture at its own path (county-pipeline-configuration `scripts/county-handler-runtime.js`).

| Layer field | Lexicon field | Rule |
|---|---|---|
| `BLOCK` | `location.block` | trimmed; blank is null |
| `LOTNUM` | `location.lot` | trimmed; blank is null (the key is left out) |
| `ACRES` | `lot.lot_size_acre` (and `lot_type`) | only when the report's `Acres` is 0 or empty, the value is above 0, and the row's polygon is the parcel's own (`PIN` = `PARID`; a condo unit is drawn on its building's polygon) |

The report's `Acres` is `ACRES` cut to 3 decimals (38 of the 40 sample parcels that have both). `LAND_SQFT` is not
mapped: it is another measure than the report's `LandSquareFootage` (which follows `ACRES`), equal to it on 4 of 35 and
once off by a digit (124,581 for 1,245,816). A report value is never replaced; an `ACRES` that differs from it is noted
in `source_payload` warnings. A field
the parcel's rows disagree on is not used. Each layer value is recorded as mapped work from its row's attribute
(`require("elephant-map").capture("gis-taxassessorsdaily", ["features", i, "attributes", "BLOCK"], target)`, which the
glued handler offers for a further capture). The rows are kept in `source_payload.assessor_layer`. Layer copyright text: "Copyright Cobb County.
All rights reserved." (use approved, 22 Dec 2026).

## What it writes

| Script | Role |
|---|---|
| `ownerMapping.js` | `mapOwners(page)`: owner lines, mailing address, parsed buyers per sale |
| `structureMapping.js` | `mapStructures(page)`: residential and commercial improvement cards, `structure` fields |
| `layoutMapping.js` | `mapLayouts(page)`: building, room, sketch-addition and accessory layouts; lot paving/fencing |
| `utilityMapping.js` | `mapUtilities(page)`: no utility facts on the page; warns if one appears |
| `data_extractor.js` | parses `input.html` once, runs the four mappings, writes `data/*.json` lexicon entities and relationships and `data/source_payload.ndjson` |

The four mappings return what the five-parse bundle wrote to `owners/*.json`; nothing is
written outside `data/` any more.

Entities: `property`, `parcel`, `address_1` (the situs as a `normalized_address`, `county_name` Cobb; see below),
`location` (every parcel; block and lot number from the assessor layer, below; township, range and section null), `lot`, `tax` (one per year on the page, 2016 onward),
`tax_jurisdiction`, `sales_history`, `deed`, `file` (Superior Court deed link), `person` /
`company` (buyers; the current owner through the sale that made them owner),
`mailing_address` (a `normalized_address`: the street line split by the shared rules when they parse it, city, state
and ZIP from the city line), `layout`, `structure`, `property_improvement` (assessor-listed permits).

Lexicon #238 (17 Dec 2026) replaced the County group's `address` class with `normalized_address` and moved township,
range, section and block into `location` (`property_has_location`, required). The script no longer writes
`data/address.json`, so the Seed's unnormalized address is not linked. The situs is split by the synced
`_shared/address-repair` rules into `address_1` (`property_has_address`). A situs the rules cannot repair follows the
18 Dec decision (option A) as far as the live schema allows: `property_to_normalized_address` needs a street name on
every address, a street number unless the property is a `LandParcel`, and a unit for units and condos. So a
`LandParcel` whose street is known without its number (`0 TEST RD`) gets `address_1` with `street_number` null, and any
other gets no `address_1` and no link. Nothing is invented. Each parcel logs one `[cobb] address repaired |
partial <reason> | not_written <reason>` line.

**The glued handler must file `relationship_property_location.json` as `property_has_location`.** The runtime in
county-pipeline-configuration (`scripts/county-handler-runtime.js`) files only the relationship keys it lists, and
`property_has_location` is not among them yet. Until it is, the group fails the live schema on that link.

`data/source_payload.ndjson` holds every parsed page fact, the raw class/LUC and other
codes, the lexicon-gap fields and the mapping warnings. It is outside lexicon validation
and `elephant-cli hash` does not carry it into the CAR or the tables; it is for internal
loading and audit.

## Codes

Unmapped source codes never abort a parcel: they stay raw in `source_payload` with a
warning, and the mapped field is left null (or the property usage falls back to the
digest class letter, then `Unknown`). The parcel aborts only when the capture is not this
parcel's report (challenge page, retired parcel with no summary, other PARID). See
`../docs/cobb-county-findings.md` for the mapping tables and the unmapped-code inventory.

## Recording what was mapped

Under `elephant-cli package --record-work` (Transform county option `recordMappedWork`), every page value a written
field was read from becomes a `work` record: `stage` mapped, `from` the value's source-unit path (the same XPath
`elephant-cli units` lists), `to` the field, linked from the entity. The scripts reach elephant-cli's `map` as
`require("elephant-map")`, which the glued handler offers bound to the page capture; anywhere else (elephant-cli
`transform`, node) there is none and nothing is recorded.

- The parse notes the element each value came from (`note` / `at` in `data_extractor.js`, `page.note` in the
  mappings); `writeJSON(name, obj, from)` calls `map` once per element for each field of `obj` that has a value.
- `map` selects with a CSS selector built from the nearest ancestor with a unique id and `name:nth-of-type(n)` steps,
  including the `<tbody>` HTML5 adds to a table written without one, so it finds the same element in the HTML5 parse
  `map` reads as in the htmlparser2 parse the scripts read.
- A computed value is mapped from every cell it was computed from (classification: LUC and class, plus the
  improvement cells or style when they decide it; a sum from each addend). Fixed values (`country_code` "US",
  `improvement_status` "Permitted") are not read from the page and are not mapped, and neither is the script's own
  `address.json` / `parcel.json` (the Seed's are written instead).
- A value the page shows twice is mapped from both places when they read the same: the current-year Appraised /
  Assessed table and the newest history row; a card's Att Garage Sq Ft and the Additions garage sections that add
  up to it; the owner name and the Grantee of the sale it completes. A cell that disagrees is not a source.
- Values are computed exactly as before: with or without `map`, the output is the same. `map`'s own read of each
  element is compared with the script's; a difference is only logged.

## Proof

```bash
NODE_PATH=<dir with cheerio> node --test cobb/scripts/cobb_transform.test.js     # synthetic, no county data (CI: cobb-scripts.yml)
NODE_PATH=<dir with cheerio> node cobb/transform/appraiser/coverage.js <captures-dir> <transformed-dir>  # field-inventory diff
```

`coverage.js` inventories the page with cheerio's default parser (parse5), independent of
the transform's htmlparser2 parse, and accepts full or trimmed captures.
