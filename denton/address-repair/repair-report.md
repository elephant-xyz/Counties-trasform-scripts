# Address repair: denton-tx   (2026-12-22, rules origin/main 3c24b0c2 + address.mjs sha256 2b0923d30712efb3…, elephant-cli build-e54ada1a (2.0.0-alpha.0), Counties-trasform-scripts denton@9f20f4c2)

## Verdict
Ready for the System check run (pending S1, as every county using the shared rules).

## Source
- Producer: `denton/bulk/handler.js` (package handler, `config/transforms.json` entry `denton-tx`), live in Transform as
  `county-archive-denton-tx-to-elephant-county` 2.0.6 (built from 3c24b0c2).
- Inputs: the 91 failed parcels of System run `0172a25b-5ab1-49f7-96ab-27bda7749ca4` (Transform split
  `spl-c94a9556…/outputs/zips/`, 1.6 MB) and 25 other parcels spread over the same split listing (379,848 zips).

## Root cause
Since lexicon #238 `property_has_address` is required in the County group, and its relationship schema allows a missing
`street_number` only when `property_type` is `LandParcel`. #978 (Option A) keeps a no-number situs for a `LandParcel`,
but Denton wrote vacant state codes (C1, C2, C3, C5, E4, OA1, OC1–OC5) as `property_type: VacantLand`, a value the
lexicon lists as deprecated. So a vacant lot whose DCAD situs has a street but no house number ("FM 3163, SANGER, TX 76266")
got no site address and the whole County group failed validation.

## County change
`denton/bulk/handler.js` `mapUse`: after the existing "improved vacant code -> Building" rule, a remaining `VacantLand`
property_type is written as `LandParcel`; `build_status` stays `VacantLand`, so nothing about the lot is lost. The test
"vacant land" expects `LandParcel`. Generated `_shared/address-repair` block untouched. Branch
`county-pipeline-repair/denton-tx` from `main`.

## Before/after (sample: 91 failed + 25 others, live handler vs fix)
| field | before | after |
| --- | --- | --- |
| site addresses written | 23 | 79 |
| street_number | 23/23 | 23/79 (56 no-number lots, Option A) |
| street_pre_directional_text | 2/23 | 5/79 |
| street_name | 23/23 | 79/79 |
| street_suffix_type | 21/23 | 72/79 |
| street_post_directional_text | 0/23 | 1/79 |
| unit_identifier | 0/23 | 0/79 |
| city_name | 23/23 | 78/79 |
| state_code | 23/23 | 79/79 |
| postal_code | 22/23 | 68/79 |
| plus_four_postal_code | 8/23 | 9/79 |

property_type: VacantLand 73 -> LandParcel (the only other change); every other record identical.

## Checks (sample)
- validate (elephant-cli package, offline, the lexicon schemas of 22 Dec 2026): `property_has_address` findings 93 -> 37
  (54 of 91 failed parcels and the 2 failing varied parcels clear). This CLI build also reports two findings on every
  Denton parcel with the live handler too (`address_has_parcel` unexpected, `parcel_has_source_http_request` CID
  pattern) that Transform does not report; they are identical before and after and are not counted.
- check-county: PASS (i)–(iv) (102 site rows: 23 repaired + 79 NO_HOUSE_NUMBER by the shared rules; the handler writes 56
  of those 79 through Option A).
- sync --check: PASS (284 copies, 0 stale); denton/bulk tests 30/30.
- property IDs: the property CID of all 116 parcels is unchanged.
- Seed: the handler does not write the Seed; split.mjs unchanged.
- determinism: two runs of record counts and content hashes, 116/116 identical.
- counts: 102 site rows = 79 written + 23 not written (19 city/ZIP only, 1 ordinal street "1ST ST", 3 improved without a house number).

## Reasons
- NO_HOUSE_NUMBER (not written, 23): 19 situs with only city and ZIP (e.g. "SANGER, TX 76266"); 1 "1ST ST, JUSTIN, TX
  76247" (Option A's helper skips a street starting with a digit); 3 improved parcels (F1/A1) with a street and no number.
- No Seed address (14): registered property Seeds whose DCAD record has no situs.

## Rules gaps
- Option A's `streetWithoutNumber` returns null for an ordinal street name ("1ST ST"): 1 parcel (158328).

## Next
A person reviews and merges this pull request; the county's handler is rebuilt at the merge commit with a version above
the one this run made live.
