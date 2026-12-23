# Montgomery County, PA: County group findings

- Source: `https://gis.montcopa.org/arcgis/rest/services/Parcels/GIS_BOA_LAND/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `300034228005`, `300073604004`, `300023336007`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.montcopa.org/arcgis/rest/services/Parcels/GIS_BOA_LAND/MapServer/0/query?fips=42091`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL1`, `LEGAL2`, `LEGAL3` |
| `subdivision` | `SUBDIVISION` |
| `zoning` | `ZONING` |
| `use_code` | `LAND_USE` |
| `year_built` | `YEAR_BUILT` |
| `living_area` | `SFLA` |
| `acres` | `LAND_ACRES` |
| `market_value` | `TOTAL_APPRAISAL` |
| `assessed_value` | `TOTAL_ASSESSMENT` |
| `sale_date` | `SALE_DATE` |
| `sale_price` | `CONSIDERATION` |
| `deed_book` | `DEED_BOOK` |
| `deed_page` | `DEED_PAGE` |
| `owner` | `OWN1`, `OWN2` |
| `mail_street` | `ADDR1`, `ADDR2` |
| `mail_city` | `ADDR3` |
| `mail_zip` | `ZIP1_ZIP2` |
| `situs_number` | `LOC_NO` |
| `situs_predir` | `LOC_DIR` |
| `situs_street` | `LOC_STR` |
| `situs_suffix` | `LOC_SUF` |
| `situs_unit` | `LOC_UNITNO` |
| `situs_zip` | `LOC_ZIP1_ZIP2` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECT_ID`, `LOCATION_CD`, `CLASS`, `NBHD`, `LIV_UNITS`, `UTIL1`, `UTIL2`, `UTIL3`, `TRAFFIC`, `ROADS1`, `ROADS2`, `BLOCK`, `UNIT`, `ALT_ID`, `PROP_INFO_CHGDATE`, `RESTRICTIONS`, `FARMLAND`, `OBYVAL`, `ASMT_CHGDATE`, `CAREOF`, `OWN_INFO_CHGDATE`, `MUNI_CODE`, `SCH_DIST`, `LOT_NO`, `FRONTFT`, `LOC_ADD`, `LOC_SUF2`, `LOC_UNITDESC`, `LOCATION1`, `LOCATION2`, `LEGAL_CHGDATE`, `EST_CO_TAX`, `EST_MUNI_TAX`, `EST_SCH_TAX`, `STATE_TAX_STAMPS`, `STEB`, `LAND_SF`, `LAND_CHGDATE`, `POOL`, `OBY_CHGDATE`, `CONDITION`, `DEGREE_REMODELED`, `YR_REM`, `FINBSMT_SF`, `STORIES`, `EXTWALL`, `BASEMENT`, `FUEL`, `HEAT`, `STYLE`, `BEDROOMS`, `BATHS`, `HALF_BATHS`, `RM_TOT`, `PREFAB_FRPL`, `FRPL_OPEN`, `FRPL_STACK`, `BSMT_CAR`, `DWEL_CHGDATE`, `COMM_AREA`, `COMM_NLA`, `STRUCTURE`, `USE_TYPE`, `COMM_BSMT`, `COMM_HEAT`, `COMM_AIR`, `COMM_YR_BLT`, `COMM_UNITS`, `COMM_IDENTICAL`, `PARK_COV`, `PARK_UNCOV`, `PARTITION`, `RESIDUAL`, `ELEV`, `COMM_CHGDATE`, `ASSESSMENTMONEY`, `PROP_INFO_CHGDATE_1`, `ASSMT_CHGDATE_1`, `OWN_INFO_CHGDATE_1`, `LEGAL_CHGDATE_1`, `SALE_DATE_1`, `LAND_CHDATE_1`, `OBY_CHGDATE_1`, `DWEL_CHGDATE_1`, `COMM_CHGDATE_1`, `PARCEL`, `LANDSF`, `EST_MCCC_TAX`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
