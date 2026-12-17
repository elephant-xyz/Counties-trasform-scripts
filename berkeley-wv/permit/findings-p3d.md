# berkeley-wv permits: lane P3d findings (2026-12-17)

## berkeley-wv-county-onestop

- Source: Berkeley County OneStop permits (Monthly Permit List) (https://onestop.berkeleywv.org/PrmtView.aspx)
- Prepare script: elephant-xyz/county-scripts#144 `berkeley-wv/permit/berkeley-wv-county-onestop.js`; reader `_shared/permit-lama-onestop` (#938)
- Test: windows to 2026-12-16, 6 requests, 3 prepared; pipeline passed, validated 3/3, CAR rc 0
  - 1NQ115: transformed parcel 02020007021700180000
  - E7G7PK: transformed parcel 0208010D004300010000
  - Q6T7WB: transformed parcel 02030011005800000000
- Gap (2026-12-16..2026-12-16): the report covers issue dates 2026-11-02 to 2026-11-30 only (previous month)
- Gap (2026-11-17..2026-12-16): the report covers issue dates 2026-11-02 to 2026-11-30 only (previous month)
- Note: The list is the OneStop Monthly Permit List (previous month only; recorded as a gap). The page prints a street address or 'Parcel: <tax map id>' (not county.js format); linking is by unique exact address on the WV GIS Technical Center parcels layer (CountyID 02, CleanParcelID = berkeley-wv county.js id).
