# olmsted-mn permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| olmsted-mn-county-planning-records-arcgis | arcgis | unlinked | 0/3 | Unlinked: the 3 newest records (by RECORD_ID) are address-assignment and planning records with no PARCEL and no or unmatched address; building records do carry PARCEL in county_pin format (e.g. 631531038253). The arcgis reader has no record-type filter, so this needs a where option (or a different order) before it links. |
