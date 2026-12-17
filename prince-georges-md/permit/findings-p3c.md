# prince-georges-md permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| prince-georges-md-permits-2013-open-data | socrata | unlinked | 0/3 | Unlinked: no parcel number in the dataset and street_address omits the street type (e.g. '7601 ALLENTOWN'), so no exact match in MD iMAP ADDRESS (JURSCODE PRIN). The dataset also mixes health/well permits with building permits. |
