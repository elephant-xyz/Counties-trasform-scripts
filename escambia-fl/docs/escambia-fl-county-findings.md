# Escambia County, FL: County group findings

- Source: `https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `085N322402000000`, `271S303101004013`, `000S009020013057`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0/query?fips=12033`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `S_LEGAL` |
| `use_code` | `DOR_UC` |
| `year_built` | `ACT_YR_BLT` |
| `living_area` | `TOT_LVG_AR` |
| `units` | `NO_RES_UNT` |
| `lot_sqft` | `LND_SQFOOT` |
| `tax_year` | `ASMNT_YR` |
| `land_value` | `LND_VAL` |
| `market_value` | `JV` |
| `assessed_value` | `AV_NSD` |
| `taxable_value` | `TV_NSD` |
| `owner` | `OWN_NAME` |
| `mail_street` | `OWN_ADDR1`, `OWN_ADDR2` |
| `mail_city` | `OWN_CITY` |
| `mail_state` | `OWN_STATE` |
| `mail_zip` | `OWN_ZIPCD` |
| `situs` | `PHY_ADDR1` |
| `situs_unit` | `PHY_ADDR2` |
| `situs_city` | `PHY_CITY` |
| `situs_zip` | `PHY_ZIPCD` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PARCELNO`, `OID_`, `CO_NO`, `FILE_T`, `BAS_STRT`, `ATV_STRT`, `GRP_NO`, `PA_UC`, `SPASS_CD`, `JV_CHNG`, `JV_CHNG_CD`, `AV_SD`, `TV_SD`, `JV_HMSTD`, `AV_HMSTD`, `JV_NON_HMS`, `AV_NON_HMS`, `JV_RESD_NO`, `AV_RESD_NO`, `JV_CLASS_U`, `AV_CLASS_U`, `JV_H2O_REC`, `AV_H2O_REC`, `JV_CONSRV_`, `AV_CONSRV_`, `JV_HIST_CO`, `AV_HIST_CO`, `JV_HIST_SI`, `AV_HIST_SI`, `JV_WRKNG_W`, `AV_WRKNG_W`, `NCONST_VAL`, `DEL_VAL`, `PAR_SPLT`, `DISTR_CD`, `DISTR_YR`, `LND_UNTS_C`, `NO_LND_UNT`, `DT_LAST_IN`, `IMP_QUAL`, `CONST_CLAS`, `EFF_YR_BLT`, `NO_BULDNG`, `SPEC_FEAT_`, `M_PAR_SAL1`, `QUAL_CD1`, `VI_CD1`, `SALE_PRC1`, `SALE_YR1`, `SALE_MO1`, `OR_BOOK1`, `OR_PAGE1`, `CLERK_NO1`, `S_CHNG_CD1`, `M_PAR_SAL2`, `QUAL_CD2`, `VI_CD2`, `SALE_PRC2`, `SALE_YR2`, `SALE_MO2`, `OR_BOOK2`, `OR_PAGE2`, `CLERK_NO2`, `S_CHNG_CD2`, `OWN_STATE_`, `FIDU_NAME`, `FIDU_ADDR1`, `FIDU_ADDR2`, `FIDU_CITY`, `FIDU_STATE`, `FIDU_ZIPCD`, `FIDU_CD`, `APP_STAT`, `CO_APP_STA`, `MKT_AR`, `NBRHD_CD`, `PUBLIC_LND`, `TAX_AUTH_C`, `TWN`, `RNG`, `SEC`, `CENSUS_BK`, `ALT_KEY`, `ASS_TRNSFR`, `PREV_HMSTD`, `ASS_DIF_TR`, `CONO_PRV_H`, `PARCEL_ID_`, `YR_VAL_TRN`, `SEQ_NO`, `RS_ID`, `MP_ID`, `STATE_PAR_`, `SPC_CIR_CD`, `SPC_CIR_YR`, `SPC_CIR_TX`, `BATCHING_ID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
