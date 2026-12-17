# Mesa County, CO: County group findings

- Source: `https://mcgis.mesacounty.us/arcgis/rest/services/maps/ParcelOnly4Query/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `2433-214-00-003`, `7002-051-59-811`, `7003-055-46-711`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://mcgis.mesacounty.us/arcgis/rest/services/maps/ParcelOnly4Query/MapServer/0/query?fips=08077`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL` |
| `zoning` | `ZONING` |
| `use_code` | `LNDUSE` |
| `use_desc` | `PROPTYPE` |
| `year_built` | `AYB1ST` |
| `living_area` | `TOTHTSQF` |
| `units` | `TOTNOUNITS` |
| `acres` | `Acres` |
| `land_value` | `LNDVALCUR` |
| `building_value` | `IMPVALCUR` |
| `market_value` | `TOTVALCUR` |
| `assessed_value` | `TOTNONSCHASSCUR` |
| `sale_date` | `SDATE` |
| `sale_price` | `SPRICE` |
| `instrument` | `SRECPT` |
| `owner` | `OWNER`, `JTOWNER` |
| `mail_street` | `MAILING` |
| `mail_city` | `MAILING_CITY` |
| `mail_state` | `MAILING_ST` |
| `mail_zip` | `MAILING_ZIP` |
| `situs` | `LOCATION` |
| `situs_city` | `SITUS_CITY` |
| `situs_zip` | `SITUS_ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `GRANTEE`, `GRANTOR`, `ACCOUNTNO`, `PARCELNUM`, `ASSOCPAR`, `SITUS_STATE`, `LOT`, `BLOCK`, `STRNUMBER`, `STRDIR`, `STRNAME`, `STRMODE`, `STRUNIT`, `SCN`, `NBHD`, `NBDESC`, `LANDCODE`, `ECON`, `POINTER`, `TIMEADJUSTEDSALEPRICE`, `SADJ`, `SQUAL`, `ARCH1ST`, `EFFYRBLT1ST`, `RMS1ST`, `BDRMS1ST`, `BTHS1ST`, `TOTNOBLDGS`, `BLDGUSE`, `STATUS`, `TAC`, `JURISDICTION`, `FRPARCEL`, `FRACCTNO`, `TOTSCHASSCUR`, `TOTSCHASSPRE`, `TOTNONSCHASSPRE`, `tax_auth`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
