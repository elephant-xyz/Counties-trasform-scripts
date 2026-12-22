# Address repair: clark-nv — BLOCKED (NEEDS_DECISION), System loop 1, 2026-12-22

Asana: county-pipeline-repair: clark-nv (task 1221766338073408), subtask NEEDS_DECISION (1221766355187584).

## Failure
195,128 failed items, all Transform split zips of `runs/elephant-splits/clark-nv-full-e45cbcd4-20261222`
(no `county-archive-clark-nv-bulk` versions, so they ran on `county-archive-clark-nv-to-elephant-county` 1.0.6).
Every sampled cause: `ApiGateway.422` `InvalidMappingOutput`, `/relationships missing required property 'property_has_address'`.

## Why blocked
- Live 1.0.6 handler sha256 `db1f54096cf62c8a17a4ba0102a7ac637a5f2557b68cc63ac09917454593d457` is rebuilt by no
  candidate commit (county-release.mjs, every runtime revision) and equals no plain handler file in any commit of
  any branch here: no baseline to compare with or roll back to.
- county-pipeline-configuration names `bulk/handler.js` for clark-nv; at main `fdfb2165` it fails these inputs with
  `captures.json lists no recipe` (the recipe is inline), while `clark/bulk-atlas/handler.js` reproduces Transform's
  finding. The configured producer looks stale.
- Transform's County schema (data group `bafkreifo227rf7uszi5uxiaitw5hnzjrr7luid7yp7i5lize37i3culcgq`) is in neither
  the live lexicon manifest nor the configuration's schema-cache snapshot, so a fix could not be validated as Transform does.

## Root cause (for the fix once decided)
`clark/bulk-atlas/handler.js` deletes `property_has_address` when the Seed address has no `unnormalized_address`.
300 random failed parcels: every Seed address null or a bare `0, <CITY>, NV`; 150 have a situs in their
`captures/assessor.html` row (Assessor extract `strno`/`strname`/`strtype`/`City`), which the handler only reads for
units today; about 117 have no extract row or no street (no address in the county data: NO_ADDRESS_IN_SOURCE after the fix).
Proposed: when the Seed has no text, parse the extract situs with the shared `parseAddress` (no own rules).
