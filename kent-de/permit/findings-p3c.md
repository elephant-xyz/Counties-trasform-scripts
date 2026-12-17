# kent-de permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| kent-de-delaware-firstmap-permits | arcgis | passed | 3/3 | Passed 3/3 with cfg.addressLookup (#871): the parcel printed in Kent's format (e.g. 7-00-11204-01-7900-00001) takes its site address (LOCATION) from Kent County's own parcel layer (gis.kentcountyde.gov, the layer kent-de county.js reads). Before: unlinked 0/3 (no site address). The layer still has no permit number (OBJECTID stands in) and year-only dates (P_YEAR). |
