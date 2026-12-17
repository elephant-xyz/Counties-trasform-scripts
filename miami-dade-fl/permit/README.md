# miami-dade-fl permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs miami-dade-fl` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Building Permits Issued by Miami-Dade County (ArcGIS hosted, miamidade_permit_data) | arcgis | `elephant-xyz/county-scripts#102 miami-dade-fl/permit/miami-dade-fl-county-arcgis-permit-data.js` | `miami-dade-fl-county-arcgis-permit-data.config.json` | passed (3/3 validated) |
| Miami-Dade County GIS County Building Permits layer (MD_LandInformation) | arcgis | `elephant-xyz/county-scripts#102 miami-dade-fl/permit/miami-dade-fl-county-gis-buildingpermit.js` | `miami-dade-fl-county-gis-buildingpermit.config.json` | passed (3/3 validated) |
| City of Hialeah EnerGov Citizen Self Service | energov | `elephant-xyz/county-scripts#103 miami-dade-fl/permit/miami-dade-fl-hialeah-energov.js` | `miami-dade-fl-hialeah-energov.config.json` | passed (3/3 validated) |
| City of Miami iBuild Building Permits (ArcGIS MapServer) | arcgis | `elephant-xyz/county-scripts#102 miami-dade-fl/permit/miami-dade-fl-miami-arcgis-ibuild.js` | `miami-dade-fl-miami-arcgis-ibuild.config.json` | passed (3/3 validated) |
| City of Miami Beach Civic Access Portal (EnerGov CSS) | energov | `elephant-xyz/county-scripts#147 miami-dade-fl/permit/miami-dade-fl-miami-beach-energov.js` | `miami-dade-fl-miami-beach-energov.config.json` | passed_partial (1/3 validated; 2 unlinked) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `miami-dade-fl/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
