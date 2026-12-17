# Sussex County, DE: County group findings

- Source: `https://map.sussexcountyde.gov/trdserver/rest/services/Geographic_Information_Office/Parcels_PIN_With_Assessment_Unit/MapServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `233-6.00-75.00`, `133-20.00-144.00`, `233-7.00-9.00`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://map.sussexcountyde.gov/trdserver/rest/services/Geographic_Information_Office/Parcels_PIN_With_Assessment_Unit/MapServer/1/query?fips=10005`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `owner` | `FULLNAME`, `Second_Owner_Name` |
| `mail_street` | `MAILINGADDRESS` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIPCODE` |
| `legal` | `DESCRIPTION`, `DESCRIPTION2`, `DESCRIPTION3` |
| `use_code` | `LUC` |
| `land_value` | `APRLAND` |
| `building_value` | `APRBLDG` |
| `deed_book` | `BOOK` |
| `deed_page` | `PAGE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `a_account`, `SCHOOL`, `MUNI`, `CAP`, `PINWASSEMENTUNIT`, `DISTRICT`, `MAP`, `ASSESSMENT_UNIT`, `PARCEL`, `FRONTFOOT`, `DEPTH`, `IRREGULAR`, `FIRE`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
