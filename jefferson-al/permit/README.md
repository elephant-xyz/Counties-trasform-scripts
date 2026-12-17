# jefferson-al permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs jefferson-al` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Bessemer EnerGov Self-Service | energov | `elephant-xyz/county-scripts#100 jefferson-al/permit/jefferson-al-bessemer-energov.js` | `jefferson-al-bessemer-energov.config.json` | passed_partial (2/3 validated) |
| City of Homewood EnerGov Civic Access | energov | `elephant-xyz/county-scripts#100 jefferson-al/permit/jefferson-al-homewood-energov.js` | `jefferson-al-homewood-energov.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
