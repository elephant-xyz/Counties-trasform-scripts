# Laurens County, SC: County group findings

- Source: `https://www.laurenscountygis.org/arcgis/rest/services/Pebble/TaxParcel/MapServer/5/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `906-01-04-208`, `148-00-00-027`, `181-00-00-147`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://www.laurenscountygis.org/arcgis/rest/services/Pebble/TaxParcel/MapServer/5/query?fips=45059`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `Neighborhood` |
| `acres` | `Acres` |
| `sale_date` | `Sale_Date` |
| `sale_price` | `Sale_Price` |
| `deed_book` | `Deed_Book` |
| `deed_page` | `Deed_Page` |
| `owner` | `Name1`, `Name2` |
| `mail_street` | `Mailing_Address` |
| `mail_city` | `Mailing_City_State_ZIP` |
| `situs` | `Property_Address` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Owner`, `Plat_Book`, `Plat_Page`, `District`, `Fire_Code`, `Town_Code`, `Lots`, `Shape.STArea()`, `Shape.STLength()`, `Test_Date`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
