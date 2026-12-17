# Prince William County, VA: County group findings

- Source: `https://gisweb.pwcva.gov/arcgis/rest/services/GTS/CAMA_Parcels/MapServer/4/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `7202-85-9380`, `7202-91-3982`, `7201-09-8486`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gisweb.pwcva.gov/arcgis/rest/services/GTS/CAMA_Parcels/MapServer/4/query?fips=51153`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SubdivisionName` |
| `use_code` | `CAMA_USECODE` |
| `acres` | `CAMA_DeedAcre`, `Acreage` |
| `instrument` | `CAMA_CONVEYANCE` |
| `owner` | `CAMA_OWNER_CUR` |
| `mail_street` | `CAMA_ADDRESS2` |
| `mail_city` | `CAMA_CITY` |
| `mail_state` | `CAMA_STATE` |
| `mail_zip` | `CAMA_ZIPCODE` |
| `situs_number` | `StreetNumber` |
| `situs_street` | `StreetName` |
| `situs_suffix` | `StreetType` |
| `situs_unit` | `UnitNumber` |
| `situs_city` | `City` |
| `situs_zip` | `ZipCode` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `TaxMapNumber`, `LotNumber`, `ParcelType`, `DataSource`, `ParcelRecordationStatus`, `GSIN`, `SubdivisionLandbay`, `SubdivisionPhase`, `SubdivisionSection`, `SubdivisionBlock`, `DeedInstrument`, `DeedBook`, `DeedPage`, `RecordedDate`, `LastEditDate`, `GlobalID`, `CAMA_MAPBLOLOT`, `CAMA_ADDRESS3`, `CAMA_UNIT`, `CAMA_BOOK`, `CAMA_PAGE`, `CAMA_GPIN`, `CAMA_TaxAcreage1`, `CAMA_TaxAcreage2`, `CAMA_USECODE2`, `CAMA_SQFTABV`, `CAMA_SQFTABV2`, `CAMA_Account`, `CAMA_Account2`, `Shape_Length`, `Shape_Area`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
