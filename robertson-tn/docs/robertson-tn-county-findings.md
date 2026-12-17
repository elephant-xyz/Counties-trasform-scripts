# Robertson County, TN: County group findings

- Source: `https://tnmap.tn.gov/arcgis/rest/services/ENVIRONMENTAL/COMPTROLLER_OLG_LANDUSE/MapServer/2/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `074001    00100`, `074002    03500`, `074001    00400`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://tnmap.tn.gov/arcgis/rest/services/ENVIRONMENTAL/COMPTROLLER_OLG_LANDUSE/MapServer/2/query?fips=47147`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SUBNAME` |
| `use_code` | `LU_CLASSIFICATION` |
| `year_built` | `YRBLT` |
| `living_area` | `SUM_SFLA` |
| `acres` | `LU_ACRES` |
| `land_value` | `LANDVALUE` |
| `building_value` | `IMPVALUE` |
| `market_value` | `APPRAISAL` |
| `situs` | `ADDRESS` |
| `situs_city` | `CITY` |
| `situs_zip` | `ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `WATERSEWER`, `ELEC`, `GAS`, `NUMBUILDINGS`, `NUMOFMH`, `NUMOFCARDS`, `EFFYRBLT`, `STATE`, `COUNTY`, `AADT_2018`, `AADT_2017`, `AADT_2016`, `AADT_2015`, `LINK`, `SEARCH`, `CMAP`, `GP`, `PARCEL`, `GOOGLESAT`, `STREETVIEW`, `FLOODPLAIN`, `HOUSEINFLOODPLAIN`, `ACRESINFLOOD`, `PEROFPARCELINFLOOD`, `INTERSTATEACCESSTENMINUTES`, `RETAILACCESSFIFTEENMINUTES`, `BORDERSRAILROAD`, `MAJORROADFRONTAGE`, `POPGROWTHAREA`, `EMPLOYMENTHUB`, `DEVELOPMENTOPPORTUNITIES`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
