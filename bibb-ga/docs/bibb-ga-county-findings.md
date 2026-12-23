# Bibb County, GA: County group findings

- Source: `https://services2.arcgis.com/zPFLSOZ5HzUzzTQb/arcgis/rest/services/ParcelCAMA_Current_2025/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `O1300278`, `N1300424`, `M1300380`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/zPFLSOZ5HzUzzTQb/arcgis/rest/services/ParcelCAMA_Current_2025/FeatureServer/0/query?fips=13021`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `subdivision` | `SUBD_NAME` |
| `zoning` | `ZONINGCODE` |
| `use_code` | `DIGCLASS` |
| `acres` | `TOTALACRES_1` |
| `land_value` | `LANDVAL` |
| `market_value` | `CURR_VAL` |
| `sale_date` | `SALEDATE` |
| `sale_price` | `SALEPRICE` |
| `owner` | `LASTNAME` |
| `mail_street` | `ADDRESS1`, `ADDRESS2`, `ADDRESS3` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIP` |
| `situs` | `SITEADDRESS` |
| `situs_zip` | `SITE_ZIP` |
| `deed_ref` | `DEEDPAGE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `MAP_ROUTE`, `OBJECTID_1`, `CALC_ACRE`, `GRID_ID`, `created_us`, `created_da`, `last_edite`, `last_edi_1`, `EditID`, `LOT_INFO`, `parcel_no`, `JOIN_PIN`, `realkey`, `totalacres`, `ObjectID_2`, `OBJECTID_12`, `OBJKEY`, `MAP_ROUTE_1`, `REALKEY_1`, `OWNKEY`, `HOUSE_NO`, `EXTENSION`, `STDIRECT`, `STTYPE`, `STREET_NAM`, `UNIT`, `TAXDISTRIC`, `HOMEEXEMPT`, `ACC`, `DESIRE`, `PLOTPAGE`, `REASON`, `INCOME`, `FMVRES`, `FMVCOM`, `FMVACC`, `PREV_VAL`, `NEIGHBHOOD`, `PCY`, `CCY`, `FLCY`, `DIGSTRAT`, `NWPARID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
