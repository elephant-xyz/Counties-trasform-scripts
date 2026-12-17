# Bradley County, TN: County group findings

- Source: `https://services1.arcgis.com/Ev0M319ggvf3XvKr/arcgis/rest/services/Parcel_Query/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `47378`, `50367`, `49998`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/Ev0M319ggvf3XvKr/arcgis/rest/services/Parcel_Query/FeatureServer/0/query?fips=47011`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SubdName` |
| `zoning` | `Zoning` |
| `use_code` | `PropType` |
| `use_desc` | `PropType` |
| `year_built` | `YearBuilt` |
| `living_area` | `BldSqFt` |
| `acres` | `CALC_ACRE` |
| `tax_year` | `YearID` |
| `land_value` | `LandValue` |
| `building_value` | `BldValue` |
| `market_value` | `TotalValue` |
| `assessed_value` | `AssessValue` |
| `sale_date` | `SaleDate` |
| `sale_price` | `SalePrice` |
| `deed_ref` | `DeedRef` |
| `owner` | `Owner1`, `Owner2`, `Owner3` |
| `mail_street` | `MailAddr1`, `MailAddr2`, `MailAptNum` |
| `mail_city` | `MailCity` |
| `mail_state` | `MailState` |
| `mail_zip` | `MailZip` |
| `situs` | `FullAddr` |
| `situs_zip` | `LocationZip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `PARCEL_TYPE`, `GISLINK`, `GISLINK2`, `MAP`, `CNTLMAP`, `GROUP_`, `PARCEL`, `MAP_SCALE`, `County_ID`, `Source`, `GlobalID`, `Tax_Year`, `LASTEDITOR`, `LASTUPDATE`, `CREATEDBY`, `CREATEDATE`, `OBJECTID`, `GISKey`, `ParcelID`, `Map_1`, `Group1`, `Parcel_1`, `PI`, `SPI`, `AddrNum`, `AddrNumSuf`, `StName`, `LocCityCounty`, `MailCountry`, `CivilDist`, `CityCode`, `CityAnnexDate`, `StreetType`, `Topography`, `Utilities`, `AreaCode`, `PlatBook`, `PlatPage`, `SubdBlock`, `SubdLot`, `LandArea`, `AreaUOM`, `ImprovedStatus`, `BldType`, `Baths`, `Beds`, `SalePT`, `Grantor`, `Grantee`, `SaleCode`, `SoldAsVacant`, `YardItemValue`, `GlobalID_1`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
