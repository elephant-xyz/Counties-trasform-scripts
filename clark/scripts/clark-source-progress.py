#!/usr/bin/env python3
"""Write Clark NV per-source permit progress for the report's Permits by source tab.

Writes <OUT>/artifacts/permits/clark/sources/<source_key>/progress.json (OUT defaults to ~/oracle-runtime/coverage-data),
which county-coverage/export_local_inputs.py reads when OUT is in ORACLE_DATA_DIRS. The five cities are fixed at their
Atlas PR #237 counts; unincorporated Clark is counted from the addresses-v2 harvest checkpoints on every run.
"""
import glob, json, os, sys
from datetime import datetime, timezone

HOME = os.path.expanduser('~')
OUT = sys.argv[1] if len(sys.argv) > 1 else f'{HOME}/oracle-runtime/coverage-data'
UNINC = f'{HOME}/oracle-runtime/data/artifacts/permits/clark/full-20261128-permits/clark-unincorporated'
NOW = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
DONE = 'Complete: in Atlas (PR #237) and Persist'

# Published permit rows per source in Atlas PR #237 (archive baguqeeralgc46...), counted from its tables export.
SOURCES = {
    'clark-las-vegas-arcgis': (1645666, None, '2026-11-20', DONE),
    'clark-henderson-energov': (677662, None, '2026-11-28',
                                DONE + '. Extra detail for 110,024 list-only permits collected 12-01, goes in the next republish'),
    'clark-north-las-vegas-energov': (287019, None, '2026-11-27', DONE),
    'clark-mesquite-onlinegovt': (25489, '2009-01-02', '2026-11-27', DONE),
    'clark-boulder-city-bcnv': (1492, '2024-01-02', '2026-10-29', DONE),
}


def put(key, body):
    d = os.path.join(OUT, 'artifacts', 'permits', 'clark', 'sources', key)
    os.makedirs(d, exist_ok=True)
    body = {'source_key': key, 'state': 'NV', 'updated_at': NOW, **{k: v for k, v in body.items() if v is not None}}
    tmp = os.path.join(d, 'progress.json.tmp')
    with open(tmp, 'w') as f:
        json.dump(body, f, indent=1)
    os.replace(tmp, os.path.join(d, 'progress.json'))


for key, (records, lo, hi, note) in SOURCES.items():
    put(key, {'status': 'uploaded', 'records': records, 'min_date': lo, 'max_date': hi, 'note': note})

plan = json.load(open(f'{UNINC}/plan/addresses-v2.json'))
units = next(v for v in plan.values() if isinstance(v, list) and v and isinstance(v[0], dict) and 'units' in v[0])
done_ids = {os.path.basename(p)[:-5] for p in glob.glob(f'{UNINC}/checkpoints/addresses-v2/*.json')}
rows = plan['priorPhase']['rowsInCoveredDays']
oldest = None
for task in units:
    if task['id'] in done_ids:
        rows += sum(u['expected'] for u in task['units'])
        m, d, y = task['units'][-1]['start'].split('/')
        day = f'{y}-{m}-{d}'
        oldest = day if oldest is None or day < oldest else oldest
total = plan['windowRows']
pct = 100 * rows / total
put('clark-unincorporated-accela', {
    'status': 'in_progress', 'records': rows, 'min_date': oldest, 'max_date': '2026-11-30',
    'note': (f'Address harvest {pct:.1f}% ({rows:,} of {total:,} permits, 1990-2026), newest first. '
             f'2026 done 12-02 (29,655 linked to parcels); all years about 2027-03-01'),
})
print(f'{NOW} clark source progress: unincorporated {rows:,}/{total:,} ({pct:.1f}%) -> {OUT}')
