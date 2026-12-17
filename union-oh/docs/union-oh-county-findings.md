# Union County, OH: County group findings

- Source: `https://www7.co.union.oh.us/unioncountyohio/rest/services/parcel/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `01-0002001.0000`, `01-0002002.1000`, `02-0013006.0000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://www7.co.union.oh.us/unioncountyohio/rest/services/parcel/MapServer/0/query?fips=39159`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Address` |
| `owner` | `Owner` |
| `use_code` | `ParcelClass` |
| `acres` | `Acreage` |
| `sale_date` | `SaleDate` |
| `situs_city` | `city` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `camano`, `GISNO`, `NeighborhoodCode`, `TIF`, `township`, `ZipCode`, `schoolDistrict`, `PARCELTYPE`, `taxDistrictName`, `PropertyCard`, `last_edited_date`, `isVisible`, `OBJECTID_1`, `SUBD_NUMB`, `houseNumber`, `StreetName`, `EventMostRecent`, `OwnerCurrent`, `SaleMostRecent`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
