# Cuyahoga County, OH: County group findings

- Source: `https://gis.cuyahogacounty.gov/server/rest/services/CCFO/Parcel_Fabric_Taxparcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `00101014`, `00107004`, `00117025`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.cuyahogacounty.gov/server/rest/services/CCFO/Parcel_Fabric_Taxparcels/FeatureServer/0/query?fips=39035`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `parcel_addr` |
| `situs_predir` | `parcel_predir` |
| `situs_street` | `parcel_street` |
| `situs_suffix` | `parcel_suffix` |
| `situs_unit` | `parcel_unit` |
| `situs_zip` | `parcel_zip` |
| `owner` | `parcel_owner`, `second_owner` |
| `mail_street` | `mail_addr_street`, `mail_unit_no` |
| `mail_city` | `mail_city` |
| `mail_state` | `mail_state` |
| `mail_zip` | `mail_zip` |
| `legal` | `legal_description` |
| `zoning` | `zoning_code` |
| `use_code` | `tax_luc` |
| `use_desc` | `tax_luc_description` |
| `year_built` | `min_age` |
| `living_area` | `total_res_liv_area` |
| `acres` | `parcel_acreage` |
| `lot_sqft` | `parcel_lot_size` |
| `tax_year` | `cur_tax_year` |
| `land_value` | `certified_tax_land` |
| `building_value` | `certified_tax_building` |
| `market_value` | `certified_tax_total` |
| `assessed_value` | `tax_assessed_total` |
| `exemption_value` | `certified_exempt_total` |
| `tax_amount` | `net_tax_total` |
| `sale_date` | `last_transfer_date` |
| `sale_price` | `last_sales_amount` |
| `situs_city` | `parcel_city` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `ObjectID`, `myplaceppn`, `book_page`, `parcel_year`, `grantor`, `grantee`, `par_addr_all`, `mail_name`, `mail_country`, `ext_luc`, `ext_luc_description`, `abt_luc`, `abt_luc_description`, `tif_luc`, `tif_luc_description`, `zoning_use`, `property_class`, `prop_class_desc`, `tax_district`, `tax_dist_desc`, `state_school_code`, `school_descr`, `neighborhood_code`, `condo_complex_id`, `tax_abatement`, `road_type`, `water`, `sewer`, `gas`, `electricity`, `update_date`, `certified_exempt_land`, `certified_exempt_building`, `certified_abated_land`, `certified_abated_building`, `certified_abated_total`, `gross_certified_land`, `gross_certified_building`, `gross_certified_total`, `certified_tif_land`, `certified_tif_building`, `certified_tif_total`, `tax_assessed_land`, `tax_assessed_improvement`, `tax_market_total`, `prev_market_total`, `prev_assessed_total`, `yoy_assess_val_change`, `per_change_assess_total`, `yoy_tax_val_change`, `per_change_tax_total`, `lender`, `total_net_delq_owed`, `total_net_delq_paid`, `total_net_delq_balance`, `grand_total_owed`, `grand_total_paid`, `grand_total_balance`, `prev_net_tax_total`, `prev_tax_year`, `effective_rate`, `homestead_flag`, `homestead_assessed_value`, `homestead_market_value`, `bor_status`, `cert_sold_flag`, `cert_pend_flag`, `payment_plan_flag`, `foreclosure_flag`, `rollback_flag`, `escrow_flag`, `contract_flag`, `tif_amount_total`, `taxbill_update_date`, `res_bldg_count`, `res_styles`, `total_res_rooms`, `total_res_heights`, `max_res_heights`, `min_res_heights`, `max_age`, `garage_count`, `garage_type`, `garage_capacity`, `com_bldg_count`, `total_com_use_area`, `total_com_heights`, `max_com_heights`, `min_com_heights`, `min_com_age`, `max_com_age`, `com_living_units`, `total_legal_front`, `parcelpin`, `parcel_created_date`, `parcel_last_edit_date`, `parentpin`, `parcel_type`, `parcel_afn`, `parcel_info`, `building_name`, `up_floor_name`, `dn_floor_name`, `upper_elev`, `lower_elev`, `account`, `appraisalpin`, `CreatedByRecord`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
