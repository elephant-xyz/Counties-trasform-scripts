# Troup County, GA: County group findings

- Source: `https://services.arcgis.com/V4Y8xIvXuYJiVZwF/arcgis/rest/services/Address_Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0340 000048`, `0340 000081B`, `0340 000050B`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/V4Y8xIvXuYJiVZwF/arcgis/rest/services/Address_Parcels/FeatureServer/0/query?fips=13285`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `zoning` | `ZONINGCODE` |
| `situs_number` | `HOUSE_NO` |
| `situs_predir` | `PRE` |
| `situs_street` | `STREET_NAM` |
| `situs_suffix` | `STTYPE` |
| `situs_postdir` | `POST` |
| `situs_unit` | `Unit_Number` |
| `situs_city` | `TOWN` |
| `situs_zip` | `ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `OBJECTID`, `Id`, `LAT`, `LON`, `Editor`, `Edit_date`, `Creation_D`, `HOUSE_NUM`, `PorpKey`, `OID_`, `REALKEY`, `OWNKEY`, `EXTENSION`, `STDIRECT`, `PARCEL_NO`, `LEGAL_DESC`, `Creator`, `POINT_X`, `POINT_Y`, `COMBO`, `UNIT_TYPE`, `COM_HOUSE_NUM`, `COMPLETE_HOU_NUM`, `COMMISSIONER`, `CITY`, `SENATE`, `HOUSE`, `SCHOOL`, `CITY_LIMITS`, `POINT_Z`, `POINT_M`, `Precinct_County`, `Precinct_City`, `CONG`, `JUDIC`, `STATE`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
