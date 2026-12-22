# Fort Bend County, TX: County group findings

- Source: `https://services2.arcgis.com/D4saGHECICkCeoJm/arcgis/rest/services/FBCAD_Public_Data/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `R100004`, `R326222`, `R327681`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/D4saGHECICkCeoJm/arcgis/rest/services/FBCAD_Public_Data/FeatureServer/0/query?fips=48157`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL` |
| `year_built` | `YEARBUILT` |
| `living_area` | `TOTSQFTLVG` |
| `acres` | `LANDSIZEAC` |
| `lot_sqft` | `LANDSIZEFT` |
| `land_value` | `LANDVALUE` |
| `building_value` | `IMPVALUE` |
| `market_value` | `TOTALVALUE` |
| `use_code` | `Building_SPTB_Code` |
| `sale_date` | `DEEDDATE` |
| `instrument` | `INSTRUNUM` |
| `owner` | `OWNERNAME` |
| `mail_street` | `OADDR2` |
| `mail_city` | `OWNERCITY` |
| `mail_state` | `OWNERSTATE` |
| `mail_zip` | `OWNERZIP` |
| `situs` | `SITUS` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `UID`, `PROPNUMBER`, `XREFOFLOT`, `MAPNUMBER`, `OADDR1`, `OADDR3`, `SITUSSNO`, `SITUSPRDIR`, `SITUSSNM`, `SITUSPODIR`, `SITUSSTP`, `SITUSAPT`, `LEGALLOC`, `DEEDBOOK`, `DEEDPAGE`, `NBHDCODE`, `TAXUNITS`, `EXEMPTIONS`, `Land_State_Code`, `Land_Type`, `Land_AG_Code`, `Land_Access`, `Building_Class`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
