# camden-ga permits: lane P3d findings (2026-12-17)

## camden-county-govwell

- Source: Camden County Monthly Building Permits (GovWell public dashboard) (https://app.govwell.com/api/graphql)
- Prepare script: elephant-xyz/county-scripts#144 `camden-ga/permit/camden-county-govwell.js`; reader `_shared/permit-govwell` (#938)
- Test: windows to 2026-12-16, 7 requests, 3 prepared; pipeline passed_partial, validated 2/3, CAR rc 0
  - 08669be2-ca26-4a5c-a4f9-dfb2cadf150e: transformed parcel 065D   035
  - 4cca3d9b-395f-4470-b912-073617806edd: unlinked (the permit names no parcel number (address 513 Josephs Way Kingsland GA 31548, GA))
  - f8fdf5a1-1a65-4511-8d0c-a0544929abcc: transformed parcel 125A   014A
- Note: Parcel from the record's location field Name (Camden county.js idField, printed as '065D   035'). The dashboard is a 13-row curated view (new residential permits), not the whole permit history. RES-NW-26-0100 has no linked location and Camden's parcel layer has no site address field, so it stays unlinked.
