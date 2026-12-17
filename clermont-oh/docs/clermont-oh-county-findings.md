# Clermont County, OH: County group findings

- Source: `https://maps.clermontauditor.org/arcgis/rest/services/Parcels/ParcelsWMAS/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `570230.088.`, `570230.035.`, `560617.044.`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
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
