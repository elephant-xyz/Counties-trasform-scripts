# DeKalb County, GA: County group findings

- Source: `https://services2.arcgis.com/IxVN2oUE9EYLSnPE/arcgis/rest/services/TaxParcelsOD/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `12 228 01 007`, `12 229 06 029`, `15 200 02 019`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/IxVN2oUE9EYLSnPE/arcgis/rest/services/TaxParcelsOD/FeatureServer/0/query?fips=13089`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `zoning` | `ZONING` |
| `use_code` | `LANDUSE` |
| `year_built` | `RESYRBLT` |
| `acres` | `ACREAGE` |
| `land_value` | `LNDVALUE` |
| `market_value` | `TOTAPR1` |
| `assessed_value` | `CNTASSDVAL` |
| `taxable_value` | `CNTTXBLVAL` |
| `owner` | `OWNERNME1`, `OWNERNME2` |
| `mail_street` | `PSTLADDRESS` |
| `mail_city` | `PSTLCITY` |
| `mail_state` | `PSTLSTATE` |
| `mail_zip` | `PSTLZIP5` |
| `situs_number` | `ADDRESS_NUMBER` |
| `situs_street` | `FULL_STREET_NAME` |
| `situs_city` | `CITY` |
| `situs_zip` | `ZIP` |
| `latitude` | `Lat` |
| `longitude` | `Longitude` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `LOWPARCELID`, `BUILDING`, `UNIT`, `STATEDAREA`, `LGLSTARTDT`, `CVTTXCD`, `CVTTXDSCRP`, `SCHLTXCD`, `SCHLDSCRP`, `USECD`, `USEDSCRP`, `NGHBRHDCD`, `CLASSCD`, `CLASSDSCRP`, `SITEADDRESS`, `PRPRTYDSCRP`, `CNVYNAME`, `PSTLZIP4`, `FLOORCOUNT`, `BLDGAREA`, `RESFLRAREA`, `RESSTRTYP`, `STRCLASS`, `CLASSMOD`, `PRVASSDVAL`, `ASSDVALYRCG`, `ASSDPCNTCG`, `PRVTXBLVAL`, `TXBLVALYRCHG`, `TXBLPCNTCHG`, `PRVWNTTXOD`, `PRVSMRTXOD`, `TOTPRVTXTOD`, `CNTWNTTXOD`, `CNTSMRTXOD`, `TOTCNTTXOD`, `TXODYRCHG`, `TXODPCNTCHG`, `WATERSERV`, `SEWERSERV`, `LASTUPDATE`, `PLAT_BOOK_NUMBER`, `PLAT_PAGE_NUMBER`, `SUBDIVISION_TYPE`, `COMMON_AREA`, `CREATED_BY`, `CREATION_DATE`, `DEPTH`, `DIMENSIONS`, `FRONTAGE`, `LAST_UPDATED_BY`, `LEGAL_BLOCK_NUMBER`, `LEGAL_LOT_NUMBER`, `SUBDIVISION_ID`, `REASCD`, `STATUS`, `CONDITION`, `HISTDESC`, `HISTDISTRICT`, `OVLDESC`, `OVLDISTRICT`, `STATE`, `UNIT_NO`, `UNIT_TYPE`, `ZIP_EXTENSION`, `PRCLKEY`, `PSTLCITYSTATEZIP`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
