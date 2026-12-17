# Washoe County, NV: County group findings

- Source: `https://services.arcgis.com/iCGWaR7ZHc5saRIl/arcgis/rest/services/Nightly_OpenData_Update/FeatureServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `106103`, `8583003`, `55410407`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/iCGWaR7ZHc5saRIl/arcgis/rest/services/Nightly_OpenData_Update/FeatureServer/1/query?fips=32031`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `zoning` | `Zoning` |
| `use_code` | `LAND_USE` |
| `year_built` | `YEARBLT` |
| `units` | `UNITS` |
| `acres` | `ACREAGE` |
| `tax_year` | `TAXYEAR` |
| `land_value` | `LANDAPR` |
| `building_value` | `BUILDAPR` |
| `market_value` | `TOTALAPR` |
| `assessed_value` | `TOTALASS` |
| `sale_date` | `SALEDATE` |
| `sale_price` | `SALEPRICE` |
| `mail_street` | `MAILING1`, `MAILING2` |
| `mail_city` | `MAILCITY` |
| `mail_state` | `MAILSTATE` |
| `mail_zip` | `MAILZIP` |
| `situs` | `FullAddress` |
| `situs_zip` | `SITUSZIP` |
| `owner_last` | `LASTNAME` |
| `owner_first` | `FIRSTNAME` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `REGION`, `PIN`, `RECMAP`, `BOOK`, `PAGE`, `BLOCK`, `PARCEL`, `SUBNAME`, `TOWNSHIP`, `RANGE`, `SECTION_`, `FLOOR`, `MAPLINK`, `FLR`, `STREETNUM`, `STREETDIR`, `STREET`, `CITY`, `WATER`, `SEWER`, `TAXDIST`, `BEDROOMS`, `BATHS`, `LANDASS`, `BUILDASS`, `DEPRECIATION`, `OCCUPANCY`, `PROPCODE`, `STORIES`, `TOWNHOUSE`, `SQFEET`, `AVCONSYEAR`, `BUILDINGTYPE`, `NBHD`, `SPECPROPCODE`, `QC`, `LAND_BASE`, `NBC`, `Fireplaces`, `Agency`, `AG_ABBR`, `ZoningWithDetail`, `HeatType`, `SecHeatType`, `Zoning_GIS`, `STRAP`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
