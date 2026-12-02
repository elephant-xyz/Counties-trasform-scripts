"""Bexar County OSSF (GovPilot) septic permits: link the rows new since a snapshot, then stage them.
usage: ossf.py <subcommand> <args>"""
import sys


# ---- link-delta: was link_delta.py
def cmd_link_delta():
    import os
    """Link GovPilot OSSF rows that are new since the 2026-11-28 snapshot, with the same rules as the first run."""
    import json, sys, duckdb
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
    from addrmatch import situs_index, match, norm
    old = {r['ID'] for r in json.load(open('/tmp/bexar/govpilot/l308.json'))['data']}
    new = [r for r in json.load(open(sys.argv[1]))['data'] if r['ID'] not in old]
    con = duckdb.connect('/tmp/bexar/bx.duckdb', read_only=True)
    idx = situs_index(con)
    flags = {p: (a, b) for p, a, b in con.sql("select pid, in202, inp5 from props").fetchall()}
    PLACEHOLDER = ('14806 VALENCIA CIR', '2011 SANDY BND')
    out = []
    for r in new:
        pid, rule, c = match(idx, r['Well Address'])
        if rule not in ('num_street_unique', 'num_street_suffix_unique'): pid = None
        fadd = r.get('FADDRESS') or ''
        real = bool(fadd) and not any(p in fadd.upper() for p in PLACEHOLDER)
        agree = False
        if real and pid:
            p2, r2, _ = match(idx, fadd)
            agree = p2 == pid
        a, b = flags.get(pid, (False, False))
        out.append({'ref': r['Reference No'], 'addr': r['Well Address'], 'fadd': fadd, 'pid': pid, 'rule': rule, 'agree': agree,
                    'covered': bool(a or b), 'type': r['Application Type'], 'status': r['Status'],
                    'app': r['Application Date'], 'dec': r['Decision Date']})
    json.dump(out, open(sys.argv[2], 'w'), indent=1)
    for o in out: print(o['ref'], o['status'], o['pid'], o['rule'], o['agree'], o['fadd'][:40], '|', o['addr'])


# ---- stage-delta: was stage_delta.py
def cmd_stage_delta():
    """Stage Bexar County OSSF (GovPilot) septic permits linked to BCAD prop_ids."""
    import json, sys, datetime, collections

    NODATE = len(sys.argv) > 3
    links = json.load(open('/tmp/gaps/ossf/links_delta.json'))
    raw = {r['Reference No']: r for r in json.load(open('/tmp/gaps/ossf/l308_20261202.json'))['data']}
    PLACEHOLDER = ('14806 VALENCIA CIR', '2011 SANDY BND')
    STATUS = {'Completed': 'Completed', 'Renewal Completed': 'Completed', 'Updated by Repair': 'Completed', 'Approved': 'Permitted'}
    ACTION = {'New Construction': 'New', 'Repair': 'Repair', 'Emergency Repair': 'Repair', 'Emergency Repair and Renew': 'Repair',
              'Temporary Holding Tank': 'Other', '': None}

    def d(s):
        if not s: return None
        return datetime.datetime.strptime(s.split()[0], '%m/%d/%Y').date().isoformat()

    out, why = [], collections.Counter()
    for l in links:
        r = raw[l['ref']]
        if not l['pid']: why[l['rule']] += 1; continue
        real_geo = l['fadd'] and not any(p in l['fadd'] for p in PLACEHOLDER)
        if real_geo and not l['agree']: why['geocode_disagrees'] += 1; continue
        if r['Application Type'] in ('Renew',): why['renewal_only'] += 1; continue
        if r['Status'] not in STATUS: why['not_issued:' + r['Status']] += 1; continue
        if not r['Application Date'] and not r['Decision Date'] and not NODATE: why['no_date'] += 1; continue
        if l['covered']: why['already_covered_property'] += 1
        rec = {
            'source_http_request': {'method': 'GET', 'url': 'https://map.govpilot.com/api/v1/datalayer/308/data', 'retrieved_at': '2026-12-02'},
            'request_identifier': 'bexar-ossf:' + l['ref'],
            'permit_number': l['ref'],
            'improvement_type': 'Plumbing',
            'improvement_action': ACTION.get(r['Application Type']),
            'improvement_status': STATUS[r['Status']],
            'application_received_date': d(r['Application Date']),
            'permit_issue_date': d(r['Decision Date']),
            'completion_date': None,
            'contractor_type': None,
            'permit_required': True,
        }
        out.append({'bcad_prop_id': l['pid'], 'rule': 'ossf_' + l['rule'] + ('+geocode_agree' if real_geo else ''),
                    'first_permit_property': not l['covered'], 'source': 'Bexar County Environmental Services OSSF (GovPilot public map)',
                    'source_role': 'issuer', 'property_improvement': rec})
    seen = collections.Counter(o['property_improvement']['permit_number'] for o in out)
    assert max(seen.values()) == 1
    with open(sys.argv[2], 'w') as f:
        for o in out: f.write(json.dumps(o) + '\n')
    print('staged', len(out), 'first-permit props', len({o['bcad_prop_id'] for o in out if o['first_permit_property']}), dict(why))


COMMANDS = {
    'link-delta': cmd_link_delta,
    'stage-delta': cmd_stage_delta,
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
