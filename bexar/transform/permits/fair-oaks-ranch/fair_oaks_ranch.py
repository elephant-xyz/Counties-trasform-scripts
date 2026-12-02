"""Fair Oaks Ranch project master reports: second-pass matcher and staging.
usage: fair_oaks_ranch.py <subcommand> <args>"""
import sys


# ---- link-strict: was link_for_strict2.py
def cmd_link_strict():
    """Second-pass Fair Oaks Ranch matcher for rows the first pass left unmatched.

Guards (all must hold):
  canonical street: every token mapped to one abbreviation set, one trailing generic street type dropped
  exact number: the permit's house number exists in BCAD situs on that canonical street (situs range)
  single street: one prop_id for the key (zips 78015/78006), and no other BCAD street name extends or is a prefix of it
usage: fair_oaks_ranch.py link-strict <libdir> <for_links.json> <out.json>
"""
    import sys, json, re, collections
    sys.path.insert(0, sys.argv[1])
    import duckdb, addrmatch as M

    EXTRA = {'VEW': 'VW', 'MANOR': 'MNR', 'MNR': 'MNR', 'TR': 'TRL', 'PKY': 'PKWY', 'CIRCLE': 'CIR', 'DRIVE': 'DR',
             'SAINT': 'ST', 'MOUNT': 'MT', 'MT': 'MT', 'FORT': 'FT'}
    TYPES = {'DR', 'LN', 'RD', 'ST', 'AVE', 'CIR', 'CT', 'TRL', 'PKWY', 'BLVD', 'WAY', 'PL', 'CV', 'LOOP'}  # generic types only; descriptive ones (BND, RDG, VW...) stay in the name
    UNIT = re.compile(r'^(?:[A-Z]{1,4}-?\d{0,2}[A-Z]?|\d{1,4}|CONDO|#\w+)$')

    def canon(addr, strip_unit):
        a = re.sub(r'#\s*\w+', ' ', addr.upper().split(',')[0])
        a = re.sub(r'[^A-Z0-9& ]', ' ', a)
        t = a.split()
        if len(t) < 2 or not re.fullmatch(r'\d+', t[0]): return None
        if '&' in t[0] or (len(t) > 1 and t[1] == '&'): return None
        num = t[0].lstrip('0')
        rest = t[1:]
        if strip_unit:
            while len(rest) > 1 and UNIT.match(rest[-1]) and rest[-1] not in M.SUF and rest[-1] not in M.DIR: rest = rest[:-1]
        rest = [EXTRA.get(x, M.SUF.get(x, M.DIR.get(x, x))) for x in rest]
        # cut trailing words after the first street-type token that follows a name token (e.g. "RD CAR WASH")
        for i in range(1, len(rest)):
            if rest[i] in TYPES and i < len(rest) - 1 and all(not re.fullmatch(r'\d+', y) for y in rest[i + 1:]):
                rest = rest[:i + 1]; break
        while len(rest) > 1 and rest[-1] in set(M.DIR.values()): rest = rest[:-1]
        if len(rest) > 1 and rest[-1] in TYPES: rest = rest[:-1]
        while len(rest) > 1 and rest[0] in M.DIR.values(): rest = rest[1:]
        return num, ' '.join(rest)

    con = duckdb.connect('/tmp/bexar/bx.duckdb', read_only=True)
    idx = collections.defaultdict(set); spell = collections.defaultdict(set); info = {}
    for pid, addr, a, b, subd, legal in con.sql(
            "select pid, addr, in202, inp5, p.subdivision, p.property_legal_description_text from props "
            "join '/tmp/bexar/atlas/c_property.parquet' p on p.parcel_identifier=pid "
            "where zip in ('78015','78006') and addr is not null").fetchall():
        c = canon(addr, False)
        if not c: continue
        idx[c].add(pid)
        raw = M.norm(addr)
        spell[c[1]].add(raw[1] if raw else c[1])
        info[pid] = (addr, bool(a or b), subd, legal)

    cores = {k[1] for k in idx}
    # single-street guard: reject a street whose name is a prefix of (or extends) another street's name (FAIRWAY vs FAIRWAY BND)
    near = {c: any(d != c and (d.startswith(c + ' ') or c.startswith(d + ' ')) for d in cores) for c in cores}
    out, why = [], collections.Counter()
    for r in json.load(open(sys.argv[2])):
        if r['rule'] != 'no_match': continue
        c = canon(r.get('property') or '', True)
        if not c: why['unparsable_or_multi'] += 1; continue
        pids = idx.get(c, set())
        if not pids: why['no_exact_number_on_canonical_street'] += 1; continue
        if len(pids) > 1: why['multi_prop'] += 1; continue
        if near[c[1]]: why['near_duplicate_street_name'] += 1; continue
        pid = next(iter(pids)); addr, cov, subd, legal = info[pid]
        p = (r.get('property') or '').upper().split()
        unit = p[-1] if len(p) > 2 and UNIT.match(p[-1]) and p[-1] not in M.SUF else None
        why['linked'] += 1
        out.append(dict(r, unit=unit, pid=pid, rule='for_canonical_street_exact_number_unique', bcad_addr=addr,
                        covered=cov, subd=subd, legal=legal))
    json.dump(out, open(sys.argv[3], 'w'))
    print(dict(why), 'props', len({o['pid'] for o in out}), 'first-permit', len({o['pid'] for o in out if not o['covered']}))


# ---- stage: was stage_for.py
def cmd_stage():
    """Stage linked Fair Oaks Ranch permits as property_improvement records."""
    import json, sys, datetime, collections
    TYPE = {'IRR-RES': ('LandscapeIrrigation', 'New'), 'IRR-COM': ('LandscapeIrrigation', 'New'),
            'RMD-RES': ('GeneralBuilding', 'Alteration'), 'RMD-COM': ('CommercialConstruction', 'Alteration'),
            'FEN': ('Fencing', 'New'), 'BLD-NRES': ('ResidentialConstruction', 'New'), 'BLD-NCOM': ('CommercialConstruction', 'New'),
            'SWIM': ('PoolSpaInstallation', 'New'), 'ADD-RES': ('BuildingAddition', 'Addition'), 'ADD-COM': ('BuildingAddition', 'Addition'),
            'SOLAR': ('Solar', 'New'), 'DRIVEWAY': ('DrivewayPermit', None), 'ROW': ('RightOfWayPermit', None),
            'DEMO': ('Demolition', 'Remove'), 'MOVING': ('StructureMove', 'Other')}

    def d(s):
        if not s or s.startswith('0/00'): return None
        x = datetime.datetime.strptime(s, '%m/%d/%Y').date()
        return x.isoformat() if datetime.date(1990, 1, 1) <= x <= datetime.date(2026, 11, 28) else 'BAD'

    out, why = [], collections.Counter()
    for r in json.load(open(sys.argv[1])):
        if not r.get('pid'): why[r['rule']] += 1; continue
        st = (r.get('status') or '').split()
        st = ' '.join(st[:2]) if st[:2] == ['Not', 'Started'] else (st[0] if st else '')
        if st.upper() == 'VOID': why['void'] += 1; continue
        if r['type_code'] not in TYPE: why['excluded_type:' + r['type_code']] += 1; continue
        status = 'Completed' if st.upper() == 'COMPLETE' else 'Permitted'
        dates = {k: d(r.get(k)) for k in ('applied', 'issued', 'completed')}
        if 'BAD' in dates.values(): why['invalid_date_quarantined'] += 1; continue
        if not dates['issued']: why['no_issue_date'] += 1; continue
        t, a = TYPE[r['type_code']]
        rec = {'source_http_request': {'method': 'GET', 'url': f"https://www.fairoaksranch.gov/ArchiveCenter/ViewFile/Item/{r['adid']}"},
               'request_identifier': f"fairoaksranch:{r['permit']}", 'permit_number': r['permit'],
               'improvement_type': t, 'improvement_action': a, 'improvement_status': status,
               'application_received_date': dates['applied'], 'permit_issue_date': dates['issued'],
               'completion_date': dates['completed'] if status == 'Completed' else None,
               'contractor_type': None, 'permit_required': True}
        out.append({'bcad_prop_id': r['pid'], 'rule': r['rule'], 'first_permit_property': not r['covered'],
                    'source': 'City of Fair Oaks Ranch Building Codes Report (monthly PDF)', 'source_role': 'issuer',
                    'raw_type': f"{r['type_code']} {r['type_name']}", 'raw_status': r.get('status'), 'unit_code': r.get('unit'),
                    'property_improvement': rec})
    assert len({o['property_improvement']['permit_number'] for o in out}) == len(out)
    with open(sys.argv[2], 'w') as f:
        for o in out: f.write(json.dumps(o) + '\n')
    print('staged', len(out), 'props', len({o['bcad_prop_id'] for o in out}),
          'first-permit props', len({o['bcad_prop_id'] for o in out if o['first_permit_property']}), dict(why))


COMMANDS = {
    'link-strict': cmd_link_strict,
    'stage': cmd_stage,
}
HELP = {
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
