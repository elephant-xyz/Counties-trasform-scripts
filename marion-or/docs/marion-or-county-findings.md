# Marion County, OR: County group findings

- Source: `https://gis.co.marion.or.us/arcgis/rest/services/Public/Parcels/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `510105`, `510104`, `510097`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.co.marion.or.us/arcgis/rest/services/Public/Parcels/MapServer/0/query?fips=41047`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `PLATNAME` |
| `zoning` | `ZONECODE` |
| `use_code` | `PROPCLASS` |
| `use_desc` | `PRPCLSDESC` |
| `year_built` | `YEARBUILT` |
| `living_area` | `LIVINGAREA` |
| `acres` | `ACRES` |
| `land_value` | `RMVLND` |
| `building_value` | `RMVIMP` |
| `market_value` | `RMVTOTAL` |
| `assessed_value` | `ASSDVAL` |
| `sale_date` | `INSTDATE` |
| `sale_price` | `SALEPRICE` |
| `instrument` | `INSTNUM` |
| `owner` | `OWNERNAME` |
| `mail_street` | `OWNERADDR` |
| `mail_city` | `OWNERCSZ` |
| `situs` | `SITUS` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `TAXLOT`, `OTHERACCTS`, `ALT_TAXLOT`, `ALT_TAXACCT`, `STREETNUM`, `PRE_DIR`, `STREETNAME`, `STREETTYPE`, `POST_DIR`, `UNITNUM`, `SITUSCSZ`, `BLOCK`, `LOT`, `LASTUPDATE`, `INSTTYPE`, `ZONEAUTH`, `ZONEWEB`, `BLDGAREA`, `TAXCODE`, `CITY`, `SCHLDIST`, `FIREDIST`, `REFLINK`, `MAPLINK`, `TAXLOTNS`.

## Transform notes

- Owner lines naming trustees in mixed name order are not written, because they cannot be read without guessing: parcel 510097 "EVELYN K GALLONI TR & GALLONI,EVELYN K TRE" and parcel 510105 "JACK EARL SULLIVAN TR MARIE L SULLIVAN TR SULLIVAN, JACK EARL & MARIE L" (engine 9e8689ec, 2026-12-17).

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
