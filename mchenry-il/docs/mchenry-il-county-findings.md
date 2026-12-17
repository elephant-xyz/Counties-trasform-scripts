# McHenry County, IL: County group findings

- Source: `https://services1.arcgis.com/6iYC5AXXYapRVNzl/arcgis/rest/services/McHenry_County_TaxParcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `14-21-126-010`, `03-35-400-021`, `05-32-482-012`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/6iYC5AXXYapRVNzl/arcgis/rest/services/McHenry_County_TaxParcels/FeatureServer/0/query?fips=17111`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `SiteAddress` |
| `situs_zip` | `SiteZip` |
| `owner` | `Owner` |
| `mail_street` | `MailToAddress1` |
| `mail_city` | `MailToCity` |
| `mail_state` | `MailToState` |
| `mail_zip` | `MailToZip` |
| `legal` | `LegalDescription` |
| `use_code` | `PropertyClass` |
| `latitude` | `Latitude` |
| `longitude` | `Longitude` |
| `situs_city` | `SiteCity` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `Township`, `TaxCode`, `TaxStatus`, `MailToAddress2`, `SiteState`, `Location`, `Airport`, `CommunityCollege`, `County`, `Drainage`, `ForestPreserve`, `FireDistrict`, `GradeSchool`, `HighSchool`, `NonHighSchool`, `HospitalDistrict`, `LibraryDistrict`, `Library`, `MultiTownshipDistrict`, `ParkDistrict`, `RoadDistrict`, `SanitaryDistrict`, `SpecialDistrict`, `StreetLightDistrict`, `TifDistrict`, `UnitSchool`, `ParcelArea`, `OBJECTID`, `GlobalID`, `SiteAddressHouseNumber`, `SiteAddressPrefixDirectional`, `SiteAddressStreetName`, `SiteAddressStreetSuffix`, `SiteAddressPostDirectional`, `SiteAddressUnitNumber`, `SiteAddressCity`, `SiteAddressZip`, `SiteAddressZip4`, `Shape__Area`, `Shape__Length`.

## Transform notes

- Owner line "GOMBERT TE LJ TR ET AL" (parcel 05-32-482-012) is not written: it names a trustee with only initials for a first name, so it cannot be read without guessing (engine 9e8689ec, 2026-12-17).

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
