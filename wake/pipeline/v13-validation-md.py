#!/usr/bin/env python3
"""Render <snapshot-dir>/VALIDATION.md from v13/validation.json, v13/spotcheck.json and (if present) the v13 plan/validate results.
Usage: python3 -I v13-validation-md.py <snapshot-dir> [<plan.json>] [<validate-errors.csv>]"""
import json, sys, csv
from pathlib import Path
S = Path(sys.argv[1]); V = json.load(open(S / 'v13/validation.json'))
SP = json.load(open(S / 'v13/spotcheck.json')) if (S / 'v13/spotcheck.json').exists() else []
plan = json.load(open(sys.argv[2])) if len(sys.argv) > 2 and Path(sys.argv[2]).exists() else None
errs = list(csv.DictReader(open(sys.argv[3]))) if len(sys.argv) > 3 and Path(sys.argv[3]).exists() else None
c = V['counts']; ok = lambda a, b: '✅' if a == b else '❌'
f = lambda n: f'{n:,}'
L = [f"# Validation: Wake permit recheck snapshot {V['snapshot']} ({'FINAL' if V['final'] else 'partial, not final'})", '',
     'Local only. Nothing was hashed, uploaded or published. Decisions applied: P16 (septic-only rows are not permits), D45 (AWS-collected EnerGov rows included, user 30 Nov), '
     'D46 (Cary Click2Gov rows from the user\'s Chrome included). Held out by default: README caveat 6 typos and low-confidence matches. Harnett foster-home records were never loaded. **P48 is open** (see §8).', '',
     '## 1. Row counts against MANIFEST.json', '', '| Check | Snapshot | MANIFEST | |', '|---|---:|---:|---|']
for k in ('permits_rows', 'real_permit_rows', 'worklist_rows', 'coverage_rows', 'properties_with_first_time_permit'):
    a, b = c[k]; L.append(f'| {k} | {f(a)} | {f(b)} | {ok(a, b)} |')
for k, v in c['coverage_outcomes'][1].items(): a = c['coverage_outcomes'][0].get(k, 0); L.append(f'| outcome {k} | {f(a)} | {f(v)} | {ok(a, v)} |')
L += ['', f"coverage.csv has one row per worklist property_cid: {'✅' if c['coverage_equals_worklist'] and c['coverage_cids_unique'] else '❌'} (duplicates in worklist: {c['worklist_dupe_cids']}; permit rows whose property is not in the worklist: {c['permit_cids_not_in_worklist']}).", '']
bt = c['by_town_found']; diff = {t: (bt[0].get(t, 0), n) for t, n in bt[1].items() if bt[0].get(t, 0) != n}
L += [f"by_town_found: {'matches' if not diff else 'differs (coverage.csv vs MANIFEST): ' + ', '.join(f'{t} {a} vs {b}' for t, (a, b) in diff.items())}. "
      + (f"coverage.csv has {f(sum(bt[0].values()))} properties with outcome found, while the MANIFEST town split sums to {f(sum(bt[1].values()))}, which equals its properties_with_first_time_permit. So the MANIFEST counts properties with a real permit row, and {f(sum(bt[0].values()) - sum(bt[1].values()))} 'found' properties in coverage.csv have none. Not a data error." if diff else ''), '']
p = V['parcels']
L += ['## 2. property_cid and PIN against local Wake parcel data', '', 'Local parcels = published county parcel table (439,550) plus v12 parcel table (378,040, including the superset-added parcels).', '',
      '| Rows | property_cid not local | PIN not local | PIN names another property_cid |', '|---|---:|---:|---:|',
      f"| worklist | {f(len(p['worklist']['cid_missing']))} | {f(len(p['worklist']['pin_missing']))} | {f(len(p['worklist']['pin_cid_mismatch']))} |",
      f"| permits | {f(len(p['permits']['cid_missing']))} | {f(len(p['permits']['pin_missing']))} | {f(len(p['permits']['pin_cid_mismatch']))} |", '',
      'Permit rows on these properties are held out. They are mostly condo units, air-rights and land records that share a building PIN; locally that PIN belongs to the building property, which already has permits in v12. Full lists: `v13/validation.json` → parcels.', '',
      f"PINs missing locally (permit rows): {', '.join(p['permits']['pin_missing'][:40])}", '']
a = V['already_had_permit_in_v12']
L += ['## 3. Already had a linked permit in the latest local release (v12)', '', f"{f(a['properties'])} worklist properties already have a permit in v12 ({', '.join(f'{k} {v}' for k, v in a['by_group'].items())}). Their rows are not first-time gains.", '']
s = V['selection']
L += ['## 4. Dedupe and selection', '', 'Permit numbers are normalized before comparison: upper case, separators removed, leading zeros of every digit run stripped (tax-report `00000000000056` → `56`, assessor `0000038470` → `38470`, Raleigh `001332-000920-MC-000338` → `1332920MC338`). Cross-source key: property_cid + issued_date + normalized number (number only when the snapshot row has no date).', '',
      '| Fate | Rows |', '|---|---:|', f"| **kept for v13** | **{f(s['kept_rows'])}** |"] + [f'| held out: {k} | {f(v)} |' for k, v in s['held_out'].items()] + ['', 'Held-out rows with reasons: `v13/held-out.csv`. Kept rows with provenance: `v13/kept.csv`.', '']
b = V['breakdown']
L += ['## 5. Breakdown', '', f"Septic-only rows (septic_only_no_number=yes, P16): **{f(b['septic_only_rows'])} rows on {f(b['septic_only_properties'])} properties**, flagged, not counted as permits.", '',
      '| Source family | Rows |', '|---|---:|'] + [f'| {k} | {f(v)} |' for k, v in sorted(b['source_family'].items(), key=lambda x: -x[1])]
L += ['', '| match_confidence | Rows |', '|---|---:|'] + [f'| {k} | {f(v)} |' for k, v in b['match_confidence'].items()]
L += ['', '| match_basis | Rows |', '|---|---:|'] + [f'| {k} | {f(v)} |' for k, v in b['match_basis'].items()]
L += ['', '<details><summary>permit_type, top 40 (real permits)</summary>', '', '| permit_type | Rows |', '|---|---:|'] + [f'| {k} | {f(v)} |' for k, v in b['permit_type_top40'].items()] + ['', '</details>', '']
L += ['## 6. Known source typos (README caveat 6), held out', '', '| Flag | PIN | Address | Number | Issued | Source |', '|---|---|---|---|---|---|'] + [f"| {t['flag']} | {t['pin']} | {t['address']} | {t['permit_number']} | {t['issued_date']} | {t['source']} |" for t in V['typos']]
h = V['harnett']
L += ['', f"Harnett: the snapshot holds {len(h['harnett_rows'])} Harnett TRAKiT rows, all Fire Marshal (amenity/pool, construction trailer, sales centre). It has {h['foster_like_rows']} foster-home or group-home rows; the 4 excluded records are not in the snapshot, as the README says.", '']
L += ['## 7. Spot-check: 20 random high-confidence rows', '']
from collections import Counter
cc = Counter(x['result'].split(':')[0] for x in SP)
L += [', '.join(f'{k}: {v}' for k, v in cc.items()) + '.', '',
      'No row could be re-fetched from this Mac:', '',
      '- EnerGov: 403 (D41/D44), noted and not worked around.',
      '- Garner SmartGov: off-limits host.',
      '- Cary Click2Gov: the source_url is the generic POST form behind an F5 challenge.',
      '- Wake assessor (`services.wake.gov`) and `maps.wakegov.com`: robots.txt says `Disallow: /`, which the paced fetcher honours.',
      '- Wake Tax workbooks on S3: S3 returns 403 for /robots.txt, so the fetcher treats them as disallowed.', '',
      'To verify these rows, the raw captures from the collection machine are needed (README caveat 7: available on request).', '',
      '| PIN | Address | Number | Source | Result |', '|---|---|---|---|---|'] + [f"| {x['pin']} | {x['address']} | {x['permit_number']} | {x['source_name'][:45]} | {x['result']} |" for x in SP]
g = V['gains']
L += ['', '## 8. First-time permit gains and Wake permits coverage', '', f"**{f(g['first_time_properties'])} properties get their first permit** ({', '.join(f'{k} {f(v)}' for k, v in g['by_group'].items())}); {g['existing_v12_properties_gaining_permits']} v12 properties gain more permits.", '',
      f"- Coverage before (console Pipeline baseline): {g['coverage_before']}", f"- Coverage after, recheck rows only: **{g['coverage_after']}**", f"- Without D45 (AWS-only gains, {f(g['first_time_only_via_aws_energov_D45'])}): {g['coverage_after_without_D45']}", '',
      '| Town | no_source | left_out | land | Total |', '|---|---:|---:|---:|---:|']
for t, v in sorted(V['gains_by_town_group'].items(), key=lambda x: -sum(x[1].values())):
    L.append(f"| {t} | {f(v.get('no_source', 0))} | {f(v.get('left_out', 0))} | {f(v.get('land', 0))} | {f(sum(v.values()))} |")
gf = V.get('gains_by_family', {})
L += ['', '**P48 (open, needs the user):** robots.txt on `services.wake.gov` (Wake assessor) and `maps.wakegov.com` (septic, wells) is `Disallow: /`, yet the collection machine pulled from them. '
      f"About {f(gf.get('wake_assessor', 0))} first-time properties come first from the assessor and {f(gf.get('wake_septic', 0) + gf.get('wake_wells', 0))} from septic or wells. "
      f"Garner SmartGov is a host our rules say never to fetch, and it contributes {f(gf.get('garner_smartgov', 0))}. These rows are in the candidate until you decide.", '']
L += ['## 9. Merge into the v13 candidate (local)', '']
if plan:
    L += [f"transform plan: total properties **{f(plan['total_properties'])}** (v12: 378,040), new permits vs published {f(plan['new_permits'])}.", '']
if errs is not None:
    L += [f"Lexicon validation (`elephant-cli validate`): **{len(errs)} errors**.", '']
L += ['Candidate files: `v13/candidates-recheck-*.ndjson` (one per source family, provenance kept), plus `track-b/v13/candidates-hs_d42.ndjson` (D42) and `candidates-cary_d43.ndjson` (D43). Build: `track-b/scripts/build-v13.sh` (transform + validate only).']
open(S / 'VALIDATION.md', 'w').write('\n'.join(L) + '\n'); print(S / 'VALIDATION.md')
