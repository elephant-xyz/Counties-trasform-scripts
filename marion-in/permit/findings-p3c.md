# marion-in permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| marion-in-lawrence-esuite | esuite | passed (final 2026-12-17, see #956) | 3/3 (P3c run was 2/3) | Partial 2/3: bulk eSuite list (3277 permits, all types, 94 requests). 2 of 3 linked by exact prop_add in the Indiana statewide layer (county format 49-..). Permit 2019-00000593 has an empty Parcel (the fixed reader, #925, now reads it as none) and its unit address '11725 FOX RD #C' has no exact match. |
