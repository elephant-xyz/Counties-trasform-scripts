# Jefferson County, CO: County group findings

- Source: `https://gisportal.jeffco.us/server2/rest/services/Parcel/MapServer/20/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `41-283-06-001`, `49-184-18-033`, `29-094-05-019`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gisportal.jeffco.us/server2/rest/services/Parcel/MapServer/20/query?fips=08059`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SUBNAM` |
| `use_code` | `TAXCLS` |
| `use_desc` | `STTSTRC` |
| `year_built` | `STTYRBLT` |
| `units` | `STTNBRUNT` |
| `acres` | `TOTACR` |
| `land_value` | `TOTACTLNDV` |
| `building_value` | `TOTACTIMPV` |
| `market_value` | `TOTACTVAL` |
| `assessed_value` | `ASMASDTOT` |
| `sale_date` | `SLSDT` |
| `sale_price` | `SLSAMT` |
| `instrument` | `DOCNBR` |
| `owner` | `OWNNAM`, `OWNNAM2`, `OWNNAM3` |
| `mail_street` | `MAILSTRNBR`, `MAILSTRDIR`, `MAILSTRNAM`, `MAILSTRTYP`, `MAILSTRSFX`, `MAILSTRUNT` |
| `mail_city` | `MAILCTYNAM` |
| `mail_state` | `MAILSTENAM` |
| `mail_zip` | `MAILZIP5` |
| `situs` | `PRPADDRESS` |
| `situs_city` | `PRPCTYNAM` |
| `situs_zip` | `PRPZIP5` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PINDESC`, `SPN`, `POLYCAT`, `X_COORD`, `Y_COORD`, `GLOBALID`, `PARCELID`, `PIDDESC`, `SCH`, `AIN`, `STS`, `OWNICO`, `DBA`, `MAILZIP4`, `PRPSTRNUM`, `PRPSTRDIR`, `PRPSTRNAM`, `PRPSTRTYP`, `PRPSTRSFX`, `PRPSTRUNT`, `PRPSTENAM`, `PRPZIP4`, `CMNADRNBR`, `ATD`, `NHDNBR`, `NHDNAM`, `VALACR`, `VALACT`, `VALACTCHG`, `VALFLAG`, `TAXCLS2`, `VALACR2`, `VALACT2`, `VALACTCHG2`, `VALFLAG2`, `TAXCLS3`, `VALACR3`, `VALACT3`, `VALACTCHG3`, `VALFLAG3`, `TAXCLS4`, `VALACR4`, `VALACT4`, `VALACTCHG4`, `VALFLAG4`, `TAXCLS5`, `VALACR5`, `VALACT5`, `VALACTCHG5`, `VALFLAG5`, `TAXCLS6`, `VALACR6`, `VALACT6`, `VALACTCHG6`, `VALFLAG6`, `LGLRNG`, `LGLTWN`, `LGLSEC`, `LGLQTR`, `LGLSUBCD`, `LGLBLK`, `LGLLOT`, `LGLKEY`, `LGLSQFT`, `LGLRCP`, `LGLRNG2`, `LGLTWN2`, `LGLSEC2`, `LGLQTR2`, `LGLSUBCD2`, `LGLBLK2`, `LGLLOT2`, `LGLKEY2`, `LGLSQFT2`, `LGLRCP2`, `LGLRNG3`, `LGLTWN3`, `LGLSEC3`, `LGLQTR3`, `LGLSUBCD3`, `LGLBLK3`, `LGLLOT3`, `LGLKEY3`, `LGLSQFT3`, `LGLRCP3`, `LGLRNG4`, `LGLTWN4`, `LGLSEC4`, `LGLQTR4`, `LGLSUBCD4`, `LGLBLK4`, `LGLLOT4`, `LGLKEY4`, `LGLSQFT4`, `LGLRCP4`, `STTTYPUSE`, `STTGRSAREA`, `STTBSTAREA`, `STTBSTTYP`, `STTGARTYP`, `STTNBRFLR`, `STTTYPCNS`, `STTNBRBLDG`, `STTSTRC2`, `STTTYPUSE2`, `STTYRBLT2`, `STTGRSARE2`, `STTBSTARE2`, `STTBSTTYP2`, `STTGARTYP2`, `STTNBRFLR2`, `STTTYPCNS2`, `STTNBRBLD2`, `STTNBRUNT2`, `STTSTRC3`, `STTTYPUSE3`, `STTYRBLT3`, `STTGRSARE3`, `STTBSTARE3`, `STTBSTTYP3`, `STTGARTYP3`, `STTNBRFLR3`, `STTTYPCNS3`, `STTNBRBLD3`, `STTNBRUNT3`, `STTSTRC4`, `STTTYPUSE4`, `STTYRBLT4`, `STTGRSARE4`, `STTBSTARE4`, `STTBSTTYP4`, `STTGARTYP4`, `STTNBRFLR4`, `STTTYPCNS4`, `STTNBRBLD4`, `STTNBRUNT4`, `SLSCD`, `DEDTYP`, `DOCNBR2`, `SLSDT2`, `SLSAMT2`, `SLSCD2`, `DEDTYP2`, `DOCNBR3`, `SLSDT3`, `SLSAMT3`, `SLSCD3`, `DEDTYP3`, `DOCNBR4`, `SLSDT4`, `SLSAMT4`, `SLSCD4`, `DEDTYP4`, `PRSBUSCD1`, `PRSBUSCD2`, `VALCOMCHG`, `QUAL`, `IMPARA`, `LNDARA`, `COMARA`, `CHGDT002`, `ASMDT`, `RELSCH`, `INCYR`, `EXCYR`, `ANXYR`, `DEMYR`, `ALTATD`, `USRFLDA`, `USRFLDB`, `USRFLDC`, `USRFLDD`, `ASMASDLND`, `ASMASDIMP`, `ASMASDPRS`, `ASMBSETOT`, `ASMBSELND`, `ASMBSEIMP`, `ASMBSEPRS`, `PYRTOTVAL`, `TOTBSELNDA`, `TOTBSEIMPA`, `TOTBSEA`, `TTD`, `PAYCD`, `GENPD`, `FI`, `SID`, `SIDDST`, `SIDASM`, `GENBIL`, `GENBIL1`, `GENBIL2`, `GENBIL3`, `MOREOWN`, `MOREVAL`, `MORELGL`, `MORESTT`, `MORESLS`, `BPCTYCD`, `MILL_LEVY`, `AUMENTUM_PIN`, `MLS_UNC`, `MLS_HTTP`, `SHAPE.AREA`, `SHAPE.LEN`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
