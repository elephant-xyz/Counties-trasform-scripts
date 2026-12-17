# barnstable-ma permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs barnstable-ma` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Town of Falmouth PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-falmouth-permiteyes.js` | `barnstable-ma-falmouth-permiteyes.config.json` | passed (3/3 validated) |
| Town of Mashpee PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-mashpee-permiteyes.js` | `barnstable-ma-mashpee-permiteyes.config.json` | passed (3/3 validated) |
| Town of Sandwich PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-sandwich-permiteyes.js` | `barnstable-ma-sandwich-permiteyes.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `barnstable-ma/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
