# Anne Arundel County, MD: County group findings

- Source: `https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `020100000002453`, `020100000367900`, `020100000834400`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query?fips=24003`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL1`, `LEGAL2`, `LEGAL3` |
| `subdivision` | `DESCSUBD` |
| `zoning` | `ZONING` |
| `use_code` | `LU` |
| `use_desc` | `DESCLU` |
| `year_built` | `YEARBLT` |
| `units` | `BLDG_UNITS` |
| `acres` | `ACRES` |
| `land_value` | `NFMLNDVL` |
| `building_value` | `NFMIMPVL` |
| `market_value` | `NFMTTLVL` |
| `sale_date` | `TRADATE` |
| `sale_price` | `CONSIDR1` |
| `deed_book` | `DR1LIBER` |
| `deed_page` | `DR1FOLIO` |
| `mail_street` | `OWNADD1`, `OWNADD2` |
| `mail_city` | `OWNCITY` |
| `mail_state` | `OWNSTATE` |
| `mail_zip` | `OWNERZIP` |
| `situs_city` | `CITY` |
| `situs_zip` | `ZIPCODE` |
| `situs_number` | `STRTNUM` |
| `situs_predir` | `STRTDIR` |
| `situs_street` | `STRTNAM` |
| `situs_suffix` | `STRTTYP` |
| `situs_postdir` | `STRTSFX` |
| `situs_unit` | `STRTUNT` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `JURSCODE`, `DIGXCORD`, `DIGYCORD`, `CT2020`, `BG2020`, `GEOGCODE`, `OOI`, `RESITYP`, `ADDRESS`, `ADDRTYP`, `OWNZIP2`, `PREMSNUM`, `PREMSDIR`, `PREMSNAM`, `PREMSTYP`, `PREMCITY`, `PREMZIP`, `PREMZIP2`, `TOWNCODE`, `DESCTOWN`, `SUBDIVSN`, `DSUBCODE`, `PLAT`, `PLTLIBER`, `PLTFOLIO`, `SECTION`, `BLOCK`, `LOT`, `MAP`, `GRID`, `PARCEL`, `ZNCHGDAT`, `RZREALDAT`, `CIUSE`, `DESCCIUSE`, `EXCLASS`, `DESCEXCL`, `LANDAREA`, `LUOM`, `WIDTH`, `DEPTH`, `PFUW`, `PFUS`, `PFLW`, `PFSP`, `PFSU`, `PFIC`, `PFIH`, `RECIND`, `PERMITTYP`, `SQFTSTRC`, `STRUGRAD`, `DESCGRAD`, `STRUCNST`, `DESCCNST`, `STRUSTYL`, `DESCSTYL`, `STRUBLDG`, `DESCBLDG`, `LASTINSP`, `LASTASSD`, `ASSESSOR`, `GR1LIBR1`, `GR1FOLO1`, `CONVEY1`, `CRTARCOD`, `FCMACODE`, `AGFNDAREA`, `ENTZNDAT`, `ENTZNASSM`, `PLNDEVDAT`, `NPRCTSTDAT`, `NPRCAREA`, `NPRCLUOM`, `HOMQLCOD`, `HOMQLDAT`, `BLDG_STORY`, `PTYPE`, `SDATWEBADR`, `MDPVDATE`, `SDATDATE`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
