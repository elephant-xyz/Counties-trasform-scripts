# Glynn County, GA: County group findings

- Source: `https://services.arcgis.com/5iWzb1srkjPDXmpL/arcgis/rest/services/CAMA_Data_2026/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `01-03384`, `04-04046`, `03-15160`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/5iWzb1srkjPDXmpL/arcgis/rest/services/CAMA_Data_2026/FeatureServer/0/query?fips=13127`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL_DESC` |
| `subdivision` | `SUBDNAME` |
| `zoning` | `ZONE_1` |
| `use_code` | `PARDAT3` |
| `use_desc` | `PARDAT2` |
| `year_built` | `DWELDAT2` |
| `living_area` | `DWELDAT4` |
| `units` | `UNITS` |
| `acres` | `LEGDAT7` |
| `land_value` | `ASMT` |
| `building_value` | `ASMT1` |
| `market_value` | `ASMT2` |
| `owner` | `OWNDAT`, `OWNDAT1` |
| `mail_street` | `OWNDAT2`, `OWNDAT3` |
| `mail_city` | `OWNDAT4` |
| `mail_state` | `OWNDAT5` |
| `mail_zip` | `OWNDAT6` |
| `situs_number` | `LEGDAT2` |
| `situs_street` | `LEGDAT3` |
| `situs_suffix` | `LEGDAT4` |
| `situs_city` | `LEGDAT5` |
| `situs_zip` | `LEGDAT6` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PIN`, `FRONTAGE`, `DEPTH`, `DIST_CITY`, `MASTER_PIN`, `PARENT_PIN`, `PARCEL_TYP`, `COMMENTS`, `LANDTRANS`, `VERIFIED`, `AUTH`, `DATECREATED`, `LASTMODIFIED`, `GOV_P_ID`, `LOT_NUM`, `BLOCK_NUM`, `DOCUMENTS`, `SUBDIVISION_YEAR`, `ZONE_2`, `ZONE_3`, `COMM_DISTRICT`, `ZONE_4`, `DRAIN_DISTRICT`, `PRCLKEY`, `ELEM_SCH_DIST`, `MID_SCH_DIST`, `HS_SCH_DIST`, `GLOBALID`, `EDITOR_NAME`, `EDIT_DATE`, `SOURCE_DOC`, `PRCLID`, `PRCLVER`, `PARCELID`, `PARDAT`, `PARDAT1`, `LEGDAT`, `LEGDAT1`, `PARDAT4`, `SALES`, `SALES1`, `DWELDAT`, `DWELDAT1`, `DWELDAT3`, `DWELDAT5`, `DWELDAT6`, `DWELDAT7`, `DWELDAT8`, `DWELDAT9`, `DWELDAT10`, `DWELDAT11`, `DWELDAT12`, `DWELDAT13`, `DWELDAT14`, `DWELDAT15`, `DWELDAT16`, `DWELDAT17`, `DWELDAT18`, `DWELDAT19`, `DWELDAT20`, `DWELDAT21`, `DWELDAT22`, `DWELDAT23`, `OBY`, `EXADMN`, `OBJECTID_1`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
