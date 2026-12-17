# Columbia County, GA: County group findings

- Source: `https://gis.columbiacountyga.gov/host/rest/services/PublicAccess/LandData/FeatureServer/1003/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `074C060J`, `054A031`, `054A033`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.columbiacountyga.gov/host/rest/services/PublicAccess/LandData/FeatureServer/1003/query?fips=13073`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Tax_Legal_Description1`, `Tax_Legal_Description2`, `Tax_Legal_Description3` |
| `year_built` | `Tax_Actual_Year_Built` |
| `acres` | `Tax_Deed_Acreage`, `GIS_Calculated_Acres` |
| `land_value` | `Tax_Land_Value` |
| `building_value` | `Tax_Improvement_Value` |
| `market_value` | `Tax_Total_Value` |
| `sale_date` | `Tax_Last_Sale_Date` |
| `sale_price` | `Tax_SaleAmount` |
| `deed_book` | `Tax_Deed_Book` |
| `deed_page` | `Tax_Deed_Page` |
| `owner` | `Tax_OwnerName1` |
| `mail_street` | `Tax_Mailing_Address1` |
| `mail_city` | `Tax_Mailing_City` |
| `mail_state` | `Tax_Mailing_State` |
| `mail_zip` | `Tax_Mailing_Zipcode` |
| `situs` | `Tax_Physical_Address` |
| `use_code` | `Tax_Land_Code` |
| `use_desc` | `Tax_Property_Use` |
| `living_area` | `Tax_Total_Finished_Area` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Tax_OwnerName2`, `Tax_Improvement_Description`, `Tax_Neighborhood_Code`, `Tax_Total_Buildings`, `Tax_Impervious_Surface`, `Tax_Pool_Flag`, `Tax_Lot_Description`, `Tax_Square_Foot_Lot`, `Tax_Conservation_Use_Flag`, `Tax_Conservation_Use_Acreage`, `Tax_Deed_Year`, `Tax_SaleInstrument`, `Tax_Plat_Book`, `Tax_Plat_Page`, `Tax_Street_Light_Amount`, `Tax_MobileHome_Num`, `Method`, `Tax_Bedrooms`, `Tax_Bath`, `Tax_HalfBath`, `Tax_Number_Rooms`, `Tax_Last_Updated`, `last_edited_date`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
