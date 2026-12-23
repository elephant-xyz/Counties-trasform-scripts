# virginia-beach-va permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| virginia-beach-va-city-arcgis-building-permits | arcgis | passed | 3/3 | Newest issue date in the layer is 2026-10-30 (refresh lag); the 3 tested permits came from the 364-day window. |
