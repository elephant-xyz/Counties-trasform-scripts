# ramsey-mn permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs ramsey-mn` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Saint Paul EnerGov Self-Service (PAULIE) | energov | `elephant-xyz/county-scripts#101 ramsey-mn/permit/ramsey-mn-saint-paul-energov.js` | `ramsey-mn-saint-paul-energov.config.json` | passed (3/3 validated) |
| City of Saint Paul Building Permits (ArcGIS) | arcgis | `elephant-xyz/county-scripts#101 ramsey-mn/permit/ramsey-mn-saint-paul-opendata.js` | `ramsey-mn-saint-paul-opendata.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
