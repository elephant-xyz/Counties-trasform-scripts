# Summit County, OH: County group findings

- Source: `https://services3.arcgis.com/3Ukh5HzAdI6WZ3KP/arcgis/rest/services/Parcels_07162026/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `2400024`, `2305602`, `2305178`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services3.arcgis.com/3Ukh5HzAdI6WZ3KP/arcgis/rest/services/Parcels_07162026/FeatureServer/0/query?fips=39153`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `siteaddress` |
| `situs_unit` | `unit` |
| `owner` | `ownernme1`, `ownernme2` |
| `mail_street` | `pstladdress` |
| `mail_city` | `pstlcity` |
| `mail_state` | `pstlstate` |
| `mail_zip` | `pstlzip5` |
| `legal` | `prprtydscrp` |
| `use_code` | `usecd` |
| `use_desc` | `usedscrp` |
| `year_built` | `resyrblt` |
| `living_area` | `resflrarea` |
| `land_value` | `lndvalue` |
| `building_value` | `bldgvalue` |
| `market_value` | `cntmarval` |
| `assessed_value` | `cntassdval` |
| `taxable_value` | `cnttxblval` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `lowparcelid`, `building`, `statedarea`, `lglstartdt`, `cvttxcd`, `cvttxdscrp`, `schltxcd`, `schldscrp`, `NGHBRHDCD`, `classcd`, `classdscrp`, `cnvyname`, `pstlzip4`, `floorcount`, `bldgarea`, `resstrtyp`, `resstrtypval`, `strclass`, `classmod`, `prvassdval`, `assdvalyrcg`, `assdpcntcg`, `prvtxblval`, `txblvalyrchg`, `txblpcntchg`, `prvwnttxod`, `prvsmrtxod`, `totprvttxtod`, `cntwnttxod`, `cntsmrtxod`, `totcnttxod`, `txodyrchg`, `txodpcntchg`, `waterserv`, `sewerserv`, `altid`, `oldtaxmap`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
