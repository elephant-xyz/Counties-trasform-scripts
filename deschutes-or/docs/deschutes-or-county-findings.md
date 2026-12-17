# Deschutes County, OR: County group findings

- Source: `https://maps.deschutes.org/arcgis/rest/services/Dial2_Taxlots/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `141119C007200`, `141117C000800`, `141031B001700`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.deschutes.org/arcgis/rest/services/Dial2_Taxlots/MapServer/0/query?fips=41017`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Taxlot_Assessor_Account.Address` |
| `situs_city` | `Taxlot_Assessor_Account.City` |
| `situs_zip` | `Taxlot_Assessor_Account.Zip` |
| `subdivision` | `Taxlot_Assessor_Account.Subdivision` |
| `owner` | `dbo_GIS_MAILING.OWNER` |
| `mail_street` | `dbo_GIS_MAILING.M_ADDRESS` |
| `mail_city` | `dbo_GIS_MAILING.M_CITY` |
| `mail_state` | `dbo_GIS_MAILING.M_STATE` |
| `mail_zip` | `dbo_GIS_MAILING.M_ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `Taxlot_Assessor_Account.OBJECTID`, `Taxlot_Assessor_Account.RELIABILITYCODE`, `Taxlot_Assessor_Account.AUTODATE`, `Taxlot_Assessor_Account.AUTOMETHOD`, `Taxlot_Assessor_Account.AUTOWHO`, `Taxlot_Assessor_Account.TOWNSHIP`, `Taxlot_Assessor_Account.RANGE`, `Taxlot_Assessor_Account.SECTION`, `Taxlot_Assessor_Account.QUARTER`, `Taxlot_Assessor_Account.SIXTEENTH`, `Taxlot_Assessor_Account.PARCEL`, `Taxlot_Assessor_Account.MAPSUP`, `Taxlot_Assessor_Account.MAPNUMBER`, `Taxlot_Assessor_Account.Shape_Length`, `Taxlot_Assessor_Account.Shape_Area`, `Taxlot_Assessor_Account.House_Number`, `Taxlot_Assessor_Account.Direction`, `Taxlot_Assessor_Account.Street_Name`, `Taxlot_Assessor_Account.Street_Type`, `Taxlot_Assessor_Account.Unit_Number`, `Taxlot_Assessor_Account.State`, `Taxlot_Assessor_Account.Subdiv_Code`, `Taxlot_Assessor_Account.Block`, `Taxlot_Assessor_Account.Lot`, `Taxlot_Assessor_Account.MA`, `Taxlot_Assessor_Account.SA`, `Taxlot_Assessor_Account.Percent_Good`, `Taxlot_Assessor_Account.LegalLot`, `Taxlot_Assessor_Account.UGB`, `Taxlot_Assessor_Account.FirePatrol`, `Taxlot_Assessor_Account.NH`, `Taxlot_Assessor_Account.Pre_Direction`, `dbo_GIS_MAILING.OBJECTID`, `dbo_GIS_MAILING.MAP_TAXLOT`, `dbo_GIS_MAILING.ACCOUNT_ID`, `dbo_GIS_MAILING.AGENT`, `dbo_GIS_MAILING.IN_CARE_OF`, `dbo_GIS_MAILING.M_CITYSTZIP`, `dbo_GIS_MAILING.MAP_TAXLOT_SI`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
