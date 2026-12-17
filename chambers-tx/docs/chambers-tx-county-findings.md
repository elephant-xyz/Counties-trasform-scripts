# Chambers County, TX: County group findings

- Source: `https://gisdata.pandai.com/pamaps02/rest/services/Chambers/ChambersCADPublic/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `52500-00071-00000-001400`, `00071-01209-00100-570001`, `52500-00071-00000-001300`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gisdata.pandai.com/pamaps02/rest/services/Chambers/ChambersCADPublic/MapServer/0/query?fips=48071`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `ChambersCADWeb.DBO.Accounts.Legal1`, `ChambersCADWeb.DBO.Accounts.Legal2`, `ChambersCADWeb.DBO.Accounts.Legal3`, `ChambersCADWeb.DBO.Accounts.Legal4` |
| `subdivision` | `ChambersCADWeb.DBO.Accounts.Abstract_Subdiv` |
| `acres` | `ChambersCADWeb.DBO.Accounts.Acres` |
| `market_value` | `ChambersCADWeb.DBO.Accounts.Market_Value` |
| `owner` | `ChambersCADWeb.DBO.Accounts.Owner_Name` |
| `mail_street` | `ChambersCADWeb.DBO.Accounts.Mailing_Address_Street`, `ChambersCADWeb.DBO.Accounts.Mailing_Address_Overflow` |
| `situs_number` | `ChambersCADWeb.DBO.Accounts.Prop_Street_Number` |
| `situs_predir` | `ChambersCADWeb.DBO.Accounts.Prop_Street_Dir` |
| `situs_street` | `ChambersCADWeb.DBO.Accounts.Prop_Street` |
| `situs_suffix` | `ChambersCADWeb.DBO.Accounts.Prop_Street_Suffix` |
| `situs_city` | `ChambersCADWeb.DBO.Accounts.Prop_City` |
| `situs_zip` | `ChambersCADWeb.DBO.Accounts.Prop_Zip5` |
| `mail_city` | `ChambersCADWeb.DBO.Accounts.Mailing_Address_City` |
| `mail_state` | `ChambersCADWeb.DBO.Accounts.Mailing_Address_State` |
| `mail_zip` | `ChambersCADWeb.DBO.Accounts.Mailing_Address_Zip5` |
| `use_code` | `ChambersCADWeb.DBO.Accounts.Primary_Category_Code` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `ChambersCADWeb.DBO.TaxParcels.OBJECTID`, `ChambersCADWeb.DBO.TaxParcels.Name`, `ChambersCADWeb.DBO.TaxParcels.StatedArea`, `ChambersCADWeb.DBO.TaxParcels.Parcel_CAMA`, `ChambersCADWeb.DBO.Accounts.OBJECTID`, `ChambersCADWeb.DBO.Accounts.Id`, `ChambersCADWeb.DBO.Accounts.Parcel_Id`, `ChambersCADWeb.DBO.Accounts.Sequence`, `ChambersCADWeb.DBO.Accounts.Owner_Id`, `ChambersCADWeb.DBO.Accounts.Interest`, `ChambersCADWeb.DBO.Accounts.Careof`, `ChambersCADWeb.DBO.Accounts.Is_Exempt`, `ChambersCADWeb.DBO.Accounts.Abstract_Number`, `ChambersCADWeb.DBO.Accounts.Block`, `ChambersCADWeb.DBO.Accounts.Tract_Lot`, `ChambersCADWeb.DBO.Accounts.Location_Code`, `ChambersCADWeb.DBO.Accounts.User_Code1`, `ChambersCADWeb.DBO.Accounts.User_Code2`, `ChambersCADWeb.DBO.Accounts.User_Code3`, `ChambersCADWeb.DBO.Accounts.User_Code4`, `ChambersCADWeb.DBO.Accounts.User_Code5`, `ChambersCADWeb.DBO.Accounts.User_Code6`, `ChambersCADWeb.DBO.Accounts.Deed_Volume`, `ChambersCADWeb.DBO.Accounts.Deed_Page`, `ChambersCADWeb.DBO.Accounts.Prop_State`, `ChambersCADWeb.DBO.Accounts.Prop_Zip4`, `ChambersCADWeb.DBO.Accounts.Mailing_Address_Zip4`, `ChambersCADWeb.DBO.Accounts.Expr1`, `ChambersCADWeb.DBO.Accounts.Ownership_Id`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
