# DRAFT — Cobb County Board of Tax Assessors parcel-roll request (NOT SENT)

Status: draft prepared during county discovery on 2026-11-25. Sending it is an
operator decision (requester identity, contact details, fee acceptance, and intended
use statement must come from the operator). Do not send from automation.

## Route

- Custodian: Cobb County Board of Tax Assessors (designated Open Records custodian
  under O.C.G.A. 50-18-71; listed separately from the County Attorney's Open Records
  Center).
- Address: 736 Whitlock Ave NW, Suite 200, Marietta, GA 30064 — (770) 528-3100
- Email: cobbtaxassessor@cobbcounty.gov
- Basis: the county GIS "Get Data" page states that Tax Assessor tabular data
  (ownership, appraisal, tax bill, etc.) is "available by request"; an older county
  GIS data-sales specification described the same tabular parcel file as free on the
  county GIS FTP site, published annually in August with the state-approved digest.
- Statute: Georgia Open Records Act, O.C.G.A. 50-18-70 et seq. (3 business-day
  response window).

## Request text (operator to complete bracketed fields)

> Pursuant to the Georgia Open Records Act (O.C.G.A. 50-18-70 et seq.), I request an
> electronic copy (CSV, delimited text, or the format in which it is maintained) of the
> Board of Tax Assessors' 2026 real-property parcel roll as submitted with the
> state-approved 2026 tax digest, one row per assessed parcel/account, including:
>
> 1. Parcel identification number (PIN) exactly as maintained (text, leading zeros
>    preserved), and any alternate/account identifiers;
> 2. Tax district code;
> 3. Situs (property) address;
> 4. Property class / use code and description, and neighborhood/subdivision codes;
> 5. Land, improvement, and total appraised and assessed values for tax year 2026;
> 6. Building characteristics maintained in the CAMA system (year built, heated area,
>    stories, construction/roof type, bedrooms/baths) and sales history (date, price,
>    deed book/page) where they are public;
> 7. A record count for the file and the digest-submission parcel count for 2026,
>    including the count of exempt parcels that do not receive tax bills.
>
> Please also provide the record layout / field definitions. If the roll is already
> published on a county FTP or download location, a link is sufficient. If fees apply,
> please provide an estimate before fulfilling the request: [fee ceiling].
>
> Requester: [name, organization, email, phone]

## Why it is needed

- It sets the canonical assessed-parcel denominator for the readiness parcel gate.
  The only open source today is a staff-owned ArcGIS Online parcel layer (273,394
  features / 268,591 distinct PINs as of 2026-10-05). The 2026 digest produced 256,894
  real-property bills, and bills exclude exempt parcels.
- It gives the seed situs addresses and use codes, which the public GIS copy lacks.
- It is the only bulk appraisal route: per-parcel qPublic pages are behind a Cloudflare
  challenge that blocks automated search (see findings).
