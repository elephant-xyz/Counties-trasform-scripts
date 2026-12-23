# williamson-tn permits: lane P3d findings (2026-12-17)

## williamson-fairview-govwell

- Source: City of Fairview Issued Permits (GovWell public dashboard) (https://app.govwell.com/api/graphql)
- Prepare script: elephant-xyz/county-scripts#144 `williamson-tn/permit/williamson-fairview-govwell.js`; reader `_shared/permit-govwell` (#938)
- Test: windows to 2026-12-16, 6 requests, 3 prepared; pipeline passed_partial, validated 1/3, CAR rc 0
  - 4949c3e2-2715-4570-b2f5-c9d0cb8dcd89: unlinked (the permit names no parcel number (address 7328 FLORIM COURT, TN: address matches no parcel))
  - 9a0b806e-c526-4b78-b1ca-c4ef91ab5fde: transformed parcel 194738
  - fe437b01-0a15-45ba-93c0-45b761aea177: unlinked (the permit names no parcel number (address 7273 Belvoir Drive, TN: address matches no parcel))
- Note: Parcel from the record's location field LRSN (the Williamson county.js id). Two of the 3 newest records have no linked location (address only: '7328 FLORIM COURT', '7273 Belvoir Drive'), and those addresses match no ADDRESS on the Williamson parcel layer exactly.
