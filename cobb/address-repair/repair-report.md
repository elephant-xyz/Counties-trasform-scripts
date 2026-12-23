# Address repair: cobb-ga   (2026-12-23, rules main@79daa7fd + address-repair.js sha256 ec8f75ca5a1ade46…, elephant-cli 2.13.1, Counties-trasform-scripts cobb@4e48d8a2)

## Verdict
Ready for the System check run (county-pipeline repair loop 1).

## Source
- Producer: the glued five-script handler of `cobb/scripts` (`config/transforms.json` `cobb-ga`, no package handler; `county-archive-cobb-ga-bulk` has no version, so the bulk-file split parcels run on `county-archive-cobb-ga`).
- Failed parcel: `01001300750`, Transform split zip `runs/elephant-splits/cobb-ga-lot-790e3e09-20261222/outputs/zips/01001300750.zip` (8,444 bytes).
- Sample: the 70 parcels whose assessor-layer `BLDG_NUM` is a word designation (`LAND ONLY` 14, `BLDG ONLY` 26, `DR BLDG` 20, `DUPLEX` 10), counted over the whole layer capture (280,269 rows, `prepare/ga/cobb/gis-taxassessorsdaily/bulk/c8da628b…`), and 10 parcels spread over the 266,254 split zips of the lot.

## Before/after (sample of 80 parcels; site addresses written)
| field | before | after |
| --- | --- | --- |
| site addresses | 69 | 75 |
| street_number | 66 | 72 |
| street_pre_directional_text | 5 | 6 |
| street_name | 69 | 75 |
| street_suffix_type | 69 | 75 |
| street_post_directional_text | 0 | 2 |
| unit_identifier | 34 | 34 |
| state_code | 69 | 75 |
| city_name, postal_code, plus_four_postal_code | 0 | 0 |

The 6 new addresses are exactly the 6 `LAND ONLY` parcels whose report prints the designation after the street. Every other sample parcel is byte-identical to the live handler (`hash-results.csv` and group CAR).

## Checks (sample)
- validate (County #240): 75 of 80 pass after (69 before). The 5 that fail are the `DUPLEX` parcels (`18002700480`, `…490`, `…500`, `…530`, `…560`: two house numbers in one situs, e.g. `2513 2511 WASHINGTON ST EXT`). They fail identically with the live handler (byte-identical output). They are an existing gap and not part of this change.
- hash: every parcel under 2 MiB. Sample county CAR built. Its `validate` reports exactly those 5 lexicon findings.
- check-county.mjs: 4/4 PASS (48 repaired + 32 reasons = 80 rows).
- sync.mjs --check: PASS (284 copies, 0 stale). `_shared` tests 34/34. `cobb_transform.test.js` 28/28.
- parcel identifiers: 80 in, 80 out, one per group, all equal to the input `parcel.json`.
- no Seed output: no `address`, `address_has_*` or `property_seed` in any group.
- determinism: the failed parcel run twice gives byte-identical `hash-results.csv` and CAR.
- counts: site rows 80 = 48 repaired + 32 reasons (NO_HOUSE_NUMBER 3, UNPARSEABLE 11, MULTIPLE_PARCEL_MATCH 10, UNIT_REQUIRED_NOT_FOUND 8).
  - Of the reasons, 18 are the county-wide rules (several parcels share one street address in the sample). No county-wide pass runs in Transform, so the scripts keep the parcel-local result: "county-wide rule not applied".
  - 3 are LandParcel streets without a number, written with `street_number` null (decision of 18 Dec).
  - 6 are the `LAND ONLY` texts this change reads without the designation.
  - All of these except the 6 are unchanged from the live handler.

## County change
`cobb/scripts/data_extractor.js`:
- `streetParts` takes the parcel's assessor-layer `BLDG_NUM` (`layerBuildingDesignation`: the value its own layer rows agree on).
- When a situs does not parse as printed and that value is `LAND ONLY`, the situs is parsed by the shared `parseAddress` without the trailing `LAND ONLY`.
- This follows the same pattern as the existing `SLASH_PAIR` step: tried only for text that does not parse today, and nothing is invented.

Branch `county-pipeline-repair/cobb-ga`, base `main`.

## Reasons
See `reasons.csv` (sample).
- UNPARSEABLE: the `LAND ONLY` texts as printed (repaired by the county step) and the `DUPLEX` two-number texts.

## Rules gaps
None for this change. Not changed here (existing, byte-identical): `BLDG ONLY` designations are read by the shared rules as unit `ONLY` (e.g. `142 POWERS FERRY RD BLDG ONLY`).

## Next
A person reviews and merges this pull request. The handler is rebuilt at the merge commit with a version above the one this run made live.
