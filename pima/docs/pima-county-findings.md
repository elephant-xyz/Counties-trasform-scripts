# Pima County, AZ appraisal transform findings

County `pima`, FIPS 04019. Transform: scripts mode under `counties/pima/transforms/`
(`data_extractor.js` does the mapping; the four other scripts are the empty files scripts
mode requires; `pimaUseCodes.js` is the Assessor use-code table). Coverage proof:
`node counties/pima/coverage.mjs <capture.zip>...`.

## Source and request

- One POST per parcel, `counties/pima/flow.json` (multi-request flow, key `ParcelDetails`):
  `https://www.asr.pima.gov/AssessorSiteData/api/get/parceldetails`, JSON body
  `{"parcel": "<parcel_id>", "taxyear": 2027}`. The server answers 520 without a
  User-Agent, so the flow sends one; the transform writes only `method`, `url`, `json` and
  `headers.content-type` into `source_http_request`.
- The flow URL had a trailing slash. The lexicon's URL pattern rejects an empty last path
  segment, so the flow now calls the URL without it; the server returns the same response
  for both.
- Scripts mode is used because a multi-request capture is JSON (`input.json` in the
  scripts' working directory) with no `captures.json`, which Transform v2 handlers need.
- The seed's own request comes from `PREPARE_URL_TEMPLATE_PIMA`, `PREPARE_METHOD_PIMA` and
  `PREPARE_JSON_TEMPLATE_PIMA`: `prepare` refuses a seed without `source_http_request`.
- Use codes map through the Assessor's secondary property type (Spt) from
  `https://www.asr.pima.gov/Downloads/Data/Reference/UCodes.zip` (2010 codes; every one of
  the 619 codes in `seeds/pima.csv` is in it).

## Validation

Elephant CLI 2.0.0-alpha.0, commit `94db3af645d575a43462f3249978415585a271f0`, manifest
`https://lexicon.elephant.xyz/api/manifest` (County `bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq`,
Seed `bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu`).

- Each of the 15 samples, captured fresh with `prepare` and the flow: 2 data groups, 0 errors.
- The 15 as one directory: 15 of 15 succeeded, 0 error rows.
- `hash` → 15 properties, 77 blocks; `validate` on the CAR: every check passed (integrity,
  root, index, graph, lexicon, orphans).
- `export-tables`: 28 tables. Row counts equal the records written, with one expected
  difference: 55 `sales_history` files hash to 44 records (and 44 `property_has_sales_history`
  rows) because same-day transfers with no price on one parcel are byte-identical; all 55
  deeds stay distinct.

| table | rows | table | rows |
|---|---|---|---|
| properties | 15 | property | 15 |
| address | 28 | parcel | 15 |
| lot | 15 | tax | 90 |
| sales_history | 44 | deed | 55 |
| person | 12 | company | 6 |
| structure | 7 | utility | 7 |
| layout | 11 | property_improvement | 46 |

The CLI's scripts mode also writes `relationship_property_deed_<n>.json` and
`relationship_property_parcel.json` for every deed and parcel; no root references them and
validate and hash ignore them.

## Samples and coverage

Coverage counts every non-empty leaf of the response: found in the output, read to derive
an output value (use code, codes mapped to enums, owner names parsed into people), or a
lexicon gap. No extractor bugs (class a) or capture gaps (class b) remain. "Found" matches
values, so a common value such as `1` can match a different field.

| parcel | type | extracted / total | found | derived | gap | bugs |
|---|---|---|---|---|---|---|
| 12102002C | commercial | 163/355 | 149 | 14 | 192 | 0 |
| 121071970 | condo/townhome | 124/256 | 103 | 21 | 132 | 0 |
| 122124050 | exempt/government | 110/223 | 98 | 12 | 113 | 0 |
| 129051360 | industrial | 98/277 | 86 | 12 | 179 | 0 |
| 13211007B | mobile home | 117/335 | 99 | 18 | 218 | 0 |
| 120085190 | multifamily | 96/272 | 84 | 12 | 176 | 0 |
| 133020560 | other | 106/238 | 84 | 22 | 132 | 0 |
| 120084120 | single family | 96/197 | 77 | 19 | 101 | 0 |
| 120085630 | vacant | 73/231 | 64 | 9 | 158 | 0 |
| 102020130 | multi-situs | 412/1238 | 347 | 65 | 826 | 0 |
| 10103002U | letter-suffix parcel | 142/329 | 110 | 32 | 187 | 0 |
| 101016270 | no situs | 54/130 | 49 | 5 | 76 | 0 |
| 101233970 | Tucson single family | 87/218 | 69 | 18 | 131 | 0 |
| 101234340 | Tucson single family | 108/220 | 85 | 23 | 112 | 0 |
| 219196610 | Oro Valley single family | 139/274 | 115 | 24 | 135 | 0 |

`county_jurisdiction` and `county_name` are not written (see the first gap).

## Lexicon gaps

These stay in the raw capture (`capture.zip`). The lexicon's classes all set
`additionalProperties: false` and none has `source_payload`, so a `source_payload` key fails
validation; nothing is written there.

- `county_name` (address) and `county_jurisdiction` (unnormalized_address): the enums have
  no `Pima`. Writing it fails validation, so no Pima record names its county.
- `SITUS[1..n]`: `property_has_address` holds one address; parcel 102020130 has 22.
- `Mailing.ParcelOwner` when the parcel has no mailing address and no transfer (101016270,
  `PIMA COUNTY`): owners link only through `person/company_has_mailing_address` and
  `sales_history_has_person/company`, so the owner is not written.
- `NoticedValuationData[]`: `LegalClass`, `ClassDesc`, `Ratio`, `CurrentLimit` (Limited
  Property Value), `ValuationId`, `TaxArea`, `ParcelUse`, `UseCodeDesc`.
- `PropertyInfo`: `Publication`, `TaxYear`, `Docket`, `Page`, `Sequence`, `Map`, `Plat`,
  `Tract`, `Census`, `GroupCode`, `FileID`, `LastChange`, `SectionMod`.
- `SalesInfo[]`: `ParcelCount`, `PropertyType`, `TimeAdjustedValue`, `Cash`,
  `ValidationCode`, `ValidationId`.
- `RecordingInfo[]`: `Vesting`; recordings that are not deeds (`DEEDTR`, `AFF`, `SCRIVE`).
- `ValuationArea`: `DorMarket`, `X`, `Y`, `Elevation`, `TaxArea`, `SubID`, `LandSubArea`,
  `Nbhd`, `EcoDistrict`, `District`, `DistrictSupervisor`, `ObliqueMapLink`, `PimaMapLink`.
- `Appraiser.Name`, `Appraiser.Phone`.
- `ResidentialChar`: `SFRCONDO`, `COMPLEXID`, `INSPECTION`, `CLASS`, `ROOMS`, `QUALITY`,
  `CONDITION`, `GARAGECAPACITY`, `MAIN`, `CONTROL`, `ACTUAL`, `LASTACTION`, `VALUATIONCODE`,
  `APPLICATION`, `ENHANCEMENT`, `ADJUSTMENT`, `CountyWideParcelFactor`, `Age`.
- `ResidentialAddition[]` (empty in all samples).
- `PermitInfo[]`: `City`, `Value`, `SqFt`, `SubDivision`, `FirstInspectionDate`,
  `LastInspectionDate`, `ProcessedDate`, `PercentComplete`, `Description`; assessor work
  items `SPEC`, `PET`, `SALE` are not improvements and are not written.
- `MobileHome[]`: `AffixYear`, `Length`, `MakeModel`, `Parcel`, `Recording`, `RemoveYear`,
  `Serial`, `Width` (`BuiltYear` is mapped).
- `TylerCommercialDetail`, `TylerCommercialComponentDetail`, `TylerCommercialSummary`,
  `TylerResidentialDetail`, `TylerResidentialComponentDetail`, `TylerYardCards`,
  `TylerYardCardDetails`: cost-approach cards (RCN, RCNLD, depreciation, sections,
  components, yard items); year built, effective year, living area, total square feet and
  units are mapped.
- `Notes[]`, `AppealsClaims[]`, `PrevNext`, `IsUnitary`, `NovReturned`, `CommercialSummary`.

## Unmapped codes

The transform leaves these fields empty and prints `unmapped <field> <value>`; Elephant
CLI 2 does not surface script stderr, so `coverage.mjs` collects them.

| field | value | samples | why |
|---|---|---|---|
| `ResidentialChar.COOL` | `Refrigeration` | 6 | central or window unit not stated |
| `ResidentialChar.COOL` | `Evaporative` | 1 | no evaporative cooler in the enum |
| `ResidentialChar.GARAGE` | `Garage` | 5 | attached or detached not stated |
| `RecordingInfo.RecordType` | `DEED` | 2 | generic deed; the deed is written without `deed_type` |
| `PermitInfo.Construction` | `COTH` | 1 | mixed uses (holiday sales, cell site, C of O) |

Mappings added from the sample descriptions: permit `SNEW`, `SADD`, `SALT`, `CADD`, `CALT`,
`CTI`, `CDMO`; deed `WTDEED`, `QCDEED`, `JTDEED` and the sale's `DeedType` text; heat
`Forced`; walls `8in Stucco`, `Framed Wood`; roofs `Asphalt`, `Prepared Roll`, `Built Up`,
`Metal`, `Tile`; all 73 Assessor secondary property types except 91, 94, 95, 96 and 99,
whose parcels get `property_usage_type` null with a warning (96 sets `build_status`
`UnderConstruction`).

## Smoke run

Job `smoke-pima-20261128`, `npm run enqueue -- --county pima --job smoke-pima-20261128
--seed seeds/pima-smoke.csv` (120084120 single family, 12102002C commercial, 121071970
townhome): 3 ready, 0 dead, 0 invalid, 0 failed; 0 validate findings each; data groups
County and Seed; 1.6 to 2.6 s from seed to `ready.json`; eligibility `false` under
`__NONE__`.

## Pilot pilot-20261128 (2026-11-28)

- Seed `seeds/pima-pilot.csv`: 26 parcels across single family, condo/townhome, vacant, commercial, industrial, multifamily, mobile home, exempt and other use codes.
- Enqueued with `npm run enqueue -- --county pima --job pilot-20261128 --seed seeds/pima-pilot.csv --cap 6` (scope `pima-appraisal`, cap 6; CONCURRENCY_PREPARE_PIMA=24).
- Result: 26 ready, 0 dead, 0 invalid, 0 failed; 0 validation error rows. Strict reconcile passed every gate.
- Timing: all 26 captured within 8 seconds at cap 6 (about 3.2 parcels per second, about 1.9 s per parcel). Projected full run of 444,698 parcels at cap 6: about 38 hours, under the 48-hour feasibility gate. No 520, 429 or challenge responses seen.
- `county_name` is omitted until elephant-xyz/lexicon#212 (every US county in the county enum) is live.

## Permit sources (research 2026-11-28, no harvest)

Pima has 8 permitting authorities, matching the county's own count of five municipalities
and two tribal nations plus unincorporated Pima County. Federal enclaves, the state's
manufactured-housing office and the Tohono O'odham lands outside Pima are not counted
(reasons in `pima-sources.yaml` → `permits.not_counted`). South Tucson buys building-code
services from the County under a 2023 intergovernmental agreement but still issues its own
permits.

Five authorities have a usable public online source; South Tucson is blocked by reCAPTCHA
and has no history before 2026-03-02; the two tribal nations have no online source and
need a records request. All eight stay `excluded` for this appraisal-only run.

| Authority | Best source | Parcel search | History seen | Blockers |
|---|---|---|---|---|
| Unincorporated Pima | Accela `PIMA` | yes | 1995 (legacy PMSHIST rows); permit cards before ~1998 by address | default window 20 years |
| Tucson | ArcGIS bulk: `PDSD_PERMITS_ALL` (657,156 rows, 1992-10 to 2022-10, no parcel) and `PDSD_ResidentialBldg` / `PDSD_CommercialBldg` (EnerGov, parcel field); PRO by parcel | yes | 1992 bulk; microfiche to the mid-1950s by request | none |
| Marana | eTRAKiT (legacy) + CityView (current) | yes | 2002 | eTRAKiT caps a search at 100 rows; plain curl gets 403 |
| Oro Valley | SmartGov | yes | 2012 on sample; earliest unknown | none |
| Sahuarita | Accela `TOS` | yes | unknown | date-only searches return nothing |
| South Tucson | iWorQ | no (address) | 2026-03-02 | reCAPTCHA v3 rejected the search |
| Tohono O'odham Nation | records request | no | unknown | no online source |
| Pascua Yaqui Tribe | records request | no | unknown | no online source |

Secondary copies, for discovery only: PAG's `perm_all` (2000-01 to 2009-06, all
jurisdictions, parcel field) and the Assessor's `PermitInfo[]` already in the appraisal
capture.

Data traps found: `PDSD_PERMITS_ALL` has 220 rows dated 1810-04-28 (a sentinel), 7 dated
after 2026 and 163,602 with no issue date. All of them are `invalid_quarantined` or
`unknown`, never anchors. Marana's CityView shows migrated rows as "Legacy" types.

Method: `../../reference/permit-source-discovery.md`.
