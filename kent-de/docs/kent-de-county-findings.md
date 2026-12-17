# Kent County, DE: County group findings

- Source: `https://gis.kentcountyde.gov/server/rest/services/Parcels/Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `5-00-17204-01-7300-00001`, `8-00-12101-01-7500-00001`, `8-00-12800-03-0100-00001`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.kentcountyde.gov/server/rest/services/Parcels/Parcels/FeatureServer/0/query?fips=10001`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_desc` | `PropertyUse` |
| `subdivision` | `Description` |
| `year_built` | `YearBuilt` |
| `acres` | `DEEDACREAGE` |
| `land_value` | `LANDASSESSMENT` |
| `building_value` | `IMPROVE` |
| `assessed_value` | `TOTALASSESSMENT` |
| `owner` | `OWNERNAME`, `SECONDARYOWNER` |
| `mail_street` | `MAILINGADDRESS`, `MAILINGADDRESS2` |
| `mail_city` | `OWNERCITY` |
| `mail_state` | `OWNERSTATE` |
| `mail_zip` | `OWNERZIP` |
| `situs` | `LOCATION` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Pride`, `Lot_Number`, `Plat_Book`, `Parent`, `DEEDREFERENCE`, `LOCATIONID`, `StructureType`, `PermitStatus`, `IssueDate`, `PermitYear`, `PermitNumber`, `StructureDesc`, `VIOLATIONTYPE`, `VIOLATIONSTATUS`, `VIOLATIONDESC`, `Surveyor`, `Company`, `SurveyDate`, `LegalDate`, `Combine`, `POLY_AREA`, `CENTROID_X`, `CENTROID_Y`, `CENTROID_Z`, `CAMA`, `fileid`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
