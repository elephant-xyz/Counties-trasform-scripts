#!/usr/bin/env python3
import os
"""Round 2 Garner: re-run the APPROVED Garner address rule (D15, the Holly Springs rule, exactly as in
track-b/scripts/garner-build.py: full key, then loose key, ZIP narrows when it leaves a candidate; accept only a match
to exactly one property or to one PIN shared by several properties) on the 5,247 held cases that had no single
address match, after NORMALISING the permit address text only. No new matching rule, no condo sharing.

Normalisations (text only, each recorded per candidate):
  N1 punctuation / parenthetical / trailing " - <text>" after the street is dropped
  N2 leading zeros on the house number dropped
  N3 house-number unit suffix ("903-B", "1139 - B", "7981-7") moved to a unit ("903 ... UNIT B"); units are not keyed
  N4 "US HIGHWAY 70" / "US HWY 70" / "U S HWY 70" -> "US 70 HWY" (the county's spelling)
  N5 numeric ordinals 1ST..10TH -> FIRST..TENTH (the county spells them out, e.g. SEVENTH AVE)
  N6 ST/MT before a name -> SAINT/MOUNT (and back) only when the county uses that spelling for that street
  N7 unit text glued to the number by a comma or "#" etc. is already handled by addrkey (unit is not keyed)
Reads only local files. Writes link-candidates.ndjson + link-report.json in round2/garner. Does NOT build or apply.
"""
import csv, gzip, json, re, sys, collections as C
from pathlib import Path
from datetime import datetime, timezone, timedelta

W = Path(os.environ['WAKE_WORK_DIR'])
TB, TD = W / 'track-b', W / 'track-d'
OUT = W / 'track-e/gap-v9/round2/garner'

_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]
_ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']

ORD = {'1ST': 'FIRST', '2ND': 'SECOND', '3RD': 'THIRD', '4TH': 'FOURTH', '5TH': 'FIFTH', '6TH': 'SIXTH', '7TH': 'SEVENTH',
       '8TH': 'EIGHTH', '9TH': 'NINTH', '10TH': 'TENTH'}


def load_index():
    full, loose, names = C.defaultdict(list), C.defaultdict(list), set()
    prop = {}
    with open(TD / 'work/county_keys.csv', newline='') as f:
        for c in csv.DictReader(f):
            if not c['k_full']: continue
            e = (c['pin'], c['property_cid'], c['zip'] or None)
            full[c['k_full']].append(e); loose[c['k_loose']].append(e)
            names.add(' '.join(c['k_full'].split()[1:]))
            prop[c['property_cid']] = c
    return full, loose, names, prop


def normalise(addr, names):
    """Return (text, [applied normalisations])."""
    s = (addr or '').upper(); used = []
    s0 = s
    s = s.split(',')[0] if re.match(r'^\s*\d', s) else s       # addrkey also cuts at the first comma
    t = re.sub(r'\([^)]*\)', ' ', s)
    t = re.sub(r'\.(?!\d)', ' ', t)
    m = re.match(r'^(.*?\b(?:DRIVE|DR|ROAD|RD|STREET|ST|LANE|LN|COURT|CT|CIRCLE|CIR|AVENUE|AVE|WAY|BLVD|BOULEVARD|PLACE|PL|PKWY|PARKWAY|TRAIL|TRL|HWY)\b(?:\s+(?:E|W|N|S|EAST|WEST|NORTH|SOUTH))?)\s+-\s+.*$', t)
    if m: t = m.group(1)
    t = re.sub(r'\s+', ' ', t).strip()
    if t != re.sub(r'\s+', ' ', s).strip(): used.append('N1')
    m = re.match(r'^0+(\d+)\b(.*)$', t)
    if m: t = m.group(1) + m.group(2); used.append('N2')
    m = re.match(r'^(\d+)\s*-\s*([A-Z]{1,2}|\d{1,4}[A-Z]?)\s+(.*)$', t)
    # a number range ("100-110 X ST": second part >= first) is NOT a unit and is left alone
    if m and not (m.group(2).isdigit() and int(m.group(2)) >= int(m.group(1))):
        t = f'{m.group(1)} {m.group(3)} UNIT {m.group(2)}'; used.append('N3')
    m = re.match(r'^(\d+)\s+([A-DF-MO-RT-VX-Z](?:\s*&\s*[A-Z])?)\s+(?=[A-Z]{2})(.*)$', t)   # "1505 B HARTH DR", "411 A & B AVERSBORO RD" (not N/S/E/W)
    if m: t = f'{m.group(1)} {m.group(3)} UNIT {m.group(2)}'; used.append('N3')
    m = re.match(r'^(\d+)\s+1\s*/\s*2\s+(.*)$', t)
    if m: t = f'{m.group(1)} {m.group(2)} UNIT 1/2'; used.append('N8_half_address')
    t2 = re.sub(r'\bU\s?S\s*(?:HIGHWAY|HWY)\s*(\d+)\b', r'US \1 HWY', t)
    if t2 != t: t = t2; used.append('N4')
    toks = t.split()
    if any(w in ORD for w in toks[1:]):
        toks = [toks[0]] + [ORD.get(w, w) for w in toks[1:]]; t = ' '.join(toks); used.append('N5')
    # N6: SAINT/MOUNT spelling, only when the county knows that street with the other spelling
    kf = addr_key(t)[0]
    if kf and ' '.join(kf.split()[1:]) not in names:
        for a, b in (('ST', 'SAINT'), ('SAINT', 'ST'), ('MT', 'MOUNT'), ('MOUNT', 'MT')):
            t3 = re.sub(rf'^(\d+\s+(?:[NSEW]\s+)?){a}\s', rf'\1{b} ', t)
            k3 = addr_key(t3)[0] if t3 != t else None
            if k3 and ' '.join(k3.split()[1:]) in names: t = t3; used.append('N6'); break
    return t, used


def main():
    full, loose, names, prop = load_index()
    published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
    target = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v9/garner-no-permit.csv'))}
    target_pins = C.defaultdict(list)
    for r in target.values(): target_pins[r['pin']].append(r)

    def match(street, zip_):
        kf, kl, _ = addr_key(street) if street else (None, None, None)
        if not kf or kf.split()[0] == '0': return None, 'no_usable_address', None, []
        cand, how = full.get(kf), 'full'
        if not cand: cand, how = loose.get(kl), 'loose'
        if not cand: return None, 'no_match', None, []
        if zip_ and any(z == zip_ for _, _, z in cand): cand = [e for e in cand if e[2] == zip_]
        pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
        if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property'), how, sorted(props)
        return None, 'ambiguous_multi_pin', how, sorted(props)

    # held rows (for status/dates) by (number, file, page)
    rows = {}
    for l in open(TB / 'garner/rows.ndjson'):
        r = json.loads(l); rows.setdefault((r['number'], r['file'], r['page']), r)
    # Wake County permits by parcel for the same dedupe as the build
    v3links = json.load(open(TB / 'work/links-v3.json')).get('wake_county', {})
    ny = lambda ms: None if ms is None else (datetime.fromtimestamp(ms / 1000, timezone.utc).date().isoformat() if ms % 86400000 == 0 else (datetime.fromtimestamp(ms / 1000, timezone.utc) - timedelta(hours=5)).date().isoformat())
    wc = C.defaultdict(list)
    with gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt') as f:
        for l in f:
            a = json.loads(l)['attributes']; num = (a['PERMIT_NUMBER'] or '').strip()
            pin = (a['PIN'] or '').strip() or (v3links.get(num) or {}).get('pin')
            if pin: wc[pin].append((num, ny(a['APPLICATION_DATE']), ny(a['ISSUE_DATE'])))
    iso = lambda d: None if not d else '{2}-{0}-{1}'.format(*d.split('/'))

    sk = [json.loads(l) for l in open(TB / 'garner/skipped.ndjson')]
    sk = [x for x in sk if x['reason'] == 'no_single_address_match']
    out, tally, by_norm, still = [], C.Counter(), C.Counter(), C.Counter()
    for x in sk:
        r = rows.get((x['number'], x['file'], x['page'])) or {}
        street, zip_ = x.get('address'), x.get('zip')
        p0 = match(street, zip_)
        assert p0[0] is None, x                     # the build's own result is reproduced
        nt, used = normalise(street, names)
        if not used:
            still[('no_normalisation_applies', x['cls'])] += 1; continue
        pin, cls, how, props = match(nt, zip_)
        if not pin:
            still[(f'after_normalisation_{cls}', x['cls'])] += 1; continue
        d = r.get('dates') or {}
        is_mig = x['file'] == 'garner-2023-q1.pdf' and d.get('submitted') == '01/01/2023' and x['number'].isdigit()
        applied, issued = (None, None) if is_mig else (iso(d.get('submitted')), iso(d.get('issued')))
        dups = [w for w in wc.get(pin, []) if w[0] == x['number'] or (issued and w[2] == issued) or (applied and w[1] == applied)]
        tp = [t for t in target_pins.get(pin, [])]
        tprop = [pc for pc in props if pc in target]
        seg = sorted({target[pc]['segment'] for pc in tprop})
        rec = {'number': x['number'], 'case_type': x['case_type'], 'status': r.get('status'), 'file': x['file'], 'page': x['page'],
               'address_as_printed': street, 'zip': zip_, 'address_normalised': nt, 'normalisations': used,
               'rule': f'D15 address only ({cls}, {how} key) after normalisation', 'match_class': cls, 'key': how,
               'pin': pin, 'property_cids': props, 'pin_in_published_gis': pin in published,
               'applied': applied, 'issued': issued, 'migrated_no_dates': is_mig,
               'duplicate_of_wake_county_permit': dups[0][0] if dups else None,
               'covers_target_property': bool(tprop) and cls == 'unique', 'target_property_cids': tprop if cls == 'unique' else [],
               'target_segment': seg, 'pin_has_target_units': len(tp),
               'previous_skip_class': x['cls']}
        # flag (do not drop) loose-key links whose printed direction differs from the county address's direction
        pd = {w for w in (addr_key(nt)[0] or '').split()[1:] if w in ('N', 'S', 'E', 'W')}
        cd = {w for w in (prop[props[0]]['k_full'] or '').split()[1:] if w in ('N', 'S', 'E', 'W')}
        rec['direction_conflict'] = bool(pd and cd and pd != cd) or bool(pd and not cd and how == 'loose' and False)
        rec['flags'] = [f for f, on in (('direction_conflict', rec['direction_conflict']), ('half_address', 'N8_half_address' in used),
                                        ('migrated_no_dates', is_mig), ('parcel_in_other_town', prop[props[0]]['city'] not in ('GARNER', ''))) if on]
        out.append(rec)
        tally[(cls, how)] += 1
        for n in used: by_norm[n] += 1
    with open(OUT / 'link-candidates.ndjson', 'w') as f:
        for r in out: f.write(json.dumps(r) + '\n')
    ok = [r for r in out if not r['duplicate_of_wake_county_permit']]
    cov = {pc for r in ok for pc in r['target_property_cids']}
    rep = {'input_cases': len(sk), 'by_previous_class': dict(C.Counter(x['cls'] for x in sk)),
           'candidates': len(out), 'candidates_dup_of_wake_county': len(out) - len(ok),
           'candidates_by_rule': {f'{a}/{b}': v for (a, b), v in tally.items()},
           'normalisation_use': dict(by_norm),
           'candidates_by_case_type': dict(C.Counter(r['case_type'] for r in ok).most_common()),
           'candidates_landing_on_target_property': sum(1 for r in ok if r['covers_target_property']),
           'target_properties_newly_covered': len(cov),
           'flagged': dict(C.Counter(f for r in ok for f in r['flags'])),
           'target_properties_newly_covered_without_flagged': len({pc for r in ok if not ({'direction_conflict', 'half_address'} & set(r['flags'])) for pc in r['target_property_cids']}),
           'target_properties_newly_covered_by_segment': dict(C.Counter(target[pc]['segment'] for pc in cov)),
           'candidates_on_pin_with_target_condo_units_only': sum(1 for r in ok if not r['covers_target_property'] and r['pin_has_target_units']),
           'distinct_pins': len({r['pin'] for r in ok}), 'pin_not_in_published_gis': sum(1 for r in ok if not r['pin_in_published_gis']),
           'still_unmatched': {f'{a} (was {b})': v for (a, b), v in still.most_common()}}
    json.dump(rep, open(OUT / 'link-report.json', 'w'), indent=1)
    print(json.dumps(rep, indent=1))


if __name__ == '__main__':
    main()
