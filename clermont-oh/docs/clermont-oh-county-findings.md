# Clermont County, OH: County group findings

- Source: `https://maps.clermontauditor.org/arcgis/rest/services/Parcels/ParcelsWMAS/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `570230.088.`, `570230.035.`, `560617.044.`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: live manifest before 23:11 AKST). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.clermontauditor.org/arcgis/rest/services/Parcels/ParcelsWMAS/MapServer/0/query?fips=39025`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `FULLADDR` |
| `owner` | `OWN1`, `OWN2` |
| `mail_street` | `MADDR1`, `MADDR2` |
| `mail_city` | `MADDR3` |
| `legal` | `LEGAL1`, `LEGAL2`, `LEGAL3` |
| `use_code` | `LUC` |
| `acres` | `ACRES` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `OBJECTID`, `ADRNO`, `ADRADD`, `ADRDIR`, `ADRSTR`, `ADRSUF`, `MAIL1`, `MAIL2`, `DISTRICT`, `NBHD`, `IMPDATE`, `Shape.STLength()`, `Shape.STArea()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
