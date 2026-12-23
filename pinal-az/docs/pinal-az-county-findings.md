# Pinal County, AZ: County group findings

- Source: `https://app1.pinal.gov/Search/Parcel-Details.aspx` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `102132920`, `510120500`, `102132930`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://app1.pinal.gov/Search/Parcel-Details.aspx?fips=04021`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `PROPERTY ADDRESS(LOCATION)` |
| `owner` | `PRIMARY OWNER` |
| `legal` | `PROPERTY DESCRIPTION` |
| `subdivision` | `SUBDIVISION` |
| `use_code` | `Use Code` |
| `market_value` | `FULL CASH VALUE` |
| `sale_date` | `DATE OF RECORDING` |
| `sale_price` | `SALE AMOUNT` |
| `year_built` | `row:CONST YEAR` |
| `living_area` | `row:TOTAL SQ. FT.` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `Parcel Details`, `Parcel Details#2`, `Assessor`, `Assessor#2`, `Parcel Search`, `Parcel Search#2`, `PARCEL DETAILS`, `PARCEL DETAILS#2`, `Comparable properties`, `Comparable properties#2`, `Tax Information`, `Tax Information#2`, `Parcel Map Viewer`, `Parcel Map Viewer#2`, `Tax Year Chart`, `Tax Year Chart#2`, `Property Address Location`, `Property Address Location#2`, `Share this parcel`, `Share this parcel#2`, `Print Details`, `Print Details#2`, `PROPERTY INFORMATION`, `PROPERTY INFORMATION#2`, `Parcel NUMBER`, `Parcel NUMBER#2`, `102-13-2920`, `102-13-2920#2`, `S/T/R`, `S/T/R#2`, `30/01N/08E`, `30/01N/08E#2`, `PROPERTY DESCRIPTION#2`, `APACHE VILLA #3 LOT 136`, `APACHE VILLA #3 LOT 136#2`, `SUBDIVISION#2`, `APACHE VILLA THREE`, `APACHE VILLA THREE#2`, `UNIT`, `UNIT#2`, `3`, `3#2`, `BLOCK`, `BLOCK#2`, `N/A`, `N/A#2`, `LOT`, `LOT#2`, `136`, `136#2`, `PHASE`, `PHASE#2`, `CABINET`, `CABINET#2`, `0019`, `0019#2`, `SLIDE`, `SLIDE#2`, `0041`, `0041#2`, `OWNER INFORMATION`, `OWNER INFORMATION#2`, `PRIMARY OWNER#2`, `WEST DORLENE L`, `WEST DORLENE L#2`, `NAME 2`, `NAME 2#2`, `IN C/O`, `IN C/O#2`, `TAX BILL MAILING ADDRESS`, `TAX BILL MAILING ADDRESS#2`, `2793 S KNOXVILLE WAY DENVER, CO 80227`, `2793 S KNOXVILLE WAY DENVER, CO 80227#2`, `PROPERTY ADDRESS(LOCATION)#2`, `973 S MAIN DR APACHE JUNCTION, AZ 85120`, `973 S MAIN DR APACHE JUNCTION, AZ 85120#2`, `DATE OF RECORDING#2`, `06/02/2020`, `06/02/2020#2`, `SALE AMOUNT#2`, `Not Given`, `Not Given#2`, `DOCUMENT(S)`, `DOCUMENT(S)#2`, `2020-051870`, `2020-051870#2`, `2005-030792`, `2005-030792#2`, `2003-078179`, `2003-078179#2`, `VALUATION INFORMATION`, `VALUATION INFORMATION#2`, `Treasurer's Office website`, `Treasurer's Office website#2`, `.`, `.#2`, `Tax Year`, `Tax Year#2`, `2027`, `2027#2`, `2026`, `2026#2`, `2025`, `2025#2`, `2024`, `2024#2`, `2023`, `2023#2`, `2022`, `2022#2`, `Tax Area Code`, `Tax Area Code#2`, `4307`, `4307#2`, `Use Code#2`, `0131`, `0131#2`, `PARCEL SIZE`, `PARCEL SIZE#2`, `0.16`, `0.16#2`, `SIZE INDICATOR`, `SIZE INDICATOR#2`, `Acres`, `Acres#2`, `FULL CASH VALUE#2`, `$210,772.00`, `$210,772.00#2`, `LIMITED VALUE(LVP)`, `LIMITED VALUE(LVP)#2`, `$108,387.00`, `$108,387.00#2`, `ASSESSED FCV`, `ASSESSED FCV#2`, `$21,077.00`, `$21,077.00#2`, `ASSESSED LPV`, `ASSESSED LPV#2`, `$10,838.63`, `$10,838.63#2`, `LAND LEGAL CLASS`, `LAND LEGAL CLASS#2`, `0401L-Non-Primary Residence`, `0401L-Non-Primary Residence#2`, `IMPR. LEGAL CLASS`, `IMPR. LEGAL CLASS#2`, `IMPROVEMENTS`, `IMPROVEMENTS#2`, `IMP`, `IMP#2`, `ITEM`, `ITEM#2`, `CONST YEAR`, `CONST YEAR#2`, `GRND FLR PERIM`, `GRND FLR PERIM#2`, `STORIES`, `STORIES#2`, `TOTAL SQ. FT.`, `TOTAL SQ. FT.#2`, `1`, `1#2`, `Single Family Residential`, `Single Family Residential#2`, `1979`, `1979#2`, `178`, `178#2`, `1374`, `1374#2`, `Attached Personal Property`, `Attached Personal Property#2`, `No Personal Property Listed`, `No Personal Property Listed#2`, `EXEMPTIONS`, `EXEMPTIONS#2`, `WIDOW`, `WIDOW#2`, `No`, `No#2`, `WIDOWER`, `WIDOWER#2`, `SENIOR FREEZE`, `SENIOR FREEZE#2`, `NON-PROFIT`, `NON-PROFIT#2`, `DISCLAIMER`, `row:IMP`, `row:ITEM`, `row:GRND FLR PERIM`, `row:STORIES`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
