# Pima County, AZ: County group findings

- Source: `https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/LandRecords/MapServer/12/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `10101003E`, `101013770`, `101013780`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/LandRecords/MapServer/12/query?fips=04019`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL1`, `LEGAL2`, `LEGAL3`, `LEGAL4`, `LEGAL5` |
| `zoning` | `CURZONE_OL` |
| `use_code` | `PARCEL_USE` |
| `acres` | `GISACRES` |
| `tax_year` | `TAXYR` |
| `market_value` | `FCV` |
| `taxable_value` | `LIMNET` |
| `owner` | `MAIL1` |
| `mail_street` | `MAIL2` |
| `mail_city` | `MAIL3` |
| `mail_zip` | `ZIP` |
| `situs` | `ADDRESS_OL` |
| `latitude` | `LAT` |
| `longitude` | `LON` |
| `sale_date` | `RECORDDATE` |
| `deed_book` | `DOCKET` |
| `deed_page` | `PAGE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `GISAREA`, `X_HPGN`, `Y_HPGN`, `LOT_R`, `LINK`, `TRS_OL`, `MP_OL`, `SEQ_NUM_S`, `JURIS_OL`, `ADR_STATUS`, `SEQ_NUM_D`, `LANDMEAS`, `LANDUNIT`, `LASTCHANGE`, `LOT`, `MAIL4`, `MAIL5`, `MP`, `RECTRACT`, `SECTMODIF`, `TAXAREA`, `ZIP4`, `Shape.STArea()`, `Shape.STLength()`, `last_edited_user`, `last_edited_date`, `PC_RESTRIC`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
