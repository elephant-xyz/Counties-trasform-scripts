# Fayette County, GA: County group findings

- Source: `https://services5.arcgis.com/Hg5aLg4LtSINzVWa/arcgis/rest/services/TaxParcels_public/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `061130015`, `0408  068`, `0402  021`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services5.arcgis.com/Hg5aLg4LtSINzVWa/arcgis/rest/services/TaxParcels_public/FeatureServer/0/query?fips=13113`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `PRPRTYDSCRP` |
| `subdivision` | `CNVYNAME` |
| `use_code` | `CLASSCD` |
| `use_desc` | `CLASSDSCRP` |
| `year_built` | `RESYRBLT` |
| `living_area` | `RESFLRAREA` |
| `land_value` | `LNDVALUE` |
| `assessed_value` | `CNTASSDVAL` |
| `taxable_value` | `CNTTXBLVAL` |
| `owner` | `OWNERNME1` |
| `mail_street` | `PSTLADDRESS` |
| `mail_city` | `PSTLCITY` |
| `mail_state` | `PSTLSTATE` |
| `mail_zip` | `PSTLZIP5` |
| `situs` | `SITEADDRESS` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `LOWPARCELID`, `BUILDING`, `UNIT`, `STATEDAREA`, `LGLSTARTDT`, `CVTTXCD`, `CVTTXDSCRP`, `SCHLTXCD`, `SCHLDSCRP`, `USECD`, `USEDSCRP`, `NGHBRHDCD`, `OWNERNME2`, `PSTLZIP4`, `FLOORCOUNT`, `BLDGAREA`, `RESSTRTYP`, `STRCLASS`, `CLASSMOD`, `PRVASSDVAL`, `ASSDVALYRCG`, `ASSDPCNTCG`, `PRVTXBLVAL`, `TXBLVALYRCHG`, `TXBLPCNTCHG`, `PRVWNTTXOD`, `PRVSMRTXOD`, `TOTPRVTXTOD`, `CNTWNTTXOD`, `CNTSMRTXOD`, `TOTCNTTXOD`, `TXODYRCHG`, `TXODPCNTCHG`, `WATERSERV`, `SEWERSERV`, `LASTUPDATE`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
