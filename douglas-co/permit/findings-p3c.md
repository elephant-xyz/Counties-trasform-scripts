# douglas-co permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| douglas-co-county-opendata-arcgis | arcgis | passed_partial | 2/3 (final 2026-12-17, see #957; P3c run was 1/3) | Partial: the layer prints no parcel number; 1 of 3 linked by a unique exact street line in the Colorado public parcels layer (countyName Douglas, county format 12 digits); 2 Highlands Ranch commercial addresses have no matching situsAdd (many Douglas rows have a null situsAdd). |
