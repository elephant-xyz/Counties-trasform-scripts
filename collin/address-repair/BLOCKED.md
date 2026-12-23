# collin-tx: blocked (county-pipeline-repair, run 34a18b2a-407a-4a2a-9296-d945b317f4e1, loop 1, 2026-12-23)

Note: this branch is from an earlier run and predates main. The live handler is `collin/bulk/handler.js` on main
(county-archive-collin-tx-to-elephant-county 2.0.8, built from 5851d354; unchanged on main 6dd932f3). No change to it
was made in this run.

## What fails
17,929 failed parcels, all `ApiGateway.422 InvalidMappingOutput`: `/relationships missing required property
'property_has_address'` (County #240). Reproduced with the live handler and elephant-cli 2.13.1 on 50 parcels
(transform/validate/hash) and on all 17,929 through `buildGroup`: none writes `property_has_address`, because the
handler writes a site address only when it can do so without inventing data.

## Why no scripts fix
| Cause | Parcels | Owner |
|---|---|---|
| No situs address anywhere in the county data (roll, GIS, legacy export) | 11,583 | county task owner: approve leaving out (`NO_ADDRESS_IN_SOURCE`) |
| Unimproved state category A accounts (typed SingleFamily) with a street but no house number | 4,051 | decision: type them as land like unimproved E/O, or lexicon change (`NEEDS_DECISION`) |
| Improved parcels with a street but no house number (lexicon requires one off land) | 1,226 | decision: lexicon change (`NEEDS_DECISION`) |
| Plano lettered streets (`N AVE`, `E PL`): lexicon #240 street_name refuses a lone N/S/E/W | 253 | lexicon owner (`OUT_OF_SCOPE_CHANGE`) |
| Shared address rules disagree with the roll's parts (LP, PK, DRAW, 'ROW', PRIVATE ROAD n, NORTH STAR, 17TH ST without a number, intersections) | 816 | shared rules owner (`RULES_GAP`) |

Asana: county task "county-pipeline-repair: collin-tx" (gid 1221795373615021), one subtask per row.
