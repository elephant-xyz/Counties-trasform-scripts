# Chatham County, GA: County group findings

- Source: `https://pub.sagis.org/arcgis/rest/services/OpenData/Parcels/MapServer/27/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `20743 03046`, `10012 01014L`, `10014 01033`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://pub.sagis.org/arcgis/rest/services/OpenData/Parcels/MapServer/27/query?fips=13051`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Legal_Description` |
| `use_code` | `Property_Use` |
| `year_built` | `YearBuilt` |
| `acres` | `Acres` |
| `land_value` | `FMV_Land` |
| `building_value` | `FMV_Building` |
| `market_value` | `FairMarketValue` |
| `assessed_value` | `Total_Assessment` |
| `sale_price` | `Sale_Price` |
| `deed_book` | `Sale_Book` |
| `deed_page` | `Sale_Page` |
| `owner` | `Owner` |
| `mail_street` | `Mailing_Address` |
| `mail_city` | `Mailing_City` |
| `mail_state` | `Mailing_State` |
| `mail_zip` | `Mailing_Zip` |
| `situs` | `PropAddress_Full` |
| `situs_city` | `PropAddress_City` |
| `situs_zip` | `PropAddress_Zip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Owner2`, `PropAddress_Num`, `PropAddress_PreDir`, `PropAddress_StreetName`, `PropAddress_StreetType`, `PropAddress_PostDir`, `PropAddress_UnitType`, `PropAddress_UnitNum`, `PropAddress_State`, `Municipality`, `Nbhd_Code_BOA`, `Effective_YB`, `Sale_YY`, `Sale_MM`, `Sale_DD`, `Sale_Quality`, `Commercial_Cat`, `StephensDay_BYV`, `StephensDay_BYV_CPI`, `District_Lighting`, `District_Transit`, `District_DryTrash`, `District_EnterpriseZone`, `District_TAD`, `Land_Use_1`, `Land_Use_2`, `Land_Use_3`, `Land_Use_4`, `Land_Frontage_1`, `Land_Frontage_2`, `Land_Frontage_3`, `Land_Frontage_4`, `Land_Units_1`, `Land_Units_2`, `Land_Units_3`, `Land_Units_4`, `Land_Type_1`, `Land_Type_2`, `Land_Type_3`, `Land_Type_4`, `Date_Updated`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
