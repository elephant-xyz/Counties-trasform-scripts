# milwaukee-wi permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| milwaukee-wi-wauwatosa-energov | energov | passed | 3/3 | parcelPattern now Milwaukee's real PARCELID format (10 digits, all 280,676 rows); links unchanged (3/3). |
