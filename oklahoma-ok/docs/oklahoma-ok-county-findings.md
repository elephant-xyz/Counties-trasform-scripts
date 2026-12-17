# Oklahoma County, OK: County group findings

- Source: `https://services8.arcgis.com/euhkr1dAJeQBIjV0/arcgis/rest/services/TaxParcelsPublics_view/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `R199154260`, `R063341000`, `R064146530`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services8.arcgis.com/euhkr1dAJeQBIjV0/arcgis/rest/services/TaxParcelsPublics_view/FeatureServer/0/query?fips=40109`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legal` |
| `subdivision` | `subname` |
| `use_desc` | `accttype` |
| `acres` | `acres` |
| `land_value` | `landvalue` |
| `market_value` | `currentmarket` |
| `assessed_value` | `currentassessed` |
| `taxable_value` | `netassessed` |
| `owner` | `name1` |
| `mail_street` | `mailingaddress1` |
| `mail_city` | `city` |
| `mail_state` | `state` |
| `mail_zip` | `zipcode` |
| `situs` | `location` |
| `situs_city` | `locationcity` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `globalid`, `propertyid`, `mapnumber`, `taxdistrict`, `PARCELNB_1`, `taxdistrictname`, `name2`, `name3`, `parentaccount`, `currentaccountadjustments`, `currenttaxable`, `currentmillevy`, `subno`, `block`, `lot`, `section`, `township`, `range`, `qtr`, `qtrqtr`, `width`, `depth`, `trlink`, `saledate`, `econarea`, `nbhd`, `vipp`, `SalePrice`, `RecordedDate`, `TransferId`, `pin`, `SalesValidity`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
