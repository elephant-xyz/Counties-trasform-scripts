# Jefferson County, AL: County group findings

- Source: `https://jccgis.jccal.org/server/rest/services/BOE/JCParcelsWMS/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0100302000010000`, `0100304000017000`, `0100193000009000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://jccgis.jccal.org/server/rest/services/BOE/JCParcelsWMS/MapServer/0/query?fips=01073`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Legal_Desc`, `LegalRemarks` |
| `subdivision` | `SUBDIV_NAME` |
| `use_code` | `Cls` |
| `acres` | `ACRES_APR`, `GIS_ACRES` |
| `assessed_value` | `AssdValue` |
| `owner` | `OWNERNAME`, `Name2` |
| `mail_street` | `PROP_MAIL` |
| `mail_city` | `CITYMAIL` |
| `mail_state` | `STATE_Mail` |
| `mail_zip` | `ZIP_MAIL` |
| `situs` | `ADDRAPT_PS` |
| `situs_city` | `Property_City` |
| `situs_zip` | `ZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `Unique_ID`, `PID`, `APP_PID`, `DISTRICT`, `ESN_NUM`, `ADDR_PSPR`, `Bldg_Number`, `Street_Name`, `Street_Type`, `Street_Dir`, `APARTMENT`, `Property_State`, `NEIGHBOR_N`, `ADDR_APR`, `TAX_TOWNSH`, `ISP_SECTION`, `SEC`, `QSECTION`, `BLOCK`, `PARCEL`, `TotalMHValue`, `PrevParcelLand`, `PrevParcelImp`, `PrevParcelTotal`, `Gas`, `Remarks`, `Plat_Book`, `Plat_Book2`, `Plat_Page`, `Plat_Page2`, `NbhdCd`, `Ownership`, `MaintDate`, `CITY`, `NbhName`, `PriMunCode`, `PriAcreage`, `ParcelNo`, `Division`, `RecordYear`, `MapNumber`, `FIREDEPTNAME`, `BLDG_IND`, `TAX_CODE`, `OBY_IND`, `Territory`, `FireFee_District`, `Shape.STArea()`, `Shape.STLength()`, `OBJECTID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
