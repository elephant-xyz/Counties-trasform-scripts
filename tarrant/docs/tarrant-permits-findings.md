# Tarrant County, TX (building permits, FORT WORTH AND ARLINGTON ONLY): conversion findings

PARTIAL COVERAGE: City of Fort Worth (permits filed 2001-06 to 2026-11) and City of Arlington (a ROLLING THREE-YEAR
WINDOW, 2023-11 to 2026-11: older Arlington permits are absent from the source, and later refreshes only add new ones);
together about 62% of the county (43% + 19%, 2020 population). Not covered: unincorporated Tarrant County and the other
cities. Separate `property_improvement` group for TX/tarrant.

Sources, fetched 2026-11-16 with repair/permits/fetch-arcgis.mjs (layers unchanged during the fetches); neither states
terms:
- Fort Worth https://services5.arcgis.com/3ddLCBXe1bRt7mzj/arcgis/rest/services/CFW_Open_Data_Development_Permits_View/FeatureServer/0, 1,624,312 rows.
- Arlington https://gis2.arlingtontx.gov/agsext2/rest/services/OpenData/OD_Property/MapServer/1, 18,570 rows (with points).

## What is written

Not permits: Fort Worth Design Review records 3,547; Arlington CO folders (certificates of occupancy) 4,689.

## Join (decision 2026-11-16)

Computed by repair/tarrant-tx-permits/prepare-join.py into source/joined.ndjson.gz (each row keeps its join_method), TAD
account = the County group's id:
- Fort Worth: exact address only (Addr_No + direction + street + suffix, + ZIP; ZIP-less key only when it names one
  account). A match whose TAD situs city is not FORT WORTH is rejected (5,821; 5,084 of them "TARRANT COUNTY", i.e.
  unincorporated / extraterritorial). Fort Worth's own points (Location_1, 1.4% of rows) were used only as a check: where
  both named one account they differed for 10.0%, but the address equals TAD's situs and the point lies on the next lot
  (median 12 m), i.e. geocoding error, not an address false match (repair/tarrant-tx-permits/address-join.json).
- Arlington: address naming exactly one account, else the layer's point inside exactly one TAD parcel polygon
  (join_method 'point'; error estimate 1.46% neighbouring lot where both named one account); points in no parcel or in
  several rejected. Point-joined permits: convert-full/point-joined.ndjson.gz.

| | permits |
|---|---|
| Fort Worth permits | 1,620,765 |
| - joined by address | 1,240,662 |
| - no account at the address | 319,396 |
| - address shared by several accounts | 45,811 |
| - account outside Fort Worth (rejected) | 5,821 |
| - no address | 9,075 |
| Arlington permits | 13,881 |
| - joined by address | 10,492 |
| - joined by point (inferred) | 2,843 |
| - point in several parcels | 481 |
| - point in no parcel | 65 |
| **written** | **1,253,997 (76.71%)** on 237,543 parcels |

237,543 of 237,543 permit parcels have the same property ID as the County group's exported tables.

## Provenance

source_http_request = the page request (OBJECTID range) that returned the row. request_identifier: Fort Worth Unique_ID
(unique; Permit_No repeats across sub-permits); Arlington "<FOLDERYEAR>-<FOLDERSEQUENCE>-<FOLDERTYPE>" (+ "#oid<OBJECTID>"
for 39 repeats). Live check 2026-11-16: Fort Worth 25 random permits, 25 exactly one equal row with unchanged OBJECTID,
all 25 recorded page requests replayed unchanged (live-check-fortworth.json); Arlington the same, 25 of 25 and 25 of 25 (live-check-arlington.json).

## Field coverage

| Source | Lexicon | Note |
|---|---|---|
| FW Permit_Type / Permit_SubType | improvement_type / improvement_action | Plumbing, Electrical, Mechanical, Residential / Commercial Building, Accessory = GeneralBuilding, Urban Forestry = VegetationRemoval, Grading = SiteDevelopment; New / Remodel (Alteration) / Addition |
| FW Current_Status | improvement_status | Finaled / Complete = Completed; Issued / Approved = Permitted; Pending / Plan Review / ... = Planned; Void / Withdrawn / Denied = Cancelled; Hold = OnHold; Expired / Closed = null |
| FW File_Date | application_received_date | |
| FW Status_Date | final_inspection_date | only when the status is Finaled / Complete; the layer has no issue date |
| AR FOLDERTYPE / SUBDESC / WORKDESC | improvement_type / improvement_action | RP residential, CP commercial, FE fence, SW pool, SI sign (type null) |
| AR STATUSDESC | improvement_status | Finaled = Completed; Issued / TCO / Pending Inspection = Permitted; Void / Denied / Revoked = Cancelled |
| AR ISSUEDATE / FINALDATE | permit_issue_date / final_inspection_date | Central time calendar date |
| FW Owner_Full_Name, AR NameofBusiness | not copied | |
| descriptions, values, lot / block / legal text, use, units, square feet | not mapped | no lexicon field |

## Conversion (2026-11-16)

transform 19 min, hash 42 min, CAR validate 11 min (0 errors of every kind), export-tables 1.5 min. CAR 1.63 GB, root
baguqeerahcobnmca44etjkstsisykasevkbn2uvdsmito6aow4qysxjipsua; tables root
baguqeera5zgstnxyvwiwxxn7sr3hnpnejqeczg7qpt7arfxk3x5thlbvgfwq. property_improvement 1,253,997 =
property_has_property_improvement 1,253,997; 237,543 property rows, 237,543 distinct IDs; no contractor rows.
