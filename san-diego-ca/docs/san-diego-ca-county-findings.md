# San Diego County, CA: County group findings

- Source: `https://geo.sandag.org/server/rest/services/Hosted/Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `4982603900`, `4982604500`, `1063405100`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://geo.sandag.org/server/rest/services/Hosted/Parcels/FeatureServer/0/query?fips=06073`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `situs_address` |
| `situs_predir` | `situs_pre_dir` |
| `situs_street` | `situs_street` |
| `situs_suffix` | `situs_suffix` |
| `situs_postdir` | `situs_post_dir` |
| `situs_unit` | `situs_suite` |
| `situs_city` | `situs_community` |
| `situs_zip` | `situs_zip` |
| `legal` | `legldesc` |
| `subdivision` | `subname` |
| `zoning` | `asr_zone` |
| `use_code` | `asr_landuse` |
| `units` | `unitqty` |
| `acres` | `acreage` |
| `land_value` | `asr_land` |
| `building_value` | `asr_impr` |
| `assessed_value` | `asr_total` |
| `sale_date` | `docdate` |
| `instrument` | `docnmbr` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `objectid`, `apn_8`, `parcelid`, `fractint`, `situs_juris`, `situs_fraction`, `situs_building`, `doctype`, `taxstat`, `ownerocc`, `tranum`, `submap`, `nucleus_zone_cd`, `nucleus_use_cd`, `year_effective`, `total_lvg_area`, `bedrooms`, `baths`, `addition_area`, `garage_conversion`, `garage_stalls`, `carport_stalls`, `pool`, `par_view`, `usable_sq_feet`, `qual_class_shape`, `nucleus_situs_from_nbr`, `nucleus_situs_thru_nbr`, `nucleus_situs_thru_fractn`, `x_coord`, `y_coord`, `overlay_juris`, `sub_type`, `multi`, `SHAPE__Length`, `SHAPE__Area`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
