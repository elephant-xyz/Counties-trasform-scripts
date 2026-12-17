# Jackson County, MO: County group findings

- Source: `https://services3.arcgis.com/4LOAHoFXfea6Y3Et/arcgis/rest/services/Parcel_Information/FeatureServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `30210242303000000`, `30340193400003001`, `30330172800000000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services3.arcgis.com/4LOAHoFXfea6Y3Et/arcgis/rest/services/Parcel_Information/FeatureServer/1/query?fips=29095`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `PARCEL_ADDRESS` |
| `owner` | `OWNER_NAMES` |
| `mail_street` | `OWNER_ADDRESS` |
| `legal` | `LEGDESC` |
| `subdivision` | `RecordName` |
| `use_code` | `LUC` |
| `use_desc` | `LUC_DESC` |
| `year_built` | `YRBLT` |
| `living_area` | `SFLA` |
| `acres` | `ACRES_1` |
| `tax_year` | `TAXYR` |
| `market_value` | `MKTVAL` |
| `assessed_value` | `ASDVAL` |
| `taxable_value` | `TAXVAL` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Name`, `ParcelSubtype`, `CreatedByRecord`, `RetiredByRecord`, `StatedArea`, `StatedAreaUnit`, `CalculatedArea`, `MiscloseRatio`, `MiscloseDistance`, `IsSeed`, `created_user`, `create_date`, `last_edited_date`, `GlobalID`, `PropertyID`, `parcel_id`, `FloorDesignator`, `ZDesignator`, `FloorName`, `InstrumentNo`, `CartogNote`, `last_edited_user`, `CloakedParcel`, `Counter`, `VALIDATIONSTATUS`, `CID`, `TDD`, `TIFproject`, `TIFdistrict`, `School`, `TCA`, `SquareFootage`, `Fire`, `Water`, `created_date`, `Status`, `Acres`, `LIBRARY`, `PID`, `NID`, `X`, `Y`, `RetiredRecord`, `Direction`, `OBJECTID_1`, `HIDENAME`, `TAXDIST`, `RMBED`, `FULL_BATH`, `HALF_BATH`, `CDU`, `GRADE`, `EFFYR`, `YRREMOD`, `TOT_RES`, `EXCODES`, `PARCEL_HASH`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
