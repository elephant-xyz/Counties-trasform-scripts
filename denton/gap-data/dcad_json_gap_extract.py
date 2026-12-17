#!/usr/bin/env python3
"""Stream the DCAD certified Prodigy JSON export ZIP (no extraction to disk) and write flat gap tables
(CSV.gz, source values verbatim) for real property (propType R): fields NOT mapped by
runtime/bin/denton-dcad-transform.py v0.4.0.
Usage: dcad_json_gap_extract.py <zip> <out-dir> [--limit N]
Every row carries pID (folio). Provenance for every row = GET of the ZIP URL (see manifest.jsonl next to the ZIP)."""
import sys, os, json, zipfile, gzip, csv, io, collections
zp, out = sys.argv[1], sys.argv[2]
limit = int(sys.argv[sys.argv.index('--limit')+1]) if '--limit' in sys.argv else None
os.makedirs(out, exist_ok=True)
T = {
 'prop': ['pID','pYear','geoID','refID1','refID2','mapID','asCode','block','lot','tract','legalAcreage','legalDescription','marketArea','region','subType','zoning','topography','utilities','roadAccess','view','dba','condoPct','condoUnit','exemptions','stateCd','imprvClass','imprvQuality','imprvCondition','imprvStyle','imprvType','imprvDeprecGood','imprvUnits','imprvStories','imprvMainArea','imprvTotalArea','landType','landTotalSqft','landTotalAcres','landSizeEffectiveFront','landSizeEffectiveDepth','centralAirHeat','fieldInspectionDt','cityTaxingUnitName','schoolTaxingUnitName','taxingUnits'],
 'owner_value': ['pID','ownerID','ownerPct','ownerMarketValue','ownerAppraisedValue','ownerNetAppraisedValue','ownerTaxLimitationValue','ownerLandValue','ownerImprovementValue','ownerLandHSValue','ownerImprovementHSValue','ownerSUValue','ownerSULandMktValue','ownerNewValue','limitationBaseYear','limitationLastYearHSValue'],
 'owner_mail': ['pID','ownerID','name','nameSecondary','addrDeliveryLine','addrUnitDesignator','addrCity','addrState','addrZip','addrCountry','addrFreeForm','addrFreeForm1','addrFreeForm2','addrFreeForm3','addrInternational','source'],
 'owner_exemption': ['pID','ownerID','exemptionCode','qualifyYr','pctExemption','beginDt','expirationDt','grantedDt','calculationRule'],
 'unit_taxable': ['pID','ownerID','taxingUnitID','taxingUnitPct','marketValue','appraisedValue','limitationValue','netAppraisedValue','taxableValue','suValue','newValueTaxable','limitationPresent','limitationExemptionCode','limitationYr','limitationTaxAmt','limitationTaxRate','taxIncrementPresent','taxIncrementZone'],
 'unit_exemption': ['pID','ownerID','taxingUnitID','exemptionCode','calculationType','localExemptionAmount','exemptionAmount','totalExemptionAmount'],
 'taxingunit': ['pID','taxingUnitID','taxingUnitCode','taxingUnitName','taxingUnitType','taxingUnitNum','jurisdictionPct'],
 'improvement': ['pID','pImprovementID','imprvType','imprvDescription','stateCd','homesite','class','quality','style','structure','stories','units','imprvCondition','actualYearBuilt','effYearBuilt','age','exteriorWall','pctComplete'],
 'imprv_detail': ['pID','pImprovementID','pDetailID','imprvDetailType','area','areaSource','stories','units','actualYearBuilt','effYearBuilt','class','quality','style','structure','exteriorWall','replacementCostNew','length','width','height','wallHeightExterior'],
 'imprv_feature': ['pID','pDetailID','featureName','featureCode','featureType','featureValue','featurePct'],
 'land': ['pID','pLandID','landType','landDescription','stateCd','class','influence','homesite','sizeSqft','sizeAcres','sizeEffectiveFront','sizeEffectiveDepth','sizeWidthFront','sizeDepthLeft','suApply','suType','suUseCd','suSoilType','suApplyYr','mktMethod'],
 'sale': ['pID','saleID','deedID','saleDt','saleType','saleQualify','sourceOfSale','confidentialSale','salePrice','saleRatioType','multiProperty','landOnlySale','sellerLine','buyerLine','properties'],
 'deed': ['pID','deedID','deedType','fileDt','deedDt','deedRecordedDt','book','volume','page','instrumentNum','consideration','sellerLine','buyerLine','properties'],
 'valuation': ['pID','pValuationID','valueType','isPrimary','value','landValue','structureValue','suValue','suLandMktValue','improvementHSValue','improvementNHSValue','landHSValue','landNHSValue','newValue'],
}
W = {}
for t, cols in T.items():
    f = gzip.open(os.path.join(out, t + '.csv.gz'), 'wt', compresslevel=5, newline='')
    w = csv.writer(f); w.writerow(cols); W[t] = (f, w, cols)
def put(t, d, extra=None):
    f, w, cols = W[t]; e = extra or {}
    w.writerow([e[c] if c in e else d.get(c) for c in cols])
stats = collections.Counter()
z = zipfile.ZipFile(zp)
member = max(z.infolist(), key=lambda i: i.file_size)
stats['member'] = member.filename
buf = None
with z.open(member) as raw:
    for line in io.TextIOWrapper(raw, encoding='utf-8'):
        if line.startswith(' {'): buf = ['{']; continue
        if buf is None: continue
        if line.startswith(' }'):
            buf.append('}'); o = json.loads(''.join(buf)); buf = None
            stats['records'] += 1
            if o.get('propType') != 'R': continue
            stats['real'] += 1
            pid = o.get('pID'); P = {'pID': pid}
            row = {'pID': pid, 'pYear': o.get('pYear')}
            for sec in ('propertyIdentification', 'propertyLegalDescription', 'propertyCharacteristics', 'propertyProfile'):
                for s in (o.get(sec) or [])[:1]:
                    for k in T['prop']:
                        if k in s and k not in row: row[k] = s[k]
            put('prop', row)
            for tu in o.get('taxingunits') or []: put('taxingunit', tu, P)
            for ow in o.get('owners') or []:
                oid = {'pID': pid, 'ownerID': ow.get('ownerID')}
                put('owner_mail', ow, oid)
                for ex in ow.get('exemptions') or []: put('owner_exemption', ex, oid)
                for v in ow.get('ownerValue') or []: put('owner_value', v, {**oid, 'ownerPct': ow.get('ownerPct')})
                for tx in ow.get('ownerTaxable') or []:
                    put('unit_taxable', tx, oid)
                    for ex in tx.get('exemptions') or []: put('unit_exemption', ex, {**oid, 'taxingUnitID': tx.get('taxingUnitID')})
            for v in o.get('valuations') or []:
                put('valuation', v, P)
                if not v.get('isPrimary'): continue
                for dd in (v.get('details') or {}).values():
                    if not isinstance(dd, dict): continue
                    for im in dd.get('improvements') or []:
                        put('improvement', im, P); stats['improvements'] += 1
                        for d in im.get('details') or []:
                            put('imprv_detail', d, {**P, 'pImprovementID': im.get('pImprovementID')})
                            for ft in d.get('features') or []:
                                if ft.get('featurePresent'): put('imprv_feature', ft, P)
                    for ld in dd.get('land') or []: put('land', ld, P)
            for s in o.get('sales') or []:
                e = dict(P)
                if s.get('confidentialSale'): e['salePrice'] = None; stats['confidential_sale_price_dropped'] += 1
                put('sale', s, e)
            for d in o.get('deeds') or []: put('deed', d, P)
            if limit and stats['real'] >= limit: break
            if stats['real'] % 50000 == 0: print(json.dumps(stats), flush=True)
            continue
        buf.append(line)
for f, w, c in W.values(): f.close()
json.dump(stats, open(os.path.join(out, 'stats.json'), 'w'), indent=1); print(json.dumps(stats))
