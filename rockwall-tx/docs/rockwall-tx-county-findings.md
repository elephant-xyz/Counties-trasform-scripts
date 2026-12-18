# Rockwall County, TX: County group findings

- Source: `https://services9.arcgis.com/9RjmpzvuPPeYSNdf/arcgis/rest/services/CAD_Data_to_Address_Lookup/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `20420`, `54398`, `54122`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services9.arcgis.com/9RjmpzvuPPeYSNdf/arcgis/rest/services/CAD_Data_to_Address_Lookup/FeatureServer/0/query?fips=48397`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legaldesc` |
| `acres` | `legalacre` |
| `tax_year` | `valueyear` |
| `land_value` | `ownerland` |
| `building_value` | `ownerimpro` |
| `market_value` | `ownermarke` |
| `sale_date` | `deeddt` |
| `owner` | `fileasname` |
| `mail_street` | `owneraddr` |
| `situs_number` | `streetnum` |
| `situs_street` | `streetnam` |
| `situs_suffix` | `streetsuf` |
| `situs_city` | `streetcity` |
| `situs_zip` | `streetzip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `FID`, `pyear`, `secondname`, `refid2`, `marketarea`, `schoolcode`, `citycode`, `countycode`, `esdcode`, `legaldesc2`, `block`, `lot`, `tract`, `ascode`, `mapid`, `geoid`, `streetpre`, `streetstat`, `ownersuite`, `ownercity`, `ownerstate`, `ownerzip`, `deedorder`, `volume`, `page`, `instrument`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
