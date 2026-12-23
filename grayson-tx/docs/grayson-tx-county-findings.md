# Grayson County, TX: County group findings

- Source: `https://services1.arcgis.com/EVxyUkKpll765a5X/arcgis/rest/services/Grayson_Appraisal_Parcel_Map_WFL1/FeatureServer/13/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `164406`, `209213`, `255839`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/EVxyUkKpll765a5X/arcgis/rest/services/Grayson_Appraisal_Parcel_Map_WFL1/FeatureServer/13/query?fips=48181`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LegalDescription` |
| `acres` | `LegalAcreage` |
| `tax_year` | `Year` |
| `land_value` | `LandValue` |
| `building_value` | `ImprovementValue` |
| `market_value` | `MarketValue` |
| `sale_date` | `DeedDate` |
| `deed_book` | `DeedVolume` |
| `deed_page` | `DeedPage` |
| `instrument` | `DeedNumber` |
| `owner` | `OwnerName` |
| `mail_street` | `AddressLine1`, `AddressLine2`, `AddressLine3` |
| `mail_city` | `AddressCity` |
| `mail_state` | `AddressState` |
| `mail_zip` | `AddressZip` |
| `situs_number` | `SitusNumber` |
| `situs_predir` | `SitusStreetPrefix` |
| `situs_street` | `SitusStreet` |
| `situs_suffix` | `SitusStreetSufix` |
| `situs_city` | `SitusCity` |
| `situs_zip` | `SitusZip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `GeoId`, `Ownerid`, `TractOrLot`, `AbsSubdvCode`, `NeighborhoodCode`, `School`, `City`, `County`, `NextAppraisalDate`, `Block`, `MapId`, `SitusState`, `SitusDisplay`, `PercentOwnership`, `IsWebSuppressed`, `IsConfidential`, `DeedSequence`, `PropertyNumber`, `prop_id_text`, `ObjectID_1`, `CreationDate`, `Creator`, `EditDate`, `Editor`, `GlobalID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
