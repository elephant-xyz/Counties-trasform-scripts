# DuPage County, IL: County group findings

- Source: `https://gis.dupageco.org/arcgis/rest/services/DuPage_County_IL/ParcelsWithRealEstateCC/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0832311002`, `0334413016`, `0208206135`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.dupageco.org/arcgis/rest/services/DuPage_County_IL/ParcelsWithRealEstateCC/FeatureServer/0/query?fips=17043`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `PROPADDRL1` |
| `situs_zip` | `PROPZIP` |
| `owner` | `PROPNAME` |
| `mail_street` | `BILLADDRL1` |
| `mail_city` | `BILLADDRL2` |
| `legal` | `LEGALDES1`, `LEGALDES2`, `LEGALDES3`, `LEGALDES4`, `LEGALDES5`, `LEGALDES6`, `LEGALDES7`, `LEGALDES8`, `LEGALDES9` |
| `use_code` | `REA017_PROP_CLASS` |
| `acres` | `ACREAGE` |
| `land_value` | `REA017_FCV_LAND` |
| `building_value` | `REA017_FCV_IMP` |
| `assessed_value` | `REA017_FCV_TOTAL` |
| `taxable_value` | `BILLVALUE` |
| `situs_city` | `PROPCITY` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `ACRE_SOURCE`, `BILLNAME`, `BILLSTNUM`, `BILLSTDIR`, `BILLSTNAME`, `BILLAPT`, `BILLCITY`, `BILLSTATE`, `BILLZIP`, `BILLZIPSUF`, `PROPSTNUM`, `PROPSTDIR`, `PROPSTNAME`, `PROPAPT`, `PROPSTATE`, `PROPZIPSUF`, `PARCELSTAT`, `EXEMPTCODE`, `TAXCODE`, `TAXRATE`, `TAXAMOUNT`, `MUNICIPALITY`, `SPECIALSERVICEDISTRICT`, `SPECIALPOLICEDISTRICT`, `FIREPROTECTIONDISTRICT`, `LIBRARYDISTRICT`, `PARKDISTRICT`, `SANITARYDISTRICT`, `MOSQUITOABATEMENTDISTRICT`, `SURFACEWATERDISTRICT`, `GRADESCHOOLDISTRICT`, `UNITSCHOOLDISTRICT`, `COMMUNITYCOLLEGEDISTRICT`, `OTHERDISTRICT`, `WATERCOMMISSION`, `AIRPORTAUTHORITY`, `LEGALCODE1`, `LEGALCODE2`, `LEGALCODE3`, `LEGALCODE4`, `LEGALCODE5`, `LEGALCODE6`, `LEGALCODE7`, `LEGALCODE8`, `LEGALCODE9`, `PROPADDRL2`, `REA017_DUAL_LAND`, `REA017_DUAL_IMP`, `REA017_DUAL_TOTAL`, `REA017_PRORATE`, `HQS_PAGES`, `PARCEL_STATUS`, `Shape__Area`, `Shape__Length`, `HIGHSCHOOLDISTRICT`, `MAJOR_PROPERTY_OWNER`, `River_Basin1`, `River_Basin2`, `River_Basin3`, `River_Basin4`, `Street_Bridges`, `Mental_Health`, `GIS_Prop_Class`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
