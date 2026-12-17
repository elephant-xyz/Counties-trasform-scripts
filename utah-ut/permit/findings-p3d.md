# utah-ut permits: lane P3d findings (2026-12-17)

## utah-ut-payson-govwell

- Source: Payson City Permits (GovWell public dashboard) (https://app.govwell.com/api/graphql)
- Prepare script: elephant-xyz/county-scripts#144 `utah-ut/permit/utah-ut-payson-govwell.js`; reader `_shared/permit-govwell` (#938)
- Test: windows to 2026-12-16, 6 requests, 3 prepared; pipeline passed, validated 3/3, CAR rc 0
  - 921c4473-35b3-4dd7-bd74-30dda2528b0e: transformed parcel 460520012
  - 9ec6e63c-07c8-4670-9281-840a887ce4b4: transformed parcel 347660066
  - fa510861-ab40-471f-8f68-05afda72cfc8: transformed parcel 368960001
- Note: Parcel from the record's parcelDisplayName (Utah County serial, e.g. 460520012).
