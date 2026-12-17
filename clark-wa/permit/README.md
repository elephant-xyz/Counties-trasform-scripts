# clark-wa permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs clark-wa` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Battle Ground EnerGov Self-Service | energov | `elephant-xyz/county-scripts#100 clark-wa/permit/clark-wa-battle-ground-energov.js` | `clark-wa-battle-ground-energov.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.

## Removed sources

- `clark-wa-county-gis-arcgis` (Clark County Building Permits, ArcGIS) was removed. Blocked (terms) 2026-12-17: Washington law, RCW 42.56.070(8), bars agencies from giving out lists of individuals for commercial purposes, and this source's records carry names of individuals: its `name` field holds applicants' names. Its config, handler and fixture are no longer on this branch.
