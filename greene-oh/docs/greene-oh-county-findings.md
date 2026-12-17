# Greene County, OH: County group findings

- Source: `https://gis.greenecountyohio.gov/webgis2/rest/services/OpenData/OpenData/MapServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `E13000100120005900`, `E13000100160003800`, `E13000100060002000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.greenecountyohio.gov/webgis2/rest/services/OpenData/OpenData/MapServer/1/query?fips=39057`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Property_Address` |
| `situs_zip` | `Address_ZipCode` |
| `owner` | `Owner_Name` |
| `mail_street` | `Tax_Mailing_Address` |
| `mail_city` | `Tax_Mailing_City_St_Zip` |
| `legal` | `Legal_Description` |
| `subdivision` | `Subdivision` |
| `use_code` | `Land_Use_Code` |
| `use_desc` | `Land_Use` |
| `year_built` | `Year_Built` |
| `living_area` | `Living_Area` |
| `acres` | `Acres` |
| `tax_year` | `Tax_Year` |
| `land_value` | `Appraised_Land` |
| `building_value` | `Appraised_Buildings` |
| `market_value` | `Appraised_Total` |
| `assessed_value` | `Assessed_Total` |
| `tax_amount` | `Total_Taxes` |
| `situs_city` | `Address_City` |
| `sale_date` | `Sale_Date` |
| `sale_price` | `Sale_Price` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `Parcel_Number`, `Address_Number`, `Address_PreDirection`, `Address_Street`, `Address_StreetSuffix`, `Address_PostDirection`, `Address_Unit`, `Address_State`, `Property_City_St_Zip`, `Lot`, `Plat_Cabinet`, `Plat_Cabinet_Page`, `Plat_Book`, `Plat_Book_Page`, `Survey_Volume`, `Survey_Page`, `Valid_Sale`, `Class`, `School_District`, `Style`, `Stories`, `Card`, `Finished_Basement_Area`, `Bed_Rooms`, `Full_Baths`, `Half_Baths`, `Family_Rooms`, `Dining_Rooms`, `RecRoom`, `Total_Rooms`, `Basement`, `Fireplaces`, `Heat_Type`, `Heat_Source`, `District_Code`, `District`, `Taxing_District`, `Neighborhood`, `Taxpayer_Contact`, `Assessed_Land`, `Assessed_Buildings`, `Delinquent_Taxes_Due`, `Taxes_Net1st`, `Taxes_Net2nd`, `Taxes_Due1st`, `Taxes_Due2nd`, `Total_Taxes_Due`, `Has_CAUV`, `Has_Exemption`, `Has_Abatement`, `Has_TIF`, `Has_Agricultural_District`, `Has_Forestry_Management`, `Has_Contract`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
