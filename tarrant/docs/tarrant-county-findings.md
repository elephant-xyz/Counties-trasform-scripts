# Tarrant County, TX: mining findings

**Status (2026-11-13):** full conversion built locally, not published. Decisions marked *(to confirm)* were made by
the agent and need the user's confirmation before `node publish.mjs tarrant-tx --apply`.

## Sources and licence
1. **Appraisal (primary record):** TAD "Property Data 2026" standard distribution,
   `https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP` (pipe-delimited, 2,295,048 rows,
   rebuilt daily; the copy used was Last-Modified 2026-11-13 08:50 GMT). Layout:
   https://www.tad.org/content/forms/PropertyData&PropertyLocationLayouts.pdf (updated 2026-09-22).
2. **Situs:** TAD "True Prodigy Data Extract 2026" (Legacy 8.0.33 appraisal export, revised weekly),
   `https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip` (742 MB, Last-Modified 2026-11-09;
   member `2026-11-06_2026_APPRAISAL_INFO.TXT`, 14 GB fixed width, 1,411,779 rows). Only the situs columns and the
   taxing-unit list are read. PropertyData has the situs as one free-text line with no city or ZIP ("Postal Code:
   not supported by TAD").
3. **Geometry:** TAD `OD_Parcels` MapServer layer 0,
   `https://tad.newedgeservices.com/arcgis/rest/services/OD_TAD/OD_Parcels/MapServer/0` (ArcGIS item
   cdc99318001f4ce484d3534d0bd37f9c, owner TADAdmin, "2026 data"), 696,496 polygons. Joined on TAXPIN = PropertyData
   GIS_Link.

**Licence verdict: no restriction found.**
- The data-downloads page has no licence, click-through, or redistribution or resale clause.
- The layout PDF says "this data may now be downloaded from our Web site at no charge".
- Appraisal rolls are public information under the Texas Public Information Act.
- tad.org robots.txt allows `/` for all agents. Its Cloudflare Content-Signal is `ai-train=no, use=reference`, which
  reserves AI training. This job does not train models.
- OD_Parcels has no copyright text or licence, and its host has no robots.txt.
- TAD is cited on every record.

**Not used:**
- `PropertyData_*_2025(Certified)`: last year's roll.
- Supplemental files: the 2026 ones are "coming soon".
- GIS shapefile downloads (`Parcels.zip`, July 2026): the live service is used instead, so each polygon gets its own
  request.
- Tarrant County `mapit.tarrantcounty.com/.../Tax/TCProperty/MapServer/0`: only 110 rows on 2026-11-13.

## Counts
- Certified 2026 (TAD Adjusted Certified Totals 7-24-2026, unit 220 Tarrant County): REAL PROPERTY & MFT HOMES
  729,323 (724,482 plus 4,841 under review). Business personal property (50,222) and minerals (624,184) are excluded.
- PropertyData R/C rows: 732,592, which is **725,988 accounts**.
  - 6,456 accounts have 2 or more rows, one per deed instrument. The rows are otherwise identical (checked:
    `merged_attribute_differences` is empty once Instrument_No, Deed_Book and Deed_Page are excluded).
  - Gap vs certified: -3,335 (-0.46%), within tolerance. The file is the current November roll, after supplements
    and after accounts were created and retired since July, so it should not match the July count exactly.
- Situs from True Prodigy: 724,372 accounts (99.8%). The other 1,616 fall back to the PropertyData situs line (no
  city or ZIP), or have no address.
- Geometry: see Validation. Accounts without a polygon keep every other field. Condo units, improvement-only
  accounts (TAG 80) and boundary splits share one polygon (10,312 GIS_Link values are shared).

## Fetch and provenance (repair/tarrant-tx/fetch.mjs)
- `download`: one GET per bulk file, streamed to `source/full/raw/`.
  - The receipt records the exact URL, status, Content-Type, Last-Modified, ETag, bytes and sha256.
  - The URL is percent-encoded so it matches the lexicon url pattern
    `^https?://[a-zA-Z0-9.-]+(:[0-9]+)?(/[#a-zA-Z0-9._%-]+)*$`. TAD serves the encoded and unencoded forms
    identically.
- `parcels`: `returnIdsOnly` once (receipt kept), then 349 pages of 2,000 consecutive OBJECTIDs
  (`OBJECTID >= a AND OBJECTID <= b`, outSR 4326, precision 7).
  - One request at a time, with a 1.5 s pause.
  - Retries with backoff and Retry-After; hard stop on an HTML or challenge page.
  - Each page body is gzipped next to its receipt.
- `pack`: checks every body against its receipt sha256, then writes one row per account with the recorded URLs. It
  never rebuilds a URL.
- Which request each record cites:
  - Property, parcel, lot, tax, sales_history, deed, person/company and owner mailing address cite the PropertyData
    GET.
  - The address cites the True Prodigy GET, or the PropertyData GET when it falls back.
  - Each geometry cites its own OD_Parcels page query.
  - request_identifier is the account number. A source file URL plus a per-record id counts as "request"-level
    provenance in config/policy.json.

## Identity *(to confirm)*
- The TAD account number (Account_Num, modulus-11, unique) is the request_identifier, the folder name and the
  parcel_identifier.
- It is written zero-padded to 8 digits (`03408744`), the form TAD shows and True Prodigy `ref_id2` uses.
  PropertyData writes it unpadded (`3408744`).
- PIDN and GIS_Link are not unique per account and are not used as ids.

## Mapping (Seed + County via engine propertyCore)
| Source field | Lexicon | Notes |
|---|---|---|
| Account_Num | parcel.parcel_identifier, property.parcel_identifier, request_identifier | 8-digit, zero-padded |
| Property_Class (= State_Use_Code) | property_type, property_usage_type, structure_form, ownership_estate_type, build_status, number_of_units | table `CLASS` in transform.mjs. A/AC with "CONDO" in the legal text become Condominium *(to confirm)*. X ("Vacant Right of Way") becomes ownership_estate_type RightOfWay *(to confirm)*. RO/ROC become ReferenceParcel. A blank class (559 accounts) stays LandParcel. |
| Improvement_Value > 0 | build_status Improved | C1, C1C and O1 are VacantLand |
| LegalDescription | property_legal_description_text | |
| Year_Built (0 = unknown) | property_structure_built_year | |
| Living_Area (RP = R only) | livable_floor_area | on commercial accounts, Living_Area is the gross building area |
| Gross_Building_Area | total_area | |
| Land_SqFt, Land_Acres | lot.lot_area_sqft, lot_size_acre, lot_type | |
| Appraisal_Year | tax.tax_year (2026) | |
| Land_Value, Improvement_Value | tax.property_land_amount, property_building_amount | market values |
| Total_Value | tax.property_market_value_amount | |
| Appraised_Value | tax.property_assessed_value_amount | after the homestead cap, before exemptions *(to confirm)* |
| Ag_Value (> 0) | tax.agricultural_valuation_amount | 4,274 accounts |
| Deed_Date (1900-12-31 = none) | sales_history_1.ownership_transfer_date | no sale price: Texas is a non-disclosure state |
| Instrument_No | deed.instrument_number (for example `D226188938`), or deed.volume + page for the 14-digit pre-1990s form (volume 7 digits, page 7 digits) | one deed per distinct instrument across the account's rows |
| Deed_Book, Deed_Page (non-zero) | deed.book, page | |
| Owner_Name | person(s) or company linked to sales_history_1 | see Owners |
| Owner_Address, Owner_CityState, Owner_Zip, Owner_Zip4 | address_2 (owner mailing address) via `*_has_mailing_address` | the leading returned-mail flag (`-`, `=`, `*`) is dropped. Written only when an owner entity exists. |
| Situs_Address | address.unnormalized_address (fallback only) | "<line>, TX" |
| TP situs_num, situs_street_prefx, situs_street, situs_street_suffix, situs_unit, situs_city, situs_zip | address.unnormalized_address, city_name, postal_code, unit_identifier, state_code TX, country_code US | |
| TP entities (city code 001-042) | address.municipality_name | TAD layout Appendix B city codes |
| GIS_Link, joined to OD_Parcels TAXPIN rings | geometry.polygon (one per outer ring) via parcel_has_geometry | holes dropped |

**Owners.** Companies are detected by keyword (LLC, INC, TRUST, CITY, ISD, CHURCH, ...). People are parsed from three
TAD shapes:
- "LAST FIRST [MIDDLE] [JR/SR/II-IV]"
- "FIRST1 [M1] & FIRST2 [M2] LAST" (shared surname)
- "LAST1 FIRST1 [M1] and LAST2 FIRST2 [M2]" (newer records)

Results across the 725,988 owner strings:

| Result | Accounts |
|---|---|
| Company | 163,579 |
| One person | 270,370 |
| Two people | 254,643 |
| Three people | 25 |
| Unparsed, not written | 37,371 (5.1%) |

Unparsed strings include ETAL, four or more name tokens in one owner (for example Hispanic double surnames), mixed `&`
and "and", and organisations without a keyword (for example "FIRST CHRISTIAN CH FORT WORTH"). Known ambiguity: in
"LAST FIRST MIDDLE", a second surname is taken as the middle name, so ESPINOZA PEDRO PEREZ becomes Pedro Perez
Espinoza *(to confirm)*.

**Not mapped (no lexicon home, or empty in R/C rows):**
- **Empty in R/C rows** (most are marked "no longer used" in the layout): Record_Type, Sequence_No, Exemption_Code,
  Owner_CRRT, Num_Special_Dist, Garage_Capacity, Num_Bedrooms, Num_Bathrooms, ARB_Indicator, Ag_Code, Ag_Acres,
  Central_Heat_Ind, Central_Air_Ind, Structure_Count, From_Accts, Overlap_Flag. Total_Net_Rentable_Area is 0 on every
  R/C row.
- **No lexicon home:**
  - PIDN: legal-coded id; its lot and block parts are not reliably decodable.
  - TAD_Map, MAPSCO: map grid ids.
  - Notice_Date.
  - Appraisal_Date: 2026-01-01 on almost all rows.
  - Swimming_Pool_Ind: 79,709 accounts have Y, but none of the County classes written here has a pool field.
- **County, City, School, Spec1-5 (taxing-unit codes):** tax_jurisdiction could carry these, but jurisdiction records
  without rates or levies add nothing for now. The city code is used only for municipality_name.
- **county_name:** the lexicon enum has no "Tarrant".
- **RP:** used only to decide whether Living_Area becomes livable_floor_area.
- **OD_Parcels EXEMPTSTATUS, ACRES, CALCULATED_ACREAGE, PARCELTYPE:** the appraisal values are used instead.
- **True Prodigy:** the other APPRAISAL_INFO columns (values, owners, exemptions, agents) duplicate PropertyData or
  have no home. The improvement, land-detail and sketch files are not read; a follow-up could add structure and layout
  detail from them.

## Readiness gate
`readiness.json` is **BLOCKED on the parcel gate**.
- The validator compares the GIS polygon count (696,496) with the certified count (729,323), a 4.5% gap, and blocks
  GIS-only seeding.
- This job does not seed from GIS. The seed is the appraisal roll itself (725,988 accounts, -0.46% vs certified), and
  polygons are only attached as geometry.
- An approved_exceptions entry needs a human, so none was added *(to confirm: approve the parcel exception)*.
- The permit gate is an approved exception (permits are out of scope).

## Validation
See repair/tarrant-tx/convert-full.json and the section appended after the full run.
