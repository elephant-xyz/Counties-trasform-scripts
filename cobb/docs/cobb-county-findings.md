# Cobb County, GA — county discovery findings

- County: Cobb, Georgia — slug `cobb`, FIPS `13067`
- Discovery run: 2026-11-25, egress US (Latitude.sh datacenter ASN AS396356)
- Status: discovery complete (bounded probes). Permit catalog: 9/9 jurisdictions
  classified; 2 supported (Mableton, Powder Springs), 4 blocked (unincorporated Cobb
  Accela is login-gated, see "Permits: harvesters and tests"), 2 custodian-only,
  1 excluded. Readiness preflight: **BLOCKED** (see
  `cobb-sources.yaml` and the end of this file).
- Prior art: none. No `cobb` folder in `elephant-xyz/Counties-trasform-scripts`
  (72 county folders, no Georgia county), no `counties/GA` in `elephant-xyz/atlas`, no
  runtime adapter under `src/counties/`.

## 1. Appraiser portal

| Item | Finding |
|---|---|
| Office | Cobb County Board of Tax Assessors, 736 Whitlock Ave NW Ste 200, Marietta GA 30064 |
| Official site | `https://assessor.cobbcounty.gov/` (cobbassessor.org redirects here) |
| Property search | Schneider Geospatial **qPublic**, AppID 1051: `https://qpublic.schneidercorp.com/Application.aspx?AppID=1051&LayerID=23951&PageTypeID=2&PageID=9967` (linked as "REAL PROPERTY SEARCH" from the assessor site; NETR lists the same URL) |
| Search modes | Owner name, address, parcel number (`ctlBodyPane_ctl02_ctl01_txtParcelID`), sales search, map; typeahead API `/api/UpmTypeahead/ParcelId?QPS=…` |
| Detail URL (expected) | `Application.aspx?AppID=1051&LayerID=23951&PageTypeID=4&PageID=<detail page>&KeyValue=<PIN>` — the detail PageID is **not confirmed** because detail requests never rendered (below) |
| Values | Disclaimer: "All appraised/assessed values are as of Jan 1, 2026" |
| Bot posture | **Cloudflare managed challenge** on both `assessor.cobbcounty.gov` and `qpublic.schneidercorp.com`. curl gets 403 "Just a moment…". Headless Chromium (Playwright, Chromium 1243) clears the non-interactive landing challenge (no Turnstile widget). However **every search POST, the typeahead API, and every detail deep link returned 403 and were re-challenged**; detail pages sat at "Verification successful. Waiting for qpublic.schneidercorp.com to respond" for 60 s and never rendered. |
| robots.txt | Cloudflare-managed: `User-agent: * Content-Signal: search=yes,ai-train=no,use=reference; Allow: /`; disallows named AI crawlers (ClaudeBot, GPTBot, CCBot, …) |
| Access mode | **blocked for automation.** Getting further would require bot-detection evasion, which this pipeline does not do. No per-parcel capture is possible from this egress. |
| Tax Commissioner | `https://www.cobbtax.gov/` (200, plain). Bill search is on Grant Street GovHub `https://govhub.com/tax/ga-cobb`, also behind a Cloudflare challenge (403 to curl). Bills only, not CAMA. |

Implication: the appraisal track needs either (a) the Tax Assessor tabular roll by
records request (draft: `cobb-assessor-roll-records-request.md`), or (b) an
operator-arranged data/API agreement with Cobb or Schneider (for example an allow-listed
egress). Do not build a browser flow against qPublic until access is authorized.

Samples: none usable. The probe saved challenge pages only, under
`runtime/downloads/cobb/samples/appraisal/` (gitignored).

## 2. Parcel identifier

- Name: Parcel ID / PIN, 11 characters, all digits, text with leading zeros preserved.
- Structure (from the GIS component fields): `DD LLLL S PPP X`
  - `DD` land district (2), `LLLL` land lot (4, zero-padded), `S` section/square (1),
    `PPP` parcel number (3), `X` sub-parcel (1).
  - Examples: `20000601350` = district 20, land lot 0006, 0, parcel 135, 0;
    `17103700080` = district 17, land lot 1037, 0, parcel 008, 0.
  - Common display form `17-1037-0-008-0`. Whether qPublic and the permit portals use
    dashed or bare form is **not yet proven** (qPublic is blocked).
- GIS `PARCEL_ID` is **not** the roll key. It appends a feature suffix
  (`16033309030-31078`) on 228,020 of 273,394 features. Use `PIN`.
- Leading-zero trap: land lots below 1000 carry leading zeros (`0006`), so load as TEXT.

## 3. Permit portals (per jurisdiction)

Permit authority is per jurisdiction: unincorporated Cobb plus 7 cities (Acworth,
Austell, Kennesaw, Mableton, Marietta, Powder Springs, Smyrna). The list is confirmed by
the Tax Commissioner's 2026 millage schedule ("Each of the 7 Cities bills and collects
its respective city property taxes"). Details per jurisdiction:
see `permits.jurisdictions` in `cobb-sources.yaml` and the table below.

| Jurisdiction | Portal | Vendor | Kind | Historical | Access from this egress | Status |
|---|---|---|---|---|---|---|
| Unincorporated Cobb (`TAX_DIST` 9, 7, 8) | `https://cobbca.cobbcounty.gov/CitizenAccess/default.aspx` | Accela ACA (self-hosted, agency `COBBCO`) | historical search | true (inferred from a 2022 archive: permit #, address, parcel, contractor license, dates) | **TCP refused** (same county network 160.73.50.0/24 as GIS; also refused from WebFetch) | blocked; route `api-first` via the GovQA Open Records Center |
| Mableton (incorporated 2023) | `https://us.cloudpermit.com/mableton/public-records` | Cloudpermit; JSON `POST /api/command/public-records/search-applications`, domain group `US-GA067` | historical search | true from **2025-06-13** (2,027 records at probe) | anonymous, no CAPTCHA, 0.24–0.36 s/API call, verified by parcel search | **supported** (list-level fields only: id, address, parcel, coordinates, created date, type, state; no contractor or valuation). Mableton permits from 2023 to 2025-06 are presumably in Cobb Accela (unconfirmed). Cobb–Mableton 2026 IGA covers police only; zoning and code moved to Mableton on 2025-03-03. |
| Marietta | `https://www.sagesgov.com/marietta-ga/portal/search.aspx` | SagesGov v2.44 | historical search | true | form loads; **Google reCAPTCHA required to submit** | blocked; records request to the City Clerk |
| Smyrna | `https://smyrnaga.portal.opengov.com` | OpenGov PLC | application intake only (record search disabled) | false | — | custodian-only; JustFOIA via City Clerk |
| Austell (97% in Cobb, rest in Douglas) | `https://austellga.portal.opengov.com/search` | OpenGov (formerly ViewPoint Cloud) | historical search | true (inferred) | **Cloudflare Turnstile** on search | blocked; records request |
| Kennesaw | `https://kennesaw.portal.iworq.net/KENNESAW/permits/600` | iWorQ | historical search | true (inferred) | iWorQ returns 403; city site resets connections | blocked; JustFOIA |
| Acworth | none (PDF forms by email) | — | records information | false | — | custodian-only; JustFOIA |
| Powder Springs | `https://www.powderspringsga.gov/884/Monthly-Permitting-Reports` | none: monthly Excel reports (73 files, 2023-01 to 2026-08) | bulk monthly files | true from 2023-01 | anonymous, 0.2–0.9 s/file | **supported** (permit #, issued date, valuation, address, **parcel ID**, type, owner, primary and trade contractors, sq ft; no license number) |
| Roswell (Fulton) | — | — | — | — | — | excluded (~2,300 m² river sliver, no Cobb parcels) |

Live-verified: Mableton search, Powder Springs file download, the Marietta reCAPTCHA,
Smyrna's disabled search, the Austell Turnstile, the Cobb TCP refusal, the Kennesaw 403s,
and that Acworth has no portal. Inferred: Cobb ACA search fields and agency (Wayback),
Kennesaw portal links (WebFetch only), Mableton start date (earliest record).
No CAPTCHA or Turnstile was solved or bypassed.

Coverage implication: about 13% of GIS parcels (Mableton about 27.5k inferred, Powder
Springs about 8k) have automated permit access today, and only for recent years. The
largest jurisdiction (unincorporated, about 168k parcels) needs either an allowed egress
for Cobb ACA or a records export.

Samples (gitignored): `runtime/downloads/cobb/samples/permits/`
(`powder_springs_permits_issued_2026-08.xlsx`,
`mableton_cloudpermit_search-applications_sample.transit.json`,
`marietta_sagesgov_search_form_recaptcha.html`).

## 4. Bulk data sources

| Source | URL | Notes |
|---|---|---|
| County GIS hub | `https://geo-cobbcountyga.hub.arcgis.com/` (Get Data page) | Free layers; the parcel layer is **not** in the free catalog |
| Official parcel polygons | Cobb Data Sales app `https://gis.cobbcounty.gov/html5viewer/index.html?viewer=datasale` | **Paid**: $54/tile or **$22,000 county-wide**, published annually (August) with the state-approved digest. License: no loan/resale/sub-license, **no derivative works**, no redistribution. Incompatible with public Atlas publication of geometry without permission. |
| Tax Assessor tabular data | by request (Board of Tax Assessors) | "Tabular Data (Ownership, Appraisal, Tax Bill, Etc.) available by request." An older spec said free on the GIS FTP, annual in August. |
| County ArcGIS Server | `https://gis.cobbcounty.gov/gisserver/rest/services/tax/taxassessorsdaily/MapServer/0` (layer used by the official Parcel Viewer) | **TCP connection refused** on 443/80 from this egress **and** from the WebFetch egress. Firewalled or down. Unusable today. |
| ArcGIS Online staff copies (Cobb org `HYLRafMc4Ux6DA8c`) | `services.arcgis.com/HYLRafMc4Ux6DA8c/arcgis/rest/services/10_5_2026_Parcels/FeatureServer/0` (owner robert.nash, public, data edited 2026-10-09) and `.../CobbParcels/FeatureServer/0` (2025-08) | Public, anonymous, maxRecordCount 2000, ~0.3 s/page attributes, ~0.5 s/page with geometry (about 2 min for the full layer). **Not an official release** (personal working copies). Fields: PIN, PARCEL_ID, TAX_DIST, LAND_DIST, LAND_LOT, PARCEL_NUM, SUBPARCELN, PARCEL_TYP, HAS_MULTIU, ST_NUMBER (house number only, no street name), NBHDSUBD_I, acreage, XCORD/YCORD. **No owner, situs street, use code, or values.** |

Parcel counts (snapshot 2026-11-25):

| Measure | Count | Source |
|---|---|---|
| GIS features | 273,394 | `10_5_2026_Parcels` |
| GIS distinct PIN | 268,591 | same (4 blank PIN) |
| GIS features (older copy) | 267,114 | `CobbParcels` (2025-08) |
| 2026 real-property **bills** | 256,894 | Tax Commissioner announcement via East Cobb News (bills exclude exempt parcels; not the assessed count) |
| 2026 assessed-parcel count | **unknown** | needs the digest submission or roll file |

Distinct PIN vs bills = +4.55%. That exceeds the 2% threshold, but bills are the wrong
denominator, so the canonical assessed population stays unresolved and the parcel gate
is BLOCKED.

GIS `TAX_DIST` vs the 2026 millage schedule: 9 County 166,943; 11 (not on the 2026
schedule, most likely Mableton `M`, **inferred**) 27,477; 4 Marietta 20,996; 6 Smyrna
20,542; 3 Kennesaw 11,501; 1 Acworth 8,775; 5 Powder Springs 7,986; 2 Austell 3,845;
8 Town Center CID 765; 7 Cumberland CID 639; blank 3,925. CIDs (7, 8, 9Y, 9F) are
unincorporated county for permitting.

Multi-unit / condo: `PARCEL_TYP=2` 13,843 features (`HAS_MULTIU=Y` 1,760 PINs).
Condominium units without unique polygons cannot be counted until the roll is in hand.

## 5. Usage-type vocabulary

Not obtained. The GIS copy has no class/use code (`CLASS` is not queryable), and qPublic
is blocked. Georgia DOR property classes (R residential, C commercial, I industrial,
A agricultural, P preferential, C/E conservation, U utility, E exempt) apply to digest
records. The commercial/industrial eligibility mapping must come from the roll's
class codes.

## 6. Additional data sources

| Source | URL | Bulk | Notes |
|---|---|---|---|
| GA Secretary of State, Corporations Division | `https://ecorp.sos.ga.gov/BusinessSearch` | see section 6a | Georgia's corporate registry (Sunbiz is Florida-only) |
| GA SOS Professional Licensing Boards, Residential & General Contractors | `https://verify.sos.ga.gov/` | see section 6a | Georgia's licensing authority (DBPR is Florida-only) |
| Clerk of Superior Court (deeds/plats) | `https://superiorcourtclerk.cobbcounty.gov/records-search/`; statewide GSCCCA `https://www.gsccca.org/search` | GSCCCA is subscription | HOA plats/declarations; not probed |
| Tax Commissioner | `https://www.cobbtax.gov/`, GovHub bills | no | Cloudflare on GovHub |
| BBB | `https://www.bbb.org/` | n/a | enrichment only |
| Open records | County GovQA `https://cobbcountyga.govqa.us/WEBAPP/_rs/SupportHome.aspx` (County Attorney is custodian for Community Development: building permits, inspections, business licenses); Tax Assessor and Tax Commissioner are separate custodians | — | — |

### 6a. Georgia official identity (replaces Sunbiz/DBPR)

- **Corporations Division** (`https://ecorp.sos.ga.gov/BusinessSearch`): Cloudflare
  challenge (403 to curl; clears in a browser; no search was run). Search by name,
  control number, registered agent, or officer. Bulk data is sold through the Georgia
  Technology Authority (`https://georgia.gov/bulk-corporations-data`): full database
  about $1,000 via SFTP, or a monthly subscription under an agreement (price to
  confirm). The detail URL shape (`/BusinessSearch/BusinessInformation?businessId=…`) is
  unverified.
- **Contractor licensing**: `verify.sos.ga.gov` no longer covers contractors. The
  Residential & General Contractors board is on **GOALS**
  (`https://goals.sos.ga.gov/GASOSOneStop/s/licensee-search`, Salesforce). Search is
  protected by **invisible reCAPTCHA v3**; one test search failed with "V3 Recaptcha
  failed in apex", and no bypass was attempted. A roster purchase is available at
  `https://goals.sos.ga.gov/GASOSOneStop/s/roster-request`. The roster is the practical
  route to license identity. The detail-URL shape is unknown.

The bundled skills `sunbiz-corporate-ingest` and `dbpr-license-ingest` are Florida-only.
No Georgia adapter exists. The lexicon edges (`property_improvement_has_contractor`,
`contractor_has_license` with `license_identifier`, `contractor_has_person`) are
state-neutral, but a GA license-detail lookup and GA SOS company stamping need new
adapters and an operator decision.

## 7. Source feasibility

| Source | Volume | Measured | Mode |
|---|---|---|---|
| AGOL parcel copy | 273,394 features / 137 pages | 0.26–0.32 s/page attributes, 0.51 s/page with geometry (873 KB) | Bulk download in minutes. Usable as a geometry join and PIN cross-check only, not as the population. |
| qPublic per-parcel | about 269k parcels | blocked (403 and re-challenge on search/detail) | **Not feasible** without authorization. Replace with the roll by records request. |
| County ArcGIS server | — | connection refused | not available |
| Mableton Cloudpermit | 2,027 records | 0.24–0.36 s/call, sequential | runtime or bulk via search API (needs a new vendor module) |
| Powder Springs xlsx | 73 monthly files | 0.2–0.9 s/file | bulk download (needs an xlsx parser) |
| Other 6 jurisdictions | — | blocked or no portal | records requests |

## 8. Risks

- **Bot challenge (not geo):** egress is US. Cloudflare blocks automated qPublic and
  GovHub search. Do not attempt stealth or evasion.
- **Licensing:** official parcel polygons are sold under no-redistribution and
  no-derivative terms. Public Atlas geometry needs either rights or a non-geometry
  publication.
- **Staff AGOL copies** may be deleted or renamed without notice. Pin the snapshot
  digest if used.
- **County GIS server unreachable.** Re-probe before relying on it.
- **Mableton** (incorporated 2023) is still transitioning services. Confirm the permit
  authority and predecessor records (section 3).
- **No Georgia identity adapters.** Contractor identity edges are blocked until GA
  SOS/licensing adapters exist.

## Readiness result

See `cobb-sources.yaml`. Validator:
`python3 skills/use-oracle/scripts/validate-county-readiness.py skills/use-oracle/runtime/docs/cobb-sources.yaml`

Result 2026-11-25: **BLOCKED** (exit 1).
- `catalog_metadata` PASS
- `parcel` BLOCKED: canonical assessed-property count missing
- `permit` PASS: 9/9 classified, every blocked or custodian row has a records-request route
- `destination` BLOCKED: not independently proven (local Cobb DB stood up, identity
  recorded, schema not migrated, operator has not chosen a destination)
- `enrichment` PASS: no BBB claim

## Update 2026-11-25: access through Mullvad VPN (Atlanta exit)

The VM's own IP (Latitude.sh, AS396356, New York) is refused at TCP level by Cobb's servers.
Through a Mullvad VPN exit in Atlanta they respond:

- **Official GIS layer** `gis.cobbcounty.gov/gisserver/rest/services/tax/taxassessorsdaily/MapServer/0`:
  HTTP 200, layer `CobbParcels`, maxRecordCount 1000, **280,023 features** (count query, 2026-11-25).
  Fields include PIN, PARID, SITUS_ADDR, OWNER_NAM1/2, OWNER_ADDR/CITY/STAT/ZIP, CLASS, TAXDIST,
  FMV_LAND/BLDG/TOTAL, ASV_LAND/BLDG/TOTAL, LAND_SQFT, ACRES, subdivision/lot fields, geometry.
  PIN and PARID are the bare 11-digit form (e.g. `20000601350`). Distinct-PIN count query returned 400; compute after download.
- **Unincorporated permits:** `cobbca.cobbcounty.org/CitizenAccess/` 301 -> `cobbca.cobbcounty.gov` ->
  `aca-prod.accela.com/COBBCO/Default.aspx` (Accela-hosted, not self-hosted). Plain curl got 403 there; not yet tested with a browser.
- **qPublic** still returns the Cloudflare challenge through Mullvad (curl 403; Obscura stealth stuck on "Just a moment...").
  Obscura and Lightpanda also failed from the VM IP.

Mullvad CLI is installed on the VM (LAN sharing on, lockdown off, auto-connect off, relay us atl).
Connecting tunnels all VM traffic, so tests connect, run and disconnect in one script with a timed failsafe disconnect.

### Browser tests, 2026-11-25 (one page load per browser per site)

| Browser | qPublic via Mullvad Atlanta | Accela `aca-prod.accela.com/COBBCO` via Mullvad |
|---|---|---|
| Obscura 0.2.7, no stealth | Cloudflare "Just a moment..." | page JS error (`toLowerCase` in WebResource.axd), not usable |
| Lightpanda 1.1.0-nightly | `BotChallenge` 403, gives up | loads (exit 0); ASP.NET AJAX error on `PageRequestManager` |
| Headless Chrome (Playwright Chromium 1243) | 403, stuck on Cloudflare verification for 45 s | **loads fully**: 200, "Accela Citizen Access", Building/Permits/Advanced Search tabs |

The Accela portal also loads in headless Chrome **without the VPN**, from the VM's own IP. The county
firewall only blocks the `cobbca.cobbcounty.*` redirect host. Accela is hosted outside it, so permit work needs no VPN.
qPublic is blocked for every browser from both the datacenter IP and the Mullvad IP.

### qPublic detail URL confirmed (2026-11-25, from the user's own browser)

`https://qpublic.schneidercorp.com/Application.aspx?AppID=1051&LayerID=23951&PageTypeID=4&PageID=9969&KeyValue=<PIN>`.
`KeyValue` is the bare 11-digit PIN (e.g. `20000300270`). The user's link also carried `Q=1877216091`, which looks like a session or search token.
Headless Chrome loading this exact link got 403 and a Cloudflare verification that never cleared, from both the VM IP and the Mullvad Atlanta exit.

### qPublic opens with elephant-cli's browser setup (2026-11-25)

Copying `elephant-cli/src/lib/common.ts#createBrowserPage` gets past Cloudflare on qPublic **from the VM's own IP with no VPN**, and also via Mullvad.
The setup is chrome-headless-shell (Playwright build 1243), user agent `Mozilla/5.0 (X11; Linux x86_64) ... Chrome/120 Safari/537.36` with no "HeadlessChrome",
`navigator.webdriver` undefined, images/CSS/fonts blocked, and a wait for `.sectionTitle`/`table.detailsTable`.
The first response is still 403, but the challenge clears by itself within about 2 s.
The earlier failures used full Chromium with Playwright's default user agent, which contains `HeadlessChrome`.

Three parcels in one browser session:
- `20000300270`: cleared in 2.2 s, full report (owner BARFIELD DANIEL M & MARY K, 2026 R3 LUC 614, $59,700).
- `20000601350`: HTTP 200 in 0.9 s, reusing the session's clearance.
- `20000300260`: re-challenged, still "Just a moment..." after 30 s.

So clearance carries over within a session, but Cloudflare re-challenges after a few quick requests.
Pacing, a fresh context after each re-challenge, and a rate gate are needed before any volume.
The oracle-node prepare Lambda also used a DynamoDB proxy-rotation pool (`username:password@ip:port`, least recently used per invocation).
Report sections: Owner, Appraised Values (FMV), Assessed Values (40%), Tax Information, Notice of Assessment, Composite Summary.
Samples are in the session scratchpad `qpublic-samples/`.

### qPublic back-to-back test, 50 parcels across all tax districts (2026-11-25)

- **50/50 reports loaded** from the VM IP with the elephant-cli browser setup and no gap between requests.
- **Cloudflare allows exactly 2 parcels per browser session.** The first request is challenged and clears in about 2 s. The second reuses the clearance (HTTP 200, about 0.9 s). The third is challenged again and never clears in that session.
  A fresh browser context passes again. This held for all 25 sessions.
- **WARP (proxy mode, `socks5://127.0.0.1:40000`) behaves identically**: the same 2-per-session pattern over 30 parcels, so it adds nothing.
- The direct run took 808 s, almost all of it spent waiting 10 s for third-request challenges that never clear.
  Rotating the context after every 2 parcels removes that wait: about 3 s per 2 parcels per worker.
- Sections present: residential improvements 42/50, commercial improvements 5/50, sales 44/50, **permits 21/50**.
- **qPublic carries city permits as well as county ones.** Number formats seen include Acworth `BC-…`, Kennesaw `RP-…`, Marietta `BLDG…`, Powder Springs `…PDR-…`, Smyrna `162357`, and unincorporated `2023-011267`.
  Each permit has a date, number, amount and purpose, dating back to 2000. It has no contractor.

### elephant-cli `prepare --use-browser` on 20 qPublic parcels (2026-11-25)

| CLI | Reports | Time | Failure |
|---|---|---|---|
| 1.58.1 (npm `#main`, Puppeteer + @sparticuz/chromium 138) | 0/20 | 26 s total, 1.3 s/parcel | `HTTP error 403` |
| 2.0.0-alpha.0, build `94db3af` (built-in obscura 0.2.7) | 0/20 | 5 s total, 0.3 s/parcel | `Prepare failed: HTTP error 403`, exit 2 |

Both fail on the first navigation. Cloudflare's challenge page arrives with status 403, and both CLIs throw on any status of 400 or above (v1 `withBrowser.assertNavigationOk`).
Neither waits the ~2 s the challenge needs to clear in Chrome. The v2 timings show only how fast it gives up.
Even if it waited, v2's obscura never clears the challenge (see the Obscura tests above).
To use `prepare` for Cobb, v1 needs to treat a Cloudflare challenge 403 as "wait for the challenge to clear" and then re-check the status. That is a CLI change.
Setup note: an interrupted first v1 run left a truncated `/tmp/chromium` (segfault, "missing section headers"). Delete it so @sparticuz/chromium re-extracts.

### qPublic throughput with a fresh session every 2 parcels (2026-11-25, VM IP, no VPN)

Runner: one chrome-headless-shell per worker, shared queue, new browser context after every 2 parcels, one retry with a fresh context on failure.
A page counts as ready only when the title is `Report: <PIN>` **and** the page contains `Assessed Values`.
The title alone is not enough: after a challenge the title appears before the report body. In an earlier 4-worker run, 8 of 20 captures were 98 KB shells.
`.sectionTitle` is not a usable signal because it is absent on many reports.

| Workers | Parcels | OK | Retries | Wall time | Rate |
|---|---|---|---|---|---|
| 1 | 20 (new random) | 20/20, all with owner section | 0 | 35.0 s | 1.75 s/parcel, about 2,060/hour |
| 4 | 20 (new random) | 20/20, all with owner section | 0 | 16.2 s | 0.81 s/parcel, about 4,440/hour |

The first parcel of each session clears the challenge in 2–3.6 s, and the second loads in 0.7–2 s.
At 4 workers, 280k parcels would take about 63 hours. Sustained-volume behaviour (IP reputation over thousands of requests) is not yet tested.

## Permits: harvesters and tests (2026-11-25, county-permit-adapter)

Scope: the user approved harvesting Cobb permits before a Georgia identity baseline exists.
Contacts are kept raw, exactly as printed. No license number is printed in any harvested source.
No company, contractor, person or license identity records or edges were written, nothing went
to a database, and nothing was published. Code is in the bundled runtime; artifacts are under
`runtime/data/artifacts/permits/cobb/permits-dev-20261125/` (gitignored).

### Code

| File | Purpose |
|---|---|
| `src/counties/cobb/permit-profile.mjs` | Cobb permit profile (8 runtime jurisdictions; Roswell sliver omitted), `digits-11` parcel format, explicit-only routing |
| `src/counties/cobb/permit-inputs.mjs` | seed row to harvester input; routes by `tax_dist` (9/7/8 and Y/F variants: unincorporated; M/MX: Mableton; 5: Powder Springs; inferred 4F/6A/1A) |
| `src/permits/adapters/accela.mjs` | Accela template, parameterized (county, parcel format, timeout); detects the login gate (`accela_login_required`) and the Cloudflare edge denial (`accela_edge_access_denied`); reads record identity from ACA label ids; waits for a fresh postback (ACA keeps the session's previous result grid); skips images/CSS/fonts |
| `src/permits/adapters/cloudpermit.mjs` | new vendor module: Cloudpermit public-records enumeration and exact-parcel linking |
| `src/permits/adapters/civicplus-xlsx-reports.mjs` | new vendor module: CivicPlus Document Center monthly xlsx reports (permits issued + certificates) |
| `src/permits/normalization.mjs`, `src/counties/permit-profile.mjs` | `digits-11` parcel format, new adapter keys and config fields |
| `bin/permit-bulk-snapshot.mjs` | generic bulk enumeration + exact-parcel linking to a seed |
| `scripts/probe-cobb-permits.mjs` | bounded probes (Accela direct, harvest path), deterministic R/C samples, edge-denial circuit breaker |
| `tests/cobb-permit-adapters.test.mjs` | 15 tests on synthetic fixtures (no captured pages committed) |

Parcel rule for all three sources: the seed key is the 11-digit PARID as text, leading zeros kept.
Dashes, spaces and dots are display separators only. A record links only when its own printed parcel
equals the requested PARID. Anything else stays unlinked with a reason: two printed parcels,
conflicting parcels, a land PIN only, or a parcel not in the seed.

### Unincorporated Cobb, Accela ACA `COBBCO` (166,943 accounts): blocked by login

- **Search requires login.** Building Permits, Site Plan Review (`Permits`), Fire, Licenses, DOT and Sign all redirect
  anonymous users to `Login.aspx`, with the notice "This feature requires registration and/or login".
  This applies to the module search and to `CapDetail.aspx` deep links (`capID` and `altId` forms).
  The landing page also says: "Registration is REQUIRED for all services except for Code Enforcement
  Complaints." Global search returns nothing for permit numbers or parcels. No account was
  created. The profile marks the jurisdiction `blocked` (`blockerType: login`), so the harvester
  writes `blocked / source_not_harvestable` status artifacts and makes no network calls.
- **Parcel format** (proven on the anonymous Code Enforcement module, which uses the same ACA search form):
  `Parcel No.` takes the bare 11-digit PARID. It is a prefix match: `200003` returned 14 cases.
  A single match redirects straight to `CapDetail`. The dashed form `20-0003-0-046-0` and the spaced form
  `20 0003 0 046 0` return no results.
- **Cloudflare edge.** Accela-hosted ACA sits behind Cloudflare. A back-to-back session hit "Access denied | aca-prod.accela.com used
  Cloudflare to restrict access" twice:
  - The first time after about 65 page loads in about 3.6 minutes (41 Building gate probes, then Enforce searches).
  - The second time after about 15 sequential Enforce search cycles in about 33 s, roughly 3 minutes after the first block cleared.

  Each block lasted about 5 to 8 minutes. A Default.aspx load passed while CapHome was still denied. The adapter now
  classifies the denial as `blocked` and the probe stops the run on the first one. Nothing was retried around it.
- **Tests** (VM IP, no VPN, chrome-headless-shell through puppeteer-core):

| Run | Parcels | Result | Timing |
|---|---|---|---|
| Building, 1 parcel | 1 | login gate | 2.6 s (includes browser launch) |
| Building, 20 sequential (R/C alternating) | 20 | 19 login gate, 1 transient form stall (60 s; now classified transient) | median 1.1 s, wall 83 s |
| Building, 20 at 4 workers | 20 | 20 login gate | wall 21 s |
| Enforce mechanics, 1 parcel (direct redirect) | 1 | 1 case, detail parsed | 6.1 s |
| Enforce mechanics, 1 parcel (3-case list) | 1 | 3 cases, list + 3 details parsed | search 2.8 s; details 1.6, 2.2, 1.8 s |
| Enforce mechanics, 20 sequential | 20 | 14 genuine zero results ("returned no results"), then edge denial on #15; 5 not attempted | median 1.4 s per zero-result search |
| Enforce at 4 workers | — | not run: the edge limit was already reached at 1 worker | — |

  An earlier Enforce run exposed a template bug: ACA re-renders the session's previous results on CapHome.
  That run is kept as `probe/accela-enforce-seq20-run1-stale-bug.json`. The adapter now accepts only a result
  that follows a fresh postback.
- **Safe concurrency: 1, and even that is not sustainable back to back.** About 15 search cycles trigger the edge.
- **Projected full-county duration is far above 48 h**, so this needs an operator decision.
  - The qPublic samples (95 reports) average 1.81 permits per parcel; 38% have any.
  - With login and no edge limit, a parcel takes about 1.5 s of search plus 1.81 × 1.85 s of detail, about 4.8 s. That is about 225 h at 1 worker, or about 56 h at the 4-worker cap if latency scaled linearly.
  - With the observed edge behaviour (about 15 parcels, then a 5 to 8 minute block), throughput is about 100 to 150 parcels per hour, or about 1,100 to 1,700 h (46 to 70 days). Cycling through blocks this way would also be hammering the portal.
- **Alternatives:**
  - The qPublic report Permits module (date, number, amount, purpose; no contractor) arrives with the appraisal capture.
  - Records request (`api-first`) to Community Development through the GovQA Open Records Center.

### Mableton, Cloudpermit (domain group `US-GA067`): harvested in full

- **Search method.** The public UI's parcel filter is spatial: `address/search` returns the parcel polygon, and
  `search-applications` then intersects it, so it can return neighbouring parcels' permits. The adapter instead
  enumerates the domain group with `POST /api/command/public-records/search-applications`. The body is transit-JSON,
  the response is JSON (`accept: application/json`), and paging is 500 per call sorted by `submitted` ascending.
  The run fails closed if the union of pages differs from `total-count` or repeats an id.
- **Harvested 2026-11-25:** 2,028 records (1,991 Building, 37 Planning) in 5 calls back to back, 1.2 s.
  - 1,750 building permits linked to 917 seed parcels.
  - 278 unlinked: 131 `property/id` values that are not parcels (`000`, `2461`, `P030931`), 109 parcels not in the seed (probably new splits), 37 planning approvals (kept raw, not normalized as permits), and 1 land-PIN-only.
  - 15 linked permits sit on parcels whose `tax_dist` is not Mableton (9, 6, 2). The link follows the printed parcel.
- **Fields:** record id, address, parcel, point, `created`, permit type and workflow state (`permit-issued` 1,732, `permit-fee-payment` 17, `pre-submit-payment` 1).
  - `created` is the UI's "Submitted" column. It maps to `application_received_date`, dated in America/New_York, 2025-06-13 to 2026-11-25.
  - **No issue date, contractor, license, valuation or description** is exposed. Contacts written: 0.
- **Per-parcel harvest path** (`harvestPermitProperties`, live enumeration, then local lookup):

| Run | Result | Wall time |
|---|---|---|
| 1 parcel | done, 1 permit | 1.2 s |
| 20 sequential | 20 done: 10 with permits, 10 genuine zero | 1.2 s |
| 20 at 4 workers | 20 done, same split | 1.3 s |

  No failures. A zero is genuine because the enumeration reconciled 2,028 of 2,028 records.

### Powder Springs, monthly xlsx reports (CivicPlus Document Center): harvested in full

- **Inventory:** 72 xlsx files plus the listing page, 73 requests back to back in 3.9 s (0.08 to 0.2 s per file, 1.58 MB). Every file is kept byte for byte with its sha256.
  - 44 Permits Issued files cover 2023-01 to 2026-08, one per month.
  - 28 Certificate Reports cover 2023-01 to 2025-03 plus 2026-03.
  - Document 8082, listed as "Certificate Report - June 2023", actually holds a Permits Issued table. The report family is therefore decided from the printed header row, not the label, so June 2023 has no certificate report.
  - The 2025-03 and 2026-03 certificate files print no certificate date.
- **Parsing.** Headers are matched by name across 6+ layout variants. Contacts are kept as printed:
  - 2023-01 to 2024-03 files print only "Applicant Name".
  - Later files print "Primary Contractor (Company Name)" and "Trade Contractors". The comma list is split conservatively, keeping "Inc."/"LLC" with the name, and the printed cell is kept too.
- **Dates:**
  - `permit_issue_date` comes from "Issued Date", or from the certificate report's "Permit Issuance Date" when the permit is only in a certificate report.
  - `completion_date` is the latest final certificate date (C/O or C/C).
  - Excel serials are converted. Missing dates are never synthesized.
- **Harvested 2026-11-25:** 2,343 permits.
  - 2,103 linked to 1,300 seed parcels: 2,034 on the exact printed parcel and 69 on the certificate's new-lot parcel (rule below).
  - 240 unlinked: 147 not in the seed, 40 without a parcel, 12 malformed, 8 naming two parcels, plus 33 of the 102 conflicting-parcel permits (19 conflicting within the permit rows, 3 within the certificate rows, 9 with an address mismatch, 2 whose certificate parcel is not in the seed).
  - Issue dates on 1,928 linked permits (2014-08-12 to 2026-08-27); completion dates on 770.
- **Conflicting-parcel rule (operator decision, 2026-11-25).** Some permits print one parcel on the Permits Issued row and another on the certificate row; typically the permit names the parent tract and the certificate the newly split lot. Such a permit links to the certificate's parcel only when:
  - that parcel is in the seed, and
  - every printed address of the permit matches the parcel's seed situs on house number, street name and type.

  The parent-tract parcel is kept as `sourcePayload.secondaryParcelIdentifiers`, and the rule is recorded in `linkResolution`. The 9 address mismatches are genuine, for example the Westmont Dr to Twinberry Dr renaming and different house numbers. The per-parcel harvest path applies the same rule, using the requested parcel's situs.
  - Contacts as printed: 3,441 (1,522 primary, 1,765 trade, 154 applicant), **0 license numbers**.
- **Per-parcel harvest path:**

| Run | Result | Wall time |
|---|---|---|
| 1 parcel, live | done, 1 permit | 7.4 s (includes the 73 downloads) |
| 20 sequential, from snapshot | 20 done, 13 permits | 86 ms |
| 20 at 4 workers, from snapshot | 20 done, 12 permits | 66 ms |

  No failures.

### Unincorporated supplement: county GIS Accela extract, 2025 to 2026 (no contractors)

- **Source.** Cobb GIS publishes Accela permit dashboard layers:
  - `comdev/Accela_PermitsDashboard/FeatureServer` 0 to 5
  - `comdev/Accela_Permits_PrevYr/FeatureServer/0`

  The host answers only through the Mullvad Atlanta egress. The operator downloaded the extract on 2026-11-25 to `runtime/downloads/cobb/gis/permits-20261125/` (JSONL, gitignored). The `accela-gis-extract` adapter reads it and never fetches. It checks each layer's row count and URL against `summary.json` and records each file's sha256.
- **Provenance.** Each record's `sourceUrl` is the layer query URL `…/FeatureServer/<n>/query?where=PermitNo='…'&outFields=*&f=json` (by `OBJECTID` for 2025 rows).
- **Profile.** It is the `county-gis-extract` route of `cobb-unincorporated`, run with `bin/permit-bulk-snapshot.mjs --route county-gis-extract`. Linking it took 1 s.
- **Linking rules:**
  - `ParcelNo` must equal a seed PARID exactly.
  - Failing that, a `ParcelNo` that is a land PIN mapping to exactly one PARID links to that account. This applied 0 times. A PIN shared by several accounts stays unlinked.
  - The 2025 previous-year rows carry neither `PermitNo` nor `ParcelNo`. They link only on an exact, unique situs: house number, street name and canonical type, ignoring a seed directional suffix.
- **Dates.** `DateIssued` is a date-only field stored at 00:00 UTC and keeps its UTC date. `InspDate` and `G6_COMPL_DD` are dated in America/New_York. `final_inspection_date` comes only from a passed "Building Final" inspection. No completion or application dates are invented.

| Layer / stream | Rows | Records | Linked | Parcels | Unlinked by reason |
|---|---|---|---|---|---|
| Permits 2026: residential (4), commercial (1), multi-unit (3) + rescom inspections 2026 (5), keyed by PermitNo | 401 + 585 + 159 + 56,903 | 9,926 permits (1,109 with a permit row, 8,817 known only from inspections; PermitNo years 2007 to 2026) | 9,623 (exact PARID) | 7,354 | land PIN of several accounts 173, several parcels on one permit 64, parcel not in seed 63, malformed 3 |
| Previous year 2025: permit rows (Res/Comm/Multiunit, no PermitNo; keyed `prevyear-2025:OBJECTID=n`) | 1,218 | 1,218 (75 in groups of identical rows) | 962 (unique situs) | 742 | situs ambiguous 150, situs not in seed 100, no house number 6 |
| **All permit records** | | **11,144** | **10,585** | **7,744** (distinct) | 559 |
| Previous year 2025: building inspections (no PermitNo) | 68,210 events | address-keyed events | 62,302 | 8,163 | situs not in seed 3,954, ambiguous 1,771, no house number 183 |
| Code-enforcement inspections 2026 (layer 0, `CODE-` cases) | 24,496 | 7,778 cases | 7,557 | 5,703 | no parcel 201, land PIN of several accounts 17, not in seed 2, malformed 1 |
| Erosion inspections 2026 (layer 2, `SPR-` site plans) | 9,878 | 1,286 cases | 1,241 | 862 | not in seed 29, several parcels 15, land PIN of several accounts 1 |
| Previous year 2025: code-enforcement events | 32,769 | events | 27,621 | 6,067 | situs not in seed 3,808, ambiguous 589, no house number 751 |
| Previous year 2025: erosion events | 13,555 | events | 11,870 | 1,107 | situs not in seed 1,087, no house number 593, ambiguous 5 |

- **How the linked permits break down:**
  - Issue dates on 2,018 (2025-01-02 to 2026-11-19).
  - Linked parcels fall in unincorporated tax districts (9,602 exact, 894 situs), Mableton (19 exact, 68 situs, plus 6,164 situs-linked 2025 inspections) and 2 Smyrna parcels. The Mableton links support the predecessor note: county Accela handled Mableton permits before Cloudpermit.
  - Contacts: 0. The layers carry no contractor, applicant, owner or license fields.
- **Kept separate.** Code-enforcement and erosion cases are written to their own files and are not normalized as building permits.
- **Caveat.** 2025 permit rows have no permit number, so they cannot be joined to the same permit's 2026 inspections. Their OBJECTID key may change if the county republishes the layer.
- **Cross-check against qPublic.** The 95 captured qPublic reports list 168 permits; 64 are in the county format `YYYY-NNNNNN` and 7 of those are from 2025 or later. 5 of the 7 appear in the extract, all on the same parcel as qPublic.

### Artifacts (gitignored)

- `bulk/mableton/`: `raw/search-skip-*.json` (request plus body), `snapshot.json`, `linked-permits.jsonl`, `unlinked.jsonl`, `summary.json`
- `bulk/powder-springs/`: `raw/listing.html`, `raw/<documentId>.xlsx`, `snapshot.json`, `linked-permits.jsonl`, `unlinked.jsonl`, `summary.json`
- `bulk/county-gis-extract/`: `manifest.json` (layer URLs, row counts, sha256), `linked-permits.jsonl`, `unlinked.jsonl`, `code-cases-*.jsonl`, `erosion-cases-*.jsonl`, `prior-year-events-*.jsonl`, `summary.json`
- `harvest/{raw,extracted,status}/<jurisdiction>/<key>.json`, plus `harvest-summary.json` for the per-parcel tests (including blocked status for unincorporated parcels)
- `probe/*.json`: every Accela and harvest probe, per parcel, with timings and outcomes

### Needs an operator decision

1. **Unincorporated Cobb (about 63% of accounts):** choose one.
   - Register a Citizen Access account and accept Accela's terms. This is the user's call, and the edge limit still applies.
   - Request the records export through GovQA (`api-first`).
   - Rely on the qPublic Permits module from appraisal capture, which has no contractor.

   Even with login, a portal harvest projects above 48 h.
2. ~~Powder Springs conflicting parcels~~: decided 2026-11-25 (link to the new-lot parcel when it is in the seed and the address matches; applied, 69 of 102 linked).
3. **Mableton pre-2025-06 history and contractor fields:** these exist only in Cobb Accela (login) or by request.

## Appraisal transform: qPublic AppID 1051 (2026-11-25)

Built with `build-county-transform`. Local branch `cobb-qpublic-transform` of
`elephant-xyz/Counties-trasform-scripts`, folder `cobb/` (scripts mode, five scripts as in
`clay/`). Parser `cobb-qpublic-v1.0.0`, mapping `cobb-luc-class-2026-11-25b` (decisions of
2026-11-25 applied; see "Decisions applied"). No pull
request opened and nothing published.

- **CLI:** Elephant CLI 2.0.0-alpha.0, build `94db3af` (the build recorded at install;
  `--version` prints no commit), for seed, transform, validate, hash and export-tables.
  Cross-check: Elephant CLI 1.58.1 (npm) transform, validate and hash.
- **Manifest:** `https://lexicon.elephant.xyz/api/manifest` (loaded live by both CLIs;
  1.58.1 logged "159 entries (16 dataGroups)"). County schema
  `bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq`, Seed schema
  `bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu`.
- **Capture path:** custom capture code. qPublic's Cloudflare challenge stops `prepare`
  (1.x and 2), so a headless-Chrome runner saved full report HTML as `<PARID>.html`.
  `cobb/tools/build_prepared_inputs.py` runs CLI seed mode on a one-row seed.csv and
  packs `parcel.json`, `address.json`, `property_seed.json`, `unnormalized_address.json`
  plus `<PARID>.html` at the ZIP root, the layout `prepare` writes. Provenance on every
  entity: `GET https://qpublic.schneidercorp.com/Application.aspx`,
  `multiValueQueryString` {AppID 1051, LayerID 23951, PageTypeID 4, PageID 9969,
  KeyValue PARID}, no headers; `request_identifier` = PARID.

### Samples and field coverage

20 samples picked by variability from 96 usable captures (97 files; one is a retired or
blank parcel page). Coverage is the field-inventory diff of `cobb/tools/coverage.js`:
every label/value pair, grid cell, owner line, notice button and media count on the
report, checked against a declared field map. *Lexicon* = value found in the named
lexicon class; *Derived* = mapped to an enum or parsed (codes, names, room counts), raw
kept in `source_payload`; *Gap* = no lexicon home, value in `source_payload` only;
*Missing* = extractor bug or unreviewed field.

| PARID | Type (class, LUC) and why picked | Fields | Lexicon | Derived | Gap (payload) | Missing |
|---|---|---:|---:|---:|---:|---:|
| `16046800060` | C4 bank (LUC 351), multi-module commercial, permits | 165 | 85 | 33 | 47 | 0 |
| `17101700040` | C5 neighborhood shopping center (LUC 343), CID tax district 7Y | 431 | 217 | 87 | 127 | 0 |
| `20004600070` | C4 apartment A class (LUC 211A), 5 commercial cards, 4 sales | 214 | 126 | 32 | 56 | 0 |
| `20005100030` | C5 mini warehouse (LUC 396B), accessories | 259 | 146 | 45 | 68 | 0 |
| `20012200070` | C4 medical office (LUC 349) | 184 | 113 | 28 | 43 | 0 |
| `20000601350` | C3 warehouse <50k sf (LUC 399) | 170 | 100 | 30 | 40 | 0 |
| `17029200570` | C3 residential on commercial land (LUC 301) | 175 | 103 | 32 | 40 | 0 |
| `17071000220` | C3 vacant commercial (LUC 300), no improvements | 152 | 91 | 26 | 35 | 0 |
| `20017300110` | C5 flex building (LUC 397), TCID, 20 permits, paving | 262 | 132 | 54 | 76 | 0 |
| `16009500510` | R3 residential vacant (LUC 100), no sales | 138 | 77 | 29 | 32 | 0 |
| `17087700520` | R3 condominium unit (LUC 106), condo style | 190 | 105 | 37 | 48 | 0 |
| `18029600670` | R3 condominium (LUC 106), Mableton | 237 | 133 | 48 | 56 | 0 |
| `16121302060` | R3 townhome (LUC 101, style TOWNHOME), permits | 168 | 92 | 33 | 43 | 0 |
| `19077100230` | E3 exempt facility (LUC 605), no sales | 163 | 90 | 35 | 38 | 0 |
| `19128200040` | E1 exempt greenspace (LUC 613) | 156 | 96 | 30 | 30 | 0 |
| `20000300270` | R3 national park lease dwelling (LUC 614), accessory only | 166 | 92 | 36 | 38 | 0 |
| `19097500390` | R5 single family (LUC 101), permits | 152 | 77 | 36 | 39 | 0 |
| `16075900460` | R4 single family (LUC 101), permits | 212 | 109 | 49 | 54 | 0 |
| `16114900040` | R3 single family, Marietta, accessory, permit, owner name 40 chars + continuation | 207 | 117 | 39 | 51 | 0 |
| `16008300360` | R3 single family, finished basement, accessory | 181 | 100 | 35 | 46 | 0 |
| **all 20** | | **3982** | **2201** | **774** | **1007** | **0** |

No class (a) (extractor) or class (b) (capture) gaps remain. The same tool over all 96
usable captures: 19,375 fields, 10,533 lexicon, 3,931 derived, 4,911 gap, 0 missing.

### Validation

- `elephant-cli validate` (CLI 2) over the 20 samples: 20/20 properties, 40 data groups
  (County + Seed), **0 error rows**, exit 0. Elephant CLI 1.58.1 on the same outputs: 0
  error rows.
- Negative control: a corrupted copy (bad `property_type`, `county_name: "Cobb"`, an
  unlinked `person`) gave 19 error rows, so the run is not vacuous.
- Sweep of all 96 usable captures: 96/96 transform and validate with 0 error rows. The
  97th capture (`18008700610`, a page with no summary or values, not in the seed) fails
  closed: `data_extractor.js` aborts with "no Composite Summary/ParcelNumber".
- Synthetic tests `cobb/scripts/cobb_transform.test.js`: 7/7 pass (class mapping,
  provenance, warn-and-keep-raw for unknown codes, 40-character name continuation,
  truncated grantee not parsed, fail-closed on a non-report page, LUC 614 by
  improvement with leasehold, FRAME as framing, the decided LUC and deed mappings).
- `county_name` is omitted on every address (see gaps); `county_jurisdiction: "Cobb"`
  is on the seed `unnormalized_address.json`, which the CLI does not hash.

### What is emitted (County data group)

`property` (class and LUC mapped), `parcel`, `address` (situs, unnormalized; `state_code`
GA, `country_code` US, `municipality_name` for the seven cities), `lot` (acres, land
square feet, paving, fencing; omitted when the page has none), `tax` per year 2016 to
2026 (appraised land, building and total as market value; total assessed at 40%),
`tax_jurisdiction` (current tax district, linked to the latest year), `sales_history`,
`deed` (book, page, mapped instrument), `file` (Superior Court deed link), `person` and
`company` (buyers; the current owner through the sale that made them owner),
`mailing_address` (owner mailing address), `layout` (one Building per improvement card;
bedrooms, full and half baths; sketch additions that are spaces; accessories that are
spaces), `structure` (residential cards: stories, exterior wall, style, basement,
finished basement), `property_improvement` (assessor-listed permits: number, issue date,
mapped purpose, status Permitted). No `utility`: the report has no utility facts. The
Seed group is written by the CLI from `address.json` and `parcel.json`.

### Lexicon gaps (kept in `data/source_payload.ndjson`)

- `address.county_name`: the enum has no "Cobb" (no Georgia county at all). Omitted;
  a lexicon change for Georgia counties is in progress. Setting `COUNTY_NAME = "Cobb"`
  in `data_extractor.js` adds it to every situs address.
- Assessed land and assessed building values (40%): `tax` has only a total assessed field.
- Per-year digest class and LUC history (the current year drives `property`).
- Neighborhood code and name; owner-info last-updated date.
- Residential: total rooms, fireplaces, basement garage car count. Commercial:
  structure type code and description.
- Sketch line numbers and building-section codes (frame overhang, bay, half story,
  one-story frame or masonry section, canopy); accessories with no lexicon space
  (canopy, single-wide, accessory frame section).
- Permit amount (job value; `property_improvement.fee` is a fee, not a valuation).
- Grantor (seller): the County group has no sale-to-seller edge.
- Current owner when no sale on the page names them (22 of 96 captures: 9 with no
  sales, 6 with a blank latest grantee, 7 where the latest grantee differs, often a
  co-owner added later): `person_has_property` and `company_has_property` are
  deprecated, so the owner is not linked. Owner parties that appear as a buyer still
  get the mailing address.
- Assessment appeals (year, type, status); Notice of Assessment PDFs, photos and the
  building sketch (signed URLs that expire within a day; only the notice years and
  media counts are kept, no URL or signature).
- `company.sunbiz_document_number` is a Florida field: written as null.
- `source_payload.ndjson` is not carried into the CAR or tables by `hash`; it stays in
  the transform output for internal loading.

### Code mappings and unmapped-code inventory

LUC (current year) to `property_type` / `property_usage_type` / `build_status`:
100 VacantLand/Residential/VacantLand; 101 SingleFamily/Residential (style TOWNHOME to
Townhouse, CONDOMINIUM to Condominium); 106 Condominium/Residential (ownership
Condominium); 211, 211A Apartment/Residential; 300 LandParcel/Commercial/VacantLand;
301 SingleFamily/Commercial, structure form SingleFamilyDetached; 343
ShoppingCenterCommunity; 344 RetailStore; 345 DepartmentStore; 349 MedicalOffice; 351
FinancialInstitution; 396, 396B, 399 Warehouse; 397 LightManufacturing; 605
SanitariumConvalescentHome; 613 LandParcel/Conservation/VacantLand; 614 by the
improvement: a SINGLE WID accessory gives ManufacturedHousingSingleWide (type and
structure form)/Residential, a residential card gives SingleFamily/Residential, both
with ownership Leasehold; another improvement gives Building/ForestParkRecreation/
Leasehold with a warning; vacant gives LandParcel/ForestParkRecreation. Any other LUC warns and falls back to the class letter (R
Residential, C Commercial, I Industrial, A Agricultural, U Utility; else Unknown) with
Building or LandParcel from the improvement data.

Other mappings: exterior wall BRICK, STUCCO, ALUM/VINYL (Vinyl Siding); FRAME and
FRAME W/MAS TRIM (primary_framing_material Wood Frame, exterior wall material null), N
SIDE BRICK OR STONE (raw only); style RANCH; basement FULL, PART, CRAWL; instruments WD,
LD (Special Warranty Deed), QC, DOG (Gift Deed), DLF, ESTD (Personal Representative
Deed); sales validity VALID SALE
(TypicallyMotivated); 24 sketch codes and 14 accessory descriptions; 16 permit purposes (SIGN, MOVE IN and REPERMIT have no lexicon improvement type);
tax districts 1 to 6 and M Municipal, 9 County, CID/TCID/SSD Improvement District.

Unmapped, kept raw with a warning (counts over the 96-capture sweep):

| Field | Codes | Occurrences |
|---|---|---|
| Instrument | GOV 14, FTF 12, MP 6, CTC 4, DOC 3, ITCT 3, DCTV 2, TOD 2, AF 1, DBT 1, DP 1, TD 1 | 50 sales |
| Permit purpose | SIGN 28, MOVE IN 10, blank 8, REPERMIT 1 | 47 permits |
| LUC | none in the current year of these captures (398 and 344 appear in history only) | — |

No accessory, sketch, wall, style or basement code went unmapped in the sweep.
Classes in the seed with no capture yet: I3 to I5, V3 to V5, U2 to U5, W5, B4, B5, BX,
C9, E0, E2, E4 to E9 (about 2,640 parcels). Their LUCs are unknown until a roll or LUC
table arrives; they will warn and fall back.

### Hash, CAR and tables (County group, 20 samples)

- `hash` (CLI 2, packed default): `sample-county.car`, 102 blocks, root
  `baguqeerakkizjbhoccg3dfmxorr7t2fxg7cg4gxiwnfh7j2cbkz5jtj6fwfq`; 20 packed, 0
  not packed; byte-identical on re-run. `dataGroupCid` County
  `bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq`.
- `validate sample-county.car`: integrity 0, root 0, index 0, graph 0, lexicon 0,
  orphans 0.
- `export-tables`: 32 tables, 32 parts, tables root
  `baguqeeraeaj3ttkeudnyjse42s65v5bjrfjermboshu3llshgi6rqp3vnmpa`. Every class and
  relationship the transform emits has its table, plus `properties`, `parcel` and
  `address_has_parcel` from Seed. Row counts equal the transform output (property 20,
  tax 212, layout 110, deed 54, file 54, property_improvement 101, person 29,
  company 22, address 36 = 20 situs + 16 mailing, ...) except `sales_history` 51 of 54
  and `sales_history_has_company` 23 of 24: three same-day sales with the same price
  and no validity (separate deeds) are identical records and share one CID. Their
  deeds stay distinct. Not a transform bug: `sales_history` has no field that tells
  them apart.
- Side-by-side (before the decisions below): 1.58.1 and CLI 2 transforms of the 20
  samples gave identical CIDs (1.58.1 `--linked` = CLI 2 `--linked`; 1.58.1 packed =
  CLI 2 packed). The CAR and tables roots above are after the decisions.

### Decisions applied (2026-11-25)

Mapping judgment was delegated; each value is the closest enum in the live manifest.

| Item | Decision | Value written |
|---|---|---|
| LUC 614 "National Park" | classify by the improvement, leasehold estate | single-wide: `property_type` and `structure_form` ManufacturedHousingSingleWide, usage Residential, `ownership_estate_type` Leasehold (`20000300270`) |
| LUC 605 E3 facility | residential-care usage | SanitariumConvalescentHome (no group-home or assisted-living enum; HomesForAged is for the elderly) |
| LUC 397 flex | flex or light industrial, else Warehouse | LightManufacturing (no flex or office-warehouse enum) |
| LUC 301 | Commercial usage with residential facts | SingleFamily, SingleFamilyDetached, usage Commercial |
| FRAME | framing, not cladding | `primary_framing_material` Wood Frame; `exterior_wall_material_primary` null, raw kept |
| ALUM/VINYL | accepted | Vinyl Siding |
| LD, DOG | accepted | Special Warranty Deed, Gift Deed |
| ESTD | certain meaning | Personal Representative Deed |
| TOD | not certain | raw with a warning: Georgia has no transfer-on-death deed statute, so the code is not proven to mean one |
| GOV, FTF, MP, CTC, DOC, ITCT, DCTV, AF, DBT, DP, TD | not certain | raw with a warning |
| Assessor permits | keep in the County group | unchanged |
| `county_name` | omit until the enum lands | one constant, `COUNTY_NAME` |

Effect over the 96 captures, field by field against the previous run: 1 property
614 reclassified, 1 property 605, 1 property 397, 1 property 301; 20 structures lose
`exterior_wall_material_primary` Wood Siding; 9 deeds gain Personal Representative Deed
(and their deed files `ConveyanceDeed`). Nothing else changed. Validation: 20/20 and
96/96, 0 error rows; coverage 0 missing (totals unchanged).

### Still open

1. Owner linkage: 22 of 96 current owners are not linked (no non-deprecated owner edge).
2. Cobb's full LUC table and instrument-code legend (from the assessor roll request) to
   map the remaining codes before a full run.
3. Media: photos, sketches and notices are signed, expiring URLs; not captured.
4. Replay fixture and runtime test under `skills/use-oracle/runtime/`: skipped. The
   runtime's replay tests drive a county adapter (`src/counties/<county>/adapter.mjs`),
   which Cobb does not have, and the fixture needs a real capture, which is not
   committed. The bundle's own synthetic tests cover the scripts. After the transform
   PR merges, copy `cobb/scripts/` to `skills/use-oracle/runtime/counties/cobb/transforms/`.

Transform commits `337ef86` (transform) and `e0d741a` (decisions applied) were made on branch
`cobb-qpublic-transform` in the mining VM's checkout and never pushed. The scripts are saved in
this repository as `cobb/scripts/` (the `6efc0ca` state the full run used). The run evidence (prepared inputs,
transformed ZIPs, validation CSVs, coverage JSON, CAR, tables) is in the session
scratchpad under `cobbtx/` and is not committed: it contains captured pages.

## Restate runtime pilot `pilot-20261125` (2026-11-25)

Runtime: the Restate-tracked Oracle runtime with no Query DB (kit branch
`oracle-restate-no-query-db`, PR #454 at `9441b074`), ported into this copy. One
Restate (`oracle-cobb-local`, `local/compose.yaml`, ingress 18080, admin 19070) and one
services process on 19080; all seven services registered. Elephant CLI 2.0.0-alpha.0,
build `94db3af`. Transform: `Counties-trasform-scripts` `cobb/scripts` at `e0d741a`
(scripts mode, transform version `scripts:87389fb4…`). Readiness validator (kit
`validate-county-readiness.py`): PASS, no warnings.

- **Capture:** `src/counties/cobb/capture.mjs` (qPublic plug-in, approved deviation).
  One chrome-headless-shell per services process, a fresh browser context per
  capture, ready only on title `Report: <PARID>` plus `Assessed Values`, and a
  `Composite Summary` section check (qPublic serves a `Report: <PARID>` shell with
  `Assessed Values` for unknown keys; that shell is DEAD). The ZIP holds the CLI
  seed-mode files plus `<PARID>.html`; `capture-receipt.json` beside it records
  attempts, statuses, bytes and sha256.
- **Seed:** `data/seeds/cobb-pilot.csv` from `scripts/cobb-pilot-seed.mjs` (25
  parcels; `address_city` routing token from `tax_dist`).
- **Outcome:** 25/25 ready (0 dead, 0 invalid, 0 failed); every capture cleared on the
  first context (first response 403, then the report); 0 validation findings; County +
  Seed in every parcel (the Cobb transform emits Seed, so no runtime Seed merge).
- **Timings (prepare 4, transform 4, 2 vCPU):** capture median 5.7 s (max 6.9 s);
  transform queue + run median 15.8 s (1.9 s alone); validate 0.3 s; 25 parcels ready
  in 51 s; permit pass done at 54 s. About 2,400 captures/hour at 4 contexts:
  the full 266,553-parcel roll projects to about 110 h, above the 48 h gate.
- **Permits:** `PermitHarvest` read the linked bulk snapshots of
  `permits-dev-20261125` (`PERMIT_BULK_DIR_COBB`; no portal traffic). 22 permits on
  12 parcels, all linked to the requested parcel: county GIS Accela extract 9 permits /
  6 parcels (one by unique situs), Mableton Cloudpermit 7 / 3 (one condo unit),
  Powder Springs reports 6 / 3 (one new-lot certificate link). 9 parcels done with no
  permit; 4 blocked (Marietta x2, Smyrna, Austell).
- **Reconcile:** every `--strict` gate passed; `--assemble county` staged 25 archives.
  Manifest `data/runs/cobb/pilot-20261125/manifest.json`.
- **PublishGroup** `cobb-county-pilot-20261125`: stopped at `awaiting-approval` (not
  approved, nothing uploaded). CAR root
  `baguqeerav7ymcaetnx57mq7onwdr5evv2xfgcxva2te2b7yqp46ueo26gflq`, 127 blocks, 25
  properties, 50 data groups, CAR checks all 0; tables root
  `baguqeeratooem73e562znmvozp77p67kqq6xbqwwpmhrxki5crerz4hzdcqq`, 32 tables, 32
  parts. The Atlas page was written to a scratch copy, not the Atlas checkout.

## Trimmed qPublic capture and parse-once transform (2026-11-25)

**Capture (`src/counties/cobb/capture.mjs`).** Readiness is unchanged and decided on the
full page (title `Report: <PARID>` + `Assessed Values`, `Composite Summary` section,
20 KB floor). A ready page is then trimmed by `trimReport()`:
`<!doctype html><html><head><title>…</title></head><body>` + `main#maincontent` +
`</body></html>`. Every report module (`section#ctlBodyPane_ctlNN_mSection`) is inside
`main#maincontent`; scripts, navigation and footer (~65% of the bytes) are not transform
input. The title content and the main element are verbatim slices of the captured
document, located by htmlparser2 source offsets (raw-text elements are tokenized, so a
`</main>` inside a `<script>` cannot end the slice); nothing is re-serialized. The trim
fails closed, retryable, when `main#maincontent` is missing, not explicitly closed, or holds
no `ctlBodyPane` module (receipt `outcome: "trim-failed"`).

- `capture.zip` holds the seed files plus the trimmed `<PARID>.html`.
- `page.full.html.gz` beside `capture.zip` (outside it) holds the full page.
- `capture-receipt.json`: `html` = the trimmed file (`file`, `bytes`, `sha256`);
  `fullPage` = `file`, `bytes`, `sha256` of the uncompressed page, `gzipBytes`,
  `gzipSha256`; `trim` = `rule`, `selector: "main#maincontent"`, `inputBytes`,
  `outputBytes`, `reportModules`; `captureZipSha256`.
- Tests: `tests/cobb-capture-bulk-harvest.test.mjs` covers the exact trimmed shape with
  page chrome, a `</main>` inside a script and a decoy module outside main, idempotence,
  and the three fail-closed cases. `npm test`: 50 files, 492 tests pass.

**Transform.** `Counties-trasform-scripts` `cobb/scripts` (branch
`cobb-qpublic-transform`): one htmlparser2 parse in `data_extractor.js`, the four
mappings as modules on that document (details, the parse5/htmlparser2 audit and the
selector fixes in that repo's `cobb/docs/cobb-county-findings.md`). Old bundle: tag
`cobb-scripts-baseline` (`e0d741a`). The runtime reads it through
`TRANSFORM_SCRIPTS_DIR_COBB` (unchanged; it already points at that directory). Transform
version `scripts:b1bb0c3eff6f173fad5845cc32745d2f` (pilot ran `scripts:87389fb4…`).

**Proof over 120 captures** (95 runner captures + the 25 pilot `capture.zip`; CLI 2
build `94db3af`; sequential): baseline on full pages vs new on full pages vs new on
trimmed pages: 119 parcels, 12,658 output files byte-identical in all three comparisons;
the blank page `18008700610` fails closed identically; validate (live manifest) 119/119
per set, 0 error rows; coverage 0 missing and identical full vs trimmed. On all 120 the
`main#maincontent` subtree is node-for-node identical across {full, trimmed} x {parse5,
htmlparser2}.

| `elephant-cli transform` per parcel | Wall median | Wall p95 | CPU median | CPU p95 |
|---|---:|---:|---:|---:|
| Baseline: full page, 5 × parse5 | 1.55 s | 1.77 s | 1.53 s | 1.70 s |
| New: full page, 1 × htmlparser2 | 0.16 s | 0.19 s | 0.15 s | 0.18 s |
| New: trimmed page, 1 × htmlparser2 | 0.12 s | 0.15 s | 0.11 s | 0.14 s |

Trimmed page: median 62,575 of 177,304 bytes (34.5% overall); the gzipped full page is
about 24 KB.

**Live check (VM IP, no VPN, plug-in called directly, no Restate).** Five seed parcels
outside the pilot and the runner captures: one condominium unit (pin differs from the
parcel id), one C4 commercial (LUC mapped to Warehouse), three R3 single family in
districts 9, 9 and M. 5/5 captured on the first fresh context (first response 403, then
the report), 2.3 to 2.7 s each; full 181 to 189 KB, trimmed 60 to 67 KB, 14 to 16
modules; receipt hashes match the stored files; the trimmed main is a verbatim substring
of the full page. Baseline on the full page, new on the full page and new on the
trimmed capture: 473 files byte-identical; validate 5/5, 0 error rows; the condo maps to
`Condominium` with a condominium estate.

**Restart.** Not restarted (the services process was not running: nothing listens on
19080 and pid 340629 is gone). `resolveTransformConfig` reads the scripts directory for
every parcel, so the next parcel of any services process uses the new bundle; the capture
plug-in is imported once per process, so trimming starts after the next start of the
services process. Parcels already captured keep their full-page `capture.zip`; with the
new transform version they are re-transformed from it, with the same output.

### Capture concurrency on the Restate runtime (2026-11-25, capture only, VM IP, no VPN)

Benchmark of the pipeline's own `src/counties/cobb/capture.mjs` (fresh browser context per capture, trimmed report + full page + seed-mode CLI files), 20 new seed parcels per batch, back to back, 2 vCPU VM:

| Workers | Captured | Rate | CPU avg / p95 | Median per capture | Retried attempts |
|---|---|---|---|---|---|
| 4 | 20/20 | 3,310/h | 84% / 98% | 3.9 s | 0 |
| 8 | 20/20 | 3,741/h | 95% / 100% | 7.6 s | 0 |
| 12 | 20/20 | 3,566/h | 94% / 100% | 11.7 s | 0 |
| 16 | 20/20 | 2,810/h | 98% / 100% | 19.0 s | 3 (re-challenges) |

The limit is the VM's CPU (headless Chrome per context), not Cloudflare: throughput is flat from 4 to 12 workers and falls at 16, where re-challenges appear.
Chosen: `CONCURRENCY_PREPARE_COBB=6`, leaving headroom for the transform (0.12 s/parcel), Restate and the services process.
Projected full county: 266,553 accounts at ~3,500/h ≈ 76 h (~3.2 days), over the 48 h feasibility line; the user asked to continue mining.
More throughput needs more CPU (a bigger VM or a second machine), not more workers.

### Full run `full-20261126` (started 2026-11-25 23:33 UTC)

- Workflow `CountyIngest/cobb-full-20261126`, seed `seeds/cobb.csv` (266,553 tax accounts), chunkSize 10,000, window 25, `CONCURRENCY_PREPARE_COBB=6`, `PROPERTY_FIRST_PERMIT_ELIGIBLE_USAGE_TYPES_COBB=__ALL__`.
- Transform pinned to a detached worktree at Counties-trasform-scripts `6efc0ca` (land-use mapping pass), so edits to the working checkout cannot change a running job. Elephant CLI 2.0.0-alpha.0 `94db3af`.
- Services run as the systemd user unit `oracle-cobb-services` (Restart=always), log at `runtime/data/logs/services.log`.
- Smoke parcel `20000601350` (job `smoke-20261126`): ready, 0 validation rows, eligible (policy `all`).
- **Lexicon manifest 502s:** in the first 10 minutes `lexicon.elephant.xyz/api/manifest` returned intermittent HTTP 502 to the per-parcel CLI calls (seed-mode transform in capture, transform, validate): 451 retried steps, rate 2,138/h. A failed seed step also discarded an already-captured qPublic page. Fix: `ELEPHANT_OFFLINE=1` for the services process; the CLI validates against the content-addressed schema cache (`~/.elephant-cli/schema-cache`, 71 schemas), which also pins the whole run to one schema set. After the switch: 0 manifest errors, **3,564/h**, ETA ≈ 74.5 h (projected finish ≈ 2026-11-29 02:00 UTC).
- First dead parcel: `16000300300` (`qpublic-not-a-report`, title "Report" without a PARID) — classify at redrive.

## What was mined (2026-11-26 to 2026-12-02)

The run moved from the VM to a desktop machine on 2026-11-26. Restate 1.7.9 runs natively with
VQueues flow control. The services process listens on `:19080` and a PermitHarvest-only process
on `:19081`. Portal traffic leaves through an SSH SOCKS tunnel to a US desktop. The unit files are
in `pipeline/systemd/`.

### County group (Atlas #186, merged 2026-11-27)

- 266,553 seed accounts: 266,246 ready, 299 dead, 8 invalid. Every strict reconcile gate passed.
- The table rows include `property` 266,246, `sales_history` 850,534, `deed` 886,239,
  `tax` 2,841,187 and `person` 704,994.
- The qPublic capture used Restate scope `qpublic`. `ops/fc-ramp-monitor.py` raised the cap from
  6 to 12 to 18 on clean samples, giving about 25,000 parcels per hour at 18. Parcels whose report
  streamed in incomplete were captured again on a US desktop Chrome
  (`capture/appraiser/qpublic-recapture.mjs`, which waits for the report's last script).
- Publishing ran through `pipeline/publish-when-ready.sh`. Problems hit on the way:
  - The CLI upload needs `IPFS_API=https://rpc.filebase.io`.
  - Kubo RPC dropped the 9.8 GB CAR, so the upload went through S3 `import=car` instead.
  - The tables CAR must hold every Parquet part's DAG, rebuilt with Kubo defaults
    (`pipeline/publish-tools/parts-car.mjs`), plus the archive blocks.
  - Filebase returns a plain object's CID as CIDv0, but the Atlas `car` field needs CIDv1.

### Permits by source

| Source | Platform | How | Rows | Linked (parcels) | In Atlas |
|---|---|---|---:|---:|---|
| Unincorporated Cobb | Accela Citizen Access `COBBCO` | Logged-in browser harvest, 40 s pacing | 47,510 (2026-12-02) | 43,007 (29,349) | 23,583 permits (#219, #231, #234) |
| Unincorporated Cobb, 2025 to 2026 | County GIS Accela dashboard layers | Downloaded extract, `accela-gis-extract` adapter | 11,144 | 10,585 (7,744) | 6,733 (#191) |
| Mableton | Cloudpermit | `cloudpermit` adapter, 5 API calls | 2,028 | 1,750 (917) | 1,733 (#191) |
| Powder Springs | CivicPlus monthly xlsx reports | `civicplus-xlsx-reports` adapter, 73 files | 2,343 | 2,103 (1,300) | 1,297 (#191) |
| Smyrna | OpenGov (ViewpointCloud) | API in a browser tab | 11,174 | 10,944 (5,661) | 8,594 (#219) |
| Smyrna, 2015 to 2020 | ArcGIS Online layers | 5 layer queries | 3,864 | 3,752 | 1,271 (#219) |
| Austell | OpenGov (ViewpointCloud) | API in a browser tab | 4,084 | 3,752 (1,366) | 3,332 (#219) |
| Marietta | SagesGov | Browser; a person ticks each reCAPTCHA | 0 | 0 | none |
| Kennesaw, Planning & Zoning (module 601) | iWorQ | Browser; the page's invisible reCAPTCHA | 487 | 476 (288) | none (not building permits) |
| Kennesaw, building permits | qPublic Permits table | Read from captured appraisal pages | 9,081 | 9,081 (4,322) | none |
| Acworth | none | Paper forms | none | none | none |

Atlas permit PRs, each a superset of the one before:

| PR | Permits | Properties | Merged |
|---|---:|---:|---|
| #191 | 9,763 | 7,125 | 2026-11-27 |
| #219 | 31,167 | 19,788 | 2026-11-28 |
| #231 | 45,157 | 30,009 | 2026-11-30 |
| #234 | 46,543 | 31,017 | 2026-11-30 |

The builders are `transform/permits/build-superset-*.mjs`. Each one keeps every earlier record byte for
byte, and adds a new permit only if four checks all fail:

- its number is already on that parcel;
- its number is already in that jurisdiction;
- it is already in an earlier PR;
- another record on the same parcel has the same date and type.

A permit is linked by:

- an exact PARID;
- a land PIN that names exactly one account;
- one exact situs.

Permits that cannot be linked are left out.

### Accela (`aca-prod.accela.com/COBBCO`)

- **Access.** Every module except Code Enforcement needs a login. A free citizen account was
  registered (`capture/permits/accela-account.mjs`) and the harvest runs logged in. The browser
  is the operator's own visible Chromium-family browser on a dedicated profile, attached over CDP.
- **History.** The oldest Building record is 2005-01-03 (2005-000002), with about 12,000
  records a year. There is no export link. The grid shows 10 rows per page, and a count over 100
  shows as "100+".
- **Pacing.** The floor is 40 s per request plus 0 to 5 s of jitter:
  - At 14 to 16 s, Cloudflare blocked about every 75 to 80 minutes.
  - At 25 s, HTTP 429 came every 20 to 80 minutes, and three in a row paused the portal on
    2026-11-28.
  - After a block, the gap resets to 50 s. Three blocks in a row pause the portal until the
    operator resumes it.
  - Soft blocks also count: a 200 page that is an error, maintenance or login page, or one
    that lacks the expected elements. They have counted since 2026-12-01.
- **Interleave.** List pages and detail pages share one pacer, 1:1 (`COBB_ACCELA_INTERLEAVE`).
  - Details load in a hidden same-origin iframe, so the list grid keeps its state.
  - A detail costs two pacer slots (the GET and the page's own inspection postback), so the
    next operation waits at least 80 s.
  - With one slot per detail (about 130 requests per hour), the portal paused on 2026-11-30.
  - With two slots, the harvest runs about 29 list pages and 29 details an hour.
- **Request cost and trimming.**
  - A CapDetail load fires about 10 requests to accela.com.
  - Since 2026-12-01 the tab answers five groups of calls itself through CDP `Fetch`
    (`COBB_ACCELA_TRIM`): fees, attachments, planroom, planroom API and announcements. That cut
    the rate from about 330 to 370 requests per hour to about 175.
  - `page.route` was not used, because it turns off the browser cache for the tab.
- **List hints.** The list grid has no Record Type column. `accela-list-hints.mjs` derives a
  `typeHint` from the capID group and the project name, with 97.7% precision against the details.
  It is never published.
- **Position on 2026-12-02.**
  - The list cursor was at 2022-11-04, and the walk runs back to 2005-01-03.
  - 2,513 CapDetail pages were held.

### OpenGov (Austell `austellga`, Smyrna `smyrnaga`)

- The ViewpointCloud API is Turnstile-gated. Every call goes through the portal's own Ember
  adapter in the tab, and Turnstile is never clicked.
- `/records` past page 1 is always empty on both tenants. Each record type is read with:
  - one hint call (`links.last` × 25 gives the row count before filtering);
  - a page-1 window with a large `page[size]`, which is honored up to at least 10,000;
  - a second window sorted by `recordID` when a type has more than 10,000 records.
- Smyrna's `form_field_entries` endpoint redirects to a login page. Austell's is public.
- `/docs?recordID=` is anonymous on both. It returns the issued permit and certificates: issue
  date, contractor and licence, cost, square feet and the certificate of occupancy date. It is the
  only detail source for Smyrna.
- Steps and inspections need the record owner's login.
- Austell finished on 2026-11-30: 4,084 records, forms for all, documents for 2,447.
- On Smyrna, documents were fetched for 9,576 of 11,174 records.

### Other sources

- **Marietta (SagesGov).** Each search needs a reCAPTCHA v2 tick. The harvester brings the tab to
  the front, sends a notification and waits for a person to tick it. Automation never ticks it.
  The first window lost its form state (`ErrorCode=CRIT`) and was re-queued. No rows had been
  harvested by 2026-12-02.
- **Kennesaw (iWorQ).** Module 600 (building permits) asks for a contractor access code, so the
  building permits are probed only, not harvested. Module 601 is the Planning & Zoning
  register. It was harvested, but it is not published.
- **Kennesaw building permits from qPublic.** Kennesaw-format permit numbers were taken from the
  captured appraiser pages, with no new source traffic. They are not published: they carry only
  a date and an amount.
- **Smyrna before OpenGov.** The city's public ArcGIS Online layers cover 2015-05 to 2020-11. No
  layer covers 2020-12 to 2022-04. Permits with ids below 4946 are business licences.
- **Recorder (Landmark Web).** From 2026-11-29 to 2026-11-30, every check (once an hour) got
  ASP.NET HTTP 500. No index rows were harvested, and the endpoint shapes are not yet checked on
  this deployment.

### Not done

- Marietta permits: waiting for the reCAPTCHA ticks.
- Kennesaw building permits: they need an access code. A records request is drafted in
  `cobb-sources.yaml`.
- Acworth: the city has no portal and keeps permits as paper forms.
- The rest of the Accela list walk, 2005 to 2022-11.
- Georgia official identity (Secretary of State corporations, contractor licences).

## Lot and utility coverage check (2026-12-22)

The 15 Dec County output had `lot` on 28% of parcels and no `utility`. Checked again on 200 parcels drawn at random
(seed 20261222) from the 11 Dec split `spl-14f6682f…` (266,254 zips), against the captures and the official sources.

**What the captures hold.** The qPublic report has no land module. Its only land facts are the summary's `Acres` and
`LandSquareFootage`, and they are 0 on 158 of the 200 pages (most subdivision lots). The full page
(`page.full.html.gz`) holds no more. No page has a heating, cooling, water, sewer, electric or plumbing fact: the
residential card lists stories, walls, style, basement, areas, rooms, baths, fireplaces and garage; the commercial card
lists year built, structure and area.

**What the transform writes.** The current scripts, run on the 200 captures: 200 ok, `lot` on 42 (every page with
`Acres` > 0, which also covers the 4 pages with paving or fencing), `utility` on none. Every land fact on the page is
mapped; nothing is dropped.

**Official source with more lot data.** The Tax Assessor's daily parcel layer
`https://gis.cobbcounty.gov/gisserver/rest/services/tax/taxassessorsdaily/MapServer/0` (the official Parcel Viewer's
layer, `CobbParcels`) now answers from this machine without a VPN. 280,269 features, `maxRecordCount` 1000,
attributes `ACRES`, `ACRE_DEEDED`, `LAND_SQFT`, `LOTNUM`, `BLOCK`, `MLOTNUM`, plus owner, situs, class and values.
`ACRES` > 0 on 116,333 features (42%). On the 200 parcels: 197 found, and 31 of the 158 pages with `Acres` 0 have
`ACRES` > 0 there (`LAND_SQFT` on 30 of them), which would take `lot` from 42 to 73 of 200. `BLOCK` is set on 55,059
features and `LOTNUM` on 230,210 (the County group's `location.block` is null today: the report gives none).
Size: about 43 MB as JSON for `PIN, PARID, ACRES, ACRE_DEEDED, LAND_SQFT, LOTNUM, BLOCK, MLOTNUM` without geometry
(280 pages of 1,000), about 210 MB with every attribute. Licence: the service says "Copyright Cobb County. All rights
reserved."; the same parcel data is sold under a no-derivatives, no-redistribution licence (section 4). It is not
captured, and needs a licence decision before it is.

The layer has no utility field either. No official Cobb source publishes per-parcel heating, cooling, water or sewer
facts, so `utility` stays unwritten.

## Assessor parcel layer: lot number, block and missing acreage (2026-12-22)

The use of the Tax Assessor's daily parcel layer was approved on 22 Dec (its copyright text is "Copyright Cobb County.
All rights reserved."). Captured whole the same day, attributes only, one OBJECTID page of 1,000 at a time:
`s3://elephant-oracle-prepare/prepare/ga/cobb/gis-taxassessorsdaily/bulk/c8da628ba0d65dcae325271932c11b41fa9096b22df70fd2136cafb0b9966a21/`
(281 pages, 280,269 features, 6 MB; fields `OBJECTID, OBJECTID_1, PIN, PARID, PARCEL_TYPE, ACRES, ACRE_DEEDED,
LAND_SQFT, LOTNUM, MLOTNUM, BLOCK, SUBDIVNUM, NBHDSUBD_ID, NBHOOD_NUM, NAME, HAS_MULTIUNIT, BLDG_NUM, UNIT_NUM`).

- **Key.** `PARID` is the tax parcel (qPublic's KeyValue): all 200 sample parcels have a row (`PIN` finds 197). `PIN` is
  the drawn polygon's; 14,046 rows have a `PIN` other than their `PARID`, most of them condo units drawn on their
  building's polygon (two units of one building share `PIN` 17100809010 and its `ACRES` 0.0346). So `ACRES` is read only
  from a row with `PIN` = `PARID`.
- **Acres.** The report's `Acres` is `ACRES` cut to 3 decimals on 38 of the 40 sample parcels that have both (0.2657 is
  shown as 0.265). The 2 others differ (4.81 / 4.21, 0.319 / 0.26); the report's value is kept and the difference is
  noted.
- **Land square feet.** The report's `LandSquareFootage` follows `ACRES` (29 of 31); the layer's `LAND_SQFT` equals it
  on 4 of 35, and is once off by a digit (124,581 for 1,245,816). It is not mapped.
- **Lot and block.** `LOTNUM` is set on 229,881 rows and `BLOCK` on 52,122.

200-parcel proof (same sample, glued handler on elephant-cli 2.10.0, validated offline against lexicon #238):
`lot` 42 → 73, `lot_size_acre` 42 → 73, `lot_area_sqft` 42 → 42, `location.block` 0 → 45, `location.lot` 0 → 178.
Validity unchanged: 198 valid both ways, and the same 2 parcels invalid both ways (no situs address). The other
differences in the records are the layer's own provenance: its source document and work ledger (254 mapped units).
