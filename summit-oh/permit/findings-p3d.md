# summit-oh permits: lane P3d findings (2026-12-17)

## summit-oh-county-fiscal-sc707-permit

- Source: Summit County Fiscal Office permit table (SC707_PERMIT) (https://fiscaloffice.summitoh.net/sites/default/files/assets/forms/SC707_PERMIT_10.zip)
- Prepare script: elephant-xyz/county-scripts#146 `summit-oh/permit/summit-oh-county-fiscal-sc707-permit.js`; reader `_shared/permit-summit-sc707` (#945)
- Test: windows to 2026-12-16, 2 requests, 3 prepared; pipeline passed, validated 3/3, CAR rc 0
  - 2026-167: transformed parcel 6600640
  - 2301284POLEBARN: transformed parcel 2301284
  - HVAC-2026-071: transformed parcel 3313269
- Note: Bulk file: the capture is SC707_PERMIT.CSV, the only member of the Fiscal Office zip (request recorded: the zip GET that was sent; unzipped in prepare because the CLI reads text). cfg.listSelect (#945) keeps the permit's row; only permit numbers on exactly one row are listed. PARCEL prints the 7-digit summit-oh county.js id; the file has no address, so the Seed takes the parcel's site address (cfg.addressLookup, #871). Each output embeds the 11 MB CSV (about 1.8 MB zipped).
