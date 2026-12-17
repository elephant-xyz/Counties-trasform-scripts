# Medina County, OH: County group findings

- Source: `https://services5.arcgis.com/m37BbrYBtVXq1nb8/arcgis/rest/services/Medina_Parcel_Layer_version_2/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `00102A01002`, `00102A01003`, `00102A01004`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services5.arcgis.com/m37BbrYBtVXq1nb8/arcgis/rest/services/Medina_Parcel_Layer_version_2/FeatureServer/0/query?fips=39103`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `ClassCode` |
| `acres` | `Acres` |
| `land_value` | `Market_Land_Value` |
| `building_value` | `Market_Improve_Value` |
| `market_value` | `Total_Market_Value` |
| `assessed_value` | `TotalCurrentAssess` |
| `tax_amount` | `CurrentOwedTaxes` |
| `sale_date` | `SaleDate` |
| `sale_price` | `SaleAmount` |
| `owner` | `Owner` |
| `mail_street` | `MailingAdd` |
| `situs` | `Address` |
| `situs_zip` | `ZIP` |
| `latitude` | `Latitude` |
| `longitude` | `Longitude` |
| `situs_city` | `City` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `IdentificationNumber`, `Classification`, `CurrentAssessLand`, `CurrentAssessBuild`, `CertDelqYear`, `Contract`, `Delinquent`, `CurrentFirstHalfCharge`, `CurrentSecondHalfCharge`, `PaidThisYear`, `TotalPaidLastYear`, `TotalOwedLastYear`, `RecordersURL`, `HealthURL`, `GoogleURL`, `StreetViewURL`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
