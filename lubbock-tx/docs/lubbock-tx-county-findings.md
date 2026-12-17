# Lubbock County, TX: County group findings

- Source: `https://gis.lubbockcad.org/arcgis/rest/services/LubbockCADWebService/MapServer/129/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `R118741`, `R120455`, `R353145`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.lubbockcad.org/arcgis/rest/services/LubbockCADWebService/MapServer/129/query?fips=48303`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Legal` |
| `year_built` | `YearBuilt` |
| `living_area` | `TotSqftLvg` |
| `acres` | `LandSizeAC` |
| `lot_sqft` | `LandSizeFT` |
| `land_value` | `LandValue` |
| `market_value` | `TotalValue` |
| `sale_date` | `SaleDate` |
| `deed_book` | `DeedBook` |
| `deed_page` | `DeedPage` |
| `instrument` | `InstrNum` |
| `owner` | `OName` |
| `mail_street` | `OAddr1`, `OAddr2`, `OAddr3` |
| `mail_city` | `OwnerCity` |
| `mail_state` | `OwnerState` |
| `mail_zip` | `OwnerZip` |
| `situs` | `Situs` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `QuickRefID`, `MapNumber`, `SitusSNo`, `SitusPrDir`, `SitusSNm`, `SitusPoDir`, `SitusSTp`, `SitusApt`, `LegalLoc`, `DeedDate`, `NbhdCode`, `TaxUnits`, `IMPClass`, `PPSft`, `ObjectID_1`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
