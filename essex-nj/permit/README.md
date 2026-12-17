# essex-nj permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs essex-nj` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| NJ Construction Permit Data (NJ DCA, data.nj.gov) filtered to Essex County | socrata | `elephant-xyz/county-scripts#102 essex-nj/permit/essex-nj-dca-permit-data-socrata.js` | `essex-nj-dca-permit-data-socrata.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints. Permits that cannot be linked are reported in `findings.md`, not invented.
