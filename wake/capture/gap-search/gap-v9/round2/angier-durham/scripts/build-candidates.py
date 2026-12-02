import os
"""Round 2 link candidates (offline; reads round-1 raw Durham layer pages, no new requests). Not built or applied.
Rules used: D30 lot rule (Corners at Brier Creek only) and D9 strict (address + smallest containing Wake polygon agree)."""
import json, csv
R1 = os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/angier-durham/raw'
OUT = os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/round2/angier-durham/link-candidates.ndjson'
tg = {r['pin']: r for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/angier-durham-no-permit.csv'))}
legal = {r['PIN_NUM']: r['PROPDESC'].strip() for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-b/src/hub-parcels/parcels.csv', encoding='utf-8-sig')) if r['PIN_NUM'] in tg}
def find(layer, num):
    for l in open(f'{R1}/durham-countywide-{layer}/records.ndjson'):
        r = json.loads(l)
        if r['attributes']['PermitNum'] == num: return r
want = [
 # (wake pin, permit, rule, durham lot evidence, address evidence, point evidence, note)
 ('0769206325', '23100842', 'D30_lot_number', 'Lot 134 (permit text "The Cornes at Brier Creek Townhomes", a typo; same parent parcel 226692-PP1-PP21 and same 2023-03-24 batch 23100840-23100843 as lots 132/133/135)', None, None,
  'Round 1 missed it only because of the spelling "Cornes". Wake legal LO134 ... Townhomes - South; lot 134 unique in the project.'),
 ('0769219289', '21104646', 'D30_lot_number_and_address', 'Lot 5 ("Corners at Brier Creek: Lot 5/TH--new")', 'Durham PID 230580 -> 1216 BELLOAK WAY (Durham address points)', None,
  'Wake legal is "LOGR PT 5 THE CORNERS @ BRIER CREEK NORTH" (greater part of lot 5; the townhouse lot crosses the county line). Round-1 regex did not accept the "GR PT" form. The other Wake "LO5 The Corners @ Brier Creek" (BM2020-00611, 0 Glenwood Ave) is the separate commercial plat, not North/South, so lot 5 North is unique.'),
 ('0769218343', '21105612', 'D30_lot_number_and_address', 'Lot 21 ("NEW TH; Lot 21; The Corners at Brier creek")', 'Durham PID 230591 -> 1221 BELLOAK WAY (Durham address points)', None,
  'Wake legal is "LOSML PT 21 THE CORNERS @ BRIER CREEK NORTH" (smaller part of lot 21 is in Wake; the CO point lies in the Durham part). Round-1 regex did not accept the "SML PT" form.'),
 ('0769509517', '21101738', 'D9_strict_point_and_address', None, 'Building-permit row PID 225059 -> 401 SHALE CREEK DR (Durham address points)',
  'Certificate-of-occupancy row of the same permit number: point (-78.777375, 35.922004) lies in exactly one Wake polygon, PIN 0769509517',
  'Address and location come from the two Durham rows (All Building Permits layer 12 and Certificates of Occupancy layer 11) of the same permit number 21101738; they agree on the same current PIN. Permit is "SMPR: Convert Sales Center 19102804 back into a garage of 19100447" on lot 216 (the dwelling at 401 Shale Creek).'),
]
with open(OUT, 'w') as f:
    for pin, num, rule, lot, addr, pt, note in want:
        bp, co = find(12, num), find(11, num)
        t = tg[pin]; a = bp['attributes']
        rec = {'town': t['town'], 'wake_pin': pin, 'property_cid': t['property_cid'], 'target_address': t['address'], 'year_built': t['year_built'],
               'wake_legal_description': legal.get(pin), 'rule': rule, 'lot_evidence': lot, 'address_evidence': addr, 'point_evidence': pt, 'note': note,
               'issuer': 'City-County of Durham Inspections', 'source_role': 'primary',
               'permit': {'number': num, 'type': a.get('BLD_Type'), 'activity': a.get('BLDB_ACTIVITY_1'), 'status': a.get('PmtStatus'),
                          'description': a.get('DESCRIPTION'), 'issue_date': a.get('ISSUE_DATE'), 'co_signoff_date': a.get('CO_SIGNOFF_DATE'),
                          'co_date': co['attributes']['CO_Date'] if co else None, 'cost': a.get('BLD_Cost'), 'issuer_pid': a.get('PID'), 'issuer_pin15': a.get('PIN15')},
               'sources': [{'layer': x['source_layer'], 'object_id': x['attributes']['OBJECTID'], 'request': x['request'],
                            'raw_file': f"track-e/gap-v9/angier-durham/raw/durham-countywide-{L}/raw/{x['raw_page']}"} for L, x in ((12, bp), (11, co)) if x],
               'status': 'candidate_not_built'}
        f.write(json.dumps(rec) + '\n')
print(open(OUT).read().count('\n'), 'candidates')
