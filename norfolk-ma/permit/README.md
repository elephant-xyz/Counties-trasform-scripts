# norfolk-ma permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs norfolk-ma` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Town of Braintree PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-braintree-permiteyes.js` | `norfolk-ma-braintree-permiteyes.config.json` | unlinked (0/3 validated) |
| Town of Foxborough PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-foxborough-permiteyes.js` | `norfolk-ma-foxborough-permiteyes.config.json` | passed (3/3 validated) |
| Town of Milton PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-milton-permiteyes.js` | `norfolk-ma-milton-permiteyes.config.json` | passed (3/3 validated) |
| Town of Randolph PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-randolph-permiteyes.js` | `norfolk-ma-randolph-permiteyes.config.json` | passed_partial (2/3 validated) |
| Town of Stoughton PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-stoughton-permiteyes.js` | `norfolk-ma-stoughton-permiteyes.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `norfolk-ma/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
