# Lucas County, OH: County group findings

- Source: `https://lcaudgis.co.lucas.oh.us/gisaudserver/rest/services/TylerProduction/Auditor_GIS_Layers/MapServer/5/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `1899335`, `1864048`, `1542987`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://lcaudgis.co.lucas.oh.us/gisaudserver/rest/services/TylerProduction/Auditor_GIS_Layers/MapServer/5/query?fips=39095`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESCRIPTION` |
| `zoning` | `ZONING` |
| `use_code` | `LUC` |
| `acres` | `ACREAGE_CALC` |
| `tax_year` | `TAXYR` |
| `owner` | `OWNER` |
| `mail_street` | `MAILING_ADDRESS` |
| `situs` | `PROPERTY_ADDRESS` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `AREA_NUM`, `BLOCK_NUM`, `LOT_NUM`, `ASSESSOR_NUM`, `ACREAGE`, `PARCEL_CODE`, `created_date`, `last_edited_date`, `JUR`, `ALT_ID`, `CLASS`, `ROLLTYPE`, `XCOORD`, `YCOORD`, `TAXDIST`, `SPECUSE`, `Shape.STArea()`, `Shape.STLength()`, `SUBDIV_CODE`, `SPECIAL_NUM`, `GlobalID`, `created_user`, `last_edited_user`, `OBJECTID_1`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
