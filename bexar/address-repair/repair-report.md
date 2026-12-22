# Address repair: bexar-tx   (2026-12-22, rules from `_shared/address-repair` at main bd347172 (sync --check: 0 stale), elephant-cli 2.0.0-alpha.0 build-e54ada1a, Counties-trasform-scripts bexar@de6ff614)

## Verdict
Ready, pending S1. Live in Transform as `county-archive-bexar-tx-to-elephant-county` 1.0.10 (previous 1.0.9 from 3c24b0c2).

## Source
- Producer: `bexar/scripts/` (five-script bundle glued by county-pipeline-configuration `county-release.mjs`).
- Inputs: the 55 bexar-tx parcel zips of System's loop 1 failed items, and 10 working parcels spread over the
  751,356-zip split `runs/elephant-splits/spl-58425ae8…/outputs/zips/` (every 75,130th name, from 1129019 to 999995). Each zip is 5–50 KB.

## Cause
Transform: `ApiGateway.422` `InvalidMappingOutput`, `/relationships missing required property 'property_has_address'` (55 parcels).
Lexicon #238 requires `property_has_address`, and accepts an address with no `street_number` only on a `LandParcel`.
48 of the 55 are unimproved BCAD state code C1/O1 vacant lots whose situs has a street but no house number. Bexar
typed them `VacantLand`, which lexicon #238 lists among `property_type`'s deprecated values, so Option A (a LandParcel keeps a
numberless situs) never applied to them and no site address was linked.

## County change
`bexar/scripts/data_extractor.js` `propertyType`: C1 and O1 map to `LandParcel` while unimproved (`Building` when improved,
as before), the same as D1/D2 and unimproved E/F/J. `build_status` stays `VacantLand`. One new unit test.
Branch `county-pipeline-repair/bexar-tx`, base `main`.

## Before/after (sample of 65: 55 failed and 10 working)
| | before (1.0.9) | after (1.0.10) |
| --- | --- | --- |
| site addresses | 10 | 59 |
| property_type | VacantLand 50, SingleFamily 11, Building 4 | LandParcel 50, SingleFamily 11, Building 4 |
Fill rates per field are in `before.json` and `after.json` (the new addresses mostly have no house number, as the source).

## Checks (sample)
- Failed parcels with the new handler (elephant-cli package, --embed-captures --record-work): `property_has_address` gone on 49 of 55.
  The 6 others are unchanged and need a person (below).
- Local validate: every parcel, working ones included, also shows 3 findings that the live handler shows on parcels Transform
  passed (`company_has_mailing_address` CID pattern, Seed `address_has_parcel`). They come from this CLI build's embedded County
  schema (`bafkreia2…`), which differs from the County schema Transform validated with (`bafkreifo22…`). They are the same
  with the old and the new handler. Transform's check transaction on parcel 1009770 answered 200 with 1.0.10.
- No data lost (count-records, all 55 failed + 10 working): the only changes are `property.property_type` VacantLand → LandParcel
  on C1/O1 lots (every other property field identical) and one added `address_1` + `property_has_address` on each of 49
  failed parcels. Every other written file is byte-identical. Protected links: no drop.
- Working parcels: 9 of 10 identical. 153942 (C1, no improvements) differs only by property_type VacantLand → LandParcel;
  its address is byte-identical.
- check-county.mjs (64 rows): 4/4 PASS. sync.mjs --check: 0 stale. Shared tests: 30/30. bexar unit tests: 15/15.
- Determinism: the new handler's record counts are byte-identical on two runs of the 55. Property IDs: the Seed is not written by
  the handler, so property CIDs are unchanged.

## Reasons (sample, shared rules dry run: 9 repaired, 55 reasons)
NO_HOUSE_NUMBER 52 (49 of them are LandParcel situs that Option A keeps with street_number null), UNPARSEABLE 2, SCHEMA_PATTERN_FAIL 1.

## Rules gaps
- `5911 #2 RITTIMAN PLAZA` (a unit between the number and the street): UNPARSEABLE.
- `301 ROBERT E LEE` (no suffix, `E` inside the name): SCHEMA_PATTERN_FAIL on street_name.
- `4842 REPUBLIC VIEW` / `78222` (the second situs line is a ZIP only): city_name SCHEMA_PATTERN_FAIL.

## Not fixed here (need a person)
- Improved properties whose situs has no house number (state codes E1, F1, M1: 1146865, 1378280, 1338421): the lexicon
  needs a street_number for any property that is not a LandParcel, and the source has none. Never filled in.
- The three rules gaps above (1232037, 404144, 1364802).
- 1422925 and 1445284: the page's situs line has a house number that the Seed text lacks. The County address follows the Seed
  text (existing design), so it has no number.

## Next
A person reviews and merges this pull request. The fix is already live as 1.0.10; after the merge, rebuild the handler at the
merge commit with a version above 1.0.10.
