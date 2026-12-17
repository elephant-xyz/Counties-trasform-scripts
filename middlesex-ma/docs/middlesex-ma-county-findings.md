# Middlesex County, MA: County group findings

- Source: `https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `F_701997_2919942`, `F_756424_2963997`, `F_699315_2927584`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query?fips=25017`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `zoning` | `ZONING` |
| `use_code` | `USE_CODE` |
| `year_built` | `YEAR_BUILT` |
| `units` | `UNITS` |
| `tax_year` | `FY` |
| `land_value` | `LAND_VAL` |
| `building_value` | `BLDG_VAL` |
| `assessed_value` | `TOTAL_VAL` |
| `sale_date` | `LS_DATE` |
| `sale_price` | `LS_PRICE` |
| `deed_book` | `LS_BOOK` |
| `deed_page` | `LS_PAGE` |
| `owner` | `OWNER1` |
| `mail_street` | `OWN_ADDR` |
| `mail_city` | `OWN_CITY` |
| `mail_state` | `OWN_STATE` |
| `mail_zip` | `OWN_ZIP` |
| `situs` | `SITE_ADDR` |
| `situs_city` | `CITY` |
| `situs_zip` | `ZIP` |
| `lot_size` | `LOT_SIZE` |
| `lot_size_unit` | `LOT_UNITS` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PROP_ID`, `OTHER_VAL`, `ADDR_NUM`, `FULL_STR`, `LOCATION`, `OWN_CO`, `REG_ID`, `BLD_AREA`, `RES_AREA`, `STYLE`, `NUM_ROOMS`, `TOWN_ID`, `MA_PROP_ID`, `FULL_STR_STD`, `STORIES_NUM`, `STORIES`, `CAMA_ID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
