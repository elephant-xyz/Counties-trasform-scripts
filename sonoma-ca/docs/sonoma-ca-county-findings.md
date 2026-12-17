# Sonoma County, CA: County group findings

- Source: `https://socogis.sonomacounty.ca.gov/map/rest/services/CRAPublic/ParcelsPublic/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `001-042-010`, `071-080-065`, `181-100-008`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://socogis.sonomacounty.ca.gov/map/rest/services/CRAPublic/ParcelsPublic/FeatureServer/0/query?fips=06097`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `SitusStreetNo` |
| `situs_predir` | `SitusDirection` |
| `situs_street` | `SitusStreetName` |
| `situs_suffix` | `SitusStreetType` |
| `situs_unit` | `SitusUnitNumber` |
| `situs_city` | `POCity` |
| `use_code` | `UseCode` |
| `use_desc` | `UseCodeDescription` |
| `acres` | `LandSizeAcres` |
| `lot_sqft` | `LandSizeSqft` |
| `units` | `BuildingPrimaryUnitCount` |
| `year_built` | `BuildingPrimaryYearBuilt` |
| `tax_year` | `Value601RollYear` |
| `land_value` | `Value601Land` |
| `building_value` | `Value601Structure` |
| `assessed_value` | `Value601TotalLI` |
| `exemption_value` | `Value601ExemptionHomeowner` |
| `taxable_value` | `Value601NetValue` |
| `sale_date` | `SaleRecordingDate` |
| `sale_price` | `SaleSalesPrice` |
| `instrument` | `SaleDocNum` |
| `latitude` | `Lat` |
| `longitude` | `Long` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `LevelNum`, `Type`, `CityType`, `SOI`, `UGB`, `SupNum`, `Supervisor`, `URL`, `Asmt`, `Book`, `SecuredAsmt`, `LowValue`, `AsmtStatus`, `AsmtDescription`, `UnsecAsmtDesc`, `CurrentDocNum`, `CurrentDocDate`, `Taxability`, `TaxabilityFull`, `TaxabilityDescription`, `TaxRateArea`, `TaxRateAreaDescription`, `UseCodeType`, `HasPool`, `SitusFormatted1`, `SitusFormatted2`, `SitusCity`, `Value601Fixtures`, `Value601FixturesRP`, `Value601Growing`, `Value601PPBusiness`, `Value601PPMobileHome`, `Value601ExemptionOther`, `Value601ExemptionCodeOther`, `IsRestricted`, `ContractNo`, `ContractEffDate`, `ContractExpDate`, `NonRenewal`, `BuildingIsPrimary`, `BuildingPrimarySize`, `BuildingPrimaryCount`, `BuildingPrimaryGrgeAttached`, `BuildingPrimaryCarport`, `BuildingPrimaryStories`, `BuildingPrimaryQualityClass`, `BuildingPrimaryEffectiveYear`, `BuildingPrimaryTotalRooms`, `BuildingPrimaryBedRooms`, `BuildingPrimaryBaths`, `BuildingPrimaryHalfBaths`, `BuildingPrimaryFirePlaces`, `BuildingIsSecondary`, `BuildingSecondarySize`, `BuildingSecondaryCount`, `BuildingSecondaryUnitCount`, `BuildingSecondaryGrgeAttached`, `BuildingSecondaryGrgeDetached`, `BuildingSecondaryCarport`, `SaleTranserType`, `SaleMultiParcel`, `SalePriorRecordingDate`, `SalePriorDocNum`, `SalePriorSalesPrice`, `SalePriorTransferType`, `SalePriorMultiParcel`, `XCoord`, `YCoord`, `last_edited_date`, `MegabyteUpdated`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
