# hudson-nj permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs hudson-nj` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| NJ DCA Construction Permit Data (Hudson County rows) | socrata | `elephant-xyz/county-scripts#116 hudson-nj/permit/hudson-nj-dca-socrata.js` | `hudson-nj-dca-socrata.config.json` | recorded |
| Jersey City HEDC EnerGov permit portal | energov | `elephant-xyz/county-scripts#103 hudson-nj/permit/hudson-nj-jersey-city-energov.js` | `hudson-nj-jersey-city-energov.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `hudson-nj/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
