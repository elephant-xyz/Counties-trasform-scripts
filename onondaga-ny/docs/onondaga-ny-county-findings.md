# Onondaga County, NY: County group findings

- Source: `https://services6.arcgis.com/EbVsqZ18sv1kVJ3k/arcgis/rest/services/NYS_Tax_Parcels_Public/FeatureServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `31560102300000010040010000`, `31380302800000010320000000`, `31540110200000030090000000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services6.arcgis.com/EbVsqZ18sv1kVJ3k/arcgis/rest/services/NYS_Tax_Parcels_Public/FeatureServer/1/query?fips=36067`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `PROP_CLASS` |
| `year_built` | `YR_BLT` |
| `living_area` | `SQFT_LIVING` |
| `acres` | `ACRES`, `CALC_ACRES` |
| `tax_year` | `ROLL_YR` |
| `land_value` | `LAND_AV` |
| `assessed_value` | `TOTAL_AV` |
| `deed_book` | `BOOK` |
| `deed_page` | `PAGE` |
| `owner` | `PRIMARY_OWNER`, `ADD_OWNER` |
| `mail_street` | `MAIL_ADDR` |
| `mail_city` | `MAIL_CITY` |
| `mail_state` | `MAIL_STATE` |
| `mail_zip` | `MAIL_ZIP` |
| `situs` | `PARCEL_ADDR` |
| `situs_zip` | `LOC_ZIP` |
| `market_value` | `FULL_MARKET_VAL` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `COUNTY_NAME`, `MUNI_NAME`, `SWIS`, `PRINT_KEY`, `SBL`, `CITYTOWN_NAME`, `CITYTOWN_SWIS`, `LOC_ST_NBR`, `LOC_STREET`, `LOC_UNIT`, `ROLL_SECTION`, `FRONT`, `DEPTH`, `SQ_FT`, `SCHOOL_CODE`, `SCHOOL_NAME`, `SEWER_TYPE`, `SEWER_DESC`, `WATER_SUPPLY`, `WATER_DESC`, `UTILITIES`, `UTILITIES_DESC`, `BLDG_STYLE`, `BLDG_STYLE_DESC`, `HEAT_TYPE`, `HEAT_TYPE_DESC`, `FUEL_TYPE`, `FUEL_TYPE_DESC`, `NBR_KITCHENS`, `NBR_FULL_BATHS`, `NBR_BEDROOMS`, `USED_AS_CODE`, `USED_AS_DESC`, `AG_DIST_CODE`, `AG_DIST_NAME`, `PO_BOX`, `ADD_MAIL_ADDR`, `ADD_MAIL_PO_BOX`, `ADD_MAIL_CITY`, `ADD_MAIL_STATE`, `ADD_MAIL_ZIP`, `GRID_EAST`, `GRID_NORTH`, `MUNI_PARCEL_ID`, `SWIS_PRINT_KEY_ID`, `SPATIAL_YR`, `OWNER_TYPE`, `NYS_NAME`, `NYS_NAME_SOURCE`, `DUP_GEO`, `GFA`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
