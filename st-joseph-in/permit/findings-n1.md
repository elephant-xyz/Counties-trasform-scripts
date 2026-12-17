# st-joseph-in permit sources (N1, 2026-12-17)

Tested with the local test host (3 permits from the newest windows) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| st-joseph-in-county-sjcgis-active-permits | arcgis | passed (final 2026-12-17, see #960) | 3/3 (N1 run was 2/3) | SJCGIS `active_permits_gdb2` layer 1 (`active_permits_table`: PermitNumber, PermitDate, PermitType, Address, PIN; 1380 rows, PermitDate 2026-11-02 to 2026-11-30 on 2026-12-17). Layer 0 is parcel polygons only. PIN is the county key number (018-2153-5666), not the state parcel_id the St. Joseph County transform keys on (71-NN-NN-NNN-NNN.NNN-NNN), so it is not used; permits link only by a unique exact street line in the Indiana statewide parcel layer (`prop_add`, county_fips 18141). 2 of 3 linked (25636 LAYTON RD, 11191 CLEVELAND RD); 411 COTTAGE GROVE AVE matched no `prop_add` (that layer often omits the street suffix). The Seed address has no city: the table prints none. |
