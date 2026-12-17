# Riverside County, CA: County group findings

- Source: `https://gis.conserveriverside.com/arcgis/rest/services/PublicServices/Parcel_Info_Public/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `173082017`, `177391011`, `290840019`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.conserveriverside.com/arcgis/rest/services/PublicServices/Parcel_Info_Public/FeatureServer/0/query?fips=06065`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `situs_street` |
| `situs_city` | `city` |
| `use_desc` | `class_code` |
| `subdivision` | `subdivision_name` |
| `acres` | `recorded_acreage` |
| `mail_street` | `mail_street` |
| `mail_city` | `mail_city` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `situs_city`, `street_number`, `street_predirection`, `street_name`, `street_type`, `street_suffix`, `unit_number`, `zip_code`, `multiple`, `geo_acreage`, `roughstep_number`, `criteria_cellgroup`, `plant_name`, `plant_name2`, `insect_name`, `Shape__Area`, `Shape__Length`, `objectid`, `came_from`, `hmu`, `subunit`, `sub_areaplan`, `criteria_cell`, `amphibian_name`, `burrowing_owl`, `mammal_name`, `criteria_species_name`, `criteria_species_name2`, `cg_pretext`, `cc_pretext`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
