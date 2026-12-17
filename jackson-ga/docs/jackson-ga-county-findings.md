# Jackson County, GA: County group findings

- Source: `https://services8.arcgis.com/bcbi4lYRFOsss0F5/arcgis/rest/services/jackson_baselayers/FeatureServer/9/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `001    001A`, `001A   013A`, `001    011B`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services8.arcgis.com/bcbi4lYRFOsss0F5/arcgis/rest/services/jackson_baselayers/FeatureServer/9/query?fips=13157`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `use_code` | `DIGCLASS` |
| `acres` | `TOTALACRES` |
| `owner` | `LASTNAME` |
| `mail_street` | `ADDRESS2` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIP` |
| `situs_number` | `HOUSE_NO` |
| `situs_street` | `STREET_NAM` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `tax_id`, `GlobalID`, `EDIT_DATE`, `REALKEY`, `acre_calc`, `OWNKEY`, `LANDGMD`, `TAXDISTRIC`, `HOMEEXEMPT`, `DIGSTRAT`, `ACC`, `DESIRE`, `NEIGHBHOOD`, `FMVRES`, `FMVCOM`, `FMVACC`, `ADDRESS1`, `ADDRESS3`, `TAXDISTR`, `MAPID`, `PIN`, `COMMENTS`, `REFERENCE`, `created_user`, `created_date`, `last_edited_user`, `last_edited_date`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
