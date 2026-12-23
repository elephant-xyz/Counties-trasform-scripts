# Arapahoe County, CO: County group findings

- Source: `https://gis.colorado.gov/public/rest/services/Address_and_Parcel/Colorado_Public_Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `1973-28-3-29-022`, `1975-18-4-25-199`, `1973-25-1-22-019`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.colorado.gov/public/rest/services/Address_and_Parcel/Colorado_Public_Parcels/FeatureServer/0/query?fips=08005`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legalDesc` |
| `subdivision` | `subName` |
| `zoning` | `zoningCode` |
| `use_code` | `landUseCde` |
| `use_desc` | `landUseDsc` |
| `acres` | `landAcres` |
| `lot_sqft` | `landSqft` |
| `market_value` | `apprValTot` |
| `assessed_value` | `asedValTot` |
| `sale_date` | `saleDate` |
| `sale_price` | `salePrice` |
| `owner` | `owner`, `owner2` |
| `mail_street` | `ownerAdd` |
| `mail_city` | `ownAddCty` |
| `mail_state` | `ownAddStt` |
| `mail_zip` | `ownAddZip` |
| `situs` | `situsAdd` |
| `situs_city` | `sitAddCty` |
| `situs_zip` | `sitAddZip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `sharing`, `countyName`, `countyFips`, `account`, `ownAddCou`, `block`, `lot`, `subCode`, `zoningDesc`, `URL`, `dateReceived`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
