# Pickens County, SC: County group findings

- Source: `https://services1.arcgis.com/59960rq18IxUcAVI/arcgis/rest/services/ArcReaderData/FeatureServer/2/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `4038-00-46-9891`, `4192-05-17-9915`, `5136-00-80-4818`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/59960rq18IxUcAVI/arcgis/rest/services/ArcReaderData/FeatureServer/2/query?fips=45077`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SubDivisio` |
| `zoning` | `ZONINGCODE` |
| `acres` | `ACRES`, `CalcAcres` |
| `tax_year` | `TAXYEAR` |
| `sale_date` | `SALEDT` |
| `sale_price` | `SALEP` |
| `owner` | `NAME1`, `NAME2` |
| `mail_street` | `ADD1` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIP` |
| `situs` | `LOCADD` |
| `situs_city` | `LOCCITY` |
| `situs_zip` | `LOCZIP` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PINEXT`, `TAXAREA`, `TAXAREA_X`, `TAXAREA_Y`, `BLDGS`, `ACCTNO`, `STATUS`, `ACTUALVAL`, `IMPVAC`, `SubNo`, `ZONINGDESC`, `CalcArea`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
