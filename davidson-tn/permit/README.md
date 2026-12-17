# davidson-tn permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs davidson-tn` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Metro Nashville Building Permit Applications (open data) | arcgis | `elephant-xyz/county-scripts#107 davidson-tn/permit/davidson-tn-nashville-permit-applications-arcgis.js` | `davidson-tn-nashville-permit-applications-arcgis.config.json` | passed (3/3 validated) |
| Metro Nashville Building Permits Issued (open data) | arcgis | `elephant-xyz/county-scripts#107 davidson-tn/permit/davidson-tn-nashville-permits-issued-arcgis.js` | `davidson-tn-nashville-permits-issued-arcgis.config.json` | passed (3/3 validated) |
| Metro Nashville Trade Permits (open data) | arcgis | `elephant-xyz/county-scripts#107 davidson-tn/permit/davidson-tn-nashville-trade-permits-arcgis.js` | `davidson-tn-nashville-trade-permits-arcgis.config.json` | passed_partial (1/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
