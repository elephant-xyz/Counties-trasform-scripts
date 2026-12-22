#!/usr/bin/env python3
# Harris County rows of TWDB SDRDownload/WellData.txt (pipe-delimited) -> twdb-harris.ndjson.gz.
# Keeps only the fields the link and the transform need (no owner, driller or company names).
# Water wells only: ProposedUse Monitor, Environmental Soil Boring, Test Well and Injection are excluded
# (plugging reports live in PlugData.txt and are not read).
# Usage: python3 -I twdb-extract.py <WellData.txt> <out.ndjson.gz>
import sys, json, gzip, collections
src, out = sys.argv[1], sys.argv[2]
EXCL = {'Monitor', 'Environmental Soil Boring', 'Test Well', 'Injection'}
KEEP = ['WellReportTrackingNumber', 'DateSubmitted', 'County', 'WellAddress1', 'WellAddress2', 'WellCity', 'WellZip',
        'CoordDDLat', 'CoordDDLong', 'HorizontalDatumType', 'KnownLocationError', 'LocationVerifiedByDriller',
        'TypeOfWork', 'ProposedUse', 'DrillingStartDate', 'DrillingEndDate', 'OriginalWellReportTrackingNumber']
t = collections.Counter(); seen = set()
with open(src, encoding='latin1') as f, gzip.open(out, 'wt') as o:
    h = f.readline().rstrip('\r\n').split('|')
    for l in f:
        c = l.rstrip('\r\n').split('|')
        if len(c) != len(h): t['malformed_line'] += 1; continue
        r = dict(zip(h, c))
        if r['County'].strip().lower() != 'harris': continue
        t['harris_rows'] += 1
        if r['ProposedUse'] in EXCL: t['excluded_' + r['ProposedUse']] += 1; continue
        if r['WellReportTrackingNumber'] in seen: t['duplicate_tracking'] += 1; continue
        seen.add(r['WellReportTrackingNumber'])
        t['water_wells'] += 1
        o.write(json.dumps({k: (r[k].strip() or None) for k in KEEP}) + '\n')
print(json.dumps(t))
