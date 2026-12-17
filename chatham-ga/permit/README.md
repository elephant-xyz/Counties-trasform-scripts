# chatham-ga permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs chatham-ga` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Chatham County EnerGov Citizen Self Service | energov | `elephant-xyz/county-scripts#100 chatham-ga/permit/chatham-ga-county-energov.js` | `chatham-ga-county-energov.config.json` | passed (3/3 validated) |
| City of Savannah Commercial Building Permits (ArcGIS) | arcgis | `elephant-xyz/county-scripts#100 chatham-ga/permit/chatham-ga-savannah-arcgis.js` | `chatham-ga-savannah-arcgis.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
