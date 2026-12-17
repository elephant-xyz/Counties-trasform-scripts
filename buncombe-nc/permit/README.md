# buncombe-nc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs buncombe-nc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Asheville Accela Permits View (ArcGIS) | arcgis | `elephant-xyz/county-scripts#104 buncombe-nc/permit/buncombe-nc-asheville-accela-permits-gis.js` | `buncombe-nc-asheville-accela-permits-gis.config.json` | passed (3/3 validated) |
| City of Asheville Accela Citizen Access | accela | `elephant-xyz/county-scripts#104 buncombe-nc/permit/buncombe-nc-asheville-accela.js` | `buncombe-nc-asheville-accela.config.json` | unlinked (0/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
