# Hamilton County, OH: County group findings

- Source: `https://cagisonline.hamilton-co.org/arcgis/rest/services/HCE/Cadastral/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `050003200066`, `050003200062`, `050002510018`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://cagisonline.hamilton-co.org/arcgis/rest/services/HCE/Cadastral/MapServer/0/query?fips=39061`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `ADDRNO` |
| `situs_predir` | `LOC_ST_DIR` |
| `situs_street` | `ADDRST` |
| `situs_suffix` | `ADDRSF` |
| `situs_unit` | `UNIT` |
| `owner` | `OWNNM1`, `OWNNM2` |
| `mail_street` | `OWNAD1`, `OWNAD1A` |
| `mail_city` | `OWNAD2` |
| `legal` | `LGLDS1`, `LGLDS2`, `LGLDS3`, `LGLDS4` |
| `use_code` | `CLASS` |
| `units` | `NUM_UNITS` |
| `acres` | `ACREDEED` |
| `land_value` | `MKTLND` |
| `building_value` | `MKTIMP` |
| `market_value` | `MKT_TOTAL_VAL` |
| `tax_amount` | `ANNUAL_TAXES` |
| `sale_date` | `SALDAT` |
| `sale_price` | `SALAMT` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `NAME`, `CONDONAME`, `PHASE`, `PERCENTOWN`, `CONDOMTCH`, `BOOK`, `PAGE`, `PARCEL`, `MLTOWN`, `GRPPCLID`, `PNTPCLID`, `PROPTYID`, `AUDPCLID`, `AUDPTYID`, `TAXDST`, `OWNER6`, `PREVOWN1`, `PREVOWN2`, `SPLFLG`, `NEWFLG`, `MKTCAU`, `NHBDNO`, `BANKCD`, `MLNM1`, `MLNM2`, `MLADR1`, `MLADR1A`, `MLADR2`, `CNTDUE`, `DLNQDT`, `CNTSTG`, `CNTTRM`, `CNTFLG`, `RECST`, `NUMPCL`, `SALTYP`, `SALSRC`, `VALID`, `SALCNV`, `DEEDNO`, `INSTTY`, `UNIT_1`, `LOC_ST_IND`, `LOC_SEC_NO`, `SCHOOL_CODE`, `BOR_FLAG`, `HMSD_FLAG`, `PARSTAT`, `RED_25_FLAG`, `DIV_FLAG`, `FORECL_FLAG`, `FRONT_FOOTAGE`, `TAXES_PAID`, `PAR_DELETED`, `DELQ_TAXES`, `CONVEY_NO`, `OWNER48`, `EXLUCODE`, `SE_ANNO_CAD_DATA`, `TAXDST_DIS`, `DATE_CREATED`, `OWNADCITY`, `OWNADSTATE`, `OWNADZIP`, `APPRAR`, `APPRAR_DIS`, `CONBUILD_FLAG`, `CURYR_FLAG`, `RENT_REG_FLAG`, `SCHOOL_CODE_DIS`, `DELQ_TAXES_PD`, `SHAPE.AREA`, `SHAPE.LEN`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
