#!/usr/bin/env python3
"""Owner and mailing address for the added roll accounts, as transform.mjs writes them for GIS rows.

Input: owners.ndjson from parse-owners.mjs (transform.mjs owner() applied to the extract's Owner 1; mailing =
Mailing Address 1-3 joined with ', ' as transform.mjs joins ADDR1-3).
Linking, as transform.mjs: the owner goes on the transfer that carries the deed (lowest n with deed_n.json
among the transfers assessor.mjs wrote, which are numbered newest first like transform.mjs's), else on
transfer 1. With no transfer at all, transform.mjs writes an undated transfer and links the owner to it; so
does NOT (user decision: no undated transfers; such accounts get no owner). Files: <kind>_1.json, relationship sales_history_has_<kind>; address_2.json with
<kind>_has_mailing_address. No existing file changes except the County data-group root (new links).
usage: add_owners.py <in-dir> <out-dir> <owners.ndjson> [--only ids] [--stats out.json]
"""
import json, os, re, sys, zipfile, collections

COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq'
SRC = os.path.join(os.path.dirname(__file__), '..', 'source')
st = collections.Counter()


def main():
    a = sys.argv[1:]
    src, out, ownf = a[0], a[1], a[2]
    only = set(a[a.index('--only') + 1].split(',')) if '--only' in a else None
    statsf = a[a.index('--stats') + 1] if '--stats' in a else None
    req = {'method': 'GET', 'url': json.load(open(f'{SRC}/RealEstData11252026.zip.receipt.json'))['request']['url']}
    owners = {r['reid']: r for r in map(json.loads, open(ownf))}
    # item 5: the 104 new parcels take geometry and owner/mailing from today's GIS row (transformRow output);
    # their GIS owner replaces the extract owner so the property keeps one owner record.
    gis = {r['reid']: r for r in map(json.loads, open(a[a.index('--gis') + 1]))} if '--gis' in a else {}
    os.makedirs(out, exist_ok=True)
    for f in sorted(os.listdir(src)):
        if not f.endswith('.zip'):
            continue
        pid = f[:-4]
        if only is not None and pid not in only:
            continue
        o = owners.get(pid)
        if o is None:  # GIS properties (published owners stay as they are)
            os.link(f'{src}/{f}', f'{out}/{f}'); continue
        g = gis.get(pid)
        if g:
            o = {'kind': g['kind'], 'gis': g}
            st[f'gis104_owner_kind_{g["kind"]}'] += 1
        else:
            st[f'owner_kind_{o["kind"]}'] += 1
        if o['kind'] not in ('person', 'company') and not g:
            os.link(f'{src}/{f}', f'{out}/{f}'); continue
        with zipfile.ZipFile(f'{src}/{f}') as z:
            files = {n: z.read(n) for n in z.namelist()}
        root = json.loads(files[f'{COUNTY}.json']); rels = root['relationships']
        if g:
            assert 'parcel_has_geometry' not in rels
            for i, geo in enumerate(g['geoms'], 1):
                gn, grn = f'geometry_{i}.json', f'relationship_parcel_has_geometry_{i}.json'
                assert gn not in files
                files[gn] = json.dumps(geo).encode()
                files[grn] = json.dumps({'from': {'/': './parcel.json'}, 'to': {'/': './' + gn}}).encode()
                rels.setdefault('parcel_has_geometry', []).append({'/': './' + grn})
                st['gis104_geometry_written'] += 1
            st['gis104_properties_with_geometry'] += 1
            if o['kind'] not in ('person', 'company'):
                files[f'{COUNTY}.json'] = json.dumps(root).encode()
                with zipfile.ZipFile(f'{out}/{f}', 'w', zipfile.ZIP_DEFLATED) as z:
                    for n in sorted(files):
                        z.writestr(n, files[n])
                continue
        base = {'source_http_request': req, 'request_identifier': pid}
        nums = sorted(int(m.group(1)) for n in files if (m := re.fullmatch(r'sales_history_(\d+)\.json', n)))
        if nums:
            deeded = [n for n in nums if f'deed_{n}.json' in files]
            sh = f'sales_history_{deeded[0] if deeded else 1}.json'
            st['owner_linked_to_deed_transfer' if deeded else 'owner_linked_to_transfer_1_no_deed'] += 1
        else:
            # user decision 2026-11-26: no undated transfers; an account with no transfer in the extract gets
            # no owner and no mailing address (geometry of the 104 is still written).
            st['owner_skipped_no_transfer'] += 1
            if g:
                files[f'{COUNTY}.json'] = json.dumps(root).encode()
                with zipfile.ZipFile(f'{out}/{f}', 'w', zipfile.ZIP_DEFLATED) as z:
                    for n in sorted(files):
                        z.writestr(n, files[n])
            else:
                os.link(f'{src}/{f}', f'{out}/{f}')
            continue
        kind = o['kind']; fn = f'{kind}_1.json'
        assert fn not in files and 'address_2.json' not in files
        if g:
            files[fn] = json.dumps(g['owner_record']).encode()
        else:
          ow = o['owner']
          files[fn] = json.dumps({**base, 'name': ow['name'], 'sunbiz_document_number': None} if kind == 'company' else
                               {**base, 'first_name': ow['first_name'], 'last_name': ow['last_name'], 'middle_name': ow['middle_name'],
                                'prefix_name': None, 'suffix_name': ow['suffix_name'], 'birth_date': None,
                                'us_citizenship_status': None, 'veteran_status': None}).encode()
        rn = f'relationship_sales_history_{kind}_1.json'
        files[rn] = json.dumps({'from': {'/': './' + sh}, 'to': {'/': './' + fn}}).encode()
        rels[f'sales_history_has_{kind}'] = [{'/': './' + rn}]
        st[f'{kind}_written'] += 1
        mail_rec = (g['mail_record'] if g else ({**base, 'unnormalized_address': o['mail']} if o['mail'] else None))
        if mail_rec:
            files['address_2.json'] = json.dumps(mail_rec).encode()
            mrn = f'relationship_{kind}_mailing_address_1.json'
            files[mrn] = json.dumps({'from': {'/': './' + fn}, 'to': {'/': './address_2.json'}}).encode()
            rels[f'{kind}_has_mailing_address'] = [{'/': './' + mrn}]
            st['mailing_address_written'] += 1
        files[f'{COUNTY}.json'] = json.dumps(root).encode()
        with zipfile.ZipFile(f'{out}/{f}', 'w', zipfile.ZIP_DEFLATED) as z:
            for n in sorted(files):
                z.writestr(n, files[n])
    o = dict(sorted(st.items()))
    print(json.dumps(o, indent=1))
    if statsf:
        json.dump(o, open(statsf, 'w'), indent=1)


if __name__ == '__main__':
    main()
