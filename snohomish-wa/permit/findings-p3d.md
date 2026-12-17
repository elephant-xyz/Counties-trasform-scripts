> **snohomish-wa-marysville-etrakit: Blocked (terms) 2026-12-17: Washington law, RCW 42.56.070(8), bars agencies from giving out lists of individuals for commercial purposes, and this source's records carry names of individuals: its APPLICANT_NAME column holds applicants' names. The source is removed from this PR; its config and handler are deleted in this commit.**

# snohomish-wa permits: lane P3d findings (2026-12-17)

## snohomish-wa-marysville-etrakit

- Source: City of Marysville eTRAKiT permit search (https://permits.marysvillewa.gov/Search/permit.aspx)
- Prepare script: elephant-xyz/county-scripts#144 `snohomish-wa/permit/snohomish-wa-marysville-etrakit.js`; reader `_shared/permit-etrakit` (#938)
- Test: windows to 2026-12-16, 19 requests, 3 prepared; removed (blocked_terms, RCW 42.56.070(8)); before removal: pipeline unlinked, validated 0/3, CAR rc None
  - B26-0643: unlinked (source parcel 30051000300700 is not in the county format /^[0-9][0-9-]{14,21}$/ (address 11125 54TH DR NE LOT 13 ADU, MARYSVILLE, WA: address matches no parcel))
  - BLS26-1058: unlinked (source parcel 30052800208700 is not in the county format /^[0-9][0-9-]{14,21}$/ (address 1219 GROVE ST SUITE 102, MARYSVILLE, WA: address matches no parcel))
  - BLS26-1060: unlinked (source parcel 30052800208700 is not in the county format /^[0-9][0-9-]{14,21}$/ (address 1219 GROVE ST SUITE 101, MARYSVILLE, WA: address matches no parcel))
- Note: eTRAKiT prints SITE_APN as the 14-digit assessor number (e.g. 30051100400700); Snohomish's county id in the WA statewide parcel layer is '061-' + that number. No id is composed from it (same rule as P3c Kitsap), and the unit/lot site addresses match no SITUS_ADDRESS exactly, so 0/3 link. Needs Quinlen's call on allowing the FIPS prefix.
