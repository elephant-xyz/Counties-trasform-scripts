# Effingham County, GA: County group findings

- Source: `https://services.arcgis.com/9scQWTgPOi3GxJRr/arcgis/rest/services/ParcelUpdate/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `03310005`, `03040025`, `0330A084B00`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/9scQWTgPOi3GxJRr/arcgis/rest/services/ParcelUpdate/FeatureServer/0/query?fips=13103`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `zoning` | `zoningcode` |
| `use_code` | `DIGCLASS` |
| `acres` | `TOTALACRES` |
| `market_value` | `CURR_VAL` |
| `sale_date` | `SalesDate` |
| `sale_price` | `SALEPRICE` |
| `owner` | `LASTNAME` |
| `mail_street` | `address1`, `address2` |
| `mail_city` | `city` |
| `mail_state` | `state` |
| `mail_zip` | `zip` |
| `situs` | `StreetAdd` |
| `deed_ref` | `DEEDPAGE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `OBJECTID`, `ACRES`, `NEW_MAP`, `NEW_PAR`, `MAP400`, `BLOCK400`, `PAR400`, `SUB400`, `PIN400`, `NEWMAP_PAR`, `L_MAP`, `L_PARCEL`, `MAP`, `BLOCK`, `PAR`, `SUB`, `PIN`, `LABEL`, `EDIT_CODE`, `EDIT_USER`, `CODETYPE`, `ZCODE`, `Z_TYPE`, `ZCOUNT`, `Z_REQ`, `Z_REV`, `REV_DATE`, `USER_FLAG`, `EDIT_DATE`, `Z_DATE`, `C_DATE`, `H_DATE`, `V_DATE`, `P_DATE`, `REB_DATE`, `RUB_DATE`, `OverlayDis`, `OverlayCod`, `O_DATE`, `OCOUNT`, `WPIN`, `PropRecCar`, `REALKEY`, `ownkey`, `HOUSE_NO`, `extension`, `stdirect`, `sttype`, `STREET_NAM`, `unit`, `landlot`, `landdist`, `landgmd`, `TAXDISTRIC`, `HOMEEXEMPT`, `ACC`, `DESIRE`, `address3`, `CityStateZ`, `PLOTPAGE`, `REASON`, `fmvres`, `fmvcom`, `fmvacc`, `NEIGHBHOOD`, `SUBd_name`, `SUBD_lot`, `subd_blk`, `subd_sec`, `subd_phse`, `PCY`, `CCY`, `FLCY`, `DIGSTRAT`, `esttax`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
