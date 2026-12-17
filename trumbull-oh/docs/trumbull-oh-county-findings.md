# Trumbull County, OH: County group findings

- Source: `https://webgis.co.trumbull.oh.us/gisserver/rest/services/Maps/TaxParcels/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `39-429694`, `39-429740`, `39-429770`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: live manifest before 23:11 AKST). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://webgis.co.trumbull.oh.us/gisserver/rest/services/Maps/TaxParcels/MapServer/0/query?fips=39155`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `mlocStrNo` |
| `situs_street` | `mlocStrName` |
| `owner` | `DeededOwner` |
| `mail_street` | `TaxpStreetNumber`, `TaxpStreetName`, `TaxpStreetSuffix`, `TaxpStreetSuffixDir` |
| `mail_city` | `TaxpCity` |
| `mail_state` | `TaxpState` |
| `mail_zip` | `TaxpZipcode` |
| `legal` | `mlegalDescription` |
| `use_code` | `mClassificationId` |
| `acres` | `macres` |
| `land_value` | `MKT_Land_Value` |
| `building_value` | `MKT_Impr_Value` |
| `market_value` | `MKT_Total_Value` |
| `tax_amount` | `AnnualTax` |
| `sale_date` | `InstumentDate` |
| `sale_price` | `SaleAmount` |
| `instrument` | `INSTRUMENT_NUM` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PIN`, `ROUTING`, `PARCEL_FIXED`, `OWNERSHIP_OID`, `OWNERSHIP_COUNT`, `EditedBy`, `CreatedBy`, `EditedByDate`, `CreatedByDate`, `mpropertyNumber`, `mmapNumber`, `mcamaId`, `CardCount`, `NeighborhoodCode`, `mlocStrDir`, `mlocStrNo2`, `mlocStrSuffix`, `mlocStrSuffixDir`, `msecondaryAddress`, `mlocCity`, `mlocState`, `mlocZipCode`, `mlocDescription`, `mfrontfootage`, `mdeedVolume`, `mdeedPage`, `Par_Deleted`, `mlot`, `msublot`, `OwnName`, `OwnFirstName`, `OwnMiddleInitial`, `OwnLastName`, `OwnNameSuffix`, `OwnBusiness`, `OwnStreetName`, `OwnStreetNumber`, `OwnStreetDirection`, `OwnStreetSuffix`, `OwnSufDir`, `OwnSecondaryAddress`, `OwnCity`, `OwnState`, `OwnZipcode`, `OwnCountry`, `OwnAttentionline`, `TaxpName`, `TaxpFirstName`, `TaxpMiddleInitial`, `TaxpLastName`, `TaxpNameSuffix`, `TaxpBusiness`, `TaxpStreetDirection`, `TaxpSecondaryAddress`, `TaxpCountry`, `TaxpAttentionline`, `Spec_Flag`, `mtaxsetCode`, `mstateSchoolcode`, `mvaluedBy`, `CAUV_Value`, `MKT_Tot_Total`, `ValidSale`, `NumberOfPropertiesInSale`, `InstumentType`, `Conveyance`, `DeedNumber`, `Hmstd_Flag`, `Foreclosed`, `NewConstruction`, `Reduction25`, `BORflag`, `DividedProperty`, `LandVal`, `ImproveVal`, `SpecAssessment`, `TaxesPaid`, `Delinquent`, `mroutingNumber`, `Zoning`, `Parcel_Type`, `ForeclosureStep`, `TresCode`, `BC`, `activeYear`, `LenderId`, `TaxLienStatus`, `OwnOtherInfo`, `mFORCmessageid`, `msubdivision`, `Shape.STArea()`, `Shape.STLength()`, `SaleDate`, `GlobalID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
