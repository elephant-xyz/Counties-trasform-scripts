# Fulton County, GA: findings

Mined 2026-11-26 to 2026-12-02. Sources are listed in `fulton-sources.yaml`.

## Permits

Fulton has 16 permit jurisdictions and no county-wide permit source. Each city's own open
sources were mined.

| City | Permits in Persist | Years |
|---|---|---|
| Atlanta | 89,230 | 2009–2014, 2019 onward |
| East Point | 58,788 | 2000 to mid 2019, 2023 onward |
| Johns Creek | 32,265 | All public years |
| Sandy Springs | 24,205 | Aug 2022 onward |
| Roswell | 11,255 | 2013 onward |
| Milton | 5,489 | To Sept 2024 |
| South Fulton | 3,327 | 2020–2021 |
| Fairburn | 2,818 | Late 2023 to mid 2025 |
| Alpharetta | 989 | 2023 onward |

Total: 228,295 permits on 79,854 properties.

67,987 records were not published because they do not link to exactly one Fulton parcel:

| Reason | Records |
|---|---|
| Match no Fulton parcel (including Atlanta's DeKalb side) | 52,423 |
| Match several parcels | 11,691 |
| No address | 1,840 |
| No record ID | 1,647 |
| No house number | 386 |

## Blocked

| Jurisdiction or years | Why |
|---|---|
| Hapeville, Mountain Park, Palmetto, unincorporated Fulton | Paper only; needs a records request |
| Atlanta 2015–2018 | Accela site terms prohibit commercial use; HTTP 429 even at 1 request per 10 s. Developer API not pursued |
| Sandy Springs before Aug 2022 | OpenGov record search shows a Cloudflare human check on every search |
| Chattahoochee Hills | Portal open only to residents and contractors |
| Fairburn portal | Sign-in only; shows your own permits |
| Alpharetta before 2023 | Permit system not public |
| Milton after Sept 2024 | Bot check; map layers need a city token |
| College Park; South Fulton after 2021 | SagesGov terms forbid copying |
| Union City | iWorQ CAPTCHA; no open map layer |
| East Point 2019–2022 | Not in open data; BS&A terms ban automated access |
| Roswell and Johns Creek license numbers, contractors, fees | Shown only to people on the permit |
| Georgia business registry and contractor license files | Paid |

## Notes

- Roswell's EnerGov search stops at 10,000 results; three sort orders and year windows read all 11,350 public permits.
- East Point's archive layer stops at 5,000 per query; reading in reverse order gets the rest.
- A Filebase gateway returned 200 OK on a cut-off County archive; check every upload by CID (`pipeline/readback.mjs`).
