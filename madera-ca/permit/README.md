# madera-ca permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs madera-ca` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Madera Permits Issued and Completed (monthly reports) | files | `elephant-xyz/county-scripts#105 madera-ca/permit/madera-ca-madera-city-monthly.js` | `madera-ca-madera-city-monthly.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints. Permits that cannot be linked are reported in `findings.md`, not invented.
