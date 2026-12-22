# Address repair: duval-fl-bulk   (2026-12-22, rules main@bd34717 master sha256 83533d7165e916cdb184aaa47431825c834b3173ce2e06d6f7c38e7bbfe93964, elephant-cli 2.12.0 transform/validate + build-e22d852 package, Counties-trasform-scripts duval@09b728b)

## Verdict        ready for the System check run (pending S1, as every county)

## Source
- Producer: `duval/bulk/handler.js` (package handler; `config/transforms.json` `duval-fl-bulk`), live in Transform as
  `county-archive-duval-fl-bulk-to-elephant-county` 2.0.2, built from 3c24b0c (identical `duval/` to main bd34717).
- Inputs: Transform's per-parcel split zips `runs/elephant-splits/spl-2c64e45a…/outputs/zips/<parcel>.zip`
  (48 failed parcels of System loop 1, 11 spread working parcels, 6 vacant / common-area parcels with a house number).
- County roll for the county-wide counts: DCPAO certified 2026 roll (`prepare/fl/duval/appraiser-roll/bulk/c77f588b…`).

## Failure
Transform `ApiGateway.422` `InvalidMappingOutput`: `/relationships missing required property 'property_has_address'`
on all 48 failed parcels.

Root cause: lexicon #238's `property_to_normalized_address` rule lets only a `property_type` `LandParcel` carry an
address with a null `street_number`. The handler wrote the deprecated values `VacantLand` (DOR 00, 10, 40, 70) and
`ResidentialCommonElementsAreas` (DOR 09), so its option A path (street with no house number, 18 Dec) never ran for
these classes; the address was dropped and the County group failed validation.

## Before/after (sample of 65 parcels)
| | live 2.0.2 | fix |
|---|---|---|
| site addresses linked | 16 | 63 |
| street_name | 16 | 63 |
| street_number | 15 | 15 (no number is invented: house number 0 / blank stays null) |
| street_pre_directional_text | 6 | 14 |
| street_suffix_type / city / state / postal_code | 16 | 63 |
| unit_identifier | 1 | 1 |
| NO_HOUSE_NUMBER (not linked) | 47 | 0 |
| UNIT_REQUIRED_NOT_FOUND (not linked) | 2 | 2 |

County roll (2026): parcels with a street but no house number that the fix lets link their site address:
DOR 00: 7,912, 09: 6,836, 10: 1,950, 40: 938, 70: 459 (18,095, before confidential parcels). Every other
vacant / common-area parcel (about 15,350 with a house number) keeps its address and only changes
`property_type` to `LandParcel`.

## Checks
- validate (elephant-cli 2.12.0 `transform --embed-captures` + `validate`, live manifest, harness writes the Seed
  parcel as Transform's packager does): failed parcels 46/48 valid (were 0/48; the old handler reproduces Transform's
  exact single finding); 63/65 of the sample. The 2 left are UNIT_REQUIRED_NOT_FOUND (below).
- CAR validate: 63/63 pass.
- check-county (`repair-county.mjs` on the sample's Seed text): 4/4 PASS. The shared rules give NO_HOUSE_NUMBER for the
  48 street-only addresses; the handler writes them with `street_number` null through its existing option A path
  (decision of 18 Dec, #981), unchanged by this fix. 1 parcel (shared street address) is "county-wide rule not
  applied" in the sample pass: the handler uses the split's county-wide home count.
- sync --check: `_shared` 284 copies current; `duval/bulk/sync-address.mjs --check` current.
- property IDs / Seed: the handler writes only the County group; the Seed (`address.json`, `parcel.json`) comes from
  the split zip unchanged.
- determinism: 65/65 outputs byte-identical over two runs.
- counts: 65 sample site addresses = 63 repaired + 2 reasons.
- `node --test duval/bulk/test/*.test.mjs`: 43/43.

## County change
- `duval/bulk/handler.js`: `TYPE` maps DOR 00, 09, 10, 40, 70 to `LandParcel` (comment explains why).
- `duval/bulk/test/handler.test.mjs`, `duval/bulk/README.md`: the vacant / common-area cases.
- Branch `county-pipeline-repair/duval-fl`, base `main` (has `_shared/address-repair`).

## Reasons
- UNIT_REQUIRED_NOT_FOUND (2): a condominium (DOR 04) whose roll site record has no unit; a single-family parcel whose
  street address the roll gives to more than one home, with no unit in its 00004 record. Both need a person's decision.

## Rules gaps
None.

## Next
Review and merge; the fix is already live in Transform (see the pull request).
