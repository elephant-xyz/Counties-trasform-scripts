# Douglas County, NE: County group findings

- Source: `https://giscat.ne.gov/Enterprise/rest/services/StatewideParcelsExternal/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0100120000`, `0100580012`, `0100700002`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live on the run).
- Heartbeat: County, `https://giscat.ne.gov/Enterprise/rest/services/StatewideParcelsExternal/FeatureServer/0/query?fips=31055`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Situs_Address` |
| `situs_zip` | `Ph_Zip5` |
| `legal` | `Legal_Description` |
| `acres` | `GIS_Acres` |
| `year_built` | `BuildingYear` |
| `living_area` | `ImpSF` |
| `land_value` | `Land_Value` |
| `building_value` | `Improvements_Value` |
| `assessed_value` | `Total_Assessed_Value` |
| `sale_date` | `Sales_Date` |
| `sale_price` | `Sales_Value` |
| `instrument` | `Source_Document` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `State_PID`, `Ph_Rd_Num`, `Ph_Pre_Dir`, `Ph_Rd_Name`, `Ph_Rd_Type`, `Ph_Suf_Dir`, `Ph_City`, `Ph_State`, `Ph_Zip4`, `Ph_Full_Address`, `GeoCode`, `Twn`, `Sect`, `Rng`, `Rng_Direction`, `Qrt`, `Acres_Deeded`, `Subdivision`, `County_ID`, `ASSRLOC`, `Other_Impr_Value`, `Ag_Land_Value`, `Classification_Code`, `Property_Parcel_Status`, `Property_Parcel_Type`, `Zoning`, `Location`, `City_Size`, `Parcel_Size`, `Property_SubClass`, `Irrigation_Type`, `Ownership_Type`, `TAXDIST`, `School_District`, `School_District_Name`, `Sale_Useability`, `CAMAUpdate`, `ShapeUpdate`, `Parcel_URL`, `RCN`, `QualImp`, `CondImp`, `Neighborhood`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
