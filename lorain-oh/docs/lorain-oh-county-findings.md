# Lorain County, OH: County group findings

- Source: `https://maps.lcauditor.com/hosting/rest/services/ParcelFabric/Ownership_Parcels_ISSG/MapServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `21-17-023-000-024`, `20-03-004-000-004`, `20-03-003-000-034`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: live manifest before 23:11 AKST). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.lcauditor.com/hosting/rest/services/ParcelFabric/Ownership_Parcels_ISSG/MapServer/1/query?fips=39093`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Location_Address` |
| `owner` | `Owner_Contact_Name` |
| `mail_street` | `Owner_Contact_Address` |
| `mail_city` | `Owner_Contact_City` |
| `mail_state` | `Owner_Contact_State` |
| `mail_zip` | `Owner_Contact_ZipCode` |
| `legal` | `Legal_Description` |
| `use_code` | `Land_Use_Code` |
| `use_desc` | `Land_Use_Name` |
| `acres` | `Acres` |
| `tax_year` | `Tax_Year` |
| `land_value` | `Appraised_Land_100` |
| `building_value` | `Appraised_Improvement_100` |
| `market_value` | `Appraised_Total_100` |
| `taxable_value` | `Taxable_Total_100` |
| `tax_amount` | `Current_Tax` |
| `sale_date` | `Date_Conveyed_Query` |
| `sale_price` | `Consideration` |
| `instrument` | `Deed_Volume` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PIN`, `GlobalID`, `Extract_ID`, `Property_ID`, `Parcel_Number_U`, `District_Code`, `District_Name`, `District`, `Land_Use`, `Class`, `School_District`, `Listed_Name`, `Deed_Page`, `Date_Conveyed`, `Valid_Sale`, `Taxable_Land_100`, `Taxable_Improvement_100`, `Has_CAUV`, `Has_Exemption`, `Has_Abatement`, `Prior_Tax`, `Paid`, `Has_Contract`, `Location_City_State_Zip`, `Owner_Contact_Country`, `Taxpayer_Contact_Name`, `Taxpayer_Contact_Address`, `Taxpayer_Contact_City`, `Taxpayer_Contact_State`, `Taxpayer_Contact_ZipCode`, `Taxpayer_Contact_Country`, `Shape_Length`, `Shape_Area`, `RetiredByRecord_Last`, `Auditor_Link`, `Treasurer_Link`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
