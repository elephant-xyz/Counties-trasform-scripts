# Virginia Beach city County, VA: County group findings

- Source: `https://geo.vbgov.com/mapservices/rest/services/Basemaps/Property_Information/MapServer/12/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `14987925480000`, `14794989230000`, `14995987720000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://geo.vbgov.com/mapservices/rest/services/Basemaps/Property_Information/MapServer/12/query?fips=51810`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `PROP_CLASS` |
| `use_desc` | `LAND_USE` |
| `subdivision` | `SUBDIVISION` |
| `zoning` | `ZONING` |
| `lot_sqft` | `TAX_AREA` |
| `latitude` | `LATITUDE` |
| `longitude` | `LONGITUDE` |
| `situs` | `PROP_ADDRESS` |
| `situs_zip` | `ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `ST_NUM`, `ST_NAME`, `ST_TYPE`, `ST_DIR`, `FEMA_ZONE_BLDG`, `NOISE_ZONE`, `AICUZ_ZONE`, `MAP_BOOK`, `MAP_PAGE`, `INSTRUMENT`, `SOIL_TYPE`, `SOIL_DESC`, `WATERSHED`, `CENSUS_TRACT`, `CENSUS_BLKGRP`, `CENSUS_BLOCK`, `VOTING_DISTRICT_NAME`, `VOTING_PRECINCT`, `AGRID`, `GP_COMP`, `GP_10K`, `GP_TAX`, `SP_X`, `SP_Y`, `MAPBOOK_LINK`, `POLICE_PRECINCT`, `POLICE_PATROL_ZONE`, `RECORDED_GPIN`, `LOT_NUMBER`, `TAX_DISTRICT`, `TAX_DISTRICT_DESCRIPTION`, `PLANNING_SUBDIVISION_ID`, `PLANNING_SUBDIVISION_NAME`, `FULL_ADDR`, `PROP_ADDRESS_SEARCH`, `SHAPE.STArea()`, `SHAPE.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
