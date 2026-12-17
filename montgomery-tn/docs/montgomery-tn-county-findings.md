# Montgomery County, TN: County group findings

- Source: `https://gis.mcgtn.org/arcgis/rest/services/ParcelMapForWebApplication/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `1767998`, `1790924`, `1805244`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.mcgtn.org/arcgis/rest/services/ParcelMapForWebApplication/MapServer/0/query?fips=47125`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `Subdivision` |
| `zoning` | `Zoning` |
| `use_code` | `PropType` |
| `use_desc` | `LandUseDesc` |
| `year_built` | `YearBuilt` |
| `living_area` | `LivingArea` |
| `acres` | `DeedAcreage`, `CalcAcreage` |
| `sale_date` | `SalesDate` |
| `sale_price` | `SalesPrice` |
| `instrument` | `InstrumentNumber` |
| `owner` | `Owner1`, `Owner2` |
| `mail_street` | `MailingAddress` |
| `mail_city` | `MailCity` |
| `mail_state` | `MailState` |
| `mail_zip` | `MailZip` |
| `situs` | `PropertyAddress` |
| `situs_city` | `PropertyCity` |
| `latitude` | `YCoordinate` |
| `longitude` | `XCoordinate` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `OBJECTID`, `COUNTY_ID`, `PARCEL_TYPE`, `GISLINK`, `GISLINK2`, `CALC_ACRE`, `GLOBALID`, `LAST_UPDATE`, `AccountNumber`, `AppraisalId`, `CorpId`, `ParcelNo`, `RecordYear`, `TotalCards`, `Lot1`, `Block1`, `Lot2`, `Block2`, `DeedBook`, `DeedPage`, `ZoningDesc`, `ZoningPct`, `Zoning2`, `ZoningDesc2`, `ZoningPct2`, `AreaProximity`, `RoadTypeCode`, `RoadTypeDesc`, `CAMA_GISLink`, `AssessmentClass`, `AssessmentPercent`, `CivilDistrict`, `TaxingDistrictCode`, `TaxingDistrict`, `PropertyTypeDesc`, `NeighborhoodCode`, `Neighborhood`, `OverrideValuation`, `AgUseStatus`, `VacantLand`, `AgUseValue`, `MktLandValue`, `BuildingValue`, `MiscImprovementValue`, `TotalImprovementValue`, `MktAppraisedValue`, `AppraisedValue`, `AssessedValue`, `Dimensions1`, `Dimensions2`, `AdditionalDescription1`, `AdditionalDescription2`, `BldgId`, `BldgNo`, `BldgCardNo`, `BldgType`, `BldgTypeDesc`, `EffYearBuilt`, `Decade`, `AssmtClass`, `BldgMktValue`, `BldgFinalValue`, `BldgImgId`, `ImgPath`, `BldgSketchId`, `SketchPath`, `BaseArea`, `TotalAdjArea`, `UnfinishedArea`, `GarageArea`, `NoStories`, `NoUnits`, `NoRooms`, `NoBeds`, `NoBaths`, `NoFireplaces`, `ExtraFixtures`, `BathTile`, `CabMillWork`, `Electrical`, `ExteriorWall`, `FloorFinish`, `FloorSystem`, `Foundation`, `GradeFactor`, `HeatAir`, `InteriorFinish`, `PaintDecor`, `PartitionFactor`, `RoofCoverDeck`, `RoofFraming`, `SizeFactor`, `StructuralFrame`, `InstrumentType`, `Grantor`, `Grantee`, `DeedSalesPrice`, `SaleType`, `ReasonCode`, `ParcelPointGISLINK`, `ParcelPointXCoord`, `ParcelPointYCoord`, `WebUrl`, `UpdateDate`, `Shape_Length`, `Shape_Area`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
