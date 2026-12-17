# Floyd County, GA: County group findings

- Source: `https://services2.arcgis.com/nV67H1IJR8GS6SAA/arcgis/rest/services/Current_Parcels/FeatureServer/5/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `A14001`, `A14002`, `A14003`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/nV67H1IJR8GS6SAA/arcgis/rest/services/Current_Parcels/FeatureServer/5/query?fips=13115`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `use_code` | `DIGCLASS` |
| `acres` | `TOTALACRES` |
| `owner` | `NAME` |
| `mail_street` | `ADDRESS` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIP` |
| `situs_number` | `NUMBER` |
| `situs_street` | `STREET` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `TAXDISTRIC`, `DIGSTRAT`, `OBJECTID`, `REALKEY`, `OWNKEY`, `PROP_ADDR`, `PARCEL_1`, `HOMEEXEMPT`, `NEIGHBHOOD`, `VALUE2022`, `VALUE2021`, `VALUE2020`, `VALUE2019`, `VALUE2018`, `DESCRIP`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
