# Henrico County, VA: County group findings

- Source: `https://portal.henrico.gov/mapping/rest/services/Layers/Tax_Parcels_and_CAMA_Data_External/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `753-765-5239`, `842-682-5856`, `732-756-7281`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://portal.henrico.gov/mapping/rest/services/Layers/Tax_Parcels_and_CAMA_Data_External/FeatureServer/0/query?fips=51087`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESCRIPTION` |
| `subdivision` | `SUBDIVISION_NAME` |
| `use_code` | `USE_CODE` |
| `use_desc` | `USE_DESCRIPTION` |
| `year_built` | `YEAR_BUILT` |
| `units` | `NUMBER_UNITS_APARTMENT` |
| `acres` | `ACREAGE`, `PARCEL_ACREAGE` |
| `tax_year` | `TAX_YEAR` |
| `land_value` | `LAND_VALUE_CURRENT` |
| `building_value` | `IMPROVEMENTS_VALUE_CURRENT` |
| `sale_date` | `LAST_SALE_DATE` |
| `sale_price` | `LAST_SALE_PRICE` |
| `deed_book` | `DEED_BOOK` |
| `deed_page` | `DEED_PAGE` |
| `living_area` | `SQFT_FINISHED` |
| `situs` | `FULL_ADDRESS` |
| `situs_number` | `HOUSE_NUMBER` |
| `situs_predir` | `PRE_DIR` |
| `situs_street` | `ST_NAME` |
| `situs_suffix` | `ST_TYPE` |
| `situs_postdir` | `SUF_DIR` |
| `situs_unit` | `UNIT` |
| `situs_zip` | `ZIP_CODE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PID`, `CAMA_GPIN`, `ADDRESS_KEY`, `CITY`, `MAGISTERIAL_DISTRICT_NAME`, `MAGISTERIAL_DISTRICT_CODE`, `SANITARY_DISTRICT_NAME`, `SANITARY_DISTRICT_CODE`, `RESIDENTIAL_COMMERCIAL`, `NUMBER_PROPERTY_CARDS`, `NUMBER_STORIES_COMMERCIAL`, `BUILDING_NAME`, `LAND_VALUE_PRIOR`, `IMPROVEMENTS_VALUE_PRIOR`, `IMAGE_FILE_LOCATION`, `ACCOUNT_STATUS`, `SUBDIVISION_SECTION`, `SUBDIVISION_BLOCK`, `SUBDIVISION_LOT`, `TAX_TYPE_CODE`, `NEIGHBORHOOD_CODE`, `PARCEL_STREET_DIRECTION`, `PARCEL_STREET_NUMBER`, `PARCEL_STREET_NAME`, `PARCEL_UNIT`, `STATE_TAX_TYPE_CODE`, `SUBDIVISION_CODE`, `WATER_SEWER_CODE`, `WATER_SEWER_DESCRIPTION`, `SALE_CLASSIFICATION_CODE`, `AIR_COOLING_CODE`, `AIR_COOLING_DESCRIPTION`, `SQFT_ATTIC`, `SQFT_FINISHED_BASEMENT`, `SQFT_BASEMENT`, `PROPERTY_CONDITION`, `EXTERIOR_WALL_TYPE_CODE`, `EXTERIOR_WALL_TYPE_DESCRIPTION`, `FOUNDATION_TYPE_CODE`, `NUMBER_FULL_BATHS`, `NUMBER_HALF_BATHS`, `HEATING_TYPE_CODE`, `HEATING_TYPE_DESCRIPTION`, `PROPERTY_GRADE_ADJUSTMENT`, `SQFT_UNFINISHED`, `NUMBER_BEDROOMS`, `ROOF_MATERIAL_CODE`, `ROOF_MATERIAL_DESCRIPTION`, `APPRAISER_CODE`, `SQFT_BUILDING_FOOTPRINT`, `NUMBER_STORIES_RESIDENTIAL`, `HOUSE_STYLE_CODE`, `HOUSE_STYLE_DESCRIPTION`, `NUMBER_ROOMS`, `FLOOR_MATERIAL_CODE`, `FLOOR_MATERIAL_DESCRIPTION`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
