# middlesex-ma permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs middlesex-ma` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Cambridge Building Permits: Addition/Alteration | socrata | `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-cambridge-addition-alteration-socrata.js` | `middlesex-ma-cambridge-addition-alteration-socrata.config.json` | passed_partial (1/3 validated) |
| Cambridge Building Permits: New Construction | socrata | `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-cambridge-new-construction-socrata.js` | `middlesex-ma-cambridge-new-construction-socrata.config.json` | passed (3/3 validated) |
| City of Malden Permit Portal (EnerGov) | energov | `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-malden-energov.js` | `middlesex-ma-malden-energov.config.json` | linked_noncounty_id (3/3 validated) |
| Somerville Applications for Permits and Licenses | socrata | `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-somerville-socrata.js` | `middlesex-ma-somerville-socrata.config.json` | passed_partial (2/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `middlesex-ma/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
