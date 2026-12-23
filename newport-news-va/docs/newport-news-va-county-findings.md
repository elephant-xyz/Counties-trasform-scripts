# Newport News city County, VA: County group findings

- Source: `https://maps.nnva.gov/gis/rest/services/Operational/Parcel/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `317000628`, `301020457`, `292030303`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.nnva.gov/gis/rest/services/Operational/Parcel/MapServer/0/query?fips=51700`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `PRPRTYDSCRP` |
| `subdivision` | `SUBDIVDSCRP` |
| `zoning` | `ZONE` |
| `use_code` | `USECD` |
| `use_desc` | `USEDSCRP` |
| `year_built` | `RESYRBLT` |
| `living_area` | `RESFLRAREA` |
| `units` | `LIVUNIT` |
| `acres` | `STATEDAREA` |
| `land_value` | `CNTLNDVAL` |
| `building_value` | `CNTIMPVAL` |
| `sale_date` | `LASTSALEDATE` |
| `sale_price` | `LASTSALEPRICE` |
| `instrument` | `DEED` |
| `owner` | `OWNERNME1`, `OWNERNME2` |
| `mail_street` | `PSTLADDRESS1`, `PSTLADDRESS2` |
| `mail_city` | `PSTLCITY` |
| `mail_state` | `PSTLSTATE` |
| `mail_zip` | `PSTLZIP5` |
| `situs` | `SITEADDRESS` |
| `latitude` | `LATITUDE` |
| `longitude` | `LONGITUDE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `InternalLink`, `PublicLink`, `LGLSTARTDT`, `CLASSCD`, `CLASSDSCRP`, `SUBDIVCD`, `SECTION`, `NGHBRHDCD`, `PSTLZIP4`, `DIMEN`, `IMPERVAREA`, `RESEXTWALL`, `RESSTRTYP`, `FLOORCOUNT`, `PRVLNDVAL`, `PRVIMPVAL`, `OVERLAY`, `CBPA`, `FLOODZONE`, `BFE`, `GOVERNMENT`, `VACANT`, `CITYOWNED`, `CENSUSTRACT`, `CENSUSBLOCK`, `CASEID`, `SHAPE.STArea()`, `ENTERPRISE`, `CITYPROJECT`, `HUBZONE`, `PSPZONE`, `EDASITE`, `VAHU6`, `FRONTAGE`, `DEPTH`, `CULDESAC`, `LASTEDITOR`, `LASTUPDATE`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
