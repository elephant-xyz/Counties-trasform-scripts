# Clark County, NV (`clark-nv`): raw Assessor sources through the per-parcel pipeline

One `elephant-cli package` run per parcel, from one input zip per parcel, built from the Clark County Assessor's public
sources archived in Oracle prepare. Lexicon #225: no entity carries `request_identifier` or `source_http_request`;
each distinct request is one `source_http_request_<n>` entity, linked by `<class>_has_source_http_request`, and every
source row or page is its own capture (`package --embed-captures` makes each a `source_document`).

Until now Clark ran the generic `bulk/handler.js` on `prepare/nv/clark/parcels/2026-12-06/`, whose only captures are
`recipe.json` and the published group itself (`atlas-county-group.json`). This folder replaces that with the county's
own data.

| File | What |
|---|---|
| `split.mjs` | Raw sources -> one input zip per parcel (bucketed by APN on disk, one bucket in memory at a time; no dependencies) |
| `handler.js` | Per-parcel County handler for `elephant-cli package` (self-contained ES module) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `duval/bulk/zip.mjs`) |
| `test/` | `node --test clark/bulk/test/*.test.mjs`: synthetic fixtures only |

The rules are the ones Atlas NV/clark was published with (county-repair-job `transforms/clark-nv/transform.mjs`, the
Nov 2026 publish, and the generic handler's site-address step), plus the last sale from the parcel page.

## Raw sources

All public (anonymous ArcGIS REST and the Assessor's public parcel page), all under
`s3://elephant-oracle-prepare/prepare/nv/clark/<source>/bulk/<captureId>/`. Collected with Oracle's `permit-bulk
collect` collectors (`arcgis-layer`: one page of 2,000 rows per request ordered by object id, `receipts.ndjson` with
URL, time, status, bytes, sha256 and rows per page; `document-list`: one page per request, `manifest.json`), then
archived with `npm run archive -- upload`.

| Source | Layer / page | Rows (11 Dec 2026) | What is read |
|---|---|---|---|
| `assessor-parcels` | `maps.clarkcountynv.gov/arcgis/rest/services/GISMO/AssessorMapv2/FeatureServer/1` (Esri JSON, outSR 4326) | 953,481 polygons, 953,480 APNs, 477 pages | APN, Label_Class, ASSR_ACRES, polygon rings |
| `assessor-roll` | `…/Accela/AccelaPoints/MapServer/0` | 914,175 rows, 886,784 APNs, 458 pages | legalDesc, improvedValue, landValue, exemptValue, address/city/zip (owners and mailing are in the rows but not written) |
| `assessor-parcel-page` | `maps.clarkcountynv.gov/assessor/AssessorParcelDetail/ParcelDetail.aspx?hdnParcel=<APN>&hdnInstance=pcl7` | one page per parcel | last sale: `lblSalePrice`, `lblSaleDate` (month/year), `lblRecDate` |
| `seed-anchor` | `prepare/nv/clark/parcels/2026-12-06/<APN>.zip` (the published per-parcel zips) | 952,346 | `parcel.json`, `address.json` only |

Every page is checked against the sha256 its collector recorded, and against the archive `receipt.json`.

Not used: `GISMO/Sales_view` (61k recent sales, no price or exact date); the Assessor's paid data files (AOSales,
AOHistory, secured roll; $300/month); the Treasurer site (reCAPTCHA).

### Parcels

A parcel is a polygon of the parcel layer, as published. `PARCELTYPE` 0 = 841,226 land parcels, 1 = 111,038 condo /
townhouse unit sub-parcels, 2 = 1,217 commercial air parcels. 72,997 polygons have no roll row (roads, common areas,
most unit sub-parcels); they get property, lot and geometry only. 6,301 roll APNs have no polygon and get no zip.

Against the published group (952,346 parcels): 952,272 are polygons today; **74 are retired** (the Assessor page says
"No record found"; 28 of them are in neither layer). The split lists them in `published-not-in-parcel-layer.txt` and
writes no zip for them. 1,208 polygons are new since the publish and get a Seed built from the raw rows (new property IDs).

## Seed and property IDs

With `seed-anchor` the split copies the published `parcel.json` and `address.json` (without `request_identifier` and
`source_http_request`) and writes the published parcel request as `source_http_request.json`, exactly as
`bexar/registered-seeds/reseed.mjs --new-seeds` does for today's republish, so the property IDs are those of today's
republish (sample of 990: 990/990 identical property CIDs). Without it (new parcels) the Seed is the APN, the
address the publish would have written from the primary roll row, and the polygon page request.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | polygon `Label_Class`, roll | type / usage from `Label_Class` (condo unit -> Condominium/Residential, air space -> Unit/Commercial, …); `build_status` Improved when `improvedValue` > 0, VacantLand when 0 (platted parcels then VacantLand); legal description |
| address_1 | the Seed's address text | split by `_shared/address-repair` (as the generic handler); none when unparsed or a condo without unit |
| lot | `ASSR_ACRES` | acres (4 decimals), sq ft = acres x 43,560 (null under 1 sq ft) |
| geometry | polygon rings | every clockwise (outer) Esri ring, reversed: identical to the published GeoJSON outer rings |
| tax_1 | primary roll row | land, building, exemption (> 0); tax year and basis are not stated by the layer |
| sales_history_1 | parcel page | the last sale: price; date = the recording date of the current owner's document when it falls in the sale month, else null |

The roll row used is the one with `primaryParcelFlag` = Y and `isPrimary` = Y (several rows = several owner rows).
Owners and mailing addresses are held back by an earlier decision (personal owner data); building details on the page
(year built, floor areas, bedrooms, baths) are not mapped yet.

## Run

```bash
P=s3://elephant-oracle-prepare/prepare/nv/clark
aws s3 cp --recursive $P/assessor-parcels/bulk/ raw/parcels/
aws s3 cp --recursive $P/assessor-roll/bulk/ raw/roll/
aws s3 cp --recursive $P/assessor-parcel-page/bulk/ raw/pages/        # optional
aws s3 sync $P/parcels/2026-12-06/ raw/seed-anchor/                     # keeps today's property IDs
node clark/bulk/split.mjs --source assessor-parcels=raw/parcels --source assessor-roll=raw/roll \
  --source assessor-parcel-page=raw/pages --source seed-anchor=raw/seed-anchor --out zips/ [--parcels list.txt] [--shard i/n] [--limit N]
elephant-cli package --input-zip zips/<APN>.zip --handler clark/bulk/handler.js --data-group County \
  --embed-captures --timeout-ms 120000 --output-dir out/<APN> --json
node --test clark/bulk/test/*.test.mjs
node clark/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

Node 20+. The two layers are about 1.8 GB of JSON; the split's bucket files take about as much again (`--tmp`).

## Validation (11 Dec 2026, elephant-cli build-b0647e9, `package --offline --embed-captures`)

Sample of 1,000 published APNs (960 random, 30 without a roll row, 10 retired): 990 zips (the 10 retired get none),
990/990 package. Against today's path (`reseed.mjs --new-seeds` + `bulk/handler.js` on the same published zips):
property CID 990/990 identical; property, lot, tax and address_1 values 990/990 identical; geometry 983/990 (7 polygons
redrawn by the county since the Nov 2026 capture).
