# jefferson-co permits: lane P3d findings (2026-12-17)

## jefferson-co-arvada-etrakit

- Source: City of Arvada eTRAKiT permit search (https://arvadapermits.org/eTRAKiT3/Search/permit.aspx)
- Prepare script: elephant-xyz/county-scripts#144 `jefferson-co/permit/jefferson-co-arvada-etrakit.js`; reader `_shared/permit-etrakit` (#938)
- Test: windows to 2026-12-16, 10 requests, 3 prepared; pipeline passed_partial, validated 2/3, CAR rc 0
  - COMM26-00133: unlinked (the permit names no parcel number (address 6390 WADSWORTH BLVD A, ARVADA, CO: address matches no parcel))
  - FENC26-00157: transformed parcel 39-084-12-083
  - MISC26-00799: transformed parcel 39-032-03-023
- Note: COMM26-00133 prints no SITE_APN and its address '6390 WADSWORTH BLVD A' (unit A) matches no PRPADDRESS on the Jefferson County parcel layer, so it stays unlinked. parcelPattern ^\d{2}-\d{3}-\d{2}-\d{3}$ is the Jefferson County PIN format printed in SITE_APN.
