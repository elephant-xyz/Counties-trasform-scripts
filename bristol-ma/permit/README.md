# bristol-ma permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs bristol-ma` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Town of Attleboro PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-attleboro-permiteyes.js` | `bristol-ma-attleboro-permiteyes.config.json` | passed (3/3 validated) |
| Town of Easton PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-easton-permiteyes.js` | `bristol-ma-easton-permiteyes.config.json` | passed (3/3 validated) |
| Town of Fairhaven PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-fairhaven-permiteyes.js` | `bristol-ma-fairhaven-permiteyes.config.json` | unlinked (0/3 validated) |
| Town of Taunton PermitEyes public portal | permiteyes | `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-taunton-permiteyes.js` | `bristol-ma-taunton-permiteyes.config.json` | passed_partial (2/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `bristol-ma/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
