# Sacramento County, CA (FIPS 06067) - county findings

Slug `sacramento`. Discovery run 2026-11-30 from a workstation with a residential, **non-US**
egress. Every probe below is from that egress unless stated. Machine-readable catalog: `docs/sacramento-sources.yaml`.

Prior art checked: no Sacramento folder in `elephant-xyz/Counties-trasform-scripts`, no
`counties/CA/sacramento.json` in Atlas (CA has `los-angeles` and `santa-clara`), no bundled
transform. Lexicon county enum already
contains `Sacramento` (elephant-xyz/lexicon#150).

## 1. Appraiser (Assessor) portal

California has an elected county **Assessor**, not a property appraiser.

| Item | Value |
|---|---|
| Public viewer | https://assessorparcelviewer.saccounty.gov/jsviewer/assessor.html (`?APN=<14 digits>`) |
| Data API (anonymous JSON) | `https://assessorparcelviewer.saccounty.gov/GISWebService/api/gisapps` |
| Per-parcel requests used | `parcels/public/{apn}`, `parcels/{apn}/assessmentvaluescurrentyear`, `parcels/{apn}/buildingcharacteristics` |
| Other endpoints seen (not captured) | `parcels/{apn}/buildingpermits`, `servicedistricts`, `sb9conditions`, zoning/plan overlays, `TaxRollYear`, `LandUseCodeDescription/{code}` |
| Access mode | plain HTTP JSON, no browser, no challenge, no login |
| Linked systems | Prop 8 value viewer `assessorprop8.saccounty.gov/?APN=`, e-PropTax bills `eproptax.saccounty.gov/#secured/BillSummary/{apn}` |
| Vendor recipe | none (county custom ASP.NET API behind an F5 WAF) |

The viewer's `JSViewer/*` ArcGIS services return `499 Token Required`; the JSON API above
is what the anonymous viewer itself calls (`js/sacgis/parcel_details_public.js`).

What the API returns (field inventory, 20 samples):

- **Parcel**: APN / APN10 / APN_DASH, situs line 1+2, city, ZIP, subdivision code+name,
  long legal description, block, lot, unit, land-use code, tax rate area, neighborhood code,
  lot size (sq ft), last recorded document (date, book, page, type code + description,
  legacy volume/page), parcel polygon(s) in WGS84 with centroid, jurisdiction, status fields.
  `Owner`, `MailAddress*`, `CareOf` are **null** on the public endpoint.
- **Assessed values (current roll)**: roll year 2026, roll status `Equalized`, land,
  structure, personal property, fixtures, homeowner exemption, other exemption, `Total`
  (net of exemptions - verified: components minus exemptions = Total on all 19 rolled
  samples), roll-as-of date (2026-09-14).
- **Building characteristics**: residential (per home: type, 1st/2nd floor, basement,
  living sq ft, bedrooms, baths, year built, effective year, floor level; per parcel:
  garage, carport, parking spaces, pool, spa) or commercial (building sq ft, year built,
  effective year, stories, quality class, ground-floor gross, net rentable).
- **Not on the API**: sale prices (California does not disclose), owner names, value history
  (Prop 8 viewer), tax bill amounts (e-PropTax).

## 2. Parcel identifier

- Official: **APN**, 14 digits `BBB-PPPP-PPP-UUUU` (book-page-parcel-subparcel), e.g.
  `023-0135-003-0000`. Displayed dashed (`APN_DASH`), stored 14-digit (`PARCEL_NUMBER`),
  short 10-digit alias `APN10` (drops the 4-digit subparcel).
- Keep as **text**: leading zeros are significant (`023…`). The API answers `null` for an
  id it does not hold (any wrong width, e.g. the dashed or 10-digit form) - a silent empty,
  so the capture plug-in fails loud on a non-14-digit seed id and records `null` as dead.
- Transform: `property.parcel_identifier` = dashed form; `request_identifier` = 14 digits.
- Permit portals: to be recorded per jurisdiction in the catalog (format differs by city).

## 3. Permit portals

Per-jurisdiction discovery is in `docs/sacramento-sources.yaml` (`permits.jurisdictions`).
8 permitting jurisdictions: unincorporated County + Sacramento, Elk Grove, Citrus Heights,
Folsom, Rancho Cordova, Galt, Isleton. The Assessor viewer itself links unincorporated
permits to `https://actonline.saccounty.net/CitizenAccess/` and states "registration and
login required".

| Jurisdiction | Issuer system | Anonymous route | History seen | Status |
|---|---|---|---|---|
| Unincorporated | Accela `SACCO` (Building module login-only) | County GIS `Permits` layer, 161,334 rows, APN, contractor name, valuation | dense from 2021 | supported (2021+), records request for older |
| City of Sacramento | Accela `SACRAMENTO` | parcel search + uncapped CSV export; city open-data issued/applied layers (APN) | 1957- (archive layers 2016-) | supported; only issuer printing CSLB license numbers |
| Elk Grove | CentralSquare eTRAKiT | permit-number prefix search only (cap 100), detail by postback | 2000- (2014-2018 numbering gap) | supported; new vendor module needed; city ArcGIS behind Cloudflare challenge |
| Rancho Cordova | Tyler EnerGov | parcel/date search API; contacts refused anonymously (412) | building late 2018- | supported (2018+) |
| Citrus Heights | PermitCity | none (login wall) | - | blocked; records request |
| Folsom | eTRAKiT cloud | none (login wall); monthly Permit Activity XLSX 2026 | 2026 reports | blocked; reports partial |
| Galt | iWorQ | none (reCAPTCHA); monthly issued-with-values PDFs 2021-01..2026-09 | 2021- reports | blocked; reports partial |
| Isleton | iWorQ | none (reCAPTCHA) | - | blocked; records request |

Secondary: SACOG Housing Permit Parcel Points (205,891 new-housing rows) - cross-check only.
Contractor licensing: CSLB; its CheckLicense page loads Google reCAPTCHA (unverified whether
it fires). Akamai "Access Denied" seen with curl on folsom.ca.us, cityofranchocordova.org and
cityofgalt.org is curl bot-filtering (Node fetch and headless Chrome load), not a geo-block.
Permit work (adapters, harvest) has not started: it waits for the County group.

## 4. Bulk data sources

| Source | What | Count / size | Access |
|---|---|---|---|
| County GIS `PARCELS/MapServer/8` "Active GIS Parcel Base" (https://mapservices.gis.saccounty.gov/arcgis/rest/services/PARCELS/MapServer/8) | Assessor-maintained parcel layer: APN forms, situs, land use, zoning, lot size, subdivision, legal, TRA, last document, **owner + mailing** (populated), roll status, geometry | 509,492 features; `TAX_ROLL_STATUS=ACTIVE` 508,367 (`LAST_ROLL_YEAR=2026`), `CREATE_PENDING` 1,123, `OBSOLETE_PENDING` 2 (snapshot 2026-11-30T23:39Z) | anonymous ArcGIS REST, `maxRecordCount` 2000; needs a browser User-Agent (plain curl gets an HTML page) |
| Other layers in the same service | Multi-Level Parcels 5,119; Undivided Common Interest 866; Transitional 292; Obsolete 91,716; ALL 601,206 | | same |
| Assessor secured / unsecured roll (electronic) | Official roll file | ~504k secured (2025 Annual Report figure, see 5) | **free electronic copy by public-records request** (NextRequest portal, per https://assessor.saccounty.gov/content/assessor/us/en/maps-property-data-and-records/assessor-records.html) - a request to the county |
| Assessor property characteristics file | Building characteristics | n/a | **fee** per the Assessor fee schedule |
| Land-use code reference | https://assessor.saccounty.gov/content/dam/assessor/forms/LandUseCodeQuickReference.pdf | | public PDF |

Measured: one 2,000-feature page with geometry = 1.3 MB in 1.4-2.2 s; the ACTIVE layer is
~255 pages, ~6-10 minutes, ~330 MB. Not traversed (seed is blocked until readiness passes).

## 5. Parcel count (canonical denominator)

- Canonical: the Assessor-maintained ACTIVE layer, **508,367** parcels on the 2026 roll
  (`TAX_ROLL_STATUS='ACTIVE'`, `returnCountOnly`, 2026-11-30T23:39Z).
- By parcel type: LND 483,240; SUB 16,112; MH 7,213; R 1,352; COM 394; TSP 50; blank 6.
- By jurisdiction (all 509,492 features): Unincorporated 188,867; Sacramento 161,955;
  Elk Grove 60,899; Folsom 30,738; Rancho Cordova 29,340; Citrus Heights 27,028;
  Galt 10,125; Isleton 536; blank 4.
- Cross-checks (not re-verified at source): Assessor 2025 Annual Report - 504,305 secured
  assessments on the 2025-26 roll (0.8% below; one roll year earlier); BOE sampling report -
  512,731 assessments on the 2024-25 roll (secured + unsecured basis).
- GIS features (509,492) vs canonical (508,367): +0.22%; the difference is 1,123 parcels
  created but not yet on the roll plus 2 pending obsolete. Seed decision: ACTIVE rows only.
- The definitive roll count comes with the electronic secured roll (records request).

## 6. Usage-type vocabulary

6-character Assessor land-use code; first letter = class: A residential, B retail-commercial,
C office, D personal care/health, E church/welfare, F recreational, G industrial,
H agriculture, I vacant (2nd letter = intended use), M miscellaneous, W retired public/utility.
Third character on A1 codes: A subdivision, B non-subdivision, C/D/E rural homesite,
F condominium, G PUD, H row house, J half-plex; X/Y on commercial = condo/PUD. Mapping to
`property_usage_type` / `property_type` lives in `counties/sacramento/transform/handler.js`.
Active parcels: A 451,245 (of the first 2,000 code groups returned), B 4,757, C 3,044,
D 240, E 501, F 145, G 2,192, H 391.

Permit eligibility (`PROPERTY_FIRST_PERMIT_ELIGIBLE_USAGE_TYPES_SACRAMENTO`) is not set yet:
it is an operator choice made when permits start.

## 7. Additional sources

| Source | URL | Bulk | Notes |
|---|---|---|---|
| Recorder document index | https://recordersdocumentindex.saccounty.net/#!/disclaimer | not checked | deeds/mortgages; mortgage work routes to `mortgage-index-harvest` |
| Tax collector | https://eproptax.saccounty.gov/ | no | tax bill amounts not captured |
| Prop 8 value viewer | https://assessorprop8.saccounty.gov/ | no | decline-in-value history |
| City of Sacramento GIS | http://www.cityofsacramento.org/gis/ | - | |
| CA corporate registry | CA Secretary of State bizfileOnline | - | equivalent of Sunbiz; not probed yet |
| Contractor licensing | CSLB (Contractors State License Board) | - | equivalent of DBPR; see the permit catalog |

## 8. Source feasibility

**Appraisal API (per parcel, 3 requests)**

| Step | Result |
|---|---|
| 1 record | complete (readiness: APN echoed by Parcel and AssessedValues) |
| 20 records, 1 worker, back to back | 19/20 complete (the 20th is `CREATE_PENDING`: no roll value), 80 requests, 7.3 s, p50 83 ms, p95 104 ms |
| 20 records, 4 workers | **0/20**: every response became the F5 "Request Rejected" page (HTTP 200) - WAF block |
| block duration | began ~23:17Z, a single request succeeded again at 23:34Z (< 17 min) |
| 40 records, 1 worker, paced 400 ms/request (2.3 req/s) after the block cleared | **blocked after 18 parcels** (~56 requests, 23 s) |

Classification (`source-access.md` table): not a firewall refusal, not a Cloudflare
challenge, not a CAPTCHA - an **F5 BIG-IP ASM rate/volume policy** that returns HTTP 200
with a support-ID rejection page and blocks the egress IP for ~15 minutes. The limit is not
a simple per-second rate: a fresh 80-request burst passed; after the first block, 56 paced
requests tripped it again (budget per window and/or escalating IP reputation).

Full-run projection: 508,367 parcels x 3 requests = ~1.53M requests. Even at the burst rate
seen before the first block it is ~38 h of pure request time; with the observed block budget
it is many weeks. **Above 48 hours -> operator decision** (see the hand-back): official
electronic roll by records request, GIS bulk layer for the backbone + per-parcel API only
for values/characteristics, alternate egress / proxy rotation (needs approval), or runtime
retrieval.

**GIS layer**: 2 pages measured (above), no throttling seen.

## 9. Source comparison

| Source | Adds | Lacks |
|---|---|---|
| GIS layer 8 | full parcel list, geometry, land use, zoning, lot size, legal, last document, owner + mailing | assessed values, building characteristics |
| Assessor JSON API | assessed values (land/structure/PP/fixtures/exemptions), residential + commercial building characteristics, geometry | owner (null), zoning, bulk access (WAF) |
| Electronic secured roll (records request) | official roll of record incl. values (layout not yet seen) | geometry; characteristics need the separate fee file |

## 10. Risks

- **WAF on the Assessor API** (F5 ASM, HTTP 200 rejection page): capture plug-in serializes
  and paces requests, treats the page as a retryable refusal, never as data.
- **Non-US egress**: no geo-block seen on Assessor/GIS; re-check every source from a US
  egress before a full run.
- **Owner data**: the GIS layer exposes owner names and mailing addresses for every parcel,
  while the Assessor states owner information is not posted online for privacy. The
  transform emits **no owner/person/company/mailing records**; publishing owners is an
  operator decision.
- **Seed placeholder values**: `PCNCreatedDate 1850-09-09`, `PCNObsoleteDate 4000-01-01`
  are placeholders - never mapped.

## 11. Transform (County data group) - evidence

- Capture: `src/counties/sacramento/capture.mjs` (+ `assessor-api.mjs`, `capture-files.mjs`):
  serialized, paced (`SACRAMENTO_MIN_REQUEST_INTERVAL_MS`, default 400), readiness by echoed
  APN, dead reasons `not-on-assessor-api` / `not-on-current-roll` / `gone-at-source`;
  writes a Transform v2 input ZIP with byte-preserved bodies and per-capture sha256.
- Transform: `counties/sacramento/transform/handler.js` -> `counties/sacramento/transform-v2.zip`.
  Emits property, address, parcel, geometry (one per polygon ring), lot, tax_<rollyear>,
  sales_history_1 + deed_1 (deed-class last document only), structure, layouts (Building per
  home or commercial building, Bedroom / Full Bathroom / Half Bathroom rooms under it,
  Carport, Pool Area, Hot Tub / Spa Area). Every entity carries the request of the capture it
  came from (method + url only).
- Lexicon: the live class schemas set `additionalProperties: false` and have no
  `source_payload` property, so lexicon-gap values are **not** embedded in records; they stay
  in the immutable capture (`captures/*.json`, sha256 in `captures.json`). This differs from
  the skill text that says to keep gaps under `source_payload`.
- Samples: 20 parcels (SFR x5, condo x2, duplex, mobile home x2, office x3 incl. office
  condo, restaurant x2, vacant residential x2, misc "too small", create-pending).
- Lexicon pre-check (`tools/run-samples.mjs`, offline schema walk against manifest
  `https://lexicon.elephant.xyz/api/manifest` read 2026-11-30): **19/19 rolled samples pass**,
  1 recorded dead (`not-on-current-roll`).
- Coverage (`tools/coverage-diff.mjs`): **no class (a)/(b) gaps** - every valued raw field
  is extracted or a recorded lexicon gap/metadata.
- Unit tests: `npm run test:sacramento` - 9/9 pass (offline).
- **Not yet done**: `elephant-cli validate` / `hash` / `validate CAR` / `export-tables` on
  the samples (no Elephant CLI installed; install needs operator approval).
- **CLI / platform constraint (this Windows host)**: Elephant CLI 2 build `94db3af` (pinned
  by the Atlas `validate` workflow) ships macOS and Linux binaries only; Restate 1.7.9 ships
  no Windows server either. Elephant CLI 1.x (`main` @ `0876091`, packs data groups by
  default since #267) runs on Windows, but it rejects `--transform-zip` without
  `--transform-version 2`, and the runtime's `Parcel` transform step
  (`services/lib/parcel-steps.ts`) passes `--transform-zip` alone - i.e. the runtime expects
  CLI 2 for handler packages. Consistent setup: run the stack inside Linux (WSL2 or a Linux
  host) with the native Restate server, Node 22.18+ and Elephant CLI 2.

Lexicon gaps (class c): APN10 alias; subdivision code; tax rate area; neighborhood code;
legacy page; personal property and fixtures values; roll status; garage area (lexicon garage
types need attached/detached); parking spaces; Assessor modelling area; home type flag/label;
floor level (ambiguous); commercial quality class; net rentable area; owner/mailing (withheld).

Unmapped codes seen: land use `MSMALA` (too small/odd-shaped; usage left null by design);
document types `DETH`, `MHOM` (not deeds: no sales history written). Deed codes with no
lexicon `deed_type` value (`DE` generic deed, `CONS` conservator's deed) still produce a deed
record without `deed_type`.

## 12. Sources

- NETR directory: https://publicrecords.netronline.com/state/CA/county/sacramento
- Assessor records / public information: https://assessor.saccounty.gov/content/assessor/us/en/maps-property-data-and-records/assessor-records.html
- 2026-27 roll release (July 8, 2026): https://assessor.saccounty.gov/content/assessor/us/en/media-releases/2026-2027-property-assessment-roll.html
- Land-use code quick reference: https://assessor.saccounty.gov/content/dam/assessor/forms/LandUseCodeQuickReference.pdf
- County GIS REST: https://mapservices.gis.saccounty.gov/arcgis/rest/services/PARCELS/MapServer/8
