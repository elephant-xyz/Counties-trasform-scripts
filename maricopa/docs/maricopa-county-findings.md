# Maricopa County, AZ: findings

Mined 2026-11-23 to 2026-12-02. Sources are listed in `maricopa-sources.yaml` and
`maricopa-permit-sources.yaml`. The denominator throughout is the Assessor's 2025 Abstract (FCV for Bond
Purposes): 1,740,754 real property parcels. The 2026 abstract was not posted (404 on 2026-11-23).

## County

Source: the Maricopa County Assessor's free bulk files (ArcGIS Hub items, no form, login or fee), one GET each.

| | Count |
|---|---|
| Parcels on the Secured Master (file modified 2026-11-18) | 1,762,180 |
| Live GIS layer (Parcel_Data_View, 2026-11-23) | 1,742,671 (0.11% above the abstract) |
| Published (Atlas 171, republished in Atlas 209) | 1,762,180 properties |
| Structures | 1,426,750 |
| Parcel geometry | 1,760,962 |
| Properties with no situs address on the roll | 115,194 |

- The group is seeded from the Secured Master, one row per APN, not from GIS. Geometry is joined by APN.
- Converted in 18 parcel-ordered parts of 100,000, then merged into one archive: 35.6 million blocks, largest
  block 1.8 MB. Tables: 1,762,180 property rows, 1,762,180 distinct property IDs.
- Not written: owner and mailing names, grantor and grantee people, rental registration, commercial and
  apartment components. Deed types are mapped only for WD, SD, QD and TD.
- The Data Downloads page links a Commercial Purpose request form. Decision 2026-11-23: proceed without it
  and use only the freely downloadable files. None of the files used was gated.

## Sales

| | Count |
|---|---|
| Sales Affidavits file | 897,490 parcels, one row each (the last recorded affidavit), sale years 1926-2026 |
| Properties with a sale, Atlas 171 (affidavits only) | 896,910 |
| Roll deeds added as the only sale (Atlas 209) | 808,764 |
| Roll deeds added as a second sale | 2,951 |
| Roll deeds equal to the affidavit already held | 887,305 |
| Roll deeds skipped | 51,315 plat recordings, 11,834 without a valid date, 11 older than the affidavit |
| Properties with a dated sale, Atlas 209 | 1,705,674 of 1,762,180 (1,708,625 sales) |

- The affidavit file keeps only the latest affidavit per parcel, so this is not a multi-sale history. The second
  source is the last recorded deed on each Secured Master row.
- A roll sale price is used only when the roll's sale month equals the deed month.

## Tax

- Secured Master values are valuation year 2027 (limited property value 5% above the live layer's 2026 values).
  A tax record is on all but 1 property.
- 2026 values: fetched from Parcel_Data_View on 2026-11-30 (`capture/county/fetch-pdv2026.mjs`) and written by
  the transform as a second tax record. A 300-property sample was converted. Not published: waiting on the
  decision whether to add calculated tax from the county rate tables and rebuild once.

## Permits

26 source labels: 12 cities, the county and the state well registry. No countywide permit source exists.

| Build | Permits | Properties | Share of 1,740,754 |
|---|---|---|---|
| Atlas 171 (v2) | 1,565,231 | 544,884 | 31.3% |
| Atlas 226 (v3) | 1,878,381 | 649,468 | 37.3% |
| Atlas 241 (v4) | 2,131,822 | 739,295 | 42.5% |
| Atlas 243 (v5, build b) | 2,263,355 | 758,539 | 43.6% |
| Atlas 256 (v6) | 2,345,105 | 789,843 | 45.4% |
| Atlas 261 (v6 transform, v7 source cut; open on 2026-12-02) | 2,362,713 | 794,331 | 45.6% |

Permits per source in the v7 build:

| Source | Permits |
|---|---|
| Phoenix (PDD export) | 1,076,338 |
| Scottsdale (permits table) | 270,666 |
| Mesa (open data) | 152,837 |
| Gilbert | 145,855 |
| Maricopa County weekly reports | 132,630 |
| Maricopa County unincorporated (layer) | 102,567 |
| Goodyear (Accela) | 81,519 |
| Chandler (Accela) | 78,618 |
| Peoria (Accela history) | 72,387 |
| Scottsdale (My Neighborhood permits layer) | 68,559 |
| Buckeye | 50,452 |
| Glendale (Internet Archive reports, three sets) | 32,806 |
| Tempe (hub layer) | 19,347 |
| Mesa (permit submittals log) | 16,441 |
| Surprise (Internet Archive reports) | 11,417 |
| Avondale (Internet Archive reports) | 9,951 |
| State well registry | 5,989 |
| Tempe (ePermits) | 5,945 |
| Maricopa County (permit history points) | 5,860 |
| Phoenix (planning permits layer) | 5,396 |
| Mesa (building inspections) | 5,368 |
| Scottsdale (certificates of occupancy) | 4,807 |
| Peoria (GIS layer) | 3,844 |
| Tempe (Internet Archive reports) | 3,114 |

v7 build totals: 2,604,054 permit rows read after 160,160 rows were skipped as not work on a property;
2,370,066 linked to exactly one parcel (91.0%); 233,988 left out because no rule named exactly one parcel;
7,353 dropped by the build b rules (2,792 linked by the address-also rule, 4,561 county permit-history
records that are not construction: Notice of Transfer 3,857, Well 282, Onsite Soil Investigation 204,
Ownership Change 157, PND Review 61).

- Every update was compared with the published build: Atlas 261 keeps 2,345,104 of the 2,345,105 published
  (parcel, request identifier) pairs and adds 17,609. The one change is Phoenix permit `2601149`, which
  becomes `2601149@Phoenix` because a new Peoria permit has the same number.
- Every permit parcel is a parcel of the County group with the same property ID. No contractor rows.
- Hash: 3,999,710 blocks, 13 data groups over 1 MiB not packed, largest block 1,835,016 bytes.
- Known remaining non-construction records after Atlas 243: 378 county floodplain "Clearance Review" and
  "CLOMR/LOMR" records.

### Linking

- Exact APN in the Secured Master first. No free table of retired APNs exists, so permits with a retired or
  blank APN are linked by exact normalised site address to exactly one situs address in the issuer's postal
  cities, with the ZIP agreeing.
- v4 added three rules, each requiring exactly one parcel: bare address, retired parcel base, street name one
  edit away; and a point-in-parcel join for sources with coordinates (a coordinate shared by more than 3
  addresses is not used).
- v5 added a relink of unjoined permits through county address points (all matching points inside one parcel).
  The "address-also" rule was dropped in build b because it could put one permit on two parcels.
- Phoenix: 45,485 rows with a blank parcel have no address, subdivision or lot in the export and cannot be linked.

### Blocked, skipped or partial sources

| Jurisdiction | Finding | Outcome |
|---|---|---|
| Avondale | Accela building search redirects to the login page; the monthly report page answers a Cloudflare 403 | Portal skipped (login required). Internet Archive copies of the city's own monthly reports used: 9,951 permits, 2020-02 to 2026-03 |
| Paradise Valley | Accela building search redirects to the login page | Skipped (login required) |
| Queen Creek | Every Accela page redirects to the login page; the search returns an error page | Skipped (login required) |
| Glendale | No open permit dataset; report PDFs on the live site answer Akamai 403; SmartGov robots.txt disallows the permit pages | Internet Archive copies of the city's own Hansen and BP505 reports used (2003-2004, 2005-2016, 2025-2026, partial years). The live site was not contacted |
| Surprise | Portal needs a login and sits behind a Cloudflare challenge | Internet Archive copies of the city's permit lists used (2014-2021, snapshot versions only) |
| Tempe | Hub layer starts 2019-01-02. ePermits is rate limited (third request in 5 s refused) | Internet Archive copies of the fiscal-year spreadsheets used; slow ePermits harvest running, 2016-03 to 2018-12 collected so far |
| Chandler, Goodyear | Shared host limits requests per address | Harvest running, one request every 12 s, newest year first; the published builds hold the years finished so far |
| Peoria | GIS layer is a rolling 12-month window | Full history from the city's own Accela portal, 1990 on |
| Buckeye | EnerGov went live 2019-03-03; older permits are not in the system | Harvested by street-name keyword |
| Unincorporated county | The layer holds 39,325 distinct permits; the Permit Center answers 403 to a descriptive user agent and was not worked around | Weekly report archive adds 2008 on. Earlier years: records request only |
| Phoenix | Export refuses 2002-06-25, 2002-07-19 and 2002-10-11; almost nothing before 1993 | Three days missing |
| Tolleson | EnerGov host answers 403 on every path to a descriptive user agent | Not worked around |
| Fountain Hills, Cave Creek, El Mirage, Carefree, Litchfield Park, Wickenburg | Per-record portals; reCAPTCHA, robots.txt disallowing the permit pages, or a contractor ID needed | Not mined |
| Youngtown, Guadalupe, Gila Bend | No online permit system | Not mined |
| Apache Junction (county part) and the three tribal communities | Not probed | Not mined |
| State manufactured-housing installation permits | No public bulk download | Not mined |

Decisions recorded during the run:

- Cities that require a login were skipped, and no records request was filed for Queen Creek, Avondale or
  Paradise Valley (2026-12-01).
- Internet Archive copies of a blocking city's own permit reports may be used; the live site is never contacted
  for them (2026-11-27).
- The Node default user agent is not used to get past a 403; every request carries a descriptive user agent
  (2026-11-27).
- From 2026-11-30 permit publication runs through the Oracle runtime steps in `../pipeline/permits-v7/`.

## Which numbers came from one-off checks

| Number | Script |
|---|---|
| Secured Master, Residential Master and Sales Affidavits profiles (parcel counts, sale years, use codes) | `capture/county/profile-secured.py`, `profile-res.py`, `profile-sales.py` |
| First APN join rate of Mesa and Scottsdale | `transform/link/profile-join.mjs` |
| New parcels per candidate source (county weekly archive 61,323; Glendale reports 9,957; Scottsdale plans 4,131; well registry 3,564; Mesa submittals 1,132; Scottsdale certificates 1,116; Phoenix planning layer 694) | `transform/link/evaljoin.mjs` |
| Permits and new parcels per extra link rule | `transform/link/probe-links.mjs`, `relink-address-points.mjs` |
| Parcels with a permit per situs city | `transform/link/coverage-by-city.mjs` |
| Layers found on city and county ArcGIS servers and ArcGIS Online | `capture/permits/probes/` |
