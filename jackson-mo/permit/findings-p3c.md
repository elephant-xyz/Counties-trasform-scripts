# jackson-mo permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| jackson-mo-raytown-energov | energov | passed_partial | 2/3 | Partial: only 2 permits with an Issue date in 2025-12-17..2026-12-16 answer the EnerGov search (portal sorts/filters by Issue date); both transformed and linked by the printed parcel (county PARID format). |
