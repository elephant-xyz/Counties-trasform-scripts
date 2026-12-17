# Kane County, IL: County group findings

- Source: `https://services1.arcgis.com/oRKmdBXD6EbdmVgJ/arcgis/rest/services/KaneCo_IL_Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0101201009`, `0101201015`, `0101201018`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/oRKmdBXD6EbdmVgJ/arcgis/rest/services/KaneCo_IL_Parcels/FeatureServer/0/query?fips=17089`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `SiteAddress` |
| `situs_zip` | `SiteZip` |
| `owner` | `TaxName` |
| `mail_street` | `MailingAddress`, `MailingAddress2` |
| `mail_city` | `MailingCity` |
| `mail_state` | `MailingState` |
| `mail_zip` | `MailingZip` |
| `legal` | `LegalDesc` |
| `use_code` | `UseCode` |
| `use_desc` | `UseCodeDescription` |
| `acres` | `RecordedAcreage` |
| `sale_date` | `DocDate` |
| `instrument` | `DocNumber` |
| `situs_city` | `SiteCity` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `GNIS`, `Township`, `TaxCode`, `SiteState`, `Municipality`, `AirportDistrict`, `AmbulanceDistrict`, `CemeteryDistrict`, `CollegeDistrict`, `ConservationDistrict`, `DrainageDistrict`, `EnterpriseZone`, `FireDistrict`, `LibraryDistrict`, `MosquitoDistrict`, `ParkDistrict`, `SanitaryDistrict`, `SchoolDistrict`, `SolidWasteDistrict`, `HighwayDistrict`, `WaterDistrict`, `TIFDistrict`, `SSA`, `CBDistrict`, `CBName`, `AddUser`, `AddDate`, `EditUser`, `EditDate`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
