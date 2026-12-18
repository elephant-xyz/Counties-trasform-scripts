# Cameron County, TX: County group findings

- Source: `https://services5.arcgis.com/p65BQlkv8na0Y5l9/arcgis/rest/services/PARCELS/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `78415`, `82365`, `73829`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services5.arcgis.com/p65BQlkv8na0Y5l9/arcgis/rest/services/PARCELS/FeatureServer/0/query?fips=48061`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legal` |
| `subdivision` | `Subdivisio` |
| `acres` | `acres` |
| `deed_book` | `volume` |
| `deed_page` | `page` |
| `instrument` | `Document_N` |
| `owner` | `Tax_Owner` |
| `mail_street` | `Tax_Addres` |
| `mail_city` | `Tax_Addr01` |
| `mail_state` | `Tax_Addr02` |
| `mail_zip` | `Tax_Addr03` |
| `situs_number` | `CAD_Situs_` |
| `situs_predir` | `CAD_Situ00` |
| `situs_street` | `CAD_Situ01` |
| `situs_suffix` | `CAD_Situ02` |
| `situs_city` | `CAD_Situ03` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `GEO_ID`, `exms`, `CAD_Situ04`, `CAD_Situ05`, `Business_N`, `Tax_Addr00`, `Tax_Jurisd`, `LT`, `BK`, `legal_2`, `Deed_Type`, `Parcel_Dat`, `Commission`, `Tax_Link`, `PROP_ID_`, `Shape_Leng`, `City`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
