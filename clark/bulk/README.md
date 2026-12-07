# Clark County, NV (`clark-nv`): raw-source per-parcel transform — WIP, BLOCKED

**Status:** only the splitter is here, and it is checked. There is **no `handler.js`** because the archived raw sources
cannot honestly produce a valid County group, and they cannot reproduce the published Seed (property CIDs). See
"Blocked" for what a person has to archive first. Nothing here reads a published Atlas group.

| File | What |
|---|---|
| `split.mjs` | Raw captures -> one input zip per APN (streaming, bounded memory, receipt-checked, no dependencies) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/split.test.mjs` | `node --test clark/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw sources (`s3://elephant-oracle-prepare/prepare/nv/clark/`)

| Source | Capture(s) | What | Join key |
|---|---|---|---|
| `gis-cc-parcels-shp` | `bulk/3a16745b.../` (421 `p*.json.gz`, captured 2026-11-28) | ArcGIS `CC_PARCELS_SHP/FeatureServer/1`, OBJECTID pages of 2,000. **Situs fields only**: `PARCEL, PARCELTYPE, STRNO, STRFRAC, STRDIR, STRNAME, STRTYPE, STRUNIT, STRCITY, ZIPCODE`, no geometry. Each file holds `{request, response:{sha256}, fetchedAt, bodyText}` | `PARCEL` (11 digits). 840,626 rows, 840,587 APNs (39 APNs repeat) |
| `gis-assessor-parcels` | `bulk/1830d819.../` (41 envelope tiles + `receipts.ndjson`); `bulk/753dc00e.../` is a discarded multipoint probe (skipped) | `Assessor/Layers/MapServer/1` with `OID, APN, PARCELTYPE` + rings (wkid 3421). **Only 41 of the 1,049 harvested tiles were kept**: 15,399 features | `APN` |
| `gis-political-boundaries` | `bulk/13c80779.../cities.json` | `PoliticalBoundaries/MapServer/1` Cities: 6 polygons (wkid 3421). Exact query URL not recorded | centroid of an assessor polygon in a city polygon |
| `recorder-acclaim` | 21 `bulk/` captures: year snapshots 1988-1990, 2000, 2016-2026 plus month re-snapshots, one `<doc-type>/<YYYY-MM>.jsonl` per document type and month (about 3.5 GB) | AcclaimWeb index rows `{instrument, recordDate, docType, request, row}`. Document types: deed of trust, mortgage, assignment, reconveyance, substitution, default / breach / election to sell, notice of trustee sale, trustee deed, deed in lieu of foreclosure, foreclosure-mediation certificate, request for notice. **No grant / bargain-sale deeds** | `row.ParcelNumber` `999-99-999-999` -> dashes removed |

`PARCELTYPE` is 0 on every CC row and every assessor feature seen. `ZIPCODE` is **not** a ZIP code: for example
`202600000` on rows with no situs, and `907330000` where the parcel's ZIP is 89118. It is never used.

## Splitter

```bash
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nv/clark/gis-cc-parcels-shp/bulk/ raw/cc/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nv/clark/gis-assessor-parcels/bulk/ raw/assessor/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nv/clark/gis-political-boundaries/bulk/ raw/cities/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nv/clark/recorder-acclaim/bulk/ raw/recorder/
node clark/bulk/split.mjs --source gis-cc-parcels-shp=raw/cc --source gis-assessor-parcels=raw/assessor \
  --source gis-political-boundaries=raw/cities --source recorder-acclaim=raw/recorder --out zips/ [--parcels list.txt] [--limit N] [--tmp <dir>]
node --test clark/bulk/test/*.test.mjs
```

Checks: every file is checked against its `receipt.json` sha256. Every CC page `bodyText` is checked against its
recorded response sha256, and every assessor tile body against its `receipts.ndjson` sha256. A CC page that hit the
transfer limit is an error. Recorder index rows that appear in two snapshots are written once, keyed by APN,
instrument, `TransactionItemId` and doc type.

Each zip holds `parcel.json`, `address.json`, `captures.json` (the capture list and each source's capture provenance)
and `captures/<source>.json` `{parcel_identifier, source, records}`:

- CC: every row for the APN, as archived, plus its page request and response sha256.
- Assessor: every feature with the tile request, written once per OID (`also_on_tiles` lists repeats).
- Cities: city attributes whose polygon holds an assessor polygon's centroid (no geometry: no city record).
- Recorder: every index row for the APN with its capture, file and line, sorted by record date and instrument.

The Seed here is **provisional**. `parcel_identifier` is the APN, and `source_http_request` is the CC page request.
`unnormalized_address` is the CC situs line, plus the city for the five incorporated codes (`LV`, `NLV`, `HEND`,
`MES`, `BC`), plus `NV`.

Sample run (the 2024 and 2016-07 recorder captures only): 82 APNs in 6.5 s, 0 sha mismatches. 18 had assessor
geometry, 15 had a city and 15 had recorder rows (one APN has 7,728 index rows in these two captures alone, a 349 KB zip).
Of the 87 requested APNs, five are on published Atlas but not on CC_PARCELS_SHP, for example `17701110001`.

## Blocked: what a person must do

1. **Seed / property CIDs cannot be reproduced.** Every published Seed (60 sampled from
   `prepare/nv/clark/parcels/2026-12-06/`) cites two sources:
   - `parcel.json`: `GISMO/AssessorMapv2/FeatureServer/1/query` `f=geojson&outSR=4326&orderByFields=OID ASC&resultOffset=<page>`.
   - `address.json`: `Accela/AccelaPoints/MapServer/0/query` `resultOffset=<page>`. The unnormalized address there is
     the AccelaPoints line (for example `0, CLARK COUNTY, NV`, or town names such as `SUNRISE MANOR` and
     `ENTERPRISE`).

   Neither layer is archived in Oracle prepare. `gis-accela-xapo-points` is a different service
   (`ACCELA_XAPO_POINTS`, OBJECTID pages). The page offsets do not follow APN order. With `elephant-cli package`, the
   published Seed reproduces the published `property_cid`, but changing only the parcel Seed's
   `source_http_request` changes it. CC_PARCELS_SHP situs also differs from the published Seed for some parcels,
   for example house number 2122 vs 2116.
   **Fix:** archive the AssessorMapv2 layer 1 pages and the AccelaPoints layer 0 pages, with the exact
   `resultOffset` requests the Seed used, as prepare sources. Then build the Seed from them.
2. **No base roll.** The published County group takes these from AssessorMapv2 attributes: `property_type`,
   `build_status` (required, enum), the legal description, the tax land / building / exemption amounts, lot area and
   acres, and sales history with buyer person or company. None of these fields is in the four raw sources. A handler
   could only emit a valid `property` by inventing `build_status` and `property_type`, which is not allowed.
   **Fix:** archive AssessorMapv2 layer 1 with `outFields=*` (or the Assessor's secured roll and sales files). Then
   write `handler.js` from those records, with the CC situs, the assessor geometry (wkid 3421 -> WGS84), the cities
   and the recorder index as overlays.
3. **Assessor geometry is incomplete:** 41 of 1,049 tiles were kept (notes in the capture's receipt). Re-harvest
   the tiles, or take geometry from AssessorMapv2 with `outSR=4326`.
4. **The recorder index is mortgage and foreclosure only, and the harvest is paused (incomplete).** Trustee deeds and
   deeds in lieu are transfers (`Consideration` is the price, for example `100` on many trustee deeds, so it needs
   rules). Ordinary grant / bargain-sale deeds are not harvested. 118 of 207,684 sampled rows have no readable APN.
