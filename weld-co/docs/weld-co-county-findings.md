# Weld County, CO: County group findings

- Source: `https://services.arcgis.com/ewjSqmSyHJnkfBLL/ArcGIS/rest/services/Parcels_open_data/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `002933000002`, `003120000004`, `003132300011`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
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
