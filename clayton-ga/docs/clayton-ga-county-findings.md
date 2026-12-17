# Clayton County, GA: County group findings

- Source: `https://services5.arcgis.com/m528W8U8YDYeMPrQ/arcgis/rest/services/Basemap/FeatureServer/15/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `04211B B009`, `04236 244004`, `04204 211014`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services5.arcgis.com/m528W8U8YDYeMPrQ/arcgis/rest/services/Basemap/FeatureServer/15/query?fips=13063`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `subdname` |
| `zoning` | `zone` |
| `use_code` | `landusec` |
| `use_desc` | `landused` |
| `year_built` | `yearbuilt` |
| `living_area` | `sqrft` |
| `acres` | `acerage` |
| `land_value` | `landfmv` |
| `building_value` | `improvemnt` |
| `market_value` | `apprval` |
| `assessed_value` | `assessval` |
| `sale_date` | `saledate` |
| `sale_price` | `saleprice` |
| `deed_book` | `currentdee` |
| `deed_page` | `currentd_1` |
| `owner` | `ownernme` |
| `mail_street` | `pstladdres` |
| `mail_city` | `pstlcity` |
| `mail_state` | `pstlstate` |
| `mail_zip` | `pstlzip5` |
| `situs` | `siteaddres` |
| `situs_city` | `sitecity` |
| `situs_zip` | `sitezip5` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `bed`, `bath`, `prvapprsed`, `prvassedva`, `cvttxcd`, `cvttxdscrp`, `unit`, `lot`, `structype`, `neighborco`, `tdcc`, `streetno`, `streetname`, `streetligh`, `deedyear`, `dblhomeste`, `homesteade`, `dwellingfm`, `bldgsfmv`, `otherbldgs`, `qualityofb`, `feature1sq`, `feature2sq`, `feature3sq`, `feature4sq`, `feature5sq`, `bldgs1sqft`, `bldgs2sqft`, `bldgs3sqft`, `bldgs4sqft`, `platbook`, `platpage`, `tadcode`, `neighborho`, `taddesc`, `buscode1de`, `buscode2de`, `apartments`, `floodplain`, `commission`, `delinquent`, `overlay`, `cuva`, `appealed`, `cidcode`, `notes`, `zoningurl`, `exemptdesc`, `qualitydes`, `subdivisio`, `constructd`, `name`, `propcard`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
