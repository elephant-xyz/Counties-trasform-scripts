# medina-oh permits: lane P3d findings (2026-12-17)

## medina-oh-county-building

- Source: Medina County Building Department permits issued (day lists) (https://building.medinaco.org/permits/permitList.php)
- Prepare script: elephant-xyz/county-scripts#145 `medina-oh/permit/medina-oh-county-building.js`; reader `_shared/permit-medina-permitlist` (#945)
- Test: windows to 2026-12-16, 6 requests, 3 prepared; pipeline passed, validated 3/3, CAR rc 0
  - R-02802-26: transformed parcel 01314C39023
  - R-02810-26: transformed parcel 01526A06036
  - R-02811-26: transformed parcel 04020B07175
- Note: The portal has no request for one permit, so the capture is the one-day Residential/Commercial list of the permit's issue date and cfg.listSelect (#945) makes the handler keep the row captures.json names. The PPN printed on Building entries is in the medina-oh county.js format (ParcelPIN); Commercial lists print it with dashes, which countyParcel normalizes. Owner names on the list are not read.
