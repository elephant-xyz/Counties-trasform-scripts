# pulaski-ar permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs pulaski-ar` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Little Rock Permits (ArcGIS) | arcgis | `elephant-xyz/county-scripts#107 pulaski-ar/permit/pulaski-ar-little-rock-gis.js` | `pulaski-ar-little-rock-gis.config.json` | passed_partial (1/3 validated) |
| City of North Little Rock Permit Data | files | `elephant-xyz/county-scripts#107 pulaski-ar/permit/pulaski-ar-north-little-rock-permit-data.js` | `pulaski-ar-north-little-rock-permit-data.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
