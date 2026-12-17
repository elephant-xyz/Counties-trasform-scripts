# Larimer County, CO: County group findings

- Source: `https://maps1.larimer.org/arcgis/rest/services/MapServices/Parcels/MapServer/3/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `8811307001`, `1929000019`, `3028376010`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://maps1.larimer.org/arcgis/rest/services/MapServices/Parcels/MapServer/3/query?fips=08069`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_desc` | `ACCTTYPE` |
| `owner` | `NAME`, `NAME1` |
| `mail_street` | `MAILINGADDRESS` |
| `mail_city` | `MAILINGCITY` |
| `mail_state` | `MAILINGSTATE` |
| `mail_zip` | `MAILINGZIPCODE` |
| `situs` | `LOCADDRESS` |
| `situs_city` | `LOCCITY` |
| `situs_zip` | `LOCZIPCODE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `TAXDIST`, `SCHEDNUM`, `IS_INCORPORATED`, `IS_INCORPORATED_NAME`, `RUNDATE`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
