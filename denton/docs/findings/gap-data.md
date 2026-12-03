# Denton County (48121): non-permit gap data (2026-11-29, 11:47 AM – 12:46 PM PT)

The main session saved this from the gap-data agent's report.

Nothing was published or uploaded. The `.env` file and the permit harvests were left alone, and no CAPTCHA was attempted.

The published baseline is 372,609 properties from transform v0.4.0. Since that publish, the lexicon's County CID has changed (now `bafkreia6qna23x…`; it was `bafkreia6tjziby…` at publish), so the next publish will produce new roots.

## Holes in the published data

**Tax**
- Only tax year 2026 is present.
- These fields are always empty: taxable values for county, city, school and special districts; exemption amount; homestead cap loss; ag value; millage; yearly tax.
- There is no `tax_exemption` record.

**Sales**
- Price is filled on 17.8% of 1.28M rows, and prices almost stop after 2022.
- `sale_type` is 0% filled.
- `deed_type` is null on 43%, because DCAD's codes have no mapping.
- Volume/page is 11% filled; book is 0%.

**Property**
- Subdivision and zoning are 0% filled.
- Structured address fields are 0% filled; the lexicon's `county_name` list has no "Denton".
- There are no mailing addresses and no polygons.
- Structure records hold only stories.
- There are no utility, layout or flood records.

## Tax

| Hole | Source | Status | Rows / period |
|---|---|---|---|
| Tax history | DCAD corrected certified rolls (Legacy 8.0.33) | Gathered | 2015–2025: 3,451,824 property-years |
| 2026 taxable values by unit, cap loss, ag value | DCAD 2026 certified JSON | Gathered | 379,902 properties |
| Exemptions | DCAD 2026 JSON and the rolls | Gathered | 2026: 2.58M rows. 2015–2025: 6.15M rows |
| Tax rates | Texas Comptroller Tax Rates and Levies | Gathered | 2021–2025 |
| 2026 rates | Comptroller | Not out yet | Due by 2027-01-01 |
| Billed tax, payments, delinquency | taxweb.dentoncounty.gov | Not public | Cloudflare challenge; robots.txt disallows the statement pages |
| Estimated levy | Unit taxable value × rate | Gathered | A candidate only, because it ignores tax ceilings |

## Sales and transfers

| Hole | Source | Status | Notes |
|---|---|---|---|
| Sale price | DCAD | Every public price is already used | Texas is a non-disclosure state, and no free source has prices |
| Deed consideration | DCAD | Raw only | 130,344 deeds, mostly nominal amounts |
| `sale_type` and unmapped deed codes | DCAD | Not mapped | No public code table defines them |
| Deed recorded date | DCAD | Gathered | 821,128 deeds; the lexicon has no field for it |
| Clerk grantor/grantee index | denton.tx.publicsearch.us | Blocked | Cloudflare challenge; robots.txt disallows it; copies are paid |

## County and property

| Hole | Source | Status | Rows |
|---|---|---|---|
| Owner mailing address | DCAD 2026 JSON | Gathered | 379,861 |
| Exterior wall | DCAD | Gathered | 181,189 |
| Foundation | DCAD | Gathered | 181,698 |
| Roof | DCAD | Gathered | Mostly "Composition Shingle", which can't be mapped |
| Bedrooms / baths | DCAD | Gathered | 166,652 / 180,227 |
| Garage, pool and other outbuildings | DCAD | Gathered | 189,330 |
| HVAC | DCAD | Gathered | 691 |
| Land segments | DCAD | Gathered | 238,769 |
| Subdivision | DCAD code table | Gathered, not mapped | 379,825 (different source file from the property record) |
| Zoning | City GIS layers (6 cities) | Gathered, not mapped | 80,082 parcels |
| Parcel polygon | DCAD nightly geodatabase | Gathered | 380,981 (365,753 match published properties) |
| Flood zone | FEMA NFHL 48121C, effective 2011-04-18 | Gathered | 380,428 parcels |
| Septic, water and sewer areas, historic sites | Denton County GIS | Gathered, not mapped | — |
| Appeals, agents, lawsuits | DCAD roll ZIPs | Not extracted | No lexicon class |

## Transform
- **Script:** `bin/denton-dcad-transform-v050.py` (version `denton-dcad-certified-json-v0.5.0-gap`). It imports the published transform unchanged.
- **Sample check:** 300 sample properties passed Elephant CLI 2 `validate`.
- **Full run:** needs about 6–8 GB of ZIPs, so run it where there is more free disk.
- **Rerun steps:** `README-rerun.txt`.
- **Disk:** the 2015–2018 roll ZIPs were deleted after extraction to save space. Their URLs and sha256 are in `dcad/manifest.jsonl` and `dcad/raw-removed.jsonl`.

## v0.5.1 mapping decisions (2026-11-29, 7:53 PM PT)
Transform: `bin/denton-dcad-transform-v050.py`, version `denton-dcad-certified-json-v0.5.1-gap`. The v0.5.0 copy is kept as `.v050-backup`.
On the test set (318 pIDs: sample-v050 plus the 18 bad-date pIDs), CLI 2 validated 318/318 with 0 impossible dates.

**Mapped**
- `tax_jurisdiction` for each roll year 2015–2025: 8,083 rows on 283 properties. Provenance is the same roll ZIP as that year's tax record.
- `tax_exemption` for 2015–2025, mapped as Homestead, Senior and Wid/Vet/Dis: 4,479 rows on 198 properties.
- `utility.sewer_type = Septic`, from a county OSSF point inside the DCAD parcel polygon. It carries its own provenance. 9,246 parcels have an OSSF point; the 33 that already have a DCAD HVAC utility are skipped, with a warning.
- `property.number_of_units_type`, from DCAD `imprvUnits`.

**Left unmapped**
- **Subdivision:** the 2026 JSON has only `asCode`, not a subdivision name. Names exist only in the roll ZIPs, a different source.
- **Zoning:** it lives only on `property`, and the city layers are a different source.
- **Water/sewer CCN areas:** a service area doesn't mean the property is connected.
- **Deed and sale-type codes:** DCAD publishes no meanings for them.
- **Millage:** there is no rate field on `tax_jurisdiction`, and a summed rate would be derived from a different source.
- **Structured situs address:** it can't sit alongside `unnormalized_address`, so switching is a design decision.
- **No exact source:** `area_under_air`, `number_of_buildings`, the property-level taxable and exemption amounts, and `first_year_on_tax_roll`.

**Size:** the output is about twice the size of v0.5.0, an estimated 17–19 GB for the full county.

**Build:**
```
caffeinate -i nohup .venv/bin/python -I bin/denton-dcad-transform-v050.py dcad/raw/2026/CertifiedDataJSON/2026_CERTIFIED_DATA_-_JSON.zip tables <out>
```
