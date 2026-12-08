# Wake County, NC (`wake-nc`): raw Wake County files through the per-parcel pipeline

One `elephant-cli package` run per property, from one input zip per property, built from the raw Wake County GIS
and Tax Administration files archived in Oracle prepare. Nothing here reads a published Atlas County group.

| File | What |
|---|---|
| `split.mjs` | Raw captures -> one input zip per property (streams every file once into hash buckets on disk; no dependencies) |
| `handler.js` | Per-property County handler for `elephant-cli package` (self-contained ES module, about 60 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/handler.test.mjs` | `node --test wake/bulk/test/*.test.mjs`: synthetic fixtures only |

The rules are ported from the published conversion: `wake/transform/county/transform.mjs` (GIS rows), `assessor.mjs`
(extract accounts with no polygon), `add_sales.py`, `add_owners.py`, `add_rolls_tax.py` (Atlas `NC/wake`).

## Raw sources

All under `s3://elephant-oracle-prepare/prepare/nc/wake/`. `split.mjs` takes `--source gis-parcels=<dir>` and
`--source cama=<dir>`. Each one points at a local copy of the capture folders below, or at a folder that holds them.

| Source | Capture | File | What | Rows |
|---|---|---|---|---|
| `gis-parcels` | `bulk/ed28bc85…` | `parcels.csv` | Wake open-data hub `Property.csv` (Last-Modified 2026-11-20): every attribute of the Parcels layer (PIN, REID, owner, mailing lines, deed, sale, values, situs parts, land class, type-and-use, style, acres, `SHAPEAREA`). No geometry, no request URL archived | 439,613 |
| `gis-parcels` | `bulk/0d7b5a55…` | `pages/NNNN.json.gz`, `requests.ndjson`, `published-polygon-reids.txt` | MapServer layer 0 pages (`OBJECTID, PIN_NUM, REID`, 2,000 per page, OBJECTID order, captured 2026-11-26), each checked against the sha256 its `requests.ndjson` line recorded. The REIDs of the polygons the County group was published from | 439,866 features |
| `gis-parcels` | `bulk/6a2ed8b0…` | `rows.ndjson` | GeoJSON features (with geometry and the exact `PIN_NUM IN (...)` request) of the 104 parcels added to the layer in Nov 2026 | 104 |
| `cama` | `bulk/7c651bd8…` | `RealEstData11252026.zip` | Daily real estate extract (`services.wake.gov/realdata_extracts/`), fixed width, one 711-character line per building card | 474,286 cards, 457,988 accounts (+41 TEST/VARIOUS accounts, skipped) |
| `cama` | `bulk/7c651bd8…` | `Qualified_Sales_Past_24Months.xlsx` | Qualified sales of the last 24 months (read straight from the workbook, streamed) | |
| `cama` | `bulk/8c489828…` | `Real_Estate_Full853_11242026.zip` | Tax bill file (`services.wake.gov/collection_extracts/`), fixed width, one 853-character line per bill | 439,830 bills |
| `cama` | `bulk/8c489828…` | `roll_Dec2023.csv.gz`, `roll_Nov2019.csv.gz` | The Dec 2023 / Nov 2019 roll workbooks (`Real_Est_Data_Final_*.xlsx`, archived in 3 pieces each in the same prefix) as CSV: card, values, sales and deed columns | |

Every file read is checked against its capture's `receipt.json` sha256. The download request of each Tax
Administration file comes from its `<file>.receipt.json`.

Not used, and why:
- **`recorder-tyler`**: there are no objects under `prepare/nc/wake/recorder-tyler/` (nothing archived).
- **`appraisal`**: about 179,000 per-account HTML page scrapes and notes from earlier probes. They cover only part of
  the county and repeat what the extract holds. Not a bulk source.
- **`gis-address-points`**: 42 batches of the EnerGov address-point layer from a Raleigh permit recheck. They cover one
  town and add no County-group field.
- The other `gis-parcels` captures are by-PIN permit-recheck queries (attributes only; one Raleigh batch set of 4,155
  polygons with no per-file request).

### Layouts

- **Extract card** (`handler.js` `CARD`, 1-based start/width): owner 1-2 (1/36), mailing lines 1-3 (71/106/141), REID
  176, card 183, situs 189-234, land sale price/date 239/251, acres 266, sale price/date 274/285, building/land value
  295/306, Parcel Identification 317 (`1714.09 05 9993 000` -> PIN `1714059993`, extension `000`), billing class 345,
  legal 346, land class 386, deed book/page/date 387/393/399, year built 456, units 466, heated area 472, style 511,
  city code 612, type-and-use 654, ZIP 707.
- **Bill** (`BILL`, 0-based offset/width): account 8, tax year 18, year for 22, billing type 26, REID 122, building
  value 598, land value 609, tax relief 628, total real value 662, net billable value 684, total billed 793. These
  were worked out against the capture's own `taxbill.csv.gz` conversion over the first 3,000 bills.

### Join keys

- A **GIS parcel** is a PIN of the hub export, the layer pages or the 104 added features. Its zip is `<PIN>.zip`.
- The **REID** links a PIN to the extract cards, the bills, the roll rows and the qualified sales. If a REID is on
  several PINs (6 such REIDs, all among the parcels added in Nov 2026), its records go to the first PIN in OBJECTID
  order only. They are never copied to a second property.
- An **extract account** that no GIS PIN carries (condominium units, leaseholds, air rights, parcels not in the layer)
  becomes its own property. Its zip is `<REID>.zip`.
- Whole county: 458,388 ids. 270 of them are layer-only PINs with nothing but `OBJECTID, PIN, REID` (no hub row, no
  feature, no card of their own; none of them was published). They are listed in `split-summary.json`
  (`pins_without_records_not_written`) and get no zip, which leaves 458,118 property zips.
- A **retired PIN** still in the Nov 20 hub export whose REID the Nov 26 layer carries on a new PIN (6 such PINs, the
  re-mapped Nov 2026 parcels, for example hub `0687930213` / layer `0687930460`, REID `0253386`) gets no zip: every
  record of its REID goes to the new PIN, and its account Seed would be byte-identical to the new PIN's. They are
  listed in `split-summary.json` (`pins_duplicating_account_seed_not_written`). Before this rule they were written
  with no card and the handler refused them (`neither a GIS row nor an extract card`).

## Seed and property CIDs

The split writes the Seed as the published conversion did:

- **GIS parcel whose REID is in `published-polygon-reids.txt`**: `parcel_identifier` = `request_identifier` = PIN.
  `source_http_request` = the GeoJSON page of MapServer layer 0 that held the row (`where=1=1, outFields=*,
  outSR=4326, orderByFields=OBJECTID, resultRecordCount=2000, resultOffset=<page start>, f=geojson`).
  `address.json` = `SITE_ADDRESS, CITY_DECODE, NC ZIPNUM`, plus `state_code`, `country_code`, `city_name`,
  `postal_code` and `municipality_name` as `transform.mjs` wrote them.
- **Any other property** (an extract account, or a parcel added to the layer after the published layer was
  captured): `request_identifier` = REID. `parcel_identifier` = the PIN of the account's Parcel Identification.
  `source_http_request` = the `RealEstData11252026.zip` download. The address is composed from the card's situs
  parts, as `assessor.mjs` did.

**The GeoJSON pages themselves were never archived.** `resultOffset` is reconstructed from the row's position in the
hub export, which keeps the layer's OBJECTID order: `floor((OBJECTID - 1) / 2000) * 2000`. For a PIN that is not in
the hub, it is reconstructed from its rank in the archived layer pages. The layer changed between the published
capture (about Nov 10) and these captures (Nov 20 and Nov 26), so this matches the published page for about 94% of
parcels. A different offset changes the property CID.

- **Checked:** 459 properties: 59 picked across land class × type-and-use, the added parcels and extract accounts,
  plus 400 random published PINs. Published Seeds came from `prepare/nc/wake/parcels/2026-12-06/<id>.zip`.
  433/459 property CIDs are equal (94.3%). All 26 differences are the page offset only: parcel identifier, request
  identifier and every address field are equal for all 459.
- **`--seed-anchor <dir>`** (optional) points the split at those published per-parcel Seed zips. It reads only their
  `parcel.json` / `address.json`, and only when the published Seed names the same `parcel_identifier`. The County
  group is still built from the raw files. With it, 459/459 CIDs are equal. `seed_anchor_differs_from_raw` in
  `split-summary.json` counts the Seeds it replaced (26 of 459 in the sample). Whether a production run may use
  the anchor is a person's decision; see "Known gaps".
- Published id naming. 105 published 7-digit ids are a second listing of a Nov 2026 parcel that also has a PIN zip,
  with the same Seed and property CID (for example `0059724` / `1797224181`); this split writes it once, as
  `<PIN>.zip`. 8 accounts were published as `00000000NN.zip` and are `<REID>.zip` here (same CID, checked on
  `0015921`). 76 published PINs are in none of these captures: they were removed from the layer after Nov 10.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | Hub row (GIS parcel) or extract cards (account) | `transform.mjs classify` / `assessor.mjs`: land class + type-and-use + design style -> `property_type`, `property_usage_type`, `structure_form`, `number_of_units_type`. Also `build_status`, `property_structure_built_year` (1700-2100), `livable_floor_area` (≥ 10, summed over cards for accounts), `number_of_units`, life estate, historic, condo unit / leasehold estate |
| address_1 | Seed address | Split by the synced `_shared/address-repair` rules. Written only when the split agrees with the source's own house number, street name and unit (`STNUM/STNAME/STMISC` or the card's situs parts) |
| lot | `DEED_ACRES`, `SHAPEAREA` / card acres | As published |
| geometry | GeoJSON features (the 104 added parcels) | One per polygon part, outer ring. Nothing for the rest (not archived) |
| tax | Hub values (no year), 2023 and 2019 roll (card 01, building + land > 0), 2026 bills (`tax_year = year_for = 2026`; one per bill, `REID:account:billing type`) | As published. Bills carry taxable value, yearly tax and the tax-relief amount as `property_exemption_amount` |
| sales_history + deed | Hub sale/deed (or card sale/deed), qualified sales, card 1 land sale, 2023/2019 roll package and land sales | Published order and de-duplication: same date skipped; roll sales within 31 days of an earlier transfer skipped; deed only when book/page are present and the deed date is the sale date. An owner with no dated transfer gets one undated transfer (GIS rows only, as published) |
| person / company (+ mailing) | `OWNER`, `ADDR1-3` (account: Owner 1, mailing 1-3; added parcels: today's GIS row) | `transform.mjs owner()`: company by keywords or no comma, else the first `LAST, FIRST [MIDDLE]`. Linked to the base transfer that carries the deed, else the newest one. Mailing address unnormalized |
| structure | Design style | Ranch / Contemporary / Colonial / attached (townhouse), as published |

**Compared with the published groups of the 459 sample properties** (values, ignoring `source_http_request` and key
order):

| Class | Published | Equal |
|---|---|---|
| tax | 1,660 | 1,659 |
| sales_history | 779 | 776 |
| deed | 537 | 535 |
| property | 459 | 458 |
| lot | 447 | 447 |
| person / company / mailing | 340 / 117 / 457 | 339 / 117 / 456 |
| structure | 81 | 81 |
| geometry | 449 | 3 (not archived; see gaps) |

The differences that remain are source updates after the published capture. `0720080487` changed heated area and
values. On `1739020796`, the Nov 6 sale became the hub's current sale: the same two transfers, sourced the other way
round. The published groups linked the one-line Seed address from `property_has_address`; here it is a structured
`address_1` when the split is safe (421 of 459 in the sample). Otherwise it is left unlinked, and the Seed keeps the
address.

### Whole county (dry run of `buildGroup` over every zip, 4 shards)

458,118 properties built, **0 errors**, at most 40 entities + relationships per property (Transform's limit is 512).
Relationships: tax 1,675,345, sales 806,984, deed 546,808, person 352,565, company 102,186, lot 439,767, structure 74,660.

| Address outcome | Properties |
|---|---|
| Structured `address_1` linked | 429,598 |
| No house number (`0 ...`, road-only situs) | 17,514 |
| Condo / unit property without a unit in the situs | 6,265 |
| Split disagrees with the source's parts (for example `WEST SAVANNAH RIDGE RD`, a street named WEST… read as a direction; `CRSG` / `STA` suffixes; `STMISC` codes) | 3,855 |
| Unparseable / schema pattern / no situs | 726 / 41 / 119 |

## Known gaps (need a person)

- **Geometry not archived.** The published group has a polygon for almost every parcel; it came from GeoJSON pages
  of `Property/Parcels/MapServer/0` that are not in Oracle prepare. Only the 104 added parcels have geometry here.
  Archive the layer (GeoJSON pages with their requests) as a `gis-parcels` capture. The handler already reads
  `features: [{source_url, feature}]`; the split would need that capture added next to `rows.ndjson`.
- **Seed page offset reconstructed (94.3% CID match).** Without those pages, the published Seed request of about 6%
  of GIS parcels cannot be rebuilt from raw files. Either archive the original pages, or decide to run with
  `--seed-anchor` (identity only), or accept new property ids for those parcels.
- **`recorder-tyler`** has no archived files, so there is no deed type or instrument number. Deeds carry book/page only.
- The 2019/2023 rolls are read from their CSV conversion (in the same capture, made at capture time). The workbooks
  are archived only in pieces.
- Unmapped type-and-use code `98` (1 account) is counted, not guessed.

## Run

```bash
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nc/wake/gis-parcels/bulk/ed28bc8592dc6807ca8dd2bea655666164e2985270392dcaa0ae640f62ecfcd3/ raw/gis/ed28/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nc/wake/gis-parcels/bulk/0d7b5a55a6db3b19692fa9a422b19a2111f93de01ed02fca57b08fe8e6248b4a/ raw/gis/0d7b/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nc/wake/gis-parcels/bulk/6a2ed8b05455a68dc8a83f312ebec727ffa1c0e9a1dcced91353831281f925d3/ raw/gis/6a2e/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nc/wake/cama/bulk/7c651bd8a926f17c14f4dfb71e0c15a35e24e628e3fdf09b40c494c0a7597788/ raw/cama/7c65/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nc/wake/cama/bulk/8c489828e5942de52b345064441e691445b3da69bcebe563444cf91c17d02526/ raw/cama/8c48/ --exclude '*.xlsx'
node wake/bulk/split.mjs --source gis-parcels=raw/gis --source cama=raw/cama --out zips/ [--parcels list.txt] [--shard i/n] [--limit N] [--seed-anchor <dir>]
elephant-cli package --input-zip zips/<id>.zip --handler wake/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<id> --json
node --test wake/bulk/test/*.test.mjs
node wake/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

The sources are about 370 MB. Every run streams all of them once (about 25 s); peak RSS is about 760 MB for a quarter
of the county (`--shard i/4`). The whole county is about 458,000 zips (about 2 GB of data, more on disk with 4 KB
blocks), so write it in shards when disk is tight.
