# beaufort-sc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs beaufort-sc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Town of Bluffton Permit Application Finder (ArcGIS layer) | arcgis | `elephant-xyz/county-scripts#102 beaufort-sc/permit/beaufort-sc-bluffton-arcgis.js` | `beaufort-sc-bluffton-arcgis.config.json` | passed (3/3 validated) |
| Beaufort County SC EnerGov Citizen Self Service | energov | `elephant-xyz/county-scripts#103 beaufort-sc/permit/beaufort-sc-county-energov.js` | `beaufort-sc-county-energov.config.json` | passed (3/3 validated) |
| Town of Hilton Head Island EnerGov Citizen Self Service | energov | `elephant-xyz/county-scripts#103 beaufort-sc/permit/beaufort-sc-hilton-head-energov.js` | `beaufort-sc-hilton-head-energov.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `beaufort-sc/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
