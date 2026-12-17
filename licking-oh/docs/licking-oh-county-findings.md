# Licking County, OH: County group findings

- Source: `https://services1.arcgis.com/iUtb2L01aPkOaIXu/arcgis/rest/services/Parcels_LickingOH/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `001-000024-00.001`, `001-000026-00.000`, `001-000008-00.000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/iUtb2L01aPkOaIXu/arcgis/rest/services/Parcels_LickingOH/FeatureServer/0/query?fips=39089`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `SITEADDR` |
| `situs_zip` | `SITEZIP` |
| `owner` | `OWNERNAME` |
| `mail_street` | `MAILADDR` |
| `mail_city` | `MAILCITY` |
| `mail_state` | `MAILST` |
| `mail_zip` | `MAILZIP` |
| `legal` | `LEGALDESC` |
| `subdivision` | `PLATNAME1` |
| `use_code` | `LUC` |
| `use_desc` | `LANDUSE` |
| `year_built` | `YEARBUILT` |
| `living_area` | `SFLA` |
| `acres` | `TAXACRES` |
| `land_value` | `MKTLNDVAL` |
| `building_value` | `MKTIMPVAL` |
| `market_value` | `MKTTOTVAL` |
| `sale_date` | `T1DATE` |
| `sale_price` | `T1SALEAMT` |
| `instrument` | `T1DEEDLINK` |
| `situs_city` | `SITECITY` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `SITEADDRNO`, `SITESTREET`, `CAUVACRES`, `GISACRES`, `PLATNAME2`, `PLATBOOK`, `INSTRUMENT`, `TAXID`, `TAXDIST`, `TOWNSHIP`, `MUNICORP`, `SCHOOL`, `CLASS`, `ROUTING`, `ROUTEMAP`, `ROUTEID`, `NHID`, `NHNAME`, `UTILITIES`, `DWELLING`, `STORIES`, `ROOMS`, `BEDROOMS`, `CAUVLNDVAL`, `NETTOTVAL`, `TIF`, `CAUV`, `OWNEROCC`, `HOMESTEAD`, `BANKRUPTCY`, `CERTDELQ`, `FORECLOSURE`, `TAXLIEN`, `T1FROM`, `T1TO`, `T1XFERTYPE`, `T1DEEDTYPE`, `T1VALID`, `T1PARCELS`, `T2FROM`, `T2TO`, `T2DATE`, `T2XFERTYPE`, `T2DEEDTYPE`, `T2DEEDLINK`, `T2SALEAMT`, `T2VALID`, `T2PARCELS`, `T3FROM`, `T3TO`, `T3DATE`, `T3XFERTYPE`, `T3DEEDTYPE`, `T3DEEDLINK`, `T3SALEAMT`, `T3VALID`, `T3PARCELS`, `MAILCAREOF`, `MAILATTN`, `MAILZIP4`, `COMBOFORM`, `DEEDLANG`, `SPLITLIST`, `EPINCOUNT`, `URL`, `GlobalID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
