# Western Connecticut Planning Region County, CT: County group findings

- Source: `https://services3.arcgis.com/3FL1kr7L4LvwA2Kb/arcgis/rest/services/Connecticut_CAMA_and_Parcel_Layer_2025/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `73070-W 012 7368`, `08980-1000`, `08980-100002`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services3.arcgis.com/3FL1kr7L4LvwA2Kb/arcgis/rest/services/Connecticut_CAMA_and_Parcel_Layer_2025/FeatureServer/0/query?fips=09190`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `State_Use` |
| `use_desc` | `State_Use_Description` |
| `zoning` | `Zone` |
| `year_built` | `AYB` |
| `living_area` | `Living_Area` |
| `acres` | `Land_Acres` |
| `land_value` | `Assessed_Land` |
| `building_value` | `Assessed_Building` |
| `assessed_value` | `Assessed_Total` |
| `sale_date` | `Sale_Date` |
| `sale_price` | `Sale_Price` |
| `owner` | `Owner`, `Co_Owner` |
| `mail_street` | `Mailing_Address` |
| `mail_city` | `Mailing_City` |
| `mail_state` | `Mailing_State` |
| `mail_zip` | `Mailing_Zip` |
| `situs` | `Location_1` |
| `situs_city` | `Property_City` |
| `situs_zip` | `Property_Zip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Town_Name`, `Location`, `Parcel_ID`, `Parcel_Type`, `Unit_Type`, `Link`, `Collection_year`, `Editor`, `Editor_Comment`, `Edit_Date`, `link_1`, `Pre_Yr_Assessed_Total`, `Appraised_Land`, `Appraised_Building`, `Appraised_Outbuilding`, `Valuation_Year`, `EYB`, `Model`, `Condition`, `Effective_Area`, `Total_Rooms`, `Number_of_Bedroom`, `Number_of_Baths`, `Number_of_Half_Baths`, `Prior_Sale_Date`, `Prior_Book_Page`, `Prior_Sale_Price`, `Occupancy`, `FIPS`, `COG`, `Full_Address`, `Full_Mailing`, `SHAPE__Area`, `SHAPE__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
