# marion-in permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| marion-in-lawrence-esuite | esuite | passed_partial | 2/3 | Partial: bulk eSuite list (3277 permits, all types, 94 requests). 2 of 3 linked by exact prop_add in the Indiana statewide layer (county format 49-..). One page has an empty Parcel and the shared eSuite reader returns the next label ('Description') as the parcel; parcelPattern (Marion parcel_id format) rejects it. Reader fix for P2's _shared/permit-esuite: treat a label as no parcel. |
