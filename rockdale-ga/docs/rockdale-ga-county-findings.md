# Rockdale County, GA: County group findings

- Source: `https://services.arcgis.com/Tbke9ca9DhtF4VIx/arcgis/rest/services/Rockdale_County_Parcels/FeatureServer/38/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `075A010040`, `077D010117`, `049A010467`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/Tbke9ca9DhtF4VIx/arcgis/rest/services/Rockdale_County_Parcels/FeatureServer/38/query?fips=13247`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `subdiv` |
| `zoning` | `County_Zon` |
| `year_built` | `Yr_Built` |
| `acres` | `Acreage` |
| `market_value` | `Valuation` |
| `situs` | `BOA_Addres` |
| `situs_city` | `Parcel_Cit` |
| `situs_zip` | `ZiipCode` |
| `latitude` | `Latitude` |
| `longitude` | `Longitude` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `OBJECTID`, `Ma3`, `Ad1`, `Se2`, `Pa4`, `tax_Dist`, `City_Zonin`, `County_Lan`, `City_Land_`, `County_Z_1`, `City_Zon_1`, `City_Zon_2`, `Conyers_Hi`, `Conyers__1`, `common_vac`, `Composite_`, `water_acct`, `Conservati`, `Agricultur`, `Vacant_ove`, `Tax_Alloca`, `Continuity`, `Annexation`, `Municipal`, `Fair_Marke`, `Foreclosur`, `Individual`, `Foreclosed`, `Forecode`, `Count_`, `Address`, `Road_name`, `St_Type`, `Composite1`, `Flood_Dama`, `Vacant`, `NSP_Proper`, `Match_`, `FLUM_Chang`, `SW_Loc_ID`, `SW_true`, `BOA_Water`, `SW_CustNmb`, `txtlocid`, `Conserva_1`, `Oct_TxtLoc`, `TaxSale201`, `GA`, `May_2012_F`, `May_2012_G`, `Imps`, `Urban_Vill`, `IBCC_Occ_C`, `realkey`, `Jackie`, `Sprint`, `Streetligh`, `Sales_2014`, `StreetLi_1`, `CUV2014`, `CensusTrac`, `Fieldstone`, `Uniq`, `CdeEnfZone`, `RC_Owned`, `Moratorium`, `DanMuni`, `KelliColor`, `KelliZonin`, `Kelli_II`, `IsReal`, `FORE`, `Shape_Leng`, `Point_X`, `Point_Y`, `tax_DESCR`, `Edit_Date`, `Tax_Year`, `Edit_Dat_2`, `Shape_Le_1`, `Shape_Le_2`, `Calc_Ac`, `Shape_Le_3`, `Map`, `Sec_Cnty_Z`, `Sec_Cnty_L`, `Tert_Cnty_`, `Quat_Cnty_`, `Tert_Cnty1`, `Sec_City_Z`, `Sec_City_L`, `Sec_Compos`, `Tert_Compo`, `Quat_Cnty1`, `Tert_City_`, `Tert_City1`, `Processing`, `Ac_Diff`, `AC_DIFF1`, `Shape__Area`, `Shape__Length`, `GlobalID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
