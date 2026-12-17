# Boulder County, CO: County group findings

- Source: `https://maps.bouldercounty.org/arcgis/rest/services/PARCELS/PARCELS_OWNER/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `146330100014`, `146331200038`, `119726411003`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.bouldercounty.org/arcgis/rest/services/PARCELS/PARCELS_OWNER/MapServer/0/query?fips=08013`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Legal` |
| `subdivision` | `SubDscr` |
| `use_desc` | `AcctType` |
| `owner` | `OwnerName` |
| `mail_street` | `MailAddr1`, `MailAddr2` |
| `mail_city` | `MailCity` |
| `mail_state` | `MailState` |
| `mail_zip` | `MailZip` |
| `situs_number` | `StrNum` |
| `situs_predir` | `StrPrx` |
| `situs_street` | `Street` |
| `situs_suffix` | `StrSuf` |
| `situs_unit` | `StrUnit` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `CreatedDate`, `AccountNo`, `StrCity`, `SubCode`, `Section`, `Township`, `Range`, `Block`, `Lot`, `CareOf`, `MailCountry`, `RoleCode`, `PctOwn`, `TaxArea`, `Nbhd`, `MillLevy`, `assessor_ASR_PARCELS_PARCEL_NO`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
