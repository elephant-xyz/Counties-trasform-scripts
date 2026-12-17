# Delaware County, OH: County group findings

- Source: `https://services2.arcgis.com/ziXVKVy3BiopMCCU/arcgis/rest/services/ParcelsProposedValue/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `31614001016005`, `31612001012004`, `31612001021001`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services2.arcgis.com/ziXVKVy3BiopMCCU/arcgis/rest/services/ParcelsProposedValue/FeatureServer/0/query?fips=39041`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `FullAddress` |
| `owner` | `DeededOwner` |
| `use_code` | `ClassCode` |
| `use_desc` | `ClassCodeDesc` |
| `living_area` | `FinishedLivingArea` |
| `acres` | `Acres` |
| `market_value` | `CurrentValue` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `ALT_PID`, `NeighborhoodCode`, `TaxCode`, `SchoolCode`, `ProposedValue`, `ProposedCAUVValue`, `IMG`, `UseCode`, `FullBathCount`, `HalfBathCount`, `BedroomCount`, `TaxCodeDesc`, `SchoolCodeDesc`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
