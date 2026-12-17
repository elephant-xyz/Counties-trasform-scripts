# Stark County, OH: County group findings

- Source: `https://scgisa.starkcountyohio.gov/arcgis/rest/services/Auditor/StarkCountyParcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `10000019`, `10000031`, `10000054`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: live manifest before 23:11 AKST). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://scgisa.starkcountyohio.gov/arcgis/rest/services/Auditor/StarkCountyParcels/FeatureServer/0/query?fips=39151`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `SITE_ADDRESS1` |
| `owner` | `OWNER` |
| `mail_street` | `OWNER_ADDR1`, `OWNER_ADDR2` |
| `mail_city` | `OWNER_ADDR3` |
| `legal` | `LEGAL_DESCRIPTION` |
| `use_code` | `LAND_USE_CODE` |
| `use_desc` | `LAND_USE_DESCRIPTION` |
| `acres` | `ACRES` |
| `tax_year` | `TAXYR` |
| `land_value` | `APPRAISED_LAND_VALUE` |
| `building_value` | `APPRAISED_BUILDING_VALUE` |
| `market_value` | `APPRAISED_TOTAL_VALUE` |
| `assessed_value` | `ASSESSED_TOTAL_VALUE` |
| `sale_date` | `MOST_RECENT_SALE_DATE` |
| `sale_price` | `MOST_RECENT_SALE_PRICE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `SITE_ADDRESS`, `ROUTING_NUMBER`, `CLASSIFICATION`, `NBHD`, `TAX_DIXTRICT_CODE`, `TAX_DISTRICT_NAME`, `GROSS_TAX_RATE`, `EFFECTIVE_TAX_RATE`, `OWNER_OCCUPANCY_CREDIT`, `OWNER_ADDRESS`, `MAILING_NAME`, `MAILING_ADDRESS`, `MORTGAGE_COMPANY`, `HOMESTEAD_EXEMPTION`, `DISABLED_VETERAN_BENEFIT`, `LAST_PROPERTY_INSPECTION_DATE`, `LAST_PROPERTY_INSPECTION_ENTRAN`, `LAST_PROPERTY_INSPECTION_INFO`, `LAST_PROEPRTY_INSPECTION_REVIEW`, `PREVIOUS_OWNER`, `UpdatedDate`, `ROLL_TYPE`, `SITE_ADDRESS2`, `SITE_ADDRESS3`, `MAILING_ADDRESS1`, `MAILING_ADDRESS2`, `MAILING_ADDRESS3`, `BILLING_ADDRESS1`, `BILLING_ADDRESS2`, `BILLING_ADDRESS3`, `BILLING_ADDRESS4`, `RESIDENTIAL_DISCOUNT`, `LAST_REVIEWED`, `ASSESSED_LAND_VALUE`, `ASSESSED_BUILDING_VALUE`, `CAUV_MARKET_VALUE_DEFERRED`, `CAUV_ASSESSED_VALUE_DEFERRED`, `TOTAL_BILLED`, `TOTAL_PAID`, `FINAL_BALANCE`, `CERTIFIED_DELINQUENT_YEAR`, `CERTIFIED_DELINQUENT_DATE`, `ALLOTMENT`, `LOT`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
