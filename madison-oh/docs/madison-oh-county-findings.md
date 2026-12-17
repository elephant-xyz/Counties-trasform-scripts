# Madison County, OH: County group findings

- Source: `https://services8.arcgis.com/HCOT30BFUWvevW8A/arcgis/rest/services/Parcels_Engineer/FeatureServer/13/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `15-00105.000`, `15-00158.000`, `15-00096.000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services8.arcgis.com/HCOT30BFUWvevW8A/arcgis/rest/services/Parcels_Engineer/FeatureServer/13/query?fips=39097`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `Number` |
| `situs_street` | `Street` |
| `situs_suffix` | `StreetSuff` |
| `situs_unit` | `Unit` |
| `situs_zip` | `ZipCode` |
| `owner` | `Owner_Co_3` |
| `mail_street` | `Owner_Cont` |
| `mail_city` | `Owner_Co_1` |
| `mail_state` | `Owner_Co_4` |
| `mail_zip` | `Owner_Co_5` |
| `legal` | `Legal_Desc` |
| `acres` | `ACREAGE` |
| `sale_date` | `XFER_DATE` |
| `situs_city` | `City` |
| `deed_ref` | `DEED` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PARCEL_NO`, `UNIQUE_ID`, `PARCEL`, `FILE_`, `LOTNUMBER`, `IMAGE_`, `COGO`, `MPSP`, `TAXPIN_1`, `FILE_1`, `PARCEL_1`, `AERIAL`, `VMS`, `LOT`, `SUB`, `NAME`, `VOLUME`, `PAGE`, `OR_`, `PLAT`, `SURVEYID`, `YEAR`, `DITCH`, `UniqueID`, `Zoning`, `Comprehens`, `FutureUse`, `Misc`, `Stamp`, `Account_ID`, `Account_Nu`, `Acres`, `CAUV_Savin`, `CAUV_Sav_1`, `CAUV_Sav_2`, `CD_Year`, `Contract_A`, `Contract_I`, `Contract_1`, `Contract_N`, `Deeded_Nam`, `District`, `District_C`, `Escrow_Amo`, `Escrow_ID`, `Escrow_Num`, `Has_Bankru`, `Has_Contra`, `Has_County`, `Has_Escrow`, `Has_Forecl`, `Has_Sherif`, `Lender`, `Listed_Nam`, `Map_Number`, `Owner_Co_2`, `Parcel_Num`, `Parcel_N_1`, `Property_I`, `Retire_Dat`, `Retired`, `Route_Numb`, `School_Dis`, `Subdivisio`, `Tax_Year`, `Taxpayer_C`, `Taxpayer_1`, `Taxpayer_2`, `Taxpayer_3`, `Taxpayer_4`, `Taxpayer_5`, `Tax_Year_1`, `Parcel_N_2`, `PPAddress`, `Property_1`, `Parcel_N_3`, `Principal`, `Number_N`, `Number_C`, `PreDirecti`, `PostDirect`, `UnitDesign`, `State`, `Shape_Leng`, `NOTES`, `AuditorLink`, `DeedLink`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
