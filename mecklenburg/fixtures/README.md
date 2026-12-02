# Fixtures

One small capture per source, in the work-folder layout the scripts read (`MECKLENBURG_WORK_DIR`). The tests copy this folder and run against it.

| Path | Source | Content |
|---|---|---|
| `capture/TaxParcelSales/` | County GIS `TaxParcelSales/FeatureServer/0` | First 120 rows of the first page; grantor and grantee replaced with `BLANKED` |
| `capture/BuildingPermits/` | County GIS `BuildingPermits/FeatureServer/0` | First 20 rows; project name and every owner field (name, address, city, state, ZIP) replaced with `BLANKED` |
| `capture/AccelaAllPermits/` | County GIS `AccelaAllPermits/FeatureServer/0` | First 20 rows; owner fields replaced with `BLANKED` |
| `capture/webpermit-listing/` | County WebPermit portal, search by permit number | Four listing pages (`E40000`, `B30400`, `B48123`, `B47972`) with their receipts, the 57 rows the harvest parsed from them (`rows.ndjson`) and the parcels the published run joined them to (`expected-parcels.json`) |
| `capture/MasterAddressPoints/` | County GIS `MasterAddressPoints/FeatureServer/0` | The 585 address records on the streets of those 57 permits; the staff fields `id_add_by` and `id_upd_by` replaced with `BLANKED` |
| `capture/CertificateOfOccupancy/` | County GIS `CertificateOfOccupancy/FeatureServer/0` | The 31 rows for those permit numbers |
| `capture/Wells_Permitted/` | County GWS `Wells_Permitted/FeatureServer/0` | First page and its receipt |
| `base/parcels.tsv` | Published county group | The parcels of those 57 permits: parcel number, property CID, County block CID |

Pages were cut down from the original responses, so their receipts' byte counts and hashes describe the original pages, except for the four WebPermit pages, which are unchanged.
