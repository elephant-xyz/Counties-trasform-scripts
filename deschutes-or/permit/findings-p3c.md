# deschutes-or permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| deschutes-or-bend-permit-applications-arcgis | arcgis | passed | 3/3 | Bend city site robots.txt names ClaudeBot but disallows only wp-admin/calendar paths (rule gap on the city web host); the ArcGIS Online host is separate and open. Quinlen to confirm. |
