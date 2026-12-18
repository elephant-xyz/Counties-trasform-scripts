# Bulk-file counties through the per-parcel pipeline

Most counties on Atlas were not published from page captures but from bulk files: appraiser rolls, sales files,
and the Florida Statewide Parcels layer (the Department of Revenue NAL roll joined to the appraisers' polygons).
This folder puts those counties through the same pipeline as the page counties: one `elephant-cli package` run per
parcel, from one input zip per parcel.

Two pieces, both generic:

| Piece | What | County-specific part |
|---|---|---|
| `split.mjs` | Bulk sources -> one package input zip per parcel | `counties/<county>.json`: which sources, which archived capture, the county filter |
| `handler.js` | One handler for every bulk county: runs the steps the zip's recipe names | `counties/<county>.json` `handler`: the county name, the owner-name order, the steps |

What a source looks like is described once per source type, in `sources/<type>.json`, and used by every county
that has that source:

| Source type | What | Used by |
|---|---|---|
| `fl-statewide-parcels` | Florida Statewide Parcels layer, archived as ArcGIS query pages | Duval, Baker; the 35 Florida counties published from the layer |
| `dcpao-sales-fixed` | Duval Property Appraiser sales file (fixed width) | Duval |
| `dcpao-roll-pipe` | Duval Property Appraiser certified roll (pipe delimited) | Duval |
| `atlas-county-group` | A County group as published on Atlas (`published_base.py`) | Any county whose base conversion is not ported yet |

A source type says: the container (a member of a zip, an ArcGIS page archive, a file), the record format (text
lines, ArcGIS features, JSON lines), where the parcel ID is, which records are parcel records, what to read from the
file name (file date, tax year), and the field layout a handler step reads (`fields`).

## Handler steps

| Step | Kind | Source type | Rules |
|---|---|---|---|
| `fl-statewide-parcels` | base | `fl-statewide-parcels` | county-repair-job `transforms/fl-statewide/transform.mjs` (transformRows), ported |
| `atlas-county-group` | base | `atlas-county-group` | the published group, unchanged |
| `appraiser-sales` | overlay | a sales file (`fields.sale`) | `duval/transform/rebuild_county.py`'s sales rules |
| `certified-roll` | overlay | certified rolls (`fields.roll`) | `duval/transform/rebuild_county.py`'s tax rules |

A base step builds the County group from the anchor source; the split runs the same step to write the Seed, so the
property ID is the one the base conversion gives. Overlays change the group with the other sources, in order.

- `appraiser-sales`: each sales row becomes a `sales_history` (exact date, price above 0) and, with a book and page, a
  `deed` (deed type from the instrument code). Not written: codes in `not_a_transfer`, exact duplicate rows. A date
  that does not parse, is before 1900 or after the file date is written as null. A base sale with a date is dropped,
  with its deeds, when every deed book/page it carries is among the file's rows and it has no buyer.
- `certified-roll`: one `tax` row per roll year. A base row of the same year is replaced (adding the land amount)
  only when the roll reproduces every value it carries; otherwise the base row stays and the roll row is not added.

Not ported from the statewide transform: the sample-detail merge (`mergeDetail`, counties with an earlier sample
publication), the NAL-file withheld-owner rule (St. Johns, Miami-Dade) and the two-pass geometry requests (Broward,
Sarasota). A recipe that asks for the first two is refused.

## Input zip

| Entry | Holds |
|---|---|
| `parcel.json`, `address.json` | The Seed, written by the anchor's base step, without `request_identifier` and `source_http_request` (lexicon #225) |
| `source_http_request.json` | The Seed's request (its parcel's); the CLI passes it as `ctx.input.source_http_request` |
| `captures.json` | `recipe` and one capture per source; or (Clark source-pages zips) the source pages as captures and `inline: {recipe, <source>: ...}`, read by the handler but not published as captures by `--embed-captures` |
| `captures/recipe.json` | The county's handler steps and each source's `fields` |
| `captures/<source>.json` | `{parcel_identifier, source, records}`: the parcel's records as they are in the file |

`source` is the archived capture's provenance (request, capture time, Oracle prepare key, sha256, member) and what
the file name says (file date, tax year). Each new record's request comes from it; a statewide row carries the
request of the page it came from.

Since lexicon #225 no entity is written with `request_identifier` or `source_http_request`: the steps still build
them (and a published group's entities carry them), and the handler writes each distinct request once as
`source_http_request_<n>`, linked by `<class>_has_source_http_request`. The parcel ID comes from `ctx.input.parcel`
(the CLI no longer passes `request_identifier`). The Seed's `parcel` links to the input's `source_http_request.json`.
Every property CID is new.

## Lexicon #238 (County schema)

- The Seed's `address` is no class of the County group: it is never linked (any relationship to it is dropped and
  counted as `seed_address_unlinked_<type>`). `address_1` is a `normalized_address`, linked by `property_has_address`
  and cites the request the Seed address cites (Clark's published Seed addresses cite the address-point layer).
- `location` (every parcel, `property_has_location`): township, range, section, block, lot and coordinates the
  Seed's address carries, null where it has none; it cites the same request.
- The live `property_to_normalized_address` rule needs a street name on every address, a street number unless the
  property is a `LandParcel`, and a unit for condo estates. A `LandParcel` whose situs has a street but no house
  number gets `address_1` with `street_number` null (option A, 18 Dec). Any other address the rules cannot repair
  leaves no `property_has_address`, so that group does not validate; the reason is counted (`address_repair_reason_*`).

## Run

```bash
# sources: local copies of Oracle prepare archive folders (receipt.json and its files), read only
node bulk/split.mjs --county bulk/counties/duval-fl.json \
  --source fl-statewide-parcels=<dir> --source appraiser-sales=<dir> \
  --source appraiser-roll-2026=<dir> --source appraiser-roll-2025=<dir> --out zips/ [--parcels list.txt]
elephant-cli package --input-zip zips/<parcel>.zip --handler bulk/handler.js --data-group County --output-dir out --offline --json
# compare with Atlas (published_base.py writes the published groups to compare with)
python3 bulk/check_against_atlas.py --zips zips/ --handler bulk/handler.js --cli elephant-cli --schema-cache <dir> --target published.ndjson --out check/
```

The split checks every archived file against its receipt's sha256, streams each source once into hash buckets on
disk, then writes the zips bucket by bucket: no source needs to be sorted, and memory holds one bucket.

`npm test` (in this folder): the handler steps and the split on small fixtures.
