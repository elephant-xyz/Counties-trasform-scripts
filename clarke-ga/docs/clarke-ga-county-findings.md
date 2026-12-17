# Clarke County, GA: County group findings

- Source: `https://services2.arcgis.com/xSEULKvB31odt3XQ/arcgis/rest/services/Parcel/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `172C1 J002`, `114D4 C001`, `163A2 B004`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/xSEULKvB31odt3XQ/arcgis/rest/services/Parcel/FeatureServer/0/query?fips=13059`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `acres` | `ACRES` |
| `owner` | `OWNER_NAME` |
| `mail_street` | `OWNER_ADD` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIP` |
| `situs` | `PAR_ADD` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `HOUSE`, `STNAM_TYP`, `REALKEY`, `EXEMPTION`, `Parcel_Inf`, `Neighbhd`, `appr_name`, `unit`, `FLOOR`, `FTR_CODE`, `last_edited_user`, `last_edited_date`, `GlobalID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
