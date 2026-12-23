# Address repair: bexar-tx   (2026-12-23, rules main 0ff8dd66, master sha256 f978b740…, elephant-cli 2.13.1, Counties-trasform-scripts bexar@county-pipeline-repair/bexar-tx)

## Verdict
Ready for review. Not released in Transform: the go-live gate needs every failed parcel of the run to pass, and 4,095 of
the 4,317 still fail for causes outside this folder (lexicon rule, shared-rules gaps, no situs street). See the
county's Asana task.

## Source
- Failed items: System loop 1, invocation b039c9aa, 4,317 bexar-tx parcels, all from Transform bulk split
  `spl-58425ae8…` (`county-archive-bexar-tx-bulk` lists no versions, so they ran on `county-archive-bexar-tx`).
- Live handler: `county-archive-bexar-tx-to-elephant-county` 1.0.15, sha256 2413c285…, a byte-identical build of main 0ff8dd66.

## Before/after (39-parcel sample: 29 failed parcels + 10 working parcels spread over the split)
| field | before (live 1.0.15) | after (this branch) |
| --- | --- | --- |
| city_name | 9/39 | 27/39 |
| plus_four_postal_code | 0/39 | 0/39 |
| postal_code | 9/39 | 27/39 |
| state_code | 9/39 | 27/39 |
| street_name | 10/39 | 29/39 |
| street_number | 9/39 | 14/39 |
| street_post_directional_text | 0/39 | 5/39 |
| street_pre_directional_text | 0/39 | 1/39 |
| street_suffix_type | 6/39 | 17/39 |
| unit_identifier | 0/39 | 5/39 |
| site addresses | 10/39 | 29/39 |
| valid groups | 10/39 | 29/39 |

## All 4,317 failed parcels (each run the way Transform runs them)
| outcome | parcels |
| --- | --- |
| still fails: Building NO_HOUSE_NUMBER | 1505 |
| still fails: SingleFamily NO_HOUSE_NUMBER | 1390 |
| still fails: SingleFamily SCHEMA_PATTERN_FAIL | 309 |
| still fails: SingleFamily UNPARSEABLE | 308 |
| still fails: MultipleFamily NO_HOUSE_NUMBER | 233 |
| passes with this fix | 219 |
| still fails: MobileHome NO_HOUSE_NUMBER | 88 |
| still fails: LandParcel NO_ADDRESS_TEXT | 71 |
| still fails: LandParcel NO_HOUSE_NUMBER | 71 |
| still fails: Building SCHEMA_PATTERN_FAIL | 33 |
| still fails: Building UNPARSEABLE | 26 |
| still fails: LandParcel SCHEMA_PATTERN_FAIL | 24 |
| still fails: LandParcel UNPARSEABLE | 15 |
| still fails: MultipleFamily UNPARSEABLE | 13 |
| still fails: Building NO_ADDRESS_TEXT | 4 |
| live passes | 3 |
| still fails: VacantLand NO_ADDRESS_TEXT | 2 |
| still fails: MobileHome UNPARSEABLE | 1 |
| still fails: VacantLand NO_HOUSE_NUMBER | 1 |
| still fails: SingleFamily NO_ADDRESS_TEXT | 1 |

## Checks (sample)
validate (County #240) on every group; CAR validate (29 valid groups, 0 errors); check-county 4/4 PASS (14 repaired rows
agree field for field with address_1; the 15 NO_HOUSE_NUMBER rows that carry an address are Option A land parcels);
sync --check (284 copies, 0 stale); parcel identifiers unchanged, one per group; no Seed output; determinism (two runs,
identical hash-results); counts 14 repaired + 25 reasons = 39.

## County change
`bexar/scripts/data_extractor.js`: (1) an unimproved parcel with no mapped state code (none, X, G3, bare C) is a
LandParcel instead of the deprecated VacantLand, so the existing Option A keeps its street-only situs; (2) the
situs is read from the page's own two lines also when the Seed joins them with ", " (Transform's bulk split) or has no
text, so BCAD's unit after the street gets the designator UNIT.

## Reasons
See reasons.csv (sample). Still-failing causes, full run: built properties with no house number (lexicon rule
property_to_normalized_address), shared-rules gaps (UNPARSEABLE, SCHEMA_PATTERN_FAIL), no situs street (NO_ADDRESS_TEXT).

## Rules gaps
Examples (no change made here): "7426 MILKY WAY DAWN" (street name without a suffix word), "1119 VIA SE VILLA"
(directional inside the name), "15402 MESQUITE TRL LT# B" (lot designator), "700 E HILDEBRAND AVE 101/2" (fraction),
"21445 PRIEST RD ELMENDORF, TX 782112" (six-digit ZIP in the source).

## Next
A person reviews and merges; the handler is released when the remaining blockers in the Asana task are cleared, and a
new county-pipeline run converts the parcels again.
