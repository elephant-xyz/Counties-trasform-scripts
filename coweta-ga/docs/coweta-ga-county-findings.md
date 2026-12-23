# Coweta County, GA: County group findings

- Source: `https://services1.arcgis.com/AaPyNbrJpNGryRqh/arcgis/rest/services/WeeklyUpdate_WinGapParcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `001  4156 001`, `009  3171 003A`, `002  4154 001`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/AaPyNbrJpNGryRqh/arcgis/rest/services/WeeklyUpdate_WinGapParcels/FeatureServer/0/query?fips=13077`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LegalDescription` |
| `subdivision` | `SubdivisionName` |
| `year_built` | `YearBuilt` |
| `living_area` | `HeatedSquareFeet` |
| `acres` | `TotalAcres` |
| `building_value` | `ImprovementValue` |
| `market_value` | `CurrentValue` |
| `owner` | `OwnerName` |
| `mail_street` | `AdditionalOwnerInfo`, `StreetAddress` |
| `mail_city` | `City` |
| `mail_state` | `State` |
| `mail_zip` | `Zip` |
| `situs_number` | `HouseNumber` |
| `situs_predir` | `StreetDirection` |
| `situs_street` | `StreetName` |
| `situs_suffix` | `StreetType` |
| `situs_unit` | `Unit` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `RealKey`, `PID`, `ParentPIN`, `PreviousValue`, `TaxDistrict`, `Neighborhood`, `SubdivisionCode`, `SubdivisionLot`, `SubdivisionBlock`, `SubdivisionSection`, `SubdivisionPhase`, `AtticSquareFeet`, `BasementSquareFeet`, `NumberOfFullBaths`, `NumberOfHalfBaths`, `RePropKey`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
