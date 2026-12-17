# genesee-mi permit sources (N1, 2026-12-17)

Tested with the local test host (3 permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| genesee-mi-county-gcmpc-arcgis | arcgis | passed | 3/3 | GCMPC `Building_Permits_Current_Year` (397 rows, all 2021, last edited 2021-08-12: a static archive). Permit number (Permit__), category, street address (number, street, suffix), Parcel_ID in Genesee's format on every row (^NN-NN-NNN-NNN$), value. No day date (Year and a Month label only), so no permit date is written. Permit__ repeats across local units, so OBJECTID is the request id. City and ZIP are blank on almost every row, so the Seed address is street plus state. genesee-mi has no county (parcel) transform yet, so these Seeds cannot be joined to county data until one exists. The 2015-2019 (`Building_Permits_WFL1`) and 2020 (`Building_Permits_2020`, adds Date_Input) layers have other field names and are not wired. |
