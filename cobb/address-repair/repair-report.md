# Address repair: cobb-ga   (2026-12-23, rules main@0ff8dd66 + address-repair.js sha256 f978b740…, elephant-cli 2.13.1, Counties-trasform-scripts cobb@0ff8dd66)

## Verdict
Ready for review. The fix is not live: the go-live gate needs every failed parcel of the run to pass, and 1,452 of the 1,751 still fail for causes outside this folder (see the county's Asana task).

## Source
- Producer: the glued five-script handler of `cobb/scripts` (`config/transforms.json` `cobb-ga`, no package handler). `county-archive-cobb-ga-bulk` has no version, so the split parcels run on `county-archive-cobb-ga` (live 1.0.14, built from `6dd932f3`).
- Failed parcels: all 1,751 of System repair loop 1, from Transform split zips `runs/elephant-splits/cobb-ga-lot-790e3e09-20261222/outputs/zips/` (each under 19 KB).
- County roll used for the label check: `prepare/ga/cobb/seeds/derived/1a689013…/cobb.csv` (266,553 accounts, `situs_address`).

## Before/after (sample of 71 parcels; site addresses written)
Sample: 41 working parcels (11 spread evenly over the 266,254 split zips, 30 random) and 30 of the fixed `VACANT` parcels.
| field | before | after |
| --- | --- | --- |
| site addresses | 41 | 71 |
| street_number | 39 | 41 |
| street_pre_directional_text | 0 | 2 |
| street_name | 41 | 71 |
| street_suffix_type | 41 | 71 |
| street_post_directional_text | 6 | 7 |
| unit_identifier | 4 | 4 |
| state_code | 41 | 71 |
| city_name, postal_code, plus_four_postal_code | 0 | 0 |

The 30 new addresses are the sample's `VACANT` parcels. The 41 working parcels are byte-identical to the live handler (`hash-results.csv` and group CAR).

## Checks (sample)
- validate (County #240): 71 of 71 pass.
- hash: every parcel under 2 MiB. The sample county CAR was built and passes `validate` (0 errors).
- check-county.mjs: 4/4 PASS (39 repaired + 32 reasons = 71 rows).
- sync.mjs --check: PASS (284 copies, 0 stale). `_shared` tests 38/38. `cobb_transform.test.js` 28/28.
- parcel identifiers: 71 in, 71 out, one per group, each equal to the input `parcel.json`.
- no Seed output: no `address`, `address_has_*` or Seed relationship.
- determinism: the sample run twice gives a byte-identical `hash.csv`.
- counts: site rows 71 = 39 repaired + 32 reasons (NO_HOUSE_NUMBER 30, UNPARSEABLE 2).
  - Those 32 are the `VACANT` texts as printed. The county step reads them without the word and writes the LandParcel street with `street_number` null (decision of 18 Dec).
  - Two of them have a house number (`445 N SESSIONS ST VACANT`).

## County change
`cobb/scripts/data_extractor.js`:
- `streetParts` takes `landParcel` (`property.property_type === "LandParcel"`).
- When the situs does not parse as printed and ends in the word `VACANT`, it is parsed by the shared `parseAddress` without that word.
- Cobb's report prints `VACANT` after the street of a vacant lot ("HALL DR VACANT", class R3). The county's roll has the same street without it: for 252 of 252 failed parcels whose page text ends in `VACANT`, the roll's `situs_address` is the text without the word, and all 252 are LandParcels.

This is the same pattern as the existing `LAND ONLY` and `SLASH_PAIR` steps. Branch `county-pipeline-repair/cobb-ga`, base `main`.

## Reasons
See `reasons.csv` (sample).
- NO_HOUSE_NUMBER / UNPARSEABLE: the `VACANT` texts as printed. The county step repairs them without the designation.

## Rules gaps (not changed here; in the county's Asana task)
- Street words the shared rules do not read as a suffix, so the text is UNPARSEABLE: `CHSE`, `CLSE`, `FARM`, `ENCLAVE`, `CHASE`, `EXT` (e.g. `4031 RIVER RIDGE CHSE`, `804 FOX HOLLOW CLSE`, `3638 SOPE CREEK FARM`, `2361 PROCTOR CREEK ENCLAVE`, `LYNN DR EXT VACANT`).
- Two-part units: `UNIT 200/1214`, `BLDG 5/UNIT 41`, `BLDG 4/5`, `BLDG 6 & 7`, `SUITE 100 & 200`.
- Designators: `HANGER 908`, `T HANGER 749`, `DWELLING 21`, `HOLE 11`, `OFC 500`, `GARAGE 924`.

## Next
A person reviews and merges this pull request. The handler is then rebuilt and released, and a new county-pipeline run converts the failed parcels again.
