# Address repair: mecklenburg-nc   (2026-12-22, rules: synced block of main 05333bbf, elephant-cli build e22d8521 `package`, Counties-trasform-scripts mecklenburg@9b69c5bf)

## Verdict
Ready for review. Not live: Transform's active `county-archive-mecklenburg-nc-to-elephant-county` 2.0.7 (sha256 8177a840…)
is no build of any commit or runtime revision found, so there is no rollback baseline (`NO_BASELINE`).

## Source
- System repair loop 1 (invocation cddd19c0): 27,037 failed parcels, all `mecklenburg-nc`, all
  `ApiGateway.422 InvalidMappingOutput: /relationships missing required property 'property_has_address'`.
- Inputs: the 27,037 Transform split zips (`runs/elephant-splits/spl-b319f722…/outputs/zips/`, 251 MB).
- Producer: package handler `mecklenburg/bulk/handler.js` (config/transforms.json), built with `county-release.mjs handler`.

## Before/after (all 27,037 failed parcels, handler run in Node, property_has_address written or the shared-rules reason)
| | main 05333bbf | this branch |
|---|---|---|
| linked | 6,871 | 8,753 |
| UNIT_REQUIRED_NOT_FOUND | 12,875 | 12,876 |
| NO_HOUSE_NUMBER | 6,044 | 4,144 |
| UNPARSEABLE | 854 | 864 |
| SCHEMA_PATTERN_FAIL | 393 | 400 |

## Checks
- `node --test mecklenburg/bulk/test/*.test.mjs`: 30/30 (one new test). `_shared/address-repair` tests 34/34,
  `sync.mjs --check` 284 copies 0 stale, `mecklenburg/bulk/sync-address.mjs --check` current.
- `elephant-cli package --embed-captures` (build e22d8521, offline cache of today's lexicon) on 150 gained + 50
  already-linked failed parcels: the `property_has_address` finding is gone on all 150, no new finding. Every parcel,
  with either handler, also gets three findings this CLI build raises against today's lexicon (`address_has_parcel`
  unexpected, the `property_has_source_http_request` target pattern) that Transform did not report; they are the same
  on both handlers.
- Records (`count-records.mjs`, main vs branch) on those 200 and 11 parcels that did not fail: only `property`
  changes (`property_type` → LandParcel, nothing else), plus the new `address_1` and its link on the gained
  parcels; 58 of 61 unaffected parcels identical. `--protected-links`: no drop. Repeat runs identical (20 parcels).
- Seed: the handler does not write the Seed; unchanged.

## County change
`mecklenburg/bulk/handler.js`: a parcel the county flags vacant (`vacorimprov` VAC) with no building row and no building
value is a LandParcel (condominiums excepted), so option A links its street-only site address. build_status stays
VacantLand, the land use stays in property_usage_type. Branch `county-pipeline-repair/mecklenburg-nc`, base main.

## Reasons left (need a person, see the Asana task)
- UNIT_REQUIRED_NOT_FOUND 12,876: condos (`condo_town_flag` 1, land use CONDOMINIUM) whose Seed text and master
  address points have no unit.
- NO_HOUSE_NUMBER 4,059 improved non-land parcels: the county's site text is only a street.
- Rules gaps 1,349: e.g. `HERITAGE RIDGE LP`, `FOREST DR (2)`, `PLAZA RD EXT`, `JAMES WALK AL`, `E W T HARRIS BV`,
  `J W CLAY BV`, `N C 73 HY`, `SOUTHWEST BV`.

## Next
A person reviews and merges; the handler is rebuilt and released; a new county-pipeline run converts the county again.
