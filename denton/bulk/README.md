# Denton County, TX — raw-source per-parcel transform

Builds Denton's `County` data group one parcel at a time with `elephant-cli package` (Prism Transform's
elephant engine), straight from DCAD's archived raw files. Nothing is read from Atlas.

| File | What |
|---|---|
| `split.mjs` | Raw captures → one package input zip per parcel (Node 22, built-ins only, bounded memory) |
| `gdb.mjs` | A minimal Esri File Geodatabase table reader (attributes, polygons, curve segments), used by the split |
| `registered-seeds.py` | Atlas's County group tables → the registered Seeds of the properties published without an address (`registered-seeds` source) |
| `registered-seeds.mjs` | Reads and checks that lookup (receipt sha256, every Seed against its property CID), for the split |
| `handler.js` | The per-parcel handler (`export const config`, `export async function handler(ctx)`); self-contained, < 1 MiB |
| `test/handler.test.mjs` | `node --test denton/bulk/test/*.test.mjs`, synthetic fixtures only |

## Sources (`s3://elephant-oracle-prepare/prepare/tx/denton/`)

| `--source` name | Capture (`<source>/bulk/<captureId>/`) | File | What it gives |
|---|---|---|---|
| `cama` (anchor) | `cama/bulk/bfe50ab0…1500/` | `2026_CERTIFIED_DATA_-_JSON.zip` (2.3 GB; one 21 GB JSON array) | One record per account: property, situs (Seed), lot, improvements, 2026 values, taxing units, exemptions, deeds, sales, owners |
| `cama-nightly` | `cama/bulk/8f4fc5a1…b7a5/` | `nightly_appraisals.zip` (one `.xlsx`, inline strings) | Which certified accounts are still current and public; accounts created after certification |
| `cama-roll-<yyyy>` | `cama/bulk/<captureId>/` per year, e.g. 2025 `8c8db56a…c68c`, 2015 `ee0152f1…2437` (`2015_111.zip` … `2025_35.zip`) | `<date>_<yyyy>_APPRAISAL_INFO.TXT`, `…_APPRAISAL_ENTITY_INFO.TXT` (TP Legacy 8.0.x fixed width) | One tax row per year 2015–2025, its taxing units and exemption amounts |
| `gis-parcels` | `gis-parcels/bulk/dec8e8b7…99/` | `nightly_geodatabase.gdb.zip`, layer `Parcels_Certified_2026` (EPSG:2276) | The parcel polygon |
| `registered-seeds` | `registered-seeds/<county group cid>/` | `registered-seeds.ndjson.gz` (built by `registered-seeds.py`) | The Seed Atlas registered for each of the 5,693 properties it published without an address |

The roll layout is DCAD's `TP_Legacy8.0.32-AppraisalExportLayout(UPDATED-2-17-26).xlsx`
(`cama/bulk/e446eaf8…6b68/`); the offsets are in `handler.js` (`INFO`, `ENTITY`). The 2015 and 2025 rolls were
checked to have the same line lengths and offsets.

Not used: `tax-rates` (Texas Comptroller county/city/school/special-district rate tables). The lexicon has no field for
a jurisdiction's rate, and a parcel's tax computed from unit rates would ignore DCAD's freeze ceilings, TIF shares and
partial-unit splits, so it would not be the county's figure. `gis-fema-nfhl` and the county OSSF layer (Atlas's
`flood_storm_information` and septic `utility`) are point-in-polygon joins against other captures; they are not ported
here (see Gaps).

## Join keys

DCAD `pID` everywhere: the JSON record's `pID`, the roll lines' `prop_id` (columns 1–12, zero padded), the nightly
row's `pid`, the GIS feature's `prop_id` (a double). The parcel's `parcel_identifier` is the `pID` as text.

## Which parcels get a zip

The rules Atlas's Denton County group (v0.5.2/v0.5.3, `pipeline/county-v052.sh`) used:

1. Real property (`propType` `R`) of the certified export, not DCAD's builder plan reference accounts (state code
   `PLAN`, `A0x`, `B0x`, `F0x`).
2. With `cama-nightly`: only accounts still in DCAD's nightly roll and not confidential there (CURRENT-ROLL; Texas Tax
   Code §25.025 accounts are left out entirely), plus the nightly roll's public real-property accounts the certified
   export does not have (NIGHTLY-NEW, built from the nightly row).
3. An account without a situs street or city (DCAD has none) has no Seed address. Atlas published those with the
   lexicon's Seed without an address (`property_has_parcel`: the property and the parcel, lexicon #217), and permits
   are joined on that property ID. With `--source registered-seeds`, the split writes that Seed: the published
   `property.json` and `parcel.json` without `request_identifier` and `source_http_request` (lexicon #225, so the
   property CID is a new one) and no `address.json`, and `elephant-cli package --property-seed` (elephant-cli#272)
   builds a `property_has_parcel` Seed from them. The handler then does not write
   `property` (the Seed's is the County group's property) and links the group from it. A registered Seed wins over a
   situs DCAD has added since (counted as `registered_seed_situs_now`). Without the lookup such accounts are skipped
   and listed in `split-summary.json`, or with `--no-situs null-address` written with a null address (a new property
   CID, not Atlas's).

Checked over the whole county (the archived 2026-11-25 nightly `.xlsx`): rules 1–2 select 379,848 accounts — all
379,847 of Atlas's County group plus one account created after certification (Atlas read a nightly roll five days
newer). 7,910 certified accounts are retired in the nightly roll, 56 are confidential there, 1,736 new accounts are
confidential, 964 are builder plans. Of the 379,847, 5,693 have no situs (rule 3): a run with `registered-seeds` writes all
379,847 (plus the new account), one without it the other 374,154 (Atlas's `address_has_parcel` count).

## Seed (property CID)

`handler.js` `seedFromRecord`, the rule of `denton/transform/denton-dcad-transform.py` v0.4.1:

- `parcel.json`: `{parcel_identifier: pID}`
- `address.json`: `{unnormalized_address, latitude, longitude}` with
  `unnormalized_address` = primary situs `"<num> <prefix> <street> <suffix>[ <secondary>], <city>, <state|TX> <zip>"`
  (empty parts left out) and the record's `geometry` point when it lies inside the county box, else null.
- `source_http_request.json` = the capture's request (`GET` of the certified JSON zip; the nightly roll for NIGHTLY-NEW).

Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class. The
Seed's request is the input's `source_http_request.json`; every County entity is linked to the request it came from
by `<class>_has_source_http_request` (one `source_http_request_<n>` entity per distinct request, the Seed's
`parcel` / `property` included). Since lexicon #238 the Seed's `address` is not linked from the County group (the
County schema has no class for it); it stays in the Seed.

The Seed is never rewritten; the handler parses its `unnormalized_address` with the synced `_shared/address-repair`
rules into a structured `address_1` linked from `property_has_address` (the block between the `GENERATED` markers in
`handler.js` is `_shared/address-repair/sync.mjs` `buildEmbedded()` output, checked by the tests).

**Lexicon #238 (17 Dec 2026).** `address_1` and the owner mailing addresses are `normalized_address` (street parts,
city, state, ZIP; no unnormalized text, no township/range/section/block). The County group requires
`property_has_address` and `property_has_location`; `location_1` has township, range, section and block null (DCAD
gives none; the record's point stays the group's `geometry_point`). Option A (18 Dec 2026): a `LandParcel` situs
with a street but no house number keeps `address_1` with `street_number` null. The lexicon accepts no other
incomplete address (it needs a street name, a number unless the property is a `LandParcel`, and a unit for condos),
so every other account without a repairable address (no situs, no house number, unparseable, condo without a unit)
gets no `property_has_address`, its reason is counted in the stats (`address_repair_reason_*`), and its group does
not validate.

## Mapping

From `denton/transform/denton-dcad-transform.py` (v0.4.1, Atlas's base) and `denton/gap-data/denton-dcad-transform-v052.py`
(its gap fill), read from the raw records instead of the job's intermediate tables:

| Class | From |
|---|---|
| `property` | legal description, state code → type/usage/build status/form/estate (`STATE_CODE_MAP`), units, years built, main/total area, zoning |
| `parcel`, `geometry` | the Seed parcel; the record's point; the GIS outer ring of the largest polygon (arcs linearized as GDAL does: 4° steps, at least 7), 7 decimals |
| `lot` | land acres/sqft, effective front and depth |
| `structure` | stories; exterior wall (one value over the improvements), foundation, roof covering/material (one feature code) |
| `utility` | central heat and air when the only Heating/Cooling code is `CHCA` |
| `layout` | bedrooms and baths from the residential (`imprvType R`) feature counts; garages, carports, pools, porches, patios, decks, barns, gazebos, spas from improvement details (with area) |
| `tax` (2026) | primary value row (market, land, building), owner net appraised (assessed), cap loss, productivity value, county/city/school/special taxable |
| `tax_jurisdiction`, `tax_exemption` (2026) | each taxing unit but the appraisal district; per unit and exemption code the exemption amount (calculation types summed) with the unit's taxable value |
| `tax`, `tax_jurisdiction`, `tax_exemption` (2015–2025) | each roll: owner rows summed; per unit its name, taxable value and HS / OV65 / DP / DV / DVHS amounts |
| `sales_history`, `deed` | one per dated deed (DATE-Q: real dates 1800–2030 only), price from its non-confidential sale; a dated sale that names no deed of the record is its own sale |
| `person`, `company`, mailing `normalized_address` | the current owners (v0.4.1 name rules; unclear names not written), linked to the latest conveyance, each with DCAD's mailing address: the free-form lines (else the delivery line with addrCity / addrState / addrZip) split by the shared rules; a PO box, a foreign address or a line the rules cannot parse is not written (`mailing_address_not_written_*`) |

Differences from Atlas, on purpose:

- Improvement details are read from every valuation entry when the primary one has none: DCAD often lists them on a
  sibling entry, which Atlas's extract skipped, so those parcels had no layouts, wall or foundation in Atlas.
- 2026 `property_assessed_value_amount` is the owners' net appraised value (appraised minus the homestead cap), the same
  definition as the roll years; Atlas wrote the appraised value.
- 2026 exemptions are one per unit and code (Atlas wrote one per calculation type); codes without a lexicon type (e.g.
  `EX-XV`, `AB`) are written with `exemption_type` null instead of being dropped.
- Sales that name no deed of the record are written (Atlas dropped them).
- `roof_material_type` is filled for the roof codes that name the material class (`Composition Shingle`, `Metal`,
  `Tile`, `Spanish Tile`, `Wood Shingle`).
- NIGHTLY-NEW owners carry the nightly roll's mailing address.

### Recording what was mapped

With elephant-cli's `map` (`package --record-work`, Transform's per-county `recordMappedWork`), every filled field is
recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value it was read from in its capture, `to`
the field), linked from its entity and to the capture's `source_document`. `buildGroup` computes every value exactly
as before; each `g.add` names, per field, the `[object, key]` pairs it read, and `add` calls `ctx.map` for the fields
that are filled. A field computed from several values (a sum, a code lookup) is recorded from each of them. A roll
line is one source value: its fields are recorded from `records[n].line`. A NIGHTLY-NEW account is recorded from the
nightly roll columns its synthesized record was built from. Without `ctx.map` (older elephant-cli, or the tests)
nothing is recorded.

## Run

```bash
# each --source is a local copy of one capture folder (receipt.json and its file); sha256 is checked
node denton/bulk/split.mjs \
  --source cama=<dir> --source cama-nightly=<dir> \
  --source cama-roll-2015=<dir> ... --source cama-roll-2025=<dir> \
  --source gis-parcels=<dir> [--source registered-seeds=<dir>] \
  --out zips/ [--parcels list.txt] [--limit N] [--buckets 512] [--no-situs skip|null-address]
elephant-cli package --input-zip zips/<pID>.zip --handler denton/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<pID> --json --property-seed   # --property-seed: elephant-cli#272 or later

# the registered-seeds lookup, from the County group's tables (parcel, property, property_has_parcel,
# address_has_parcel; see the Atlas file's `tables` root)
python3 denton/bulk/registered-seeds.py --tables tables/ --atlas denton.json --out registered-seeds/
aws s3 cp --recursive registered-seeds/ s3://elephant-oracle-prepare/prepare/tx/denton/registered-seeds/<county group cid>/
```

Memory: one record at a time while streaming, then one bucket (`--buckets`, default 512; ~200 MB each for a
whole-county run with all eleven rolls) when writing zips; the GIS
table (~65 MB) and the nightly `.xlsx` (~160 MB) are read whole. Disk: the buckets are gzip; a whole-county run with all
eleven rolls needs room for the source zips (~6.5 GB) plus a few GB of buckets and zips. Runtime is dominated by
inflating the certified JSON (21 GB) and the rolls (~10 GB each).

## Gaps and quirks

- No `flood_storm_information` (FEMA NFHL join) and no septic `utility` (county OSSF join): Atlas had them from
  point-in-polygon joins against `gis-fema-nfhl` and the county GIS; porting those joins into the split is follow-up work.
- No owners where the account has no dated conveyance: the lexicon's direct owner links are deprecated, so owners hang
  off the latest sale, as in Atlas.
- 5,693 no-situs accounts: see "Which parcels get a zip", rule 3. Their County group keeps Atlas's property object
  (the registered Seed's), so this handler's property fields are not applied to them.
- The roll's `ex_amt` (total exemption amount granted, prorated accounts) is not written: it is not a typed exemption.
- Polygon vertices are projected here (LCC inverse in `handler.js`), not by PROJ: about 1 in 10 polygons differs from
  Atlas's in the 7th decimal of one or more vertices (≤ 1e-7°, about 1 cm).
- Curve segments that are elliptic arcs keep their chord (none in `Parcels_Certified_2026`; counted in the handler log).
- The nightly `.xlsx` stores deed dates as day serials; they are converted to dates (1900 date system).
