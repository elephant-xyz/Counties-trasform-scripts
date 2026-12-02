# Hillsborough County, FL (FIPS 12057): findings

Snapshot: 2026-11-26. Scope this session: discovery, readiness, permit raw collection, and a local pilot of about 25 parcels. No hash, CAR, upload, Atlas, Filebase, or Persist work was done.
Execution egress country: RO (ipinfo.io). The HCPA and FloridaGIO ArcGIS endpoints answered normally from this egress.

## 1. Appraiser portal
- HCPA (https://www.hcpafl.org/). This session used the public ArcGIS service `HCPA_Parcels_Daily` (FeatureServer layers 0 Parcels, 1 Land, 2 ExtraFeatures, 3 Exemptions, 4 Permits, 5 Owners), maxRecordCount 2000, as plain HTTP with no challenge.
- The parcel backbone is already published (Atlas group `county`, 526,958 properties, built from the FloridaGIO Florida_Statewide_Cadastral layer with CO_NO=39 and ASMNT_YR=2026). It was not re-mined.

## 2. Parcel identifier
- The published key is STRAP: 22 characters, for example `153323ZZZ000000000200A`. It is used for both `request_identifier` and `parcel_identifier`.
- HCPA FOLIO is 10 digits and zero-padded, for example `0000010000`. PIN is the punctuated display form (`A-23-33-15-ZZZ-000000-00020.0`).
- Permits (layer 4) carry both FOLIO and STRAP. No permit row has a blank STRAP or a blank FOLIO.

### Parcel count gap (readiness gate)
| Measure | Count |
|---|---|
| HCPA layer 0 count endpoint | 531,620 |
| HCPA layer 0 rows received (id-only pull) | 531,618 (daily layer drift) |
| Rows with a STRAP | 528,488 |
| Rows with a blank STRAP, PIN and site address (FOLIO present) | 3,130 |
| STRAPs shared with the published county group | 526,826 |
| STRAPs only in HCPA | 1,662 (DOR_C 0000:489, 0006:475, 0100:201, 9800:170, 0400:93, ...) |
| STRAPs only in the published group | 132 |
| Published county group | 526,958 |

The gap is 0.88%, which is under the 2% threshold. Causes:
- Blank-STRAP rows. These look like public-records-exempt parcels; most have DOR use 0100.
- Post-roll parcels and DOR use 0000, 0006 and 9800 rows that are missing from the 2026 roll.
- 132 roll parcels that have since been retired or combined.

The DOR roll stays the canonical denominator.

## 3. Permit sources
| Jurisdiction | Prefix | Vendor / portal (recorded, not scraped) | Layer 4 rows |
|---|---|---|---|
| Unincorporated | HC | Accela tenant HCFL | 735,726 |
| Tampa | TPA | Accela tenant TAMPA | 214,377 |
| Plant City | PC | MaintStar | 42,719 |
| Temple Terrace | TT | BS&A uid=3374 | 12,222 |
| IN OFFICE / FIELD / null | none | appraiser notes or legacy rows | 4 / 2 / 15 |

- Session source: HCPA layer 4 is the appraiser's mirror of each agency's feed. It is not proof that each municipal system is complete.
- Issue dates range from 1961-06-19 to 2026-12-28. Unincorporated also carries `EPC-*` rows, which are Environmental Protection Commission dock and shoreline permits.
- Prior publication used other services: Accela dashboard layers, 2018-2022 dashboard layers, and the Tampa PermitsAll layer.
- Tax bills (Grant Street, hillsborough.county-taxes.com) are blocked. robots.txt disallows all and there is a Cloudflare challenge, so the site was not accessed.

## 4. Field mapping (`property_improvement`, live lexicon)
| HCPA field | Lexicon field / handling |
|---|---|
| PERMIT_NUM | `permit_number` |
| `<prefix>:<num>` | `request_identifier`. Becomes `<prefix>:<num>:<STRAP>` when the number spans parcels or is already published (published convention). |
| ISSUE_DATE | `permit_issue_date`. All values are UTC midnight epoch ms, so the date is taken directly. |
| FINAL_DATE | `final_inspection_date` |
| PERMIT_TYPE | N maps to `improvement_action` New. D maps to `improvement_type` Demolition and `improvement_action` Remove. Other codes (Z, A, P, I, T, R) have no documented meaning and stay null. |
| STATUS | Codes C, P, A, M are undocumented. `improvement_status` is null. |
| Fixed values | `permit_required` true. `completion_date` and `contractor_type` null. |

- Lexicon gaps, kept only in the raw data (the class schema has `additionalProperties:false`): DESCRIPTION, EST_VALUE (an estimated value, not a fee), CO_DATE, PERMIT_TYPE, STATUS, AGENCY_ID.
- CONTRACTOR is free text with no license number (226,894 non-blank rows). Under the DBPR rule no company, person or license records and no contractor edges are written.
- Future dates: 7 ISSUE_DATE, 58 FINAL_DATE and 2 CO_DATE values are after 2026-11-26. They are kept and flagged.

## 5. Feasibility
- Layer 4: 503 pages of 2,000 rows at concurrency 2. Took 480.7 s wall time with 0 retries and 0 errors. Page latency was p50 about 1.35 s and p95 about 4.4 s. The gzipped size is 50 MB.
- Layer 0 id pull: 266 pages in 208.7 s, 0 errors, 7.7 MB.

## 6. Risks and open decisions
- PC numbering differs between sources. HCPA uses `MMYYNNNNN-MMYY`; the published set uses `MMYY-NNNNN`. A deterministic conversion was used for matching only.
- TT published numbers have no year, so matches against TT are candidates only.
- Conflicting new logical keys (same prefix, number and STRAP but different content) need an operator decision on the identifier: TPA 6,057 keys / 17,287 rows, HC 207 / 424, TT 33 / 66, PC 16 / 33.
- `improvement_type` is null for most rows. A description-keyword classifier would be an inference step and needs review before full conversion.
- elephant-cli is not installed here. The pilot was validated by a jsonschema fallback against the live lexicon.

## Permit code mapping v1 (2026-11-26)

HCPA does not document PERMIT_TYPE or STATUS in layer 4 (checked `_Documentation.doc` from downloads.hcpafl.org and the service metadata: no domains, no description). The operator approved an inferred mapping, derived from DESCRIPTION text across all 1,005,065 rows. A request for the official legend is drafted for HCPA Customer Service.

| PERMIT_TYPE | rows | inferred meaning | improvement_type | improvement_action |
|---|---|---|---|---|
| Z | 584,178 | minor trade work (re-roof, HVAC, plumbing) | null (mixed) | null |
| A | 222,186 | additions, alterations, remodels | GeneralBuilding | null |
| N | 134,268 | new construction | GeneralBuilding | New |
| P | 26,887 | commercial: signs, antennas, fire systems | CommercialConstruction | null |
| D | 16,690 | demolition | Demolition | Remove |
| I | 12,604 | pools, spas, screen enclosures | PoolSpaInstallation | null |
| R | 3,339 | foundation / sinkhole repair | GeneralBuilding | Repair |
| T | 4,871 | appraiser reviews ("Review for Sale Purpose"), not permits | excluded (2,626 after blank-number rows) | — |

STATUS: C → Completed, P → Permitted; A and M left null.

Other operator decisions (2026-11-26):
- A permit number reused on the same parcel is a different permit: request_identifier becomes `<prefix>:<num>:<STRAP>:<issue date>`, plus `:<OBJECTID>` if two rows still collide. Identical rows stay merged.
- 134 Temple Terrace candidates (same parcel, same sequence number as a published permit) count as already published and are not added.
- Existing 86,818 published permits are kept unchanged in the replacement archive.

Reconcile v1: normalized 999,504; excluded appraiser review 2,626; blank permit number 2,914; non-jurisdiction 21. New logical permits: HC 664,448, TPA 203,397, PC 39,894, TT 12,047 (total 919,786); 0 conflicting keys.
Pilot v1: 26 parcels, 343 permits, elephant-cli 2.0.0-alpha.0 (build 94db3af) validate 0 errors; local CAR (132 blocks) passed every check. Not uploaded.

## Parcel count after County v3 (2026-11-26)

- County v3: 528,620 properties = DOR 2026 roll 526,958 + 1,662 HCPA parcels created after the roll (HCPA_Parcels_Daily layer 0, team fl-statewide transform). Published via elephant-xyz/atlas PR 178.
- Every HCPA parcel with a public STRAP is included (528,488 of 528,488). Not publishable: 3,130 HCPA rows with no public STRAP or address (Fla. Stat. 119.071). Kept: 132 roll parcels retired since the roll.
- Official count stays 527,483 (FL DOR 2025 County Profiles, parcel-counts.csv) by operator decision; coverage 100.22%, above 100% only because the official count predates 2026 parcel growth (same treatment as Maricopa, meet-backfill-progress-report PR 158).

## Permit coverage per issuer (2026-11-27, team kit PR 463)
HCPA layer 4 is a secondary copy (appraisal-derived). Coverage estimated from issuer permit-number sequences and portal sample days:
- Tampa 2021+: trade permits (BTR) absent from HCPA after 2020 (530 rows in 2021, 0 after); building ~50%. Issuer: Accela TAMPA, minable (rate-limited, ~0.5 req/s). Harvest running (scripts/tampa_accela.py, raw/tampa_accela/).
- Unincorporated 2021+: HC-BTR 58-95%, HC-BLD 82-89% per year. Issuer: Accela HCFL, minable; holds nothing before 2021-01-19.
- Unincorporated 2005-2020: legacy-numbered permits ~71-77% per year (~145k missing). Issuer: County "Building Permits Reports" (https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports, 1995 to 2021-01-19). Blocked: no access from non-US addresses; from a US address every search (folio, permit number, street) returns HTTP 500 on 2026-11-27. Records request drafted for a bulk export.
- Tampa pre-2021: BTR ~81-94%, BLD ~75-82%. Plant City (MaintStar h8.maintstar.co/plantcityportal) and Temple Terrace (BS&A uid 3374) not yet measured.
- Tampa ArcGIS (arcgis.tampagov.net, US-only): PermitsAll 2,573 rows of currently active building permits only; not a historical source.
- Peers, permits per 1,000 parcels: Hillsborough 1,910; Volusia 3,176; Duval 8,436.

## Results (2026-12-02)

| Run | Atlas PR | Result |
|---|---|---|
| County and permits from the HCPA copy | 173 | Full sales history, exemptions, countywide permits |
| County v3 | 178 | 528,620 properties (every public parcel), 2,966,149 sales, 651,226 exemptions |
| Permits v3, issuer permits | 203 | 1,379,357 permits: HCPA copy plus Tampa Accela, County Accela and Plant City MaintStar |
| Permits v4, County old site, part 1 | 251 | 1,734,683 permits, adding 355,326 from the County Building Permit Reports site |

County old site (Building Permit Reports, 1995 to 2021-01-19):
- 645,421 permit numbers found by listing every street (`capture/county_legacy_streets.py`), then one page per permit (`capture/county_legacy_pages.py`). US addresses only.
- Pace: 0.8 s between requests per worker, two workers, about 7,000 pages an hour. 1.8 s for 30 minutes after any error or slow page, and every night 20:00 to 02:00 Florida time. Site-wide HTTP 500 outages began about 21:30 Florida time on 2026-11-29 and 2026-12-01.
- 2026-12-02: 482,702 pages fetched. 444,603 permits converted, 426,492 linked by the page's folio and 18,111 by exact address. 52,980 have no issue date; most are cancelled (never issued).
- Accela record pages (`capture/accela-pages-job/`): 90,479 permits whose address matched no single parcel, fetched on a second machine. They link existing permits to parcels and add no new permits.

Not obtained:

| What | Why |
|---|---|
| County permits 1990 to 1994 | Before the old site's range. Records request only |
| Temple Terrace permits from the issuer | BS&A Online terms restrict automated access. Covered by the HCPA copy meanwhile |
| Tax bills (Grant Street) | robots.txt disallows all and a Cloudflare challenge |
