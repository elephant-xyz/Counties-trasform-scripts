# Davidson County, TN: County group findings

- Source: `https://maps.nashville.gov/arcgis/rest/services/Cadastral/Parcels/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `00300000800`, `00300005300`, `00300000900`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.nashville.gov/arcgis/rest/services/Cadastral/Parcels/MapServer/0/query?fips=47037`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LegalDesc` |
| `zoning` | `Zoning` |
| `use_code` | `LUCode` |
| `use_desc` | `LUDesc` |
| `acres` | `DeededAcreage`, `Acres` |
| `tax_year` | `AssessDate` |
| `land_value` | `LandAppr` |
| `building_value` | `ImprAppr` |
| `market_value` | `TotlAppr` |
| `assessed_value` | `TotlAssd` |
| `sale_date` | `OwnDate` |
| `sale_price` | `SalePrice` |
| `instrument` | `OwnInstr` |
| `owner` | `Owner` |
| `mail_street` | `OwnAddr1`, `OwnAddr2` |
| `mail_city` | `OwnCity` |
| `mail_state` | `OwnState` |
| `mail_zip` | `OwnZip` |
| `situs` | `PropAddr` |
| `situs_city` | `PropCity` |
| `situs_zip` | `PropZip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `FeatureType`, `FloorOrder`, `UnitID`, `ParID`, `DateEst`, `Tract`, `Council`, `TaxDist`, `ParType`, `SaleCode`, `SaleSrc`, `ValidSale`, `OwnAddr3`, `OwnCountry`, `PropHouse`, `PropStreet`, `PropSuite`, `PropState`, `PropInstr`, `PropDate`, `Front`, `Side`, `IsRegular`, `PropFraction`, `StatedArea`, `LandAssd`, `ImprAssd`, `Shape.STArea()`, `Shape.STLength()`, `APN`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
