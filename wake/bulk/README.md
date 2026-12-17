# Wake County, NC (`wake-nc`): raw Wake County files through the per-parcel pipeline

One `elephant-cli package` run per property, from one input zip per property, built from the raw Wake County GIS
and Tax Administration files archived in Oracle prepare. The only thing read from the published Atlas County group is
its registered Seeds (`--source registered-seeds`), so that every published property kept its property CID (until
lexicon #225, which changes every property ID; see "Seed and property CIDs").

| File | What |
|---|---|
| `split.mjs` | Raw captures -> one input zip per property (streams every file once into hash buckets on disk; no dependencies) |
| `handler.js` | Per-property County handler for `elephant-cli package` (self-contained ES module, about 60 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `registered-seeds.mjs` | GENERATED copy of `_shared/registered-seeds/seeds.mjs` (`node _shared/registered-seeds/sync.mjs`) |
| `prepare/handler.js` | County prepare workflow for `elephant-cli prepare list\|fetch` (no Seed; see "Prepare, no Seed") |
| `test/` | `node --test wake/bulk/test/*.test.mjs`: synthetic fixtures only |

The rules are ported from the published conversion: `wake/transform/county/transform.mjs` (GIS rows), `assessor.mjs`
(extract accounts with no polygon), `add_sales.py`, `add_owners.py`, `add_rolls_tax.py` (Atlas `NC/wake`).

## Raw sources

All under `s3://elephant-oracle-prepare/prepare/nc/wake/`. `split.mjs` takes `--source gis-parcels=<dir>` and
`--source cama=<dir>`. Each one points at a local copy of the capture folders below, or at a folder that holds them.
It also takes `--source registered-seeds=<dir>` (required; see "Seed and property CIDs").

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
- Whole county (with the Dec 2026 registered Seeds): 458,389 ids. 264 of them are layer-only PINs with nothing but
  `OBJECTID, PIN, REID` (no hub row, no feature, no card of their own; none of them was published). They are listed in
  `split-summary.json` (`pins_without_records_not_written`) and get no zip, which leaves 458,125 property zips:
  458,123 published properties with their registered Seed (every property CID equal) and 2 new parcels. 36 published
  PINs have no raw records at all (removed from the layer): `registered-not-in-raw.ndjson`.
- A **retired PIN** still in the hub export whose REID the layer carries on a new PIN (6 such PINs, the re-mapped
  Nov 2026 parcels, for example hub `0687930213` / layer `0687930460`, REID `0253386`) gets no zip: every record of its
  REID goes to the new PIN, and its account Seed would duplicate the new PIN's. They are listed in `split-summary.json`
  (`pins_duplicating_account_seed_not_written`); if one was published, it is listed in `registered-not-in-raw.ndjson`
  with reason `retired PIN duplicating an account Seed`. This drops the 6 retired PINs that the 11 Dec #225 run still
  wrote (decision on Asana subtask 1221268070130160, 8 Dec), so the zip count above becomes 458,119.

## Seed and property CIDs

A property's ID is the CID of its Seed (`parcel.json` + `address.json`). **Every property of the published County
group gets its registered Seed** (verbatim but for `request_identifier` and `source_http_request`, see below), from `--source registered-seeds=<dir>`: a local copy of
`s3://elephant-oracle-prepare/prepare/nc/wake/registered-seeds/<county group cid>/` (`receipt.json` +
`registered-seeds.ndjson.gz`, built by `_shared/registered-seeds/build.py --geometry` from the group's tables; every
Seed checked against its property CID, every geometry object against its CID). A published property's boundary goes
into the zip as `captures/registered-seeds.json` (`{parcel_identifier, geometry}`); the handler writes it (verbatim
but for the request fields), in place of a captured raw feature (a raw feature is written only for a property without a published boundary). The split refuses to run without it; `--new-seeds` builds every Seed and is for tests only
(it needs `--limit` or `--parcels`). The receipt must be `wake-nc`'s, its line count the receipt's, every
`parcel_identifier` a 10-digit PIN (`request_identifier` a PIN or 7-digit REID), and at least 95% of the published
properties must have raw records (whole read, whatever the selection), with at most `--max-not-in-raw` (default 100;
36 today) without any; a published layer PIN with no records (it gets no zip) counts too. Both are
decided county-wide before any zip is written, also on a `--shard` run. `--expect-group-cid <cid>` pins the Atlas County
group it was built from (required unless `--limit` or `--parcels` selects at most 1,000); a lookup built without `--geometry` is refused.
Only a property the group does not have gets the Seed built from the raw rows (below). `captures.json` provenance
records the lookup (`registered-seeds`: Atlas group cid, tables, file sha256).

Published `(parcel_identifier, request_identifier)` -> zip key (`registeredKey`):

| Published Seed | Rows (Dec 2026 group) | Zip key |
|---|---|---|
| Layer page, `request_identifier` = PIN | 439,550 | the PIN |
| Extract download, `request_identifier` = REID | 18,609 | the key the REID's records go to: the first GIS PIN carrying it, or the REID itself (account with no polygon) |

The group has 458,159 properties on 439,702 PINs: 1,343 PINs carry several properties (19,800 rows; condominium units,
leaseholds and other accounts of one PIN). Each is its own extract account here, with its own `<REID>.zip`, so every
published property has its own zip. Two cases needed a rule so that no two published properties share a key:

- REID `0196541` was published as its own account (PIN `0677966330`), but today the layer puts it on PIN `0677967121`,
  which was itself published from the layer. A published REID whose records would go to a PIN published on its own
  keeps its own `<REID>.zip` (`registered_reid_own_key`; 1 REID).
- A REID on several PINs (6 REIDs, from the Nov 2026 layer) has its account Seed only on the PIN its records go to.
  The other PIN gets its own Seed; before, both zips got the same Seed and so the same property CID.

If two published properties still map to one key, the split stops rather than drop one. The handler reads the Seed's identifiers, request and kind
(layer page: the GIS row; extract: the cards) from the Seed actually written.

`split-summary.json`: `seed_registered`, `seed_new`, `registered_reid_own_key`, `seed_registered_differs_from_raw` (registered Seed differs from
the one the raw rows would give, almost always the page offset below), `seed_registered_kind_differs`,
`registered_not_in_raw` (published properties with no raw records today; listed in `registered-not-in-raw.ndjson`,
whole lookup whatever `--shard` / `--parcels` select).

**Lexicon #225** (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class, so
every property ID changes (intended). The split writes the Seed (registered or built) without them and the Seed's
request as `source_http_request.json`; published geometry objects lose them too (new geometry CIDs). Every County
entity is linked to the request it came from by `<class>_has_source_http_request` (one `source_http_request_<n>`
entity per distinct request, the Seed's `parcel` and `address` included). `request_identifier` above is the published
Seed's (the lookup's key), not a field the split writes.

**Built Seed** (a property the published group does not have):

- **GIS parcel whose REID is in `published-polygon-reids.txt`**: `parcel_identifier` = PIN.
  `source_http_request.json` = the GeoJSON page of MapServer layer 0 that held the row (`where=1=1, outFields=*,
  outSR=4326, orderByFields=OBJECTID, resultRecordCount=2000, resultOffset=<page start>, f=geojson`).
  `address.json` = `SITE_ADDRESS, CITY_DECODE, NC ZIPNUM`, plus `state_code`, `country_code`, `city_name`,
  `postal_code` and `municipality_name` as `transform.mjs` wrote them.
- **Any other property** (an extract account, or a parcel added to the layer after the published layer was
  captured): `parcel_identifier` = the PIN of the account's Parcel Identification.
  `source_http_request.json` = the `RealEstData11252026.zip` download. The address is composed from the card's situs
  parts, as `assessor.mjs` did.

The GeoJSON pages themselves were never archived: `resultOffset` is reconstructed from the row's position in the hub
export (`floor((OBJECTID - 1) / 2000) * 2000`), or its rank in the archived layer pages. The layer changed between the
published capture and these captures, so this gives the published page for only about 94% of parcels; the other ~6%
(25,463 parcels in the Dec 8 2026 run, which had no Seed lookup) got new property IDs. The registered Seeds replace
the earlier `--seed-anchor` option (published per-parcel zips, only when `parcel_identifier` matched): the lookup
covers every published property, is checked by CID, and is one archived file.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | Hub row (GIS parcel) or extract cards (account) | `transform.mjs classify` / `assessor.mjs`: land class + type-and-use + design style -> `property_type`, `property_usage_type`, `structure_form`, `number_of_units_type`. Also `build_status`, `property_structure_built_year` (1700-2100), `livable_floor_area` (≥ 10, summed over cards for accounts), `number_of_units`, life estate, historic, condo unit / leasehold estate |
| address_1 | Seed address | Split by the synced `_shared/address-repair` rules. Written only when the split agrees with the source's own house number, street name and unit (`STNUM/STNAME/STMISC` or the card's situs parts) |
| lot | `DEED_ACRES`, `SHAPEAREA` / card acres | As published |
| geometry | GeoJSON features (the 104 added parcels); else the published boundary (registered Seeds lookup, `captures/registered-seeds.json`) | Own features: one per polygon part, outer ring. Otherwise the published `geometry` objects of the property, verbatim but for the request fields, linked from `parcel` |
| tax | Hub values (no year), 2023 and 2019 roll (card 01, building + land > 0), 2026 bills (`tax_year = year_for = 2026`; one per bill) | As published. Bills carry taxable value, yearly tax and the tax-relief amount as `property_exemption_amount` |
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

### Recording what was mapped

With elephant-cli's `map` (`package --embed-captures --record-work`, Transform's per-county `recordMappedWork`),
every filled field is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value it was read from in
its capture, `to` the field), linked from its entity and to the capture's `source_document`. `buildGroup` computes every
value exactly as before; each entity names, per field, the `[object, key]` pairs of the parsed captures it read, and
`recordMapped` calls `ctx.map` for the fields that are filled. A field computed from several values (a classification,
a sum over the cards, assessed = building + land) is recorded from each of them. An extract card or a bill is one
fixed-width line, so one source value: its fields are recorded from the line (`$.cards[n]`, `$.bills[n]`). A published
boundary is recorded from its `polygon` in `registered-seeds` (one unit per vertex coordinate). Not recorded: the Seed's
values (`parcel_identifier`, `address_1`, which is split from the Seed's address), fixed values and nulls. Without
`ctx.map` (older elephant-cli, or the tests) nothing is recorded, and the output is the same with or without it.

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

## Prepare, no Seed (`prepare/handler.js`)

The County group of one parcel straight from the live Parcels layer, with no Seed and no split:
`prepare list` -> `prepare fetch` -> `transform --data-group County` -> `validate` -> `hash`.

| Step | What |
|---|---|
| `list({ from, to })` | Parcels whose `SALE_DATE` or `DEED_DATE` falls in the inclusive window (UTC days), 2,000 per page. Row: `{ request_identifier: PIN_NUM, parcel_identifier: PIN_NUM }`. Returns `portal_total` (the layer's count) and `listed_count` |
| `fetch({ input })` | `PIN_NUM='<pin>'`, `outFields=*`, `outSR=4326`, `f=json` (esri JSON: `f=geojson` answers `application/geo+json`, which prepare saves as `bin`). Saves the capture `parcel` |
| `handler.js` | With no `property` in `captures.json` and a `parcel` capture, builds the group from that feature as from a GIS row (same rules), and itself writes `parcel`, `address_1` (normalized_address), `location` (centroid of the largest outer ring) and the geometry. Every entity links the layer request |

A site address the shared rules can't split is written with the parts the layer states for sure (street of an
unnumbered `0 <street>` lot, city, ZIP). The lexicon still refuses a property that is not `LandParcel` with no house
number (an unnumbered `VacantLand` lot): 1 of 41 tested parcels.

```sh
(cd wake/bulk/prepare && zip -X /tmp/wake-prepare.zip handler.js)
(cd wake/bulk && zip -X /tmp/wake-county.zip handler.js)
elephant-cli prepare list --prepare-zip /tmp/wake-prepare.zip --from 2026-12-01 --to 2026-12-05 --output-jsonl rows.jsonl
head -1 rows.jsonl > row.json
elephant-cli prepare fetch --prepare-zip /tmp/wake-prepare.zip --input row.json --output-zip prepared.zip
elephant-cli transform --transform-zip /tmp/wake-county.zip --data-group County --embed-captures --input-zip prepared.zip --output-zip county.zip
elephant-cli validate county.zip
elephant-cli hash county.zip --output-car county.car
elephant-cli validate county.car
```

## Known gaps (need a person)

- **Geometry not archived.** The published group has a polygon for almost every parcel; it came from GeoJSON pages
  of `Property/Parcels/MapServer/0` that are not in Oracle prepare. Only the 104 added parcels have geometry of their
  own here; every other published parcel carries its published boundary over from the registered Seeds lookup (built
  with `build.py --geometry`), so a parcel new to the group has none. Archive the layer (GeoJSON pages with their
  requests) as a `gis-parcels` capture to build boundaries from raw files. The handler already reads
  `features: [{source_url, feature}]`; the split would need that capture added next to `rows.ndjson`.
- **104 carried boundaries get a new geometry CID.** These properties were published from the extract
  (`request_identifier` = REID), but their geometry was published with the PIN. `elephant-cli` (`stamp_entity`) always
  sets an entity's `request_identifier` from `parcel.json`, so the packaged geometry has the REID and a different CID
  (polygon and request unchanged). Keeping them byte-identical needs `stamp_entity` to keep a `request_identifier`
  the handler already set. The other 439,514 carried boundaries package to the published CIDs.
- **Seed page offset reconstructed.** Only matters for a parcel the published group does not have (a published one
  takes its registered Seed). Archive the layer pages to build those exactly.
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
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/nc/wake/registered-seeds/<county group cid>/ raw/registered-seeds/
node wake/bulk/split.mjs --source gis-parcels=raw/gis --source cama=raw/cama --source registered-seeds=raw/registered-seeds \
  --out zips/ [--parcels list.txt] [--shard i/n] [--limit N] --expect-group-cid <county group cid> [--max-not-in-raw N]
elephant-cli package --input-zip zips/<id>.zip --handler wake/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<id> --json
node --test wake/bulk/test/*.test.mjs
node wake/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
node _shared/registered-seeds/sync.mjs --check   # registered-seeds.mjs is a copy of _shared/registered-seeds/seeds.mjs
```

The sources are about 370 MB. Every run streams all of them once (about 25 s); peak RSS is about 760 MB for a quarter
of the county (`--shard i/4`). The whole county is about 458,000 zips (about 2 GB of data, more on disk with 4 KB
blocks), so write it in shards when disk is tight.
