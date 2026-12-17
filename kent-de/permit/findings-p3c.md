# kent-de permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| kent-de-delaware-firstmap-permits | arcgis | unlinked | 0/3 | Unlinked: FirstMap layer (Office of State Planning Coordination) prints the parcel in Kent's format (e.g. 7-00-11204-01-7900-00001) but no site address, and the Seed needs one; the pipeline's lookup goes address -> parcel only. No permit number (OBJECTID stands in) and year-only dates (P_YEAR). Listed with the new shared arcgis where (COUNTY = 'Kent County') and idType number. |
