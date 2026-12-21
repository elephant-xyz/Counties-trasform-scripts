# Harris County, TX (`harris-tx`): raw HCAD files through the per-parcel pipeline

One `elephant-cli package` run per real property account, from one input zip per account, built from the raw Harris
Central Appraisal District (HCAD) files archived in Oracle prepare. Nothing here reads a published Atlas group.

| File | What |
|---|---|
| `split.mjs` | Raw HCAD capture -> one input zip per account (streaming, bounded memory, no dependencies) |
| `handler.js` | Per-account County handler for `elephant-cli package` (self-contained ES module, about 60 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/handler.test.mjs`, `test/owners-deeds.test.mjs` | `node --test harris/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw source

`s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/9703b77b16e63213ff1e67b27b6265714b13f49492a89afd56bd80048786211a/`
(`receipt.json`: captured 2026-12-18 from `GET https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip`, the
2026 roll as HCAD served it on 18 Dec (Last-Modified 13 Dec 2026); the whole zip is kept beside its gzipped members, and
`Real_acct_owner.zip.receipt.json` holds the zip's own sha256 and Last-Modified).

| Member | Rows | Join key | Used for |
|---|---|---|---|
| `real_acct.txt.gz` | 1,628,427 accounts, 71 tab-separated columns, latin1 | `acct` (13 digits, space padded) | Seed, property, lot, tax (2026 and prior year), jurisdictions |
| `hcad-permits.txt.gz` (`permits.txt`) | 1,300,096 | `acct` | property_improvement |
| `parcel_tieback.txt.gz` | 288,604 | `acct` and `related_acct` | kept in the capture only (no lexicon home) |
| `owners.txt.gz` | 1,913,758 owner lines (`acct ln_num name aka pct_own`), latin1 | `acct` | person / company on the latest sales_history |
| `deeds.txt.gz` | 2,559,618 transfers (`acct dos clerk_yr clerk_id deed_id`), latin1 | `acct` | dated sales_history + deed |
| `desc_r_12_real_jurisdictions.txt` | 850 codes | `Code` = the codes in `jurs` and permits `agency_id` | tax_jurisdiction names, permit agency check (copied from the 13 Nov capture) |

The earlier capture `01fc4b0c8ffa1b1bc65c5edf7ee7adde73d97cdf568c934a2cabd92913fa3d0b/` (13 Nov, without `owners.txt`
and `deeds.txt`) still splits: the split logs the missing members, lists them in `split-summary.json`
(`missing_members`) and the zips carry no owners or deeds, so the group has no sales_history, deed, person or company.

One `real_acct.txt` row has a tab inside `mailto` (72 fields); the split rejoins those two fields, as the published
conversion did.

## Lexicon #225: requests are entities

Since lexicon #225 (elephant-cli v2 #273) no entity carries `request_identifier` or `source_http_request`, and the CLI
no longer passes `ctx.input.request_identifier`: the handler takes the parcel ID from `ctx.input.parcel`. Each
distinct request is written once as `source_http_request_<n>` and linked from every entity that cites it with
`<class>_has_source_http_request`. The Seed's `parcel.json`/`address.json` carry neither field; the split writes the Seed's request as
`source_http_request.json` (the CLI passes it as `ctx.input.source_http_request`) and the handler links the Seed's
`parcel` and `address` to it.
Every property CID is new (the Seed changed), as intended.

## Seed and property CIDs

The Seed is built by `handler.js` `seedFiles` from the account's `real_acct` row, as the published
conversion (`harris/transform/harris-tx/transform.mjs` + `engine.mjs` `propertyCore`, branch `harris-oracle-code`;
Atlas County PRs 161/189) wrote it:

- `parcel.json`: `parcel_identifier` = trimmed `acct`. `source_http_request.json`: the receipt's GET.
- `address.json`: when HCAD gives a street number (`str_num` not blank/`0`, `site_addr_1` not `0 ...`):
  `unnormalized_address` = `"<site_addr_1>, <site_addr_2>, TX <site_addr_3>"` (ZIP only when 5 digits), plus
  `city_name` (letters only), `postal_code`, `state_code` `TX`, `country_code` `US`, and `unit_identifier` = `str_unit`
  when present. Otherwise `unnormalized_address: null`.

Before lexicon #225 (with `request_identifier` and `source_http_request` in the Seed), checked on 109 sample accounts
against the published County group (`prepare/tx/harris/parcels/2026-12-06/<acct>.zip`, which carries the published
`property_cid`): 109/109 property CIDs equal. Since #225 every property CID is new.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | `state_class`, `lgl_1..4`, `yr_impr`, `bld_ar`, `bld_val` | Published state-class table; `area_under_air` (and `livable_floor_area` for residential classes) from `bld_ar` >= 10; built year 1700..2100 |
| address_1 (`normalized_address`) | the Seed's `unnormalized_address`; for a LandParcel with no situs number, `site_addr_1..3` | Synced `_shared/address-repair` rules; linked from `property_has_address` (required since lexicon #238). The live rule needs a street name, a street number unless the property is a LandParcel, and a unit for condo estates. A LandParcel whose situs is `0 STREET` gets the street split by the same rules with `street_number` null (option A, 18 Dec); a numbered street name (`0 5TH ST`) is the street, any other leading number is never taken as one. Any other address the rules cannot repair (no situs number on a non-LandParcel, unparseable, condo without a unit) leaves no `property_has_address` link, so that group does not validate; the Seed is never rewritten |
| location | none | `property_has_location` (required since #238): township, range, section and block null; HCAD gives none |
| lot | `land_ar`, `acreage` | As published |
| tax_1 | `yr`, `land_val`, `bld_val`, `tot_mkt_val`, `assessed_val`, `ag_val`, `tot_rcn_val` | As published |
| tax_2 | `prior_land_val`, `prior_bld_val`, `prior_tot_mkt_val`, `prior_ag_val` | Year `yr - 1`; written only when a prior land, building or market value is above 0 (an account new on the roll carries zeros). No prior assessed value exists in the file, so none is written |
| tax_jurisdiction | `jurs` codes named in `desc_r_12` | Linked from tax_1 (`tax_has_tax_jurisdiction`); `jurisdiction_type` only where the HCAD name states it (ISD, city/village, county, hospital district, port authority, college, MUD/UD, WCID/FWSD, improvement/management district), otherwise null |
| sales_history, deed | `deeds.txt` | Rules of the published converter (`harris/transform/harris-tx/transform.mjs` `readDeeds`): one dated sales_history (`ownership_transfer_date` = `dos`) and, when `clerk_id` is not blank, one deed (`instrument_number` = `clerk_id`, the County Clerk's instrument / film code) per distinct (`dos`, `clerk_id`), oldest first (then by `deed_id`). Not written: an unparseable date (or before 1800), a date after the capture day (`captured_at`), an exact duplicate. No price: Texas is a non-disclosure state. HCAD's 12/30/1899 is kept as a date, as published |
| person, company | `owners.txt` | Every owner line in `ln_num` order through `harrisOwner` (same file; it uses fl-statewide `owner`/`isMask`, inlined in the handler): Texas organisation words and the Florida list make a company (name as written), otherwise a person from the first owner of the line ("LAST FIRST MIDDLE"); the same parsed owner once. Not written: confidentiality masks, placeholders (`CURRENT OWNER`, `UNKNOWN` ...), non-names. `pct_own` and `aka` have no lexicon home. Linked from the latest dated sales_history (`sales_history_has_person` / `sales_history_has_company`); an account with owners but no usable deed gets one undated sales_history carrying them |
| property_improvement | `permits.txt` | Permits v1 rules (`harris/transform/harris-tx-permits/transform.mjs`, Atlas 165): only rows with an issuing agency in `desc_r_12`; HCAD field checks (`000`/blank agency) and categories 09, 39, 16, 35, 50, 60 are not permits. `permit_number` when `id` has 6+ digits, `improvement_type`/`action` from the category, `permit_issue_date` (12/30/1899 = none) |

Every entity links (`<class>_has_source_http_request`) to one `source_http_request` entity: the receipt's GET of
`Real_acct_owner.zip`.

### Recording what was mapped

With elephant-cli's `map` (`package --record-work`, Transform's per-county `recordMappedWork`), every written field
read from the capture is recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value it was read
from, e.g. `$.records.real_acct[0].tot_mkt_val`, `to` the field), linked from its entity and to the capture's
`source_document`. `buildGroup` computes every value exactly as before; each entity names, per field, the
`[row, column]` pairs it read, and `recorder` calls `ctx.map` for the fields that have a value. A field computed from
several columns (`build_status` from `state_class`, `bld_val` and `bld_ar`; a legal description from `lgl_1`..`lgl_4`;
a jurisdiction from `jurs` and its `desc_r_12` row) is recorded from each of them; blank columns are not. Not recorded:
constants (`permit_required`), the address repaired from the Seed (`address_1`) and the Seed itself. Without
`ctx.map` (older elephant-cli, or the tests) nothing is recorded.

## Known gaps (need a person)

- **Not in the capture:** the GIS `Parcels.zip` (parcel polygons, geometry). The County group published on Atlas
  before 9 Dec had polygons from it; this handler cannot rebuild them until the file is archived in Oracle prepare
  (one GET, robots Crawl-Delay 3 s, into `prepare/tx/harris/...` with a receipt), then a geometry step goes here.
- **Same-day transfers:** two instruments recorded on the same day are two sales_history entities with the same
  content (`ownership_transfer_date` only), so they get one CID, as in the group published before 9 Dec (one sales row
  per distinct account and date). Each keeps its own deed link.
- **Output limit:** about 35-44 of 1.63M accounts carry more permits than fit in Transform's 512 output files (largest:
  667 permit rows). Their records are valid (checked in 200-permit slices); raising the limit is a person's decision.
  Nothing is trimmed.
- **Overlap with the Permits group:** Harris permits are also published as a separate Permits group (v7b, 20+ sources).
  This County handler writes HCAD's own permit copy as `property_improvement`; review whether County should carry it.
- Accounts with no 2026 values have no tax_1, so their `jurs` codes are not written (counted as
  `jurisdiction_without_tax_row`). `parcel_tieback.txt` (undivided-interest and other account ties) has no lexicon home.

## Run

```bash
aws --profile oracle-prepare s3 cp --recursive \
  s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/ raw/hcad/
node harris/bulk/split.mjs --source hcad-real-acct-owner=raw/hcad --out zips/ [--parcels list.txt] [--limit N] [--tmp <dir>]
elephant-cli package --input-zip zips/<acct>.zip --handler harris/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<acct> --json
node --test harris/bulk/test/*.test.mjs
node harris/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

The split checks every file against `receipt.json`'s sha256, streams each member once into 256 hash buckets on disk
(roughly 4 GB of temp files for the whole county before owners and deeds, more with them: point `--tmp` at a disk with room), then writes the zips bucket by bucket: 50,000 accounts took 54 s
with a peak RSS of 172 MB. The whole county is about 1.63M zips, about 5 GB.
