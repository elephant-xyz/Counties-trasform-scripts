# Dallas County, TX (`dallas-tx`): raw DCAD and Tax Office files through the per-parcel pipeline

One `elephant-cli package` run per real-property DCAD account, from one input zip per account, built from the raw
official files archived in Oracle prepare. Nothing here reads a published Atlas group.

| File | What |
|---|---|
| `split.mjs` | Raw captures -> one input zip per account (streaming, bounded memory, no dependencies) |
| `handler.js` | Per-account County handler for `elephant-cli package` (self-contained ES module, about 60 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/handler.test.mjs` | `node --test dallas/bulk/test/*.test.mjs`: synthetic fixtures only |

## Raw sources

`s3://elephant-oracle-prepare/prepare/tx/dallas/`, one folder per capture with its `receipt.json`:

| Source | Capture | File | Used for |
|---|---|---|---|
| `cama` | `04ad4ee7…` | `DCAD2026_CURRENT.ZIP` (DCAD current roll, 2026-11-09 export) | **Anchor**: the account list, the Seed, every 2026 class |
| `cama` | `67a8ca23…`, `45d0feea…`, `273666a0…`, `e27ac708…` | `DCAD2022…2025_CERTIFIED_*.zip` | Tax rows 2022–2025, earlier transfer dates |
| `cama` | `960fbb47…` | `DCAD2026_CERTIFIED_07232026.zip` | Earlier transfer dates (its 2026 values are not a second 2026 tax row: the current roll's are) |
| `cama` | `30fd3410…` | `DCAD2027_CURRENT.zip` (preliminary, no values yet) | Transfer dates recorded after the 2026 roll |
| `cama` | `5b556cd5…` | `DataProducts.html` | Not read (the download page) |
| `tax-roll` | `bba753c3…` | `trwfile.761953.zip` member `flat404.*` (Tax Office TRW roll, layout `trwfile_layout.txt`) | 2026 levy (`yearly_tax_amount`) |
| `gis-address-points` | `477faf3a…` | `pts_*.jsonl.gz` (City of Dallas `DallasTaxParcels` point lookups, ~16k features with `ACCT`) | Kept in the capture only |
| `gis-address-points` | `338c5746…` | geocoder batches (no account key) | Provenance only |

Join key everywhere: DCAD `ACCOUNT_NUM`, a 17-character string (letters occur). TRW `ACCOUNT` is the same number
padded to 34 characters. Accounts in division `BPP` (business personal property) are not real property and get no
zip: 760,355 accounts, the published count.

The split keeps, per account, every row of the 14 anchor tables (`ACCOUNT_INFO`, `ACCOUNT_APPRL_YEAR`, `LAND`,
`RES_DETAIL`, `RES_ADDL`, `COM_DETAIL`, `MULTI_OWNER`, `TAXABLE_OBJECT`, `ACCOUNT_TIF`, `ACCT_EXEMPT_VALUE`,
`APPLIED_STD_EXEMPT`, `ABATEMENT_EXEMPT`, `TOTAL_EXEMPTION`, `FREEPORT_EXEMPTION`), the `ACCOUNT_INFO` and
`ACCOUNT_APPRL_YEAR` rows of every other roll, every TRW row (all years) and the GIS features, exactly as in the files.

## Seed and property CIDs

`handler.js` `seedFiles`, from the anchor's `ACCOUNT_INFO` row (the rules of the published County group, Atlas #182):

- `parcel.json`: `parcel_identifier` = `ACCOUNT_NUM`.
- `source_http_request.json` (the Seed's request) = the receipt's GET of `DCAD2026_CURRENT.ZIP` split into `url` +
  `multiValueQueryString` (`id`, `type`), as published.
- `address.json`: `unnormalized_address` = `"<STREET_NUM> <STREET_HALF_NUM> <FULL_STREET_NAME>[ BLDG <BLDG_ID>][ UNIT <UNIT_ID>], <city>, TX <zip5>"`
  (number `0` and empty parts dropped); city = `PROPERTY_CITY` without ` (DALLAS CO)`, none for `NO TOWN`; also
  `city_name` = `municipality_name`, `postal_code`, `plus_four_postal_code` (9-digit ZIP, not `0000`), `unit_identifier`,
  `county_name` `Dallas`, `state_code` `TX`, `country_code` `US`, and `block` / `lot` only when `LEGAL2` is exactly
  `BLK <b>[/<map>] LT|LOT <l>`.

Checked against the published per-account County groups (`prepare/tx/dallas/parcels/2026-12-06/<acct>.zip`): the
Seed objects equal the published ones for 3,555 of 3,555 sample accounts, and the property CIDs `elephant-cli
package` computes equal the published `property_cid` for 3,555 of 3,555 (before lexicon #225).

Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class, so every
property ID changes (intended). The Seed's request is the input's `source_http_request.json`; every County entity is
linked to the request it came from by `<class>_has_source_http_request` (one `source_http_request_<n>` entity per
distinct request, the Seed's `parcel` included). Since lexicon #238 the Seed's `address` is not linked from the County
group (the County schema has no class for it); it stays in the Seed.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | `ACCOUNT_APPRL_YEAR` `SPTD_CODE`, `DIVISION_CD`, `BLDG_CLASS_CD`; primary `RES_DETAIL` / all `COM_DETAIL`; `ACCOUNT_INFO` `LEGAL1-3`; `LAND` `ZONING` | `SPTD` table (A11 single family … M31 mobile home); a COM account's usage from its building class (`BLDG_CLASS_USAGE`); B12 with 2 units = Duplex; a vacant class (C11-C14, O10) with no improvement value is a `LandParcel` with build_status `VacantLand` (as Harris #1013, lexicon #238); modular homes; units, built/effective year, living area (>= 10 sq ft), commercial `total_area` = sum of gross building area, earliest building year; `UnderConstruction` when the primary building is under 100 % |
| address_1 (`normalized_address`) | the Seed's `unnormalized_address` | Synced `_shared/address-repair` rules; linked from `property_has_address` (required since lexicon #238). Option A (18 Dec 2026): a `LandParcel` situs with a street but no house number keeps its address with `street_number` null. A condo (SPTD A13) whose situs has no unit (`UNIT_ID` blank, none on the address points) keeps its address without a unit, and its `ownership_estate_type` is not written (decision of 22 Dec, as Clark #997 and Cobb #1009; counted `condo_estate_held_no_unit`); `property_type` and usage stay as the SPTD code says, and the legal description's unit is never used. The lexicon accepts no other incomplete address (it needs a street name, a number unless the property is a `LandParcel`, and a unit for condos), so any other address the rules cannot repair gets no link and its reason is counted in the stats; such a group does not validate. The Seed is never rewritten |
| location | the Seed's `block` / `lot` (`LEGAL2`) | Linked from `property_has_location` (required since lexicon #238); township, range and section null (DCAD gives none) |
| lot | `LAND` | Area from sections in sq ft and acres; frontage/depth only for a single section; `fencing_type` from the dwelling |
| structure, utility | primary dwelling (`RES_DETAIL` of the account's own tax object) or the largest commercial building | Stories, framing, foundation (basement first), walls, roof; heating/cooling; `number_of_buildings` when more than one |
| layout | dwelling room counts, `RES_ADDL` improvements, pool/spa/deck flags | One layout per bedroom/bath/kitchen; garages, carports, sheds, pools, patios, decks, basements … with size and year |
| tax | `ACCOUNT_APPRL_YEAR` of the certified 2022–2025 rolls and of the anchor | Market, assessed (2026: the homestead-capped value), land, building, taxable per unit, ag value, homestead cap loss; 2026 `yearly_tax_amount` = sum of the account's TRW 2026 levies, only when the Tax Office collects every taxing unit of the account (never a partial bill) |
| sales_history, deed | `DEED_TXFR_DATE`, `LEGAL4` | The anchor's transfer (date null when DCAD leaves it blank; written only with a deed reference or an owner) with its deed (`INT<n>` instrument or `VOL<v>/<p>`); every other roll's distinct earlier/later transfer date as its own sale (no deed) |
| person / company, mailing_address (`normalized_address`) | `OWNER_NAME1`, `OWNER_ADDRESS_LINE2-4`, city, state, ZIP, country | Company when the name carries an entity or business word (LLC, INC, TRUST, ISD, CITY OF, STORAGE, APARTMENTS, IGLESIA …), or is not 2-3 words before `&` and carries a business word that can also be a name part (PLAZA, CHAPEL, MISSION …); else a person only when it is `LAST FIRST [MIDDLE] [JR/SR/II/III/IV]` (first owner, before `&`); a name that fits neither is not written; `EXCLUDE_OWNER` = `Y` writes none. Mailing address: the one street line split by the shared rules, with the city, the state as its USPS code and the ZIP; a PO box, a foreign address, several lines or a line the rules cannot parse is not written (counted in the stats) |

Every record is linked (`<class>_has_source_http_request`) to the GET of the roll it came from.

### Recording what was mapped

With elephant-cli's `map` (`package --record-work`, Transform's per-county `recordMappedWork`), every filled field is
recorded as a `work` record (`stage: mapped`, `from` the JSONPath of the value it was read from in its capture, `to`
the field), linked from its entity and to the capture's `source_document`. `buildGroup` computes every value exactly
as before; each `ent(...)` names, per field, the `[row, column]` pairs of `cama` / `tax-roll` it was read from
(`classifyFrom`, `taxFrom` and the layouts' own table for the helpers), and `recorder` calls `ctx.map` for the fields that
are filled. A field computed from several values (lot area from every land section, total area from every commercial
building, the 2026 levy from every TRW row of the year, the mailing street parts from the street line) is recorded from each of
them; a blank column is not a source value and is skipped. Not recorded: constants, null fields, and the Seed's
entities: `parcel`, the Seed `address` and the repaired site `address_1` (parsed from the Seed's address line).
Without `ctx.map` (older elephant-cli, or the tests) nothing is recorded.

## Checked against Atlas

On 3,555 accounts (557 used to work out the rules: 300 random plus one or more per SPTD code and commercial building
class; and a holdout of 3,000 further random accounts), every published record of these classes is reproduced
exactly: tax 16,958, layout 21,521, sales_history 4,406, lot 3,426, deed 3,228, structure 3,184, utility 3,101;
property 3,554 of 3,555, person 2,545 of 2,549, company 871 of 872, mailing_address 3,420 of 3,421 (owner names the
rules read differently; listed in the PR). Added beyond the published group:
transfer dates of the 2027 preliminary roll, the structured `address_1`, and companies for some owner names the
published conversion dropped.

## Known gaps (need a person)

- **Parcel polygons:** the published group has a `geometry` (polygon) for ~93 % of accounts, from DCAD's GIS product
  `PARCEL2026.zip` (`\\DCAD.ORG\WEB\WEBDATA\WEBFORMS\GIS PRODUCTS\PARCEL2026.zip`). That file is not archived in Oracle
  prepare, so this handler writes no geometry. Archive it under `prepare/tx/dallas/` with a receipt, then add a
  geometry step (join on `ACCOUNT_NUM` / `GIS_PARCEL_ID`).
- **GIS address points** (`gis-address-points`) cover ~16k City of Dallas points and return no geometry; they are kept
  in the capture, not mapped.
- **Owner names** DCAD writes as one free-text line; co-owners after `&`, `MULTI_OWNER` rows and names that are neither
  a clear entity nor `LAST FIRST [MIDDLE]` are not split into people (no name is guessed).
- **Shared address rules:** for `… BLDG A UNIT 101` the shared rules return the unit as `A UNIT 101`; this is the shared
  rules' behaviour. A condo with no unit in the source keeps `address_1` without one, its estate held (see address_1).
- Exemption, TIF and abatement tables are carried in the capture; the lexicon has no home for them in the County group.

## Run

```bash
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/dallas/cama/bulk/ raw/cama/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/dallas/tax-roll/bulk/ raw/tax-roll/
aws --profile oracle-prepare s3 cp --recursive s3://elephant-oracle-prepare/prepare/tx/dallas/gis-address-points/bulk/ raw/gis/
node dallas/bulk/split.mjs --source cama=raw/cama --source tax-roll=raw/tax-roll --source gis-address-points=raw/gis \
  --out zips/ [--parcels list.txt] [--limit N] [--tmp <dir>]
elephant-cli package --input-zip zips/<acct>.zip --handler dallas/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<acct> --json
node --test dallas/bulk/test/*.test.mjs
node dallas/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

The split checks every file against its receipt's sha256, streams each zip member once (its own zip reader: no
dependencies) into 256 hash buckets on disk, then writes the zips bucket by bucket. A run over all sources takes about
100 s for a 3,555-account sample (the time is the full read of ~1.5 GB of CSV per roll and the 2.85 GB TRW file) with
a peak RSS of 179 MB.
For the whole county expect roughly 6 GB of zips (about 7.5 KB each) and a similar amount of temp space: point
`--tmp` at a disk with room. Largest County output in the samples: 110 files (limit 512).
