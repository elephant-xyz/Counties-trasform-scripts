# Los Angeles County, CA (FIPS 06037) - county findings

Verified 2026-11-16 (Pacific). Local mode only. Publication out of scope.

## 1. Appraiser portal
- Assessor Portal JSON API, anonymous, plain HTTP, no CAPTCHA, robots.txt 404:
  `GET https://portal.assessor.lacounty.gov/api/parceldetail?ain=<AIN>` (~2.7 KB JSON, 79 Parcel fields incl. current roll land/imp values, base years, use code, design type, quality class, beds/baths, sqft, lot dims, zoning, legal description, tax status). No owner names.
  Search: `GET https://portal.assessor.lacounty.gov/api/search?search=<AIN|address>`.
- Probe (52 requests): c1 p50 157 ms; c2 p50 160 ms / p95 351 ms / 11.4 rps; c4 p50 152 ms / p95 329 ms / 21.4 rps; 0 errors.
- No sales-history/deed fields in parceldetail (not yet probed elsewhere).

## 2. Parcel identifier
- AIN: 10-digit string (keep leading zeros). APN display `NNNN-NNN-NNN`. LADBS open data carries `apn`.

## 3. Permits (89 jurisdictions)
See `los-angeles-sources.yaml` and `los-angeles-permit-jurisdictions.research.yaml`.
- Unincorporated + county contract cities: EPIC-LA = Tyler EnerGov CSS (`losangelescountyca-energovweb.tylerhost.net`), anonymous search offered (not yet executed). Pre-EPIC history: Building Permit Viewer GIS.
- City of LA (LADBS): Socrata data.lacity.org, issued permits `e67z-kt2n` (<2010, 639,942), `dyxf-7hc4` (2010-2019, 533,366), `pi9x-tg5x` (2020-, 424,349, through 2026-11-14). Crawl-delay 1. No contractor/license columns. Interactive PIR returns 403 to automation.
- Classification (fail-closed): 35 supported, 5 delegated (EPIC-LA), 5 blocked (login), 44 custodian-only (records request). Low-confidence rows downgraded to custodian-only until re-probed.
- County is phasing out contract-city building services (Nov 2025 report); contract list is drifting.

## 4. Bulk / seed source
- LA County GIS parcel layer `public.gis.lacounty.gov/.../LACounty_Parcel/MapServer/0`: 2,433,681 features (Roll_Year 2026: 2,372,597; null 61,061). Attribute table paged to raw CSV (no geometry, no owner fields).
- Canonical denominator: 2026 Assessment Roll, 2,399,978 taxable real property parcels (Assessor, 2026-07-14). Gap 1.40% (< 2%).

## 5. Usage vocabulary
- Use code first digit: 0 residential, 1-2 commercial, 3 industrial, 4-5 agricultural ("Irrigated Farm" in GIS), 6 recreational, 7-9 institutional/government/misc (currently mapped Unknown with warning). Trailing `V` = vacant. `010C` = condominium.

## 6. Additional sources
- CA Secretary of State bizfileOnline (corporate identity) and CSLB license detail: required before contractor records; not probed this stage.

## 7. Feasibility
- Appraisal capture: ~2.19-2.27M seedable AINs. At c2 ~10 rps ~ 61-63 h; at c4 ~20 rps ~ 30-32 h. The current job adapter is sequential (400 ms interval, ~2.5 rps) -> ~10 days; a concurrent runner is required before any full run.
- Permits: dozens of vendor adapters required (Tyler EnerGov 11, Accela 12, OpenGov 7, others); LADBS bulk is hours. End-to-end full run is well beyond 48 h; operator decision needed (distributed harvest vs query-DB-only vs runtime retrieval).

## 8. Risks
- Many city sites behind Akamai/Cloudflare/AWS WAF; no bypass attempted. Accela portals for Inglewood, Whittier, South El Monte, San Dimas, Santa Clarita redirect to login.
- Seed exclusions: parcels with no situs address and duplicate situs addresses are excluded and flagged (seed-root collision).

## Decision 2026-11-18: excluded parcels
The 176,609 parcels with no or a duplicate situs address stay out of the LA seed and are documented as a known
coverage gap in the published data (see runs/full-2026-11-verify/known-gaps.md and seeds/los-angeles.excluded.csv).

## Rancho Palos Verdes permit details (checked 2026-12-04)
- eTRAKiT search is public, but an anonymous visitor's permit page opens with no tabs: no dates, status or other details. Stored fields: number, type, address, parcel. Permit dates are a recorded gap.
