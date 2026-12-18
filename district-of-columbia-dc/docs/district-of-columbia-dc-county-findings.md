# District of Columbia County, DC: County group findings

- Source: `https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Property_and_Land_WebMercator/FeatureServer/40/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `PAR 01410067`, `PAR 01150234`, `PAR 01560051`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Property_and_Land_WebMercator/FeatureServer/40/query?fips=11001`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `USECODE` |
| `use_desc` | `PROPTYPE` |
| `lot_sqft` | `LANDAREA` |
| `tax_year` | `EFFECTIVETAXYEAR`, `CY1YEAR` |
| `land_value` | `PHASELAND` |
| `building_value` | `PHASEBUILD` |
| `assessed_value` | `ASSESSMENT` |
| `tax_amount` | `ANNUALTAX` |
| `sale_date` | `SALEDATE` |
| `sale_price` | `SALEPRICE` |
| `instrument` | `INSTNO` |
| `owner` | `OWNERNAME`, `OWNNAME2` |
| `mail_street` | `ADDRESS1`, `ADDRESS2` |
| `mail_city` | `CITYSTZIP` |
| `situs_number` | `LOWNUMBER` |
| `situs_street` | `STREETNAME` |
| `situs_postdir` | `QDRNTNAME` |
| `situs_unit` | `UNITNUMBER` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `MAR_ID`, `RECORDATION_DT`, `SQUARE`, `SUFFIX`, `RES`, `PAR`, `LOT`, `LOT_TYPE`, `OF_LOT_SEQ`, `BOOK_NUM`, `PAGE_NUM`, `UNDERLIES_CONDO`, `CONDO_BOOK_NUM`, `CONDO_PAGE_NUM`, `QUADRANT`, `COL`, `ARN`, `ASRNAME`, `TRIGROUP`, `PRMSWARD`, `PREMISEADD`, `NBHD`, `NBHDNAME`, `SUBNBHD`, `CAREOFNAME`, `OLDLAND`, `OLDIMPR`, `OLDTOTAL`, `NEWLAND`, `NEWIMPR`, `NEWTOTAL`, `PARTPART`, `VACLNDUSE`, `DELCODE`, `HSTDCODE`, `CLASSTYPE`, `TAXRATE`, `MIXEDUSE`, `MIX1TXTYPE`, `MIX1CLASS`, `MIX1RATE`, `MIX1LNDPCT`, `MIX1LNDVAL`, `MIX1BLDPCT`, `MIX1BLDVAL`, `MIX2TXTYPE`, `MIX2CLASS`, `MIX2RATE`, `MIX2LNDPCT`, `MIX2LNDVAL`, `MIX2BLDPCT`, `MIX2BLDVAL`, `OWNOCCT`, `COOPUNITS`, `PCHILDCODE`, `ABTLOTCODE`, `ACCEPTCODE`, `SALETYPE`, `MORTGAGECO`, `EXTRACTDAT`, `CAPCURR`, `CAPPROP`, `CY1TXSALE`, `CY1TAX`, `CY1PEN`, `CY1INT`, `CY1FEE`, `CY1TOTDUE`, `CY1COLL`, `CY1BAL`, `CY1CR`, `CY2YEAR`, `CY2TXSALE`, `CY2TAX`, `CY2PEN`, `CY2INT`, `CY2FEE`, `CY2TOTDUE`, `CY2COLL`, `CY2BAL`, `CY2CR`, `PY1YEAR`, `PY1TXSALE`, `PY1TAX`, `PY1PEN`, `PY1INT`, `PY1FEE`, `PY1TOTDUE`, `PY1COLL`, `PY1BAL`, `PY1CR`, `PY2YEAR`, `PY2TXSALE`, `PY2TAX`, `PY2PEN`, `PY2INT`, `PY2FEE`, `PY2TOTDUE`, `PY2COLL`, `PY2BAL`, `PY2CR`, `PY3YEAR`, `PY3TXSALE`, `PY3TAX`, `PY3PEN`, `PY3INT`, `PY3FEE`, `PY3TOTDUE`, `PY3COLL`, `PY3BAL`, `PY3CR`, `PY4YEAR`, `PY4TXSALE`, `PY4TAX`, `PY4PEN`, `PY4INT`, `PY4FEE`, `PY4TOTDUE`, `PY4COLL`, `PY4BAL`, `PY4CR`, `PY5YEAR`, `PY5TXSALE`, `PY5TAX`, `PY5PEN`, `PY5INT`, `PY5FEE`, `PY5TOTDUE`, `PY5COLL`, `PY5BAL`, `PY5CR`, `PY6YEAR`, `PY6TXSALE`, `PY6TAX`, `PY6PEN`, `PY6INT`, `PY6FEE`, `PY6TOTDUE`, `PY6COLL`, `PY6BAL`, `PY6CR`, `PY7YEAR`, `PY7TXSALE`, `PY7TAX`, `PY7PEN`, `PY7INT`, `PY7FEE`, `PY7TOTDUE`, `PY7COLL`, `PY7BAL`, `PY7CR`, `PY8YEAR`, `PY8TXSALE`, `PY8TAX`, `PY8PEN`, `PY8INT`, `PY8FEE`, `PY8TOTDUE`, `PY8COLL`, `PY8BAL`, `PY8CR`, `PY9YEAR`, `PY9TXSALE`, `PY9TAX`, `PY9PEN`, `PY9INT`, `PY9FEE`, `PY9TOTDUE`, `PY9COLL`, `PY9BAL`, `PY9CR`, `PY10YEAR`, `PY10TXSALE`, `PY10TAX`, `PY10PEN`, `PY10INT`, `PY10FEE`, `PY10TOTDUE`, `PY10COLL`, `PY10BAL`, `PY10CR`, `DEEDS`, `CONDOLOT`, `CONDO_REGIME_NUM`, `CREATEDBYRECORD`, `RETIREDBYRECORD`, `STATEDAREA`, `STATEDAREAUNIT`, `CALCULATEDAREA`, `CREATED_DATE`, `LAST_EDITED_DATE`, `ISHISTORIC`, `RECORD`, `RETIRING_RECORD`, `SE_ANNO_CAD_DATA`, `GLOBALID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
