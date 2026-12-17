# cook-il permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs cook-il` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Village of Arlington Heights Civic Access (EnerGov) | energov | `elephant-xyz/county-scripts#104 cook-il/permit/cook-il-arlington-heights-energov.js` | `cook-il-arlington-heights-energov.config.json` | passed (3/3 validated) |
| Cook County Assessor - Permits | socrata | `elephant-xyz/county-scripts#104 cook-il/permit/cook-il-assessor-permits-socrata.js` | `cook-il-assessor-permits-socrata.config.json` | recorded |
| City of Chicago Building Permits | socrata | `elephant-xyz/county-scripts#104 cook-il/permit/cook-il-chicago-socrata.js` | `cook-il-chicago-socrata.config.json` | passed_partial (2/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `cook-il/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
