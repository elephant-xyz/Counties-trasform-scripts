#!/bin/bash
# MINING MAC ONLY: load the newest wake-dates snapshot, validate it, and write the report's progress.json files.
# Usage: bash ${MINING_HANDOFF_DIR}/tasks/wake-dates-fill/load-snapshot.sh [snapshot-name]
set -euo pipefail
REPO="${MINING_HANDOFF_DIR}"; TASK="$REPO/tasks/wake-dates-fill"
DATA_DIR="${DATA_DIR:-${WAKE_WORK_DIR}/oracle-runtime/data}"
DEST_ROOT="${WAKE_WORK_DIR}/results/dates-fill-loaded"
[ -n "${SKIP_PULL:-}" ] || git -C "$REPO" pull -q --rebase
NAME="${1:-$(cat "$REPO/wake-dates/LATEST.txt")}"; TGZ="$REPO/wake-dates/snapshots/$NAME.tgz"
FINAL=no; [ -f "$REPO/wake-dates/FINAL" ] && [ "$NAME" = "$(cat "$REPO/wake-dates/LATEST.txt")" ] && FINAL=yes
echo "== snapshot $NAME  final=$FINAL"
(cd "$REPO/wake-dates/snapshots" && shasum -a 256 -c "$NAME.tgz.sha256")
mkdir -p "$DEST_ROOT"; rm -rf "$DEST_ROOT/$NAME"; tar -xzf "$TGZ" -C "$DEST_ROOT"
(cd "$DEST_ROOT/$NAME" && shasum -a 256 -c SHA256SUMS > /dev/null) && echo "== inner checksums ok"
python3 -I - "$DEST_ROOT/$NAME" "$TASK/targets.csv" "$TASK/../wake-undated-analysis/permit-sources-snapshot.csv" "$DATA_DIR" "$NAME" "$FINAL" <<'PY'
import csv, json, os, re, sys, datetime, collections as C
snap, targets, catalog, data_dir, name, final = sys.argv[1:7]
iso = re.compile(r'^\d{4}-\d{2}-\d{2}$'); slug = re.compile(r'^[a-z0-9]+(-[a-z0-9]+)*$')
D = ('application_date', 'issue_date', 'completion_date', 'final_inspection_date', 'close_date')
T = {r['property_cid']: r for r in csv.DictReader(open(targets, newline='', encoding='utf-8'))}
known = {r['source_key'] for r in csv.DictReader(open(catalog, newline='', encoding='utf-8')) if r['fips'] == '37183'}
err, seen = C.Counter(), set()
rows, props, dmin, dmax, num = C.Counter(), C.defaultdict(set), {}, {}, C.Counter()
dated_targets = C.Counter(); got = set()
for i, r in enumerate(csv.DictReader(open(os.path.join(snap, 'dates.csv'), newline='', encoding='utf-8'))):
    k = r.get('source_key', '').strip(); pc = r.get('property_cid', '').strip()
    if not slug.match(k): err['bad source_key'] += 1; continue
    if pc not in T: err['property_cid not a target'] += 1; continue
    if r.get('pin', '').strip() and r['pin'].strip() != T[pc]['pin']: err['pin differs from target'] += 1
    if '?' in r.get('request_url', ''): err['query string in request_url'] += 1
    key = (pc, r.get('permit_number', '').strip(), k)
    if key in seen: err['duplicate row'] += 1; continue
    seen.add(key)
    ds = [r.get(c, '').strip() for c in D]
    if any(d and not iso.match(d) for d in ds): err['non-ISO date'] += 1
    ds = [d for d in ds if iso.match(d)]
    if not ds: err['no date (skipped)'] += 1; continue
    rows[k] += 1; props[k].add(pc); got.add(pc)
    dmin[k] = min(dmin.get(k, ds[0]), *ds); dmax[k] = max(dmax.get(k, ds[0]), *ds)
    if r.get('matched_undated_permit_number', '').strip(): num[k] += 1
by = C.Counter(); tot = C.Counter()
for pc, t in T.items():
    tot[t['priority']] += 1
    if pc in got: by[t['priority']] += 1
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
L = [f'# Wake dates fill: load of {name}', '', f'- Loaded: {now}  final: {final}', '',
     '| priority | targets | now dated | % |', '|---|---:|---:|---:|']
L += [f'| {p} | {tot[p]:,} | {by[p]:,} | {100*by[p]/tot[p]:.1f} |' for p in sorted(tot)]
L += ['', '| source_key | in catalog | dated rows | target properties | same permit number | min | max |', '|---|---|---:|---:|---:|---|---|']
L += [f'| {k} | {"yes" if k in known else "NEW"} | {rows[k]:,} | {len(props[k]):,} | {num[k]:,} | {dmin[k]} | {dmax[k]} |' for k in sorted(rows, key=lambda x: -rows[x])]
L += ['', '## Validation problems', ''] + ([f'- {k}: {v:,}' for k, v in err.items()] or ['- none'])
# progress.json: dates-fill counts go to their own key `<source_key>-dates` so they never overwrite the v13 counts of the source itself.
for k in rows:
    pk = k if k not in known else f'{k}-dates'
    d = os.path.join(data_dir, 'artifacts', 'permits', 'wake', 'sources', pk); os.makedirs(d, exist_ok=True)
    json.dump({'source_key': pk, 'state': 'NC', 'status': 'mined' if final == 'yes' else 'in_progress',
               'records': rows[k], 'properties': len(props[k]), 'min_date': dmin[k], 'max_date': dmax[k],
               'note': f'Dates found for v13 undated properties ({name}); not published', 'updated_at': now},
              open(os.path.join(d, 'progress.json'), 'w'), indent=1)
L += ['', '## progress.json written', ''] + [f'- {k if k not in known else k + "-dates"}' for k in sorted(rows)]
L += ["", "Every key above that is not already a row in data/permit-sources.csv needs a catalog row (step 2 of LOAD-ON-MINING-MAC.md) before the report shows it."]
out = os.path.join(snap, 'LOAD.md'); open(out, 'w').write('\n'.join(L) + '\n'); print('\n'.join(L)); print('\nwrote', out)
PY
echo "== next: push to the report (see LOAD-ON-MINING-MAC.md step 3)"
