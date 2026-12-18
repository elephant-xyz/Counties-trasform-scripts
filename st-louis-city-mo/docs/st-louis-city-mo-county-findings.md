# St. Louis city County, MO: County group findings

- Source: `https://maps8.stlouis-mo.gov/arcgis/rest/services/ASSESSOR/Assessor_Public_Parcels/MapServer/11/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `04049030000`, `04639120000`, `02669010000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps8.stlouis-mo.gov/arcgis/rest/services/ASSESSOR/Assessor_Public_Parcels/MapServer/11/query?fips=29510`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LegalDesc1`, `LegalDesc2`, `LegalDesc3`, `LegalDesc4`, `LegalDesc5` |
| `zoning` | `Zoning` |
| `use_code` | `AsrLandUse1` |
| `year_built` | `FirstYearBuilt` |
| `lot_sqft` | `LandArea` |
| `tax_amount` | `BillTaxAmt` |
| `sale_date` | `ResSaleDate` |
| `sale_price` | `ResSalePrice` |
| `deed_book` | `RecBookNum` |
| `deed_page` | `RecPageNum` |
| `owner` | `OwnerName`, `OwnerName2` |
| `mail_street` | `OwnerAddr` |
| `mail_city` | `OwnerCity` |
| `mail_state` | `OwnerState` |
| `mail_zip` | `OwnerZIP` |
| `situs_zip` | `ZIP` |
| `units` | `NbrOfUnits` |
| `tax_year` | `BillYear` |
| `land_value` | `AsdLand` |
| `building_value` | `AsdImprove` |
| `assessed_value` | `AsdTotal` |
| `situs_number` | `LowAddrNum` |
| `situs_predir` | `StPreDir` |
| `situs_street` | `StName` |
| `situs_suffix` | `StType` |
| `situs_postdir` | `StSufDir` |
| `situs_unit` | `StdUnitNum` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `CityBlock`, `Parcel`, `OwnerCode`, `ColParcelId`, `ColCityBlock`, `ColParcel`, `PrimAddrRecNum`, `AddrType`, `LowAddrSuf`, `HighAddrNum`, `HighAddrSuf`, `NLC`, `Parity`, `OwnerCountry`, `OwnerRank`, `AsrClassCode`, `PropertyClassCode`, `AsrLanduse2`, `IsAbatedProperty`, `AbatementType`, `AbatementStartYear`, `AbatementEndYear`, `RedevPhase`, `RedevYearEnd`, `RedevPhase2`, `RedevYearEnd2`, `VacantLot`, `SpecBusDist`, `SpecBusDist2`, `SpecBusDist3`, `TIFDist`, `LendingAgcy`, `Condominium`, `NbrOfUnitsSource`, `NbrOfApts`, `Frontage`, `RecDailyDate`, `RecDailyNum`, `AsdResLand`, `AsdResImprove`, `AsdComLand`, `AsdComImprove`, `AsdAgrLand`, `AsdAgrImprove`, `BillSuffix`, `BillLand`, `BillImprove`, `BillTotal`, `BillResLand`, `BillResImprove`, `BillComLand`, `BillComImprove`, `BillAgrLand`, `BillAgrImprove`, `TaxBalDue`, `AprLand`, `AprResLand`, `AprResImprove`, `AprComLand`, `AprComImprove`, `AprAgrLand`, `AprAgrImprove`, `AprExemptLand`, `AprExemptImprove`, `CostAprImprove`, `AsmtAppealYear`, `AsmtAppealNum`, `AsmtAppealType`, `PriorAsdDate`, `PriorAsdLand`, `PriorAsdImprove`, `PriorAsdTotal`, `PriorTaxAmt`, `CDALandUse1`, `CDALandUse2`, `LRMSUnitNum`, `FormBasedDist1`, `FormBasedType1`, `FormBasedDist2`, `FormBasedType2`, `CUPArea`, `PUDArea`, `SPDArea`, `SUDArea`, `TODArea`, `NbrOfBldgsRes`, `NbrOfBldgsCom`, `LastYearBuilt`, `VacBldgYear`, `GeoCityBlockPart`, `Ward20`, `Precinct20`, `InspArea20`, `Ward10`, `Precinct10`, `InspArea10`, `Ward00`, `Precinct02`, `Precinct04`, `Nbrhd`, `CDADist`, `CDASubDist`, `PoliceDist`, `IsHUDQualifiedTract`, `ComNeedGrantCode`, `CensTract20`, `CensBlock20`, `CensTract10`, `CensBlock10`, `CensBlock00`, `Ward90`, `Precinct90`, `CensBlock90`, `HouseConsDist`, `AsrNbrhd`, `EntZone`, `ImpactArea`, `CTDArea`, `LeafArea`, `MaintZoneWC`, `TransDevDist`, `BedBreakfastDist`, `CORTEXArea`, `Ch99Area`, `Ch100Area`, `Ch353Area`, `ParkNum`, `CityLandmark`, `CityLandmarkDist`, `CertLocalHistDist`, `LocalHistDist`, `NatHistDist`, `NatHistLandmark`, `NatRegSite`, `PresRevDist`, `FloodPlain`, `OnFloodBlock`, `SpecParcelType`, `SubParcelType`, `NbrOfSubAccts`, `NbrOfCondos`, `LRMSParcel`, `AcctPrimary`, `GisPrimary`, `GisCityBLock`, `GisParcel`, `GisOwnerCode`, `Handle`, `Parcel9`, `OwnerOcc`, `FirstDate`, `LastDate`, `OwnerUpdate`, `SQFT`, `SITEADDR`, `Location`, `LowerParcelId`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
