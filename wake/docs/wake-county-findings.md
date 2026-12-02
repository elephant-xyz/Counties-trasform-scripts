# Wake County, NC: findings

Condensed from the mining work log (2026-11-26 to 2026-12-02). Counts are property-permit links in the published Atlas archive.

## Releases

| Version | Permits | Properties with a permit | % of all properties | Atlas PR |
|---|---|---|---|---|
| Published before us | 226,751 | 107,665 | 23.5% | — |
| v3 | 1,064,536 | 220,845 | 48.2% | #180 merged |
| v4 | 1,094,728 | 236,084 | 51.5% | #195 merged |
| v5 | 1,130,128 | 246,227 | 53.7% | #201 merged |
| v6 | 1,187,766 | 266,517 | 58.2% | #206 merged |
| v7 | 1,248,770 | 291,744 | 63.7% | #208 merged |
| v8 | 1,324,663 | 307,076 | 67.0% | #217 merged |
| v9 | 1,593,839 | 337,787 | 73.7% | #222 merged |
| v10 | 2,041,753 | 362,033 | 79.0% | #224 merged 11-29 12:03 |
| **v11** | **2,230,852** | **372,608** | **81.3%** | #227 merged 11-29 21:41 |
| **v12** | **2,257,040** | **378,040** | **82.5%** | #229 merged 11-30 06:02 |
| **v13** | **2,286,748** | **399,199** | **87.2%** | #244 merged 2026-12-01 |
| v14 | in progress (2026-12-02) | ~401,693 | ~87.7% | v13 + dated rows of recheck snapshot 20261201-0315 + dated rows of the dates-fill snapshot 20261202-0906 |

## Properties by town


| Town | All properties | Buildings (should have permits) | Land (vacant / common / other) |
|---|---|---|---|
| Raleigh | 153,596 | 136,666 | 16,930 |
| Unincorporated | 90,148 | 70,863 | 19,285 |
| Cary | 59,958 | 53,819 | 6,139 |
| Apex | 30,721 | 26,537 | 4,184 |
| Fuquay-Varina | 22,056 | 18,513 | 3,543 |
| Wake Forest | 20,763 | 18,105 | 2,658 |
| Holly Springs | 18,623 | 16,311 | 2,312 |
| Garner | 18,375 | 15,128 | 3,247 |
| Wendell | 10,682 | 7,819 | 2,863 |
| Knightdale | 10,336 | 7,483 | 2,853 |
| Morrisville | 8,168 | 7,106 | 1,062 |
| Rolesville | 6,964 | 5,013 | 1,951 |
| Zebulon | 6,223 | 4,900 | 1,323 |
| Angier | 1,169 | 751 | 418 |
| Durham | 372 | 317 | 55 |
| **Total** (incl. 5 in Clayton) | **458,159** | **389,332** | **68,827** |


## Challenges and how they were handled


| Challenge | Handling |
|---|---|
| Wake hosts geo-block non-US addresses | US VPN ; AWS us-east-1 for large files |
| `services.wake.gov` robots `Disallow: /` | One directed download per bulk file linked from wake.gov (D2); per-account pages never fetched |
| Filebase direct RPC drops big imports | AWS route: zstd → S3 → Lambda checks sha256 → `dag/import`; success judged by `pin/ls`. v9: the Lambda must read Filebase's reply before returning (two failed pushes) |
| County EnerGov portal refuses (401) above ~40 req/min | Single paced client (6 s, 300-request batches, 20-min rests); EC2 overnight runs; never parallel |
| Portal shows only 10,000 results per search; date filters ignored | Keyword is a word-prefix match: slice by 4-digit permit-number prefix (and letter prefixes); auto-split slices over the window |
| eSuite search rows give no dates and repeat permit numbers across types | Written without dates (D24/D27); rows recovered from saved pages and keyed by number + detail id (D29) |
| Garner SmartGov robots forbids `/Public/Report` | Exported PDFs by hand (D14) |
| Cary/Morrisville open data robots disallow downloads | Team member's live exports + Internet Archive snapshots where no live source exists (D21) |
| Raleigh / Morrisville EnerGov firewalls (403), Cary Click2Gov bot defense, Angier reCAPTCHA, Garner legacy lookup unreachable | Never bypassed (no VPN switching, proxies or browser automation past challenges). Raleigh's portal later answered normally and was harvested gently; others dropped or left for manual browser checks |
| Permits without a PIN | Strict rule D9 (address and point agree), calibrated 99.3–99.99%; address-only rule only for sources without points (Holly Springs, Garner, eSuite) |
| Condo units share the complex PIN | Unit-addressed permits linked to the named unit (Cary D32); the broader condo rule (D23) on hold |
| Laptop restart, SSO expiry, disk floor (40 GB) | Builds resumable from each step; re-signed in; superseded working folders deleted after each publish (approved) |
| Records requests | Not an option  |
| Lexicon changed mid-build; Atlas then required the latest lexicon | v11 first pinned to the v10 lexicon (D35); after Atlas #223 it is re-hashed under the latest one (D36). A pilot proved property and record IDs do not change (only the schema reference) |
| The v11 builder applied approved rules only to some towns | D34 unit links were fed only Raleigh (8.7% sample), Cary, Wake Forest, Morrisville; Cary D31, Morrisville round-2 D9 links and the county well permits were never read by a build script. Found by the per-town gap agents; all listed in §E for v12 |
| Old permits are simply not online | Each town's online records start somewhere between 1998 (Apex) and 2019 (Morrisville); older permits exist only on paper/legacy systems → 'No reachable source' in §C (~29,700 buildings) |




## Rules that hold for every Wake release

- Only permits with at least one real source date (application, issue, completion, final inspection) are added from 2026-12-02 on; undated rows are dropped before the build.
- A permit already dated on the same property in the previous release is not added again; a dated copy of a permit the previous release holds undated is added as a new record, so every earlier link stays (superset check).
- Permits without a PIN are linked only under the strict rule (address and point agree), calibrated at 99.3-99.99% on permits that have a PIN; address-only matching only for sources with no geometry.
- A condo complex PIN also carries unit properties; rows targeting a unit property are held out unless the unit-link step places them.
- Dates after the build's fetch day are not written; a row whose every date is later is dropped.
- Robots exclusions and bot checks are never bypassed; robots-disallowed hosts were used only under an explicit owner decision for that host.

## Data sources

### Used
| Group | Source | Link | Terms | Fetched |
|---|---|---|---|---|
| County | Published Wake county archive (from Wake GIS) | Filebase CID `bafybeigfgmn53hyot7pi7vopkpzblpp4d4lbguuymv4rqr445x422loc2m` | Wake GIS: free use and redistribution | 2026-11-26 |
| County | Wake GIS parcels (account-ID check, 104 new parcels) | https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0 | Same | 2026-11-26 (VPN) |
| County, Sales, Tax | Wake Tax real estate extract | https://services.wake.gov/realdata_extracts/RealEstData11252026.zip | Public download; NC public record | 2026-11-26 (VPN); sha256 `16c64f9f…1a19b` |
| Sales | Qualified Sales, past 24 months (live) | https://services.wake.gov/realdata_extracts/Qualified_Sales_Past_24Months.xlsx | Same | 2026-11-26 (VPN); sha256 `fe56c562…0c5a12` |
| Sales, Tax | Roll file, Dec 2023 (tax year 2023) | https://services.wake.gov/realdata_extracts/Real_Est_Data_Final_Dec2023.xlsx | Same | 2026-11-26 (AWS); sha256 `7762d75a…7486` |
| Sales, Tax | Roll file, Nov 2019 (tax year 2019) | https://services.wake.gov/realdata_extracts/Real_Est_Data_Final_Nov2019.xlsx | Same | 2026-11-26 (AWS); sha256 `81515f84…e2d3` |
| Tax | Tax Bill File (tax year 2026) | https://services.wake.gov/collection_extracts/Real_Estate_Full853_11242026.zip | Same | 2026-11-26 (VPN); sha256 `3b451bf0…3eca` |
| Reference | Data-files pages | https://www.wake.gov/departments-government/tax-administration/data-files-statistics-and-reports/real-estate-property-data-files · https://www.wake.gov/departments-government/tax-administration/data-files-statistics-and-reports/real-estate-tax-bill-files | — | — |
| Reference | Record layout PDF | https://s3.us-west-1.amazonaws.com/wakegov.com.if-us-west-1/s3fs-public/documents/2020-10/Record%20Layout.pdf | — | — |
| Permits | Raleigh building permits and Cary permit applications (already published) | Carried unchanged from the published archive `baguqeerabnot7s7…` | As published | — |
| Permits | Wake County Building Permits | https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/BuildingPermits/FeatureServer/0 | CC BY 4.0 | 2026-11-26 |
| Permits | Raleigh trade permits ("Permits Other Than Buildings") | https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Permits_Other_Than_Buildings/FeatureServer/0 | Open Raleigh Data Policy | 2026-11-26 |
| Permits | Holly Springs monthly permit reports and solar workbooks | https://hollyspringsnc.gov/760/Monthly-Reporting (DocumentCenter/View/54152–55581) | **No licence stated** (public town documents) | 2026-11-26 |
| Permits | Apex certificates of occupancy | https://services1.arcgis.com/nry3yyvaEfskMEXA/arcgis/rest/services/CO_Layer_FY2122/FeatureServer/0 | No-warranty disclaimer, no licence | 2026-11-26 |
| Permits (v5) | Town of Holly Springs monthly "Permits Issued" reports, older months: Jan–Nov 2023 and Dec 2024–Oct 2025 (22 XLSX, 22,477 rows) | https://www.hollyspringsnc.gov/DocumentCenter/View/41458 … /54041 (one URL per file, with month and sha256, in `track-b/holly-springs/SOURCES.md`; IDs found on archived copies of https://www.hollyspringsnc.gov/760/Monthly-Reporting) | Public town documents, no licence stated; robots.txt allows /DocumentCenter | 2026-11-27 (team member) |
| Permits (v5) | Town of Cary "permit-applications", XLSX export by a team member (88,722 rows, sha256 `0877fe59…2c64`) | https://data.townofcary.org/explore/assets/permit-applications/ (export: …/api/explore/v2.1/catalog/datasets/permit-applications/exports/xlsx) | CC0 (same dataset as the published Cary permits) | 2026-11-27 |
| Permits (v5) | City of Raleigh "Building Permits", XLSX export by a team member (185,261 rows, sha256 `4d721c0f…4b3e`); each record cites the layer by OBJECTID | https://data-wake.opendata.arcgis.com/datasets/bdfad82b15344d37beb28d7f90b6c4be · https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0 | Open Raleigh Data Policy (same layer as the published Raleigh permits) | 2026-11-27 |
| Permits (v5) | Wake County "Building Permits", XLSX export by a team member (166,389 rows, sha256 `ddf38685…4460`); same records as the layer used since v3, which each record cites | https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/BuildingPermits/FeatureServer/0 | CC BY 4.0 | 2026-11-27 |
| Permits (v6–v8) | Town eSuite Public Search portals, search results only (number, type, status, address), no detail pages: Apex, Fuquay-Varina, Wake Forest | https://secure.apexnc.org/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx · https://esuite.fuquay-varina.org/esuite.permits/AdvancedSearchPage/AdvancedSearch.aspx · https://eutil.wakeforestnc.gov/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx | Public search, no login; robots.txt 404; 1 request / 2 s per site | 2026-11-27 (harvest running) |
| Permits (v6–v8, street searches) | Wake County EnerGov Self Service (tenant "Wake County Permits", 523,109 permits incl. legacy D/M/trade permits), searched by street for properties still without permits | https://wakecountync-energovpub.tylerhost.net/apps/SelfService#/search?m=1&fm=2 | Public search, no login; robots.txt 404. Returned HTTP 401 at 20 parallel workers (stopped); resumed at 3 workers after a 40-minute pause | 2026-11-27 (running) |
| Permits (v4) | Town of Garner SmartGov public report "Permit Detail Statistics" (report Id `dedc5f0b-f39b-47e9-8b83-ab1101407076`), one PDF per year 2005–2026 (2023 per quarter; 2026 = 01/01–11/30) | https://twn-garner-nc.smartgovcommunity.com/Public/Report/RunReport?Id=dedc5f0b-f39b-47e9-8b83-ab1101407076&START%20DATE=01%2F01%2F2024&END%20DATE=12%2F31%2F2024&… (exact URL per file: `track-b/garner/EXPORT-LINKS.md`) | Public report; no licence stated. **Manual browser export by a team member**; robots.txt disallows `/Public/Report`, so nothing was fetched automatically | 2026-11-27; sha256 per file in `track-b/garner/parse-receipts.json` |
| Permits (v9) | Town of Cary permit-applications and permit-inspections, Internet Archive snapshots 2013–2018 (D21) + team live exports | https://web.archive.org/web/*/data.townofcary.org/* | Public archive; robots-checked, ≥7 s apart | 2026-11-28 |
| Permits (v9) | Town of Morrisville tom_permit_data (open data, team export + archive) | https://opendata.townofmorrisville.org/explore/dataset/tom_permit_data | Open data | 2026-11-28 |
| Permits (v9) | Wake County EnerGov Self Service, FULL search by permit-number prefix (523k permits) | https://wakecountync-energovpub.tylerhost.net/apps/selfservice | Public portal; one paced client, never parallel | 2026-11-28 |
| Permits (v10–v11) | City of Raleigh EnerGov Self Service (tenant RaleighNCProd), full search by permit-number prefix: 1,464,995 of 1,670,061 reached (rest = P25) | https://raleighnc-energovpub.tylerhost.net/apps/selfservice | Public portal; one paced client | 2026-11-28 → 11-29 |
| Permits (v10) | Town of Holly Springs old eSuite 2009–2021 (search rows) | https://esuite.hollyspringsnc.us/eSuite.Permits/ | Public search; one client | 2026-11-28 |
| Permits (v10–v11) | Town of Apex eSuite 1998–2006 by each property's address; Fuquay-Varina eSuite HISTORY + legacy trade types (harvest still running for v12) | https://secure.apexnc.org/eSuite.Permits/ , https://esuite.fuquay-varina.org/esuite.permits/ | Public search; one client per host | 2026-11-28 → |
| Permits (v12) | Town of Cary monthly "Permits Issued" PDF reports, Apr 2011–Jun 2013, Internet Archive copies (106 PDFs, D39) | https://web.archive.org/web/*/townofcary.org/Assets/Inspections* | Public archive; robots checked; 8 s apart | 2026-11-29 |
| Permits (v10) | Durham County inspections / certificates of occupancy (Wake parcels on the county line; lot rule D30) | https://services2.arcgis.com/G5vR3cOjh6g2Ed8E/arcgis/rest/services/Inspections | Open data | 2026-11-28 |
| Per-source counts | v11 permit links and properties per town and source | Coverage summary §G (`track-b/work/summary-v11/town-sources.json`) | — | — |

All Wake data is public record under NC law: https://www.wake.gov/disclaimers

### Checked, not used
| Source | Link | Why not |
|---|---|---|
| Per-account pages (Deeds tab, Sales tab, bill history) | https://services.wake.gov/realestate/ and `/ptax/` | robots.txt `Disallow: /`. The Sales tab shows only neighbourhood comparable sales |
| Register of Deeds index | rodcrpi.wake.gov | No bulk export; per-document search |
| Qualified Sales, 2025 Wayback copy | web.archive.org capture of the same URL | Not an official source (D3) |
| Delinquent tax file | services.wake.gov/collection_extracts/Real_Estate_Delq853_* | Delinquent only; the 2026 file covers more |
| Residential reports 2023–2026 | wake.gov data-files page | Single-family only, no tax year, no sales |
| Physical address file | services.wake.gov/realdata_extracts/PhyAddr_TabDelmTxtFile.zip | Not checked yet (could resolve unit addresses) |
| maps.wake.gov Inspections | maps.wake.gov | No permit layer |
| Town permit portals | Apex eSuite / Tyler MyServices, Wake Forest Geocivix, Fuquay-Varina eSuite, Morrisville EnerGov, Holly Springs CityView (Garner SmartGov: used through the manual export) | Login, account, timeout or firewall (§5) |
| Town project-level layers | Apex Development, Wake Forest Active_Developments, Morrisville Development_Projects, Garner Active_Development_Projects, Fuquay-Varina "What's Coming" | Projects, not permits |
| NC OneMap | nconemap.gov | No permit data |
| Wake County EnerGov portal **export** button | https://wakecountync-energovpub.tylerhost.net/apps/SelfService | The export file has no permit data (team member checked); the portal's search API is used instead (above) |
| Wake County EnerGov advanced permit search | …/api/energov/permits/search/criteria | Not enabled on this portal |
| 13 Wake County permits filed 25–26 Nov 2026 in the team member's export | — | Not yet in the layer v5 cites; added at the next layer refresh |
| ReportAll USA (for sale) | https://reportallusa.com/store/north-carolina/37183 | $200, third party; logged, not bought |
| Register of Deeds copies (for sale) | wake.gov Register of Deeds fees | $5 for the first page, $2 for each further page; not bought |

### 6a. Permit coverage per jurisdiction (v4, team kit PR #463 format)
Jurisdiction = the parcel's municipality in Wake GIS (`CITY_DECODE`; empty = unincorporated). Parcels = GIS parcels in it. Every catalogued source is the issuing authority (`source_role: primary`); no secondary copy is used. Peer median of the fully covered jurisdictions: **1,114 permits per 1,000 parcels**; flag = more than 50% below it (under 557), or history starting after the issuer's earliest record.

| Jurisdiction | Issuer (source) | Role | History start | Permits (v3 → v4) | Per 1,000 parcels (v3 → v4) | Licence / fee | Flags |
|---|---|---|---|---|---|---|---|
| Raleigh | City of Raleigh (building, published; trade layer) + Wake County | primary | 1975 | 826,801 → 826,850 | 5,906 → 5,906 | no licence; fee on 127,146 | — |
| Unincorporated | Wake County (+ town ETJ permits: Garner 3,153, Apex, Cary, Holly Springs) | primary | 1974 | 117,776 → 120,929 | 1,310 → 1,345 | no licence; fee on 84,142 | — |
| Cary | Town of Cary (published) | primary | 1983 | 71,974 → 71,978 | 1,254 → 1,254 | no licence; fee on 1,022 | — |
| **Garner** | **Town of Garner SmartGov (manual export)** + Wake County | primary | issuer 2005 (records from 1985 via Wake County) | **450 → 27,416** | **24.7 → 1,507.5** | no licence; no fee in the Garner report (350 Wake County rows have one) | **cleared** (was 98% below peers) |
| Wendell / Knightdale / Rolesville / Zebulon | Wake County Inspections (delegated) | primary | 1982–83 | 37,480 → 37,487 | 1,078–1,114 | no licence; fee on most | — |
| Apex | Wake County + Apex certificates of occupancy | primary | 1984 | 5,555 → 5,566 | 184 | no licence; fee on 304 | **flag: 83% below peers**; building permits blocked |
| Holly Springs | Holly Springs monthly reports (Nov 2025+) + Wake County | primary | issuer Nov 2025 | 3,334 → 3,335 | 181 | no licence; fee on 203 | **flag: 84% below; starts after the issuer's history** |
| Wake Forest | Wake County only | primary | 1986 | 436 | 22 | — | **flag: 98% below**; portal needs login |
| Fuquay-Varina | Wake County only | primary | 1984 | 435 → 436 | 20 | — | **flag: 98% below**; portal needs an account |
| Morrisville | Wake County + Cary (published) | primary | 1985 | 270 | 35 | — | **flag: 97% below**; firewall 403 |
| Angier, Durham, Clayton (parts in Wake) | Wake County | primary | 2000+ | 25 | — | — | towns mostly outside Wake |

- **Minable issuers not yet harvested:** none known. Apex, Holly Springs (before Nov 2025), Wake Forest, Fuquay-Varina and Morrisville are `unavailable` (login, account, timeout, firewall or locator form) and stay visible here; they need a records request or a town export (§8).
- **Availability: `supported_partial`** (not `supported_full`) until those five are covered.
- Files: `track-b/work/full-v4/coverage-by-jurisdiction.csv` and `…-source.csv` (v3: `track-b/work/v3-records/coverage-by-jurisdiction-v3.csv`).

### Upload to Filebase (Stage 2)
- **Method:** Filebase Kubo RPC `dag/import` with `pin-roots=true`. Success is judged by `pin/ls` (recursive), not by the HTTP reply, because Filebase often holds or drops that reply on big imports.
  - `elephant-cli upload` sent the permits CAR but never got Filebase's reply, so it was stopped by hand once the root showed as pinned.
  - S3 multipart `import=car` (Atlas's own path) stalled twice while teammates were uploading into the same shared bucket. Only our own two partial uploads were aborted.
