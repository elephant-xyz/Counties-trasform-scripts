# Address repair: clark-nv   (2026-12-07, rules origin/main 3c28a2c + master sha256 2c7b282b1d65401187f6bb5a0a22c86880f90f378f3195276cf004fa0168a789, elephant-cli 2.0.0-alpha.0 build ae7937ad, Counties-trasform-scripts bulk/handler.js@county-pipeline-repair/clark-nv)

## Verdict        ready, pending S1

## Source
- Producer: Transform mapping `county-archive-clark-nv-to-elephant-county`, a package handler built from `bulk/handler.js`
  (config/transforms.json: `handler: bulk/handler.js`; recipe step `atlas-county-group`, no overlays).
- Inputs: `s3://elephant-oracle-prepare/prepare/nv/clark/parcels/2026-12-06/` (952,346 parcel zips, ~3 KB each);
  the 162,292 parcels System failed in loop 1, plus 10 working parcels spread over the prefix.

## Before/after (30-parcel sample: 20 failed, 10 working)
| | before (live 1.0.2) | after (this branch) |
|---|---|---|
| property_has_address links | 28 | 8 |
| links to an address without street_name (lexicon refuses) | 20 | 0 |
| Seed address text present | 10 | 10 |
| street_number / street_name / street_suffix_type / city_name / state_code filled | 8 each | 8 each |
| postal_code filled | 7 | 7 |
| property CIDs | 30 | 30, identical |

Full county: all 162,292 failed parcels have a Seed address with `unnormalized_address: null`; each loses exactly the one
invalid `property_has_address` link and nothing else (count-records comparison, below).

## Checks
sample (30): package (validate + hash + CAR self-verify) PASS 30/30; check-county.mjs 4/4 PASS; handler output equals the
repair-county rows (8 repaired field-for-field, 22 reasons with no link); sync.mjs --check PASS; bulk tests 17/17 and
_shared tests 20/20 PASS; property IDs equal to the CIDs Transform reported; Seed unchanged (handler does not write it,
property CIDs equal); determinism: two runs byte-identical; counts 30 = 8 repaired + 22 reasons.

## County change
`bulk/handler.js` `repairSiteAddress`: an empty Seed address text no longer returns early; it takes the existing
`parseAddress` → `NO_ADDRESS_TEXT` path, which (since #768) omits the County group's `property_has_address` link.
Branch `county-pipeline-repair/clark-nv`, base `main` (has `_shared/address-repair/`).

## Reasons (sample)
- NO_ADDRESS_TEXT 20: Seed `unnormalized_address` null (all 20 are failed parcels).
- NO_HOUSE_NUMBER 1: "0, WHITNEY, NV" (VacantLand).
- UNIT_REQUIRED_NOT_FOUND 1: "7950 W FLAMINGO RD, LAS VEGAS, NV 89147" (Condominium).
County-wide shared-address unit rule not applied (Transform converts one parcel per call); none in this sample.

## Rules gaps     none found

## Next           a person merges this pull request; the county's handler is rebuilt at the merge commit and released
