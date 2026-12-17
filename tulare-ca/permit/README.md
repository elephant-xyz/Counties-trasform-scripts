# tulare-ca permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs tulare-ca` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Tulare County RMA EnerGov Citizen Self Service (TCPermits) | energov | `elephant-xyz/county-scripts#103 tulare-ca/permit/tulare-ca-county-energov.js` | `tulare-ca-county-energov.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints. Permits that cannot be linked are reported in `findings.md`, not invented.
