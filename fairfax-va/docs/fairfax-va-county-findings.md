# Fairfax County, VA: County group findings

- Source: `https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services/Tax_Administration_Real_Estate_Legal_Data/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0102 14  0231`, `1011 05130018`, `1022 02020532`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services/Tax_Administration_Real_Estate_Legal_Data/FeatureServer/0/query?fips=51059`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL1`, `LEGAL2`, `LEGAL3` |
| `acres` | `ACRES` |
| `lot_sqft` | `SQFT` |
| `situs_number` | `ADRNO` |
| `situs_predir` | `ADRDIR` |
| `situs_street` | `ADRSTR` |
| `situs_suffix` | `ADRSUF` |
| `situs_postdir` | `ADRSUF2` |
| `situs_city` | `CITYNAME` |
| `situs_zip` | `ZIP1` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `TAXYR`, `ADRPRE`, `ADRADD`, `TAXDIST`, `TAXDIST_DESC`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
