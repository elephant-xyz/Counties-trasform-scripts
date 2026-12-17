# Denver County, CO: County group findings

- Source: `https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_PROP_PARCELS_A/FeatureServer/245/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0003100118000`, `0010202064000`, `0003122074000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_PROP_PARCELS_A/FeatureServer/245/query?fips=08031`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `zoning` | `ZONE_10` |
| `use_code` | `PROP_CLASS` |
| `use_desc` | `D_CLASS_CN` |
| `year_built` | `RES_ORIG_YEAR_BUILT`, `COM_ORIG_YEAR_BUILT` |
| `units` | `TOT_UNITS` |
| `lot_sqft` | `LAND_AREA` |
| `land_value` | `APPRAISED_LAND_VALUE` |
| `building_value` | `APPRAISED_IMP_VALUE` |
| `market_value` | `APPRAISED_TOTAL_VALUE` |
| `assessed_value` | `ASSESSED_TOTAL_VALUE_LOCAL` |
| `taxable_value` | `TAXABLE_AMT_LOCAL` |
| `exemption_value` | `EXEMPT_AMT_LOCAL` |
| `sale_date` | `SALE_DATE` |
| `sale_price` | `SALE_PRICE` |
| `instrument` | `RECEPTION_NUM` |
| `owner` | `OWNER_NAME` |
| `mail_street` | `OWNER_ADDRESS_LINE1`, `OWNER_ADDRESS_LINE2` |
| `mail_city` | `OWNER_CITY` |
| `mail_state` | `OWNER_STATE` |
| `mail_zip` | `OWNER_ZIP` |
| `situs` | `SITUS_ADDRESS_LINE1` |
| `situs_city` | `SITUS_CITY` |
| `situs_zip` | `SITUS_ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `MAPNUM`, `BLKNUM`, `PARCELNUM`, `APPENDAGE`, `PARCEL_SOURCE`, `SYSTEM_START_DATE`, `SITUS_ADDRESS_ID`, `SITUS_ADDRESS_LINE2`, `SITUS_STATE`, `SITUS_ADDR_NBR`, `SITUS_ADDR_NBR_SUFFIX`, `SITUS_STR_NAME_PRE_MOD`, `SITUS_STR_NAME_PRE_DIR`, `SITUS_STR_NAME_PRE_TYPE`, `SITUS_STR_NAME`, `SITUS_STR_NAME_POST_TYPE`, `SITUS_STR_NAME_POST_DIR`, `SITUS_STR_NAME_POST_MOD`, `SITUS_UNIT_TYPE`, `SITUS_UNIT_IDENT`, `TAX_DIST`, `SITUS_X_COORD`, `SITUS_Y_COORD`, `D_CLASS`, `DCL12`, `ZONE_ID`, `ASSESSED_LAND_VALUE_LOCAL`, `ASSESSED_BLDG_VALUE_LOCAL`, `ASSESSED_LAND_VALUE_SCH`, `ASSESSED_BLDG_VALUE_SCH`, `ASSESSED_TOTAL_VALUE_SCH`, `EXEMPT_AMT_SCH`, `TAXABLE_AMT_SCH`, `RES_ABOVE_GRADE_AREA`, `COM_GROSS_AREA`, `COM_NET_AREA`, `COM_STRUCTURE_TYPE`, `ASAL_INSTR`, `SALE_MONTHDAY`, `SALE_YEAR`, `GlobalID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
