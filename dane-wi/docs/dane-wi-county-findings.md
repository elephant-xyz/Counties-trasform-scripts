# Dane County, WI: County group findings

- Source: `https://services3.arcgis.com/n6uYoouQZW75n5WI/arcgis/rest/services/Wisconsin_Statewide_Parcels_DB/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `050603380003`, `050603485007`, `050601282908`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services3.arcgis.com/n6uYoouQZW75n5WI/arcgis/rest/services/Wisconsin_Statewide_Parcels_DB/FeatureServer/0/query?fips=55025`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `SITEADRESS` |
| `situs_zip` | `ZIPCODE` |
| `owner` | `OWNERNME1`, `OWNERNME2` |
| `mail_street` | `PSTLADRESS` |
| `use_code` | `PROPCLASS` |
| `acres` | `DEEDACRES` |
| `tax_year` | `TAXROLLYEAR` |
| `land_value` | `LNDVALUE` |
| `building_value` | `IMPVALUE` |
| `market_value` | `ESTFMKVALUE` |
| `assessed_value` | `CNTASSDVALUE` |
| `tax_amount` | `NETPRPTA` |
| `latitude` | `LATITUDE` |
| `longitude` | `LONGITUDE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `STATEID`, `TAXPARCELID`, `PARCELDATE`, `ADDNUMPREFIX`, `ADDNUM`, `ADDNUMSUFFIX`, `PREFIX`, `STREETNAME`, `STREETTYPE`, `SUFFIX`, `LANDMARKNAME`, `UNITTYPE`, `UNITID`, `PLACENAME`, `ZIP4`, `STATE`, `SCHOOLDIST`, `SCHOOLDISTNO`, `MFLVALUE`, `GRSPRPTA`, `AUXCLASS`, `ASSDACRES`, `GISACRES`, `CONAME`, `LOADDATE`, `PARCELFIPS`, `PARCELSRC`, `SITEADRESS_STAND`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
