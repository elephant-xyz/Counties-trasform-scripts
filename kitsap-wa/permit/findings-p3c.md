# kitsap-wa permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| kitsap-wa-county-dcd-permits-arcgis | arcgis | passed_partial | 1/3 | Partial: the layer prints Kitsap account-style parcels (e.g. 352501-1-104-2008) while the county id is the WA statewide PARCEL_ID_NR (035-352501-1-104-2008); no id is composed. 1 of 3 linked by exact SITUS_ADDRESS; 2 (one commercial address, two TCO records) match no parcel. |
