# orleans-la permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs orleans-la` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| New Orleans Permits - BLDS | socrata | `elephant-xyz/county-scripts#107 orleans-la/permit/orleans-la-new-orleans-blds-socrata.js` | `orleans-la-new-orleans-blds-socrata.config.json` | passed (3/3 validated) |
| New Orleans Permits (data.nola.gov) | socrata | `elephant-xyz/county-scripts#107 orleans-la/permit/orleans-la-new-orleans-permits-socrata.js` | `orleans-la-new-orleans-permits-socrata.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
