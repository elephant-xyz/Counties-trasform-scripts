# Beaver County, PA: County group findings

- Source: `https://gis.beavercountypa.gov/server/rest/services/InfoAtlas/Parcels_with_Owner/MapServer/22/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `581010139P00`, `600180107000`, `600290395000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.beavercountypa.gov/server/rest/services/InfoAtlas/Parcels_with_Owner/MapServer/22/query?fips=42007`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Property_Description1`, `Property_Description2` |
| `use_desc` | `Landuse` |
| `year_built` | `Year_Built` |
| `acres` | `Total_Acres`, `GIS_Ac` |
| `land_value` | `Land_Mark_Value` |
| `building_value` | `Building_Mark_Value` |
| `market_value` | `Total_Mark_Value` |
| `assessed_value` | `Total_Value` |
| `sale_date` | `Sale_Date` |
| `sale_price` | `Sale_Amount` |
| `deed_book` | `Book` |
| `deed_page` | `Page` |
| `owner` | `Owner_Name1`, `Owner_Name2` |
| `mail_street` | `Mail_Address` |
| `mail_city` | `Mail_City` |
| `mail_state` | `Mail_State` |
| `mail_zip` | `Mail_Zipcode` |
| `situs_number` | `Location_Number` |
| `situs_street` | `Location_Street` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `STF`, `COF`, `MCF`, `MCN`, `IN_DATE`, `Current_Owner_ID`, `Parcel_ID`, `Note1`, `Land_Value`, `Building_Value`, `Neighborhood_Name`, `School_District`, `CleanGreen`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
