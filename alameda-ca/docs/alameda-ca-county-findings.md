# Alameda County, CA: County group findings

- Source: `https://services5.arcgis.com/ROBnTHSNjoZ2Wm1P/arcgis/rest/services/Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `1-177-15`, `99A-2906-94`, `986-66-70`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services5.arcgis.com/ROBnTHSNjoZ2Wm1P/arcgis/rest/services/Parcels/FeatureServer/0/query?fips=06001`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `SitusStreetNumber` |
| `situs_street` | `SitusStreetName` |
| `situs_unit` | `SitusUnit` |
| `situs_city` | `SitusCity` |
| `situs_zip` | `SitusZip` |
| `use_code` | `UseCode` |
| `land_value` | `Land` |
| `building_value` | `Imps` |
| `exemption_value` | `HOEX` |
| `taxable_value` | `TotalNetValue` |
| `mail_street` | `MailingAddressStreet`, `MailingAddressUnit` |
| `mail_city` | `MailingAddressCityState` |
| `mail_zip` | `MailingAddressZip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `APN_SORT`, `BOOK`, `PAGE`, `PARCEL`, `SUB_PARCEL`, `CLCA_CATEGORY`, `CENTROID_X`, `CENTROID_Y`, `SortParcel`, `PrintParcel`, `TRAPrimary`, `TRASecondary`, `SitusZip_4`, `CLCALand`, `CLCAImps`, `OTEX`, `LatestDocument_Prefix`, `LatestDocumentSeries`, `LatestDocumentDate`, `MailingAddressZip_4`, `EconUnit`, `EconomicUnit`, `SitusAddress`, `MailingAddress`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
