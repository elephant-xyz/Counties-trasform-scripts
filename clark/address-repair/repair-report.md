# Address repair: clark-nv   (2026-12-23, rules main 0ff8dd66 + master sha256 f978b740…, elephant-cli 2.13.1, Counties-trasform-scripts clark/bulk-atlas/handler.js@county-pipeline-repair/clark-nv)

## Verdict
Fix ready for review. Not released in Transform: the go-live gate needs every failed parcel to pass, and most of
them have no site address in the county data (Asana task "county-pipeline-repair: clark-nv").

## Source
- Producer: `clark/bulk-atlas/handler.js` (package handler of `clark-nv` in county-pipeline-configuration
  `config/transforms.json`); live as `county-archive-clark-nv-to-elephant-county` 1.0.9, built from main `0ff8dd66`
  (sha256 `8a3c120e…`, rebuilt byte for byte).
- Inputs: the 133,958 failed split zips of `runs/elephant-splits/clark-nv-full-e45cbcd4-20261222/outputs/zips/`
  (System run 562071d1, loop 1), about 4 KB each, all readable.

## Failure
`ApiGateway.422` `InvalidMappingOutput`: `/relationships missing required property 'property_has_address'` (County #240).
The handler writes no site address link when the Seed text cannot be repaired by the shared rules.

## Before/after (all 133,958 failed parcels, both handlers run in node; agrees with elephant-cli on 450 of them)
| Class | Parcels |
| --- | --- |
| Pass with the live handler already (rerun passes) | 12 |
| Pass with this fix: placeholder Seed text (`0, <CITY>, NV`) and a situs in the county's own pages | 1,840 |
| No site address anywhere in the county data (no Assessor row or no situs, Accela address blank or `0`, no address point) | 130,036 |
| Situs without a house number on a property that is not a `LandParcel` (mostly `VacantLand`) | 1,324 |
| Situs of a unit-type property (`Unit` or a condominium estate) with no unit in any source | 628 |
| Two or more different situs among the parcel's address points | 117 |
| Shared rules refuse the situs (`E N LAMB BLVD`, `SCHEMA_PATTERN_FAIL`) | 1 |

Sample (30 parcels: 12 fixed, 10 unchanged working parcels, 8 still failing): fill counts in `after.json`.

## Checks (sample of 30)
- validate (County `bafkreihzb2qg…`): 22 pass; the 8 that fail are the expected no-address/unit/no-number parcels,
  failing the same way with the live handler.
- hash: 22 packed under 2 MiB; county CAR of the 22 validates (0 errors).
- check-county.mjs: PASS (i)–(iv). sync-address.mjs --check and sync.mjs --check: current.
- parcel identifiers: one per group, equal to the input's. No Seed output.
- determinism: two runs, hash.csv and county.car byte-identical.
- No data lost (count-records.mjs, 12 fixed + 20 unchanged parcels): no record missing; added only the site
  address, its `property_has_address` and its source link. `--protected-links`: no drops.
- 10 working parcels not in the failed list (every 81,838th name): hash-results.csv and group.car byte-identical.

## County change
`clark/bulk-atlas/handler.js`, `repairSiteAddress`: when the Seed text cannot be repaired, try the county's own
situs (`countySitus`: Assessor extract, else the one active address point), as already done for a Seed with no text.
A repairable Seed address is never replaced. Test added in `clark/bulk-atlas/test/handler.test.mjs`.
Branch `county-pipeline-repair/clark-nv`, main merged in; base main.

## Reasons (sample)
NO_ADDRESS_TEXT 3, NO_HOUSE_NUMBER 2 (`reasons.csv`).

## Rules gaps
`4380 E N LAMB BLVD` (14005317012): the shared rules give `SCHEMA_PATTERN_FAIL`.

## Next
A person reviews and merges this pull request; the handler is released (or made live by the agent once the other
problems in the Asana task are decided); a county-pipeline run converts the parcels again.
