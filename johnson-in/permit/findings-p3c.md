# johnson-in permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| johnson-in-bargersville-energov | energov | passed_partial | 1/3 | Partial: 1 of 3 linked by printed parcel (county format 41-04-27-043-012.000-039). A DEMO permit prints no parcel and its address (5250 N 625 W) has no exact prop_add match; a UTIL permit prints a parcel but no site address for the Seed. parcelPattern now Johnson's real parcel_id format (41-NN-NN-NNN-NNN.NNN-NNN or 19 digits); links unchanged. |
