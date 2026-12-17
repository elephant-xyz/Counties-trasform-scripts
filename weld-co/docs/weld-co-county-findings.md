# Weld County, CO: County group findings

- Source: `https://services.arcgis.com/ewjSqmSyHJnkfBLL/ArcGIS/rest/services/Parcels_open_data/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `002933000002`, `003120000004`, `003132300011`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/ewjSqmSyHJnkfBLL/ArcGIS/rest/services/Parcels_open_data/FeatureServer/0/query?fips=08123`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL` |
| `subdivision` | `SUBNAME` |
| `use_desc` | `ACCTTYPE` |
| `acres` | `GIS_Acres` |
| `land_value` | `LANDACT` |
| `building_value` | `IMPACT` |
| `market_value` | `TOTALACT` |
| `assessed_value` | `TOTALASD` |
| `sale_date` | `SALEDT` |
| `sale_price` | `SALEP` |
| `instrument` | `RECEPTION_` |
| `owner` | `NAME` |
| `mail_street` | `ADDRESS1`, `ADDRESS2` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIPCODE` |
| `situs_number` | `STREETNO` |
| `situs_predir` | `STREETDIR` |
| `situs_street` | `STREETNAME` |
| `situs_suffix` | `STREETSUF` |
| `latitude` | `latitude` |
| `longitude` | `longitude` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `MHSPACE`, `ACCOUNTTYP`, `ACCOUNTNO`, `AREAID`, `BUSINESSNA`, `MAPNO`, `BORDERINGC`, `LOCCITY`, `STREETALP`, `SITUS`, `LANDASD`, `IMPASD`, `SUBCODE`, `BLOCK`, `LOT`, `DEEDTYPE`, `ASSRCODE`, `TOWNSHIP`, `RANGE`, `SECTION`, `QTRSECTION`, `STR`, `SUB_BLK_LT`, `STR2`, `PARC3`, `SBR_NUM`, `Shape_Leng`, `AddressPre`, `LGLANDASD`, `LGIMPASD`, `TOTALLGASD`, `SCLANDASD`, `SCIMPASD`, `TOTALSCASD`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
