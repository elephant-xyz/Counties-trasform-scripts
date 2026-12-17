# Yuba County, CA: County group findings

- Source: `https://gis.yuba.org/arcgis/rest/services/Public/Parcels_Public/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `056190012000`, `015780009000`, `014944008000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://gis.yuba.org/arcgis/rest/services/Public/Parcels_Public/MapServer/0/query?fips=06115`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Situs1` |
| `legal` | `AsmtDescription` |
| `zoning` | `Zoning1` |
| `use_code` | `UseCode` |
| `units` | `DwellingUnits` |
| `acres` | `Acres_Asmt` |
| `tax_year` | `TaxYear` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `BKPG`, `PARCEL`, `MH`, `ROW`, `StatedArea`, `StatedAreaUnit`, `CalculatedArea`, `HistoryType`, `Split`, `CreatingDocNum_Parcel`, `CreatingDocDate_Parcel`, `CurrentDocNum_Parcel`, `CurrentDocDate_Parcel`, `AsmtCategory`, `AsmtStatus`, `StatusDate`, `BaseDate`, `TRA_ASMT`, `Zoning2`, `LandUse1`, `LandUse2`, `NeighborhoodCode`, `SizeType_Asmt`, `Notes`, `CurrentDocNum_Asmt`, `CurrentDocDate_Asmt`, `CreatingDocNum_Asmt`, `CreatingDocDate_Asmt`, `InactivatedRollYear`, `KillingDocNum`, `KillingDocDate`, `FeeParcel`, `Status`, `TRA_Tax`, `Acres_Tax`, `SizeAcresFtType`, `OwnershipFrom`, `OwnershipThru`, `Situs2`, `AsmtRollYear`, `ParcelDescription`, `IsFormattedAddress`, `CreatedByRecord`, `RetiredByRecord`, `Shape.STArea()`, `Shape.STLength()`, `GlobalID`, `created_user`, `created_date`, `last_edited_user`, `last_edited_date`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
