# olmsted-mn permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| olmsted-mn-county-planning-records-arcgis | arcgis | passed_partial | 2/3 | Partial 2/3 after adding where RECORD_TYPE_GP = 'Building' (shared arcgis where, county-scripts #137) and the real parcel format (^\d{12}$, MnGeo county_pin). One well permit (O26-0004WD) prints a parcel but no site address for the Seed. |
