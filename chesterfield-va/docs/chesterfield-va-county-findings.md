# Chesterfield County, VA: County group findings

- Source: `https://services3.arcgis.com/TsynfzBSE6sXfoLq/ArcGIS/rest/services/Cadastral/FeatureServer/3/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `6746659697`, `6666618934`, `6686622458`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services3.arcgis.com/TsynfzBSE6sXfoLq/ArcGIS/rest/services/Cadastral/FeatureServer/3/query?fips=51041`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SubdivisionName` |
| `use_code` | `UseCode` |
| `year_built` | `Year_Built` |
| `living_area` | `FinishedArea` |
| `acres` | `DeededAcres` |
| `tax_year` | `AssessmentYear` |
| `land_value` | `FairMarketValue` |
| `building_value` | `ImprovementValue` |
| `assessed_value` | `TotalAssessment` |
| `sale_date` | `SaleDate` |
| `sale_price` | `SalePrice` |
| `deed_book` | `Deed_Book` |
| `deed_page` | `Page` |
| `owner` | `OwnerName` |
| `mail_street` | `OwnerAddress` |
| `mail_city` | `OwnerCity` |
| `mail_state` | `OwnerState` |
| `mail_zip` | `OwnerZip` |
| `situs` | `Address` |
| `situs_zip` | `Zip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Name`, `MPN`, `ParcelType`, `CornerLot`, `LotNum`, `StateCode`, `CountyCode`, `NeighborhoodNum`, `BPSizeType`, `LandUseValue`, `Exempt`, `SubdivisionSec`, `Block`, `Lot`, `Stories`, `Style`, `ConstructionType`, `FoundationType`, `ExteriorFinish`, `Roof`, `Rooms`, `Bedrooms`, `FullBath`, `HalfBath`, `HeatType`, `AC`, `Chimney`, `Basement`, `FinishedBasement`, `LowerLevelFinished`, `AdditionalDep`, `UnfinishedArea`, `FinishBasementArea`, `UnfinishBasementArea`, `NumberLots`, `WaterConnect`, `ElectConnect`, `SewerConnect`, `GasConnect`, `Well`, `Septic`, `PavedStreet`, `CurbGutter`, `StDrain`, `EsmtPercent`, `FloodPercent`, `StreetName`, `StreetType`, `StreetDir`, `ZipZip`, `Tax_ID`, `House_Num`, `RealEstateLink`, `FloodPlainPercentage`, `RPAPercentage`, `MajorEasementPercentage`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
