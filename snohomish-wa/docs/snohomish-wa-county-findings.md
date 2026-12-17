# Snohomish County, WA: County group findings

- Source: `https://gis.snoco.org/host/rest/services/Hosted/CADASTRAL__parcelscent/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `00370400000100`, `00370400000200`, `00370400000500`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.snoco.org/host/rest/services/Hosted/CADASTRAL__parcelscent/FeatureServer/0/query?fips=53061`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `tax_year` | `tax_year` |
| `land_value` | `mklnd` |
| `building_value` | `mkimp` |
| `market_value` | `mkttl` |
| `taxable_value` | `tvr` |
| `acres` | `tab_acres` |
| `use_code` | `usecode` |
| `owner` | `ownername` |
| `mail_street` | `ownerline1`, `ownerline2`, `ownerline3` |
| `mail_city` | `ownercity` |
| `mail_state` | `ownerstate` |
| `mail_zip` | `ownerzip` |
| `situs` | `situsline1` |
| `situs_city` | `situscity` |
| `situs_zip` | `situszip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `objectid`, `par_oid`, `revobjid`, `status`, `createdate`, `corrdate`, `retiredate`, `source`, `comment`, `gis_sq_ft`, `gis_acres`, `tcanumber`, `cuimp`, `culnd`, `xmptdescr`, `situshouse`, `situsprefx`, `situsstrt`, `situssttyp`, `situspostd`, `situsunit`, `situsstate`, `taxprname`, `taxprline1`, `taxprline2`, `taxprline3`, `taxprcity`, `taxprstate`, `taxprzip`, `nbhdcode`, `stacked`, `flatten`, `x_coord`, `y_coord`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
