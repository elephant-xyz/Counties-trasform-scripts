#!/usr/bin/env python3
"""Denton County TX (48121): the report's Permits by source rows and this machine's per-source progress.

  permit-sources-denton.py <merged-by-pid.jsonl> <report checkout> <coverage data dir>

1. Replaces the 48121 rows of <report>/data/permit-sources.csv with one row per Denton source or city
   (active sources keyed by the request host of the published permit records, blocked cities with the reason).
2. Writes <coverage data dir>/artifacts/permits/denton/sources/<source_key>/progress.json for every active source:
   records, properties and date range counted from the merged permits (the data of the current Atlas PR), status
   'uploaded', and a note saying whether the source is complete and where it is published.
The hourly county-coverage autopush ships the progress files; the report shows them as Local rows.
"""
import csv, importlib.util, io, json, os, re, sys
from collections import defaultdict
from datetime import datetime, timezone

FIPS = '48121'
VERIFIED = '2026-12-01'
PR_OPEN = 'in Persist (Atlas #252, loaded 12-01)'
PERSIST = 'in Persist (Atlas #239)'

# key, name, type, description, portal_url, key_prefixes, harvest_mode, date_basis, target_from, note
ACTIVE = [
    ('denton-dcad-permits', 'Denton CAD permit copy', 'assessor_page',
     'Denton Central Appraisal District certified export permit records for every city (secondary copy, replaced by city sources where they exist)',
     'https://dentoncad.net/en/data-search/download-data.html', 'dentoncad.net', 'bulk', 'issue', '',
     f'Complete: baseline for all cities incl. towns with no public list. {PERSIST}'),
    ('denton-frisco-etrakit', 'City of Frisco eTRAKiT', 'city_portal', 'City of Frisco eTRAKiT permit search and detail pages',
     'https://etrakit.friscotexas.gov/etrakit/Search/permit.aspx', 'etrakit.friscotexas.gov', 'date_desc', 'issue', '1995-01-01',
     f'Complete: list {PERSIST}. Detail pages (60,142) done 12-01 {PR_OPEN}. Before 1995: not online'),
    ('denton-flower-mound-etrakit', 'Town of Flower Mound eTRAKiT', 'city_portal', 'Town of Flower Mound CentralSquare eTRAKiT permit search',
     'https://flmd.csqrcloud.com/community-etrakit/Search/permit.aspx', 'flmd.csqrcloud.com', 'date_desc', 'issue', '1998-01-01',
     f'Complete: 1998+ {PERSIST}. Before 1998: not online'),
    ('denton-carrollton-cityview', 'City of Carrollton CityView (Denton County part)', 'city_portal',
     'City of Carrollton CityView Portal permit locator, Denton County part of the city',
     'https://cityserve.cityofcarrollton.com/CityViewPortal/Permit/Locator', 'cityserve.cityofcarrollton.com', 'per_parcel', 'any', '1990-01-01',
     f'Complete: 1990+ {PERSIST}'),
    ('denton-city-of-denton', 'City of Denton open data and eTRAKiT', 'open_data',
     'City of Denton open data permit files (2016+) and the legacy eTRAKiT permit history (1995-2020)',
     'https://data.cityofdenton.com/dataset/building-safety-yearly-permits', 'data.cityofdenton.com|dntn.csqrcloud.com', 'bulk', 'issue', '1995-01-01',
     f'Complete: 2007+ {PERSIST}. 1995-2006 harvested 12-01 {PR_OPEN}. Before 1995: records request only'),
    ('denton-the-colony-etrakit', 'City of The Colony eTRAKiT', 'city_portal', 'City of The Colony eTRAKiT permit search',
     'https://tcol-trk.aspgov.com/eTRAKiT/Search/permit.aspx', 'tcol-trk.aspgov.com', 'date_desc', 'issue', '2002-08-01',
     f'Complete: 2002-08+ {PERSIST}. Address rule added {PR_OPEN}'),
    ('denton-mygov-public', 'MyGov public portal (Little Elm / Celina / Double Oak / Roanoke)', 'city_portal',
     'Tyler MyGov public address lookup used by Little Elm, Celina, Double Oak and Roanoke',
     'https://public.mygov.us/little_elm_tx/lookup', 'public.mygov.us', 'per_parcel', 'any', '2006-06-01',
     f'Complete: Little Elm 2006-06+, Celina to 2025-11, Double Oak 2022-08+ {PERSIST}. Roanoke 2018+ harvested 12-01 {PR_OPEN}'),
    ('denton-fort-worth-arcgis', 'City of Fort Worth open data (Denton County part)', 'open_data',
     'City of Fort Worth ArcGIS open data development permits, Denton County part of the city',
     'https://services5.arcgis.com/3ddLCBXe1bRt7mzj/arcgis/rest/services/CFW_Open_Data_Development_Permits_View/FeatureServer/0',
     'hub.arcgis.com', 'bulk', 'issue', '2001-07-01', f'Complete: 2001-07+ {PERSIST}'),
    ('denton-county-gis', 'Denton County development permits GIS', 'county_gis',
     'Denton County GIS development permit layer for unincorporated areas (1995 to 2023-06)',
     'https://gis.dentoncounty.gov/', 'gis.dentoncounty.gov', 'bulk', 'issue', '1995-01-01',
     f'Complete: unincorporated 1995 to 2023-06 {PERSIST}. Newer years come from the county EnerGov row'),
    ('denton-county-energov', 'Denton County EnerGov', 'county_portal', 'Denton County Tyler EnerGov Civic Access permit search (unincorporated, 2023+)',
     'https://dentoncountytx-energovweb.tylerhost.net/apps/selfservice#/search', 'dentoncountytx-energovweb.tylerhost.net', 'date_desc', 'application', '2023-05-01',
     f'Complete: 2023-05+ {PERSIST}. Septic permits linked by map point {PR_OPEN}'),
    ('denton-county-monthly-reports', 'Denton County monthly permit reports', 'file_archive',
     'Denton County Development Services monthly permit CSV reports', 'https://www.dentoncounty.gov/', 'dentoncounty.gov', 'file_archive', 'issue', '2025-01-01',
     f'Complete: 2025+ {PR_OPEN}'),
    ('denton-lewisville-query', 'City of Lewisville issued permits', 'open_data',
     'City of Lewisville query service issued-permit files (MGO, 2019-10+) and the city metrics sheets',
     'https://eservices.cityoflewisville.com/BuildingPermitsIssued/', 'query.cityoflewisville.com|docs.google.com', 'bulk', 'issue', '2019-10-01',
     f'Complete: 2019-10+ {PR_OPEN}. Before 2019-10: records request only'),
    ('denton-plano-arcgis', 'City of Plano BI permits (Denton County part)', 'open_data',
     'City of Plano BI_Permits map service, Denton County part of the city', 'https://maps.planogis.org/', 'maps.planogis.org', 'bulk', 'issue', '2016-01-01',
     f'Complete: 2016+ {PR_OPEN}. Before 2014: login only'),
    ('denton-dallas-open-data', 'City of Dallas open data (Denton County part)', 'open_data',
     'City of Dallas Socrata building permits, Denton County part of the city', 'https://www.dallasopendata.com/d/e7gq-4sah', 'dallasopendata.com', 'bulk', 'issue', '2010-10-01',
     f'Complete: 2010-10+ {PERSIST}'),
    ('denton-prosper-energov', 'Town of Prosper EnerGov (Denton County part)', 'city_portal',
     'Town of Prosper Tyler EnerGov Civic Access permit search and city reports', 'https://prospertx-energovweb.tylerhost.net/apps/SelfService#/search',
     'prospertx-energovweb.tylerhost.net|prospertx.gov', 'date_desc', 'application', '2023-01-01', f'Complete: 2023+ {PERSIST}. Before 2023: not online'),
    ('denton-southlake-energov', 'City of Southlake EnerGov (Denton County part)', 'city_portal', 'City of Southlake Tyler EnerGov self-service permit search',
     'https://energov.cityofsouthlake.com/EnerGov_Prod/SelfService#/search', 'energov.cityofsouthlake.com', 'per_parcel', 'any', '',
     f'Complete: {PERSIST}'),
    ('denton-corinth', 'City of Corinth EnerGov and eTRAKiT', 'city_portal', 'City of Corinth Tyler EnerGov Civic Access (2025+) and legacy eTRAKiT',
     'https://cityofcorinthtx-energovweb.tylerhost.net/apps/selfservice#/search', 'cityofcorinthtx-energovweb.tylerhost.net|trakit.cityofcorinth.com',
     'date_desc', 'application', '2025-03-27', f'Complete: {PERSIST}. Before 2025-03: legacy eTRAKiT part only'),
    ('denton-coppell-energov', 'City of Coppell EnerGov (Denton County part)', 'city_portal', 'City of Coppell Tyler EnerGov self-service permit search',
     'https://energovcss.coppelltx.gov/EnerGovProd/SelfService#/search', 'energovcss.coppelltx.gov', 'per_parcel', 'any', '', f'Complete: {PERSIST}'),
    ('denton-northlake-archive', 'Town of Northlake permit reports', 'file_archive', 'Town of Northlake Archive Center monthly permit reports',
     'https://www.town.northlake.tx.us/Archive.aspx', 'town.northlake.tx.us', 'file_archive', 'issue', '2021-12-01',
     f'Complete: 2021-12+ {PR_OPEN}. Portal behind Cloudflare check'),
    ('denton-argyle-iworq', 'Town of Argyle iWorQ permit map', 'city_portal', 'Town of Argyle iWorQ public permit map',
     'https://argyletx.portal.iworq.net/portalhome/argyletx', 'argyletx.portal.iworq.net', 'bulk', 'none', '',
     f'Complete: public map records {PR_OPEN}. Permit search needs a login'),
    ('denton-krum-iworq', 'City of Krum iWorQ permit map', 'city_portal', 'City of Krum iWorQ public permit map',
     'https://krum.portal.iworq.net/portalhome/krum', 'krum.portal.iworq.net', 'bulk', 'none', '',
     f'Complete: public map records {PR_OPEN}. Permit search needs a login'),
    ('denton-aubrey-govqa', 'City of Aubrey permit lists', 'file_archive', 'City of Aubrey GovQA public permit list reports',
     'https://aubreytx.govqa.us/', 'aubreytx.govqa.us', 'file_archive', 'issue', '2026-01-01',
     f'Complete: 2026 {PR_OPEN}. Before 2026: records request only'),
    ('denton-roanoke-govqa', 'City of Roanoke permit lists', 'file_archive', 'City of Roanoke GovQA monthly permit lists',
     'https://roanoketx.govqa.us/', 'roanoketx.govqa.us', 'file_archive', 'issue', '2022-11-01',
     f'Complete: {PR_OPEN}. Roanoke 2018+ also in the MyGov row. Before 2018: records request only'),
    ('denton-bartonville-council-reports', 'Town of Bartonville council permit reports', 'file_archive',
     'Town of Bartonville council packet permit reports', 'https://us.cloudpermit.com/townofbartonville/', 'mccmeetings.blob.core.usgovcloudapi.net',
     'file_archive', 'issue', '2022-10-01', f'Complete: 2022-10+ {PR_OPEN}. Cloudpermit needs a login'),
    ('denton-justin-archive', 'City of Justin permit reports', 'file_archive', 'City of Justin Archive Center permit reports',
     'https://www.cityofjustin.com/', 'cityofjustin.com', 'file_archive', 'issue', '2022-03-01',
     f'Complete: 2022+ {PR_OPEN}. Before 2022: iWorQ access code only'),
    ('denton-sanger-reports', 'City of Sanger monthly permit reports', 'file_archive', 'City of Sanger monthly permit reports',
     'https://sangertexas.org/303/Permits', 'sangertexas.org', 'file_archive', 'issue', '2017-01-01',
     f'Complete: 2017+ {PR_OPEN}. Community Core needs a login'),
    ('denton-shady-shores-council', 'Town of Shady Shores council permit reports', 'file_archive', 'Town of Shady Shores council packet permit reports',
     'https://www.civicgov4.com/tx_shadyshores/portal/', 'shadyshorestx.api.civicclerk.com', 'file_archive', 'issue', '2019-03-01',
     f'Complete: 2019-2021 {PR_OPEN}. Other years: CivicGov login only'),
    ('denton-highland-village-reports', 'City of Highland Village permit summaries', 'file_archive', 'City of Highland Village Cityworks permit summary reports',
     'https://www.highlandvillage.org/160/Permit-Application-Forms', 'highlandvillage.org', 'file_archive', 'issue', '2024-09-01',
     f'Complete: 2024-09+ {PR_OPEN}. Online permits need a login'),
]

# key, name, type, description, portal_url, access_status, blocker_reason
BLOCKED = [
    ('denton-krugerville', 'City of Krugerville', 'records_request', 'City of Krugerville building permits', 'https://krugerville.org',
     'blocked_captcha', 'Permit search behind a CAPTCHA and no public map (DCAD copy used)'),
    ('denton-pilot-point', 'City of Pilot Point', 'city_portal', 'City of Pilot Point MyGov / MGO Connect', 'https://public.mygov.us/pilotpoint_tx/lookup',
     'blocked_login', 'MyGov tenant has no permits module and MGO Connect needs a login (DCAD copy used)'),
    ('denton-trophy-club', 'Town of Trophy Club', 'city_portal', 'Town of Trophy Club permitting', 'https://www.trophyclub.org/187/Permitting',
     'blocked_login', 'No public permit search (403) (DCAD copy used)'),
    ('denton-hickory-creek', 'Town of Hickory Creek', 'records_request', 'Town of Hickory Creek permit applications',
     'https://www.hickorycreek-tx.gov/permitting/page/permit-applications', 'blocked_login', 'No public permit search, login only (DCAD copy used)'),
    ('denton-lakewood-village', 'Town of Lakewood Village', 'city_portal', 'Town of Lakewood Village building permit lookup',
     'https://building.lakewoodvillagetx.gov/', 'blocked_login', 'Lookup needs a job number plus an email (DCAD copy used)'),
    ('denton-celina-mgo', 'City of Celina MGO Connect (2025-12+)', 'city_portal', 'City of Celina MGO Connect portal (replaced MyGov in 2025-12)',
     'https://www.mgoconnect.org/cp/search', 'blocked_login', 'Search needs a signed-in account (Celina to 2025-11 is in the MyGov row)'),
    ('denton-ponder', 'Town of Ponder', 'records_request', 'Town of Ponder building permits', 'https://www.pondertx.com',
     'custodian_only', 'No online permit records (records request only, DCAD copy used)'),
    ('denton-lake-dallas', 'City of Lake Dallas', 'records_request', 'City of Lake Dallas building permits', 'https://www.lakedallas.com',
     'custodian_only', 'No online permit records (records request only, DCAD copy used)'),
    ('denton-oak-point', 'City of Oak Point', 'records_request', 'City of Oak Point building permits', 'https://www.oakpointtexas.com',
     'custodian_only', 'No online permit records (records request only, DCAD copy used)'),
    ('denton-providence-village', 'Town of Providence Village', 'records_request', 'Town of Providence Village building permits', 'https://pvtx.gov/219/Building-Permits',
     'custodian_only', 'No online permit records (records request only, DCAD copy used)'),
    ('denton-cross-roads', 'Town of Cross Roads', 'records_request', 'Town of Cross Roads building permits', 'https://www.crossroadstx.gov/node/1231',
     'custodian_only', 'No online permit records (records request only, DCAD copy used)'),
    ('denton-copper-canyon', 'Town of Copper Canyon', 'records_request', 'Town of Copper Canyon building permits', 'https://www.coppercanyon-tx.org',
     'custodian_only', 'No online permit records (records request only, DCAD copy used)'),
    ('denton-hackberry', 'Town of Hackberry', 'records_request', 'Town of Hackberry building permits', 'https://cityofhackberry.net',
     'unavailable', 'No online permit source (DCAD copy used)'),
    ('denton-dish', 'Town of DISH', 'records_request', 'Town of DISH building permits', 'https://www.townofdish.com',
     'unavailable', 'No online permit source (DCAD copy used)'),
    ('denton-hebron', 'Town of Hebron', 'records_request', 'Town of Hebron building permits', '',
     'unavailable', 'No website or permit portal (DCAD copy used)'),
    ('denton-corral-city', 'Town of Corral City', 'records_request', 'Town of Corral City building permits', '',
     'unavailable', 'No permit portal and the town site does not resolve (DCAD copy used)'),
]


def norm_host(url):
    s = re.sub(r'^(?:https?://|//)', '', url.strip(), flags=re.I).split('?', 1)[0].split('#', 1)[0].lower()
    return re.sub(r'^www\.', '', s.split('/', 1)[0])


def main():
    merged, report, data_dir = sys.argv[1:4]
    spec = importlib.util.spec_from_file_location('t', os.path.expanduser('~/oracle-jobs/tx-denton/runtime/bin/denton-merged-permits-transform.py'))
    t = importlib.util.module_from_spec(spec); argv = sys.argv; sys.argv = ['x']; spec.loader.exec_module(t); sys.argv = argv
    host_key = {}
    for row in ACTIVE:
        for h in row[5].split('|'):
            host_key[h] = row[0]
    agg = defaultdict(lambda: {'n': 0, 'pids': set(), 'min': None, 'max': None})
    unmapped = defaultdict(int)
    for line in open(merged):
        d = json.loads(line); pid = d.get('pID') or d.get('pid')
        for m in d.get('permits') or d.get('records') or []:
            rec = t.lexicon(m)
            key = host_key.get(norm_host(rec['source_http_request']['url']))
            if not key:
                unmapped[norm_host(rec['source_http_request']['url'])] += 1; continue
            a = agg[key]; a['n'] += 1; a['pids'].add(pid)
            for f in ('permit_issue_date', 'issued_date', 'application_received_date', 'completion_date'):
                v = (rec.get(f) or '')[:10]
                if re.fullmatch(r'\d{4}-\d{2}-\d{2}', v) and '1900-01-02' <= v <= '2026-12-31':
                    a['min'] = min(a['min'] or v, v); a['max'] = max(a['max'] or v, v); break
    if unmapped:
        sys.exit(f'hosts with no Denton source row: {dict(unmapped)}')

    # 1. catalog rows
    path = os.path.join(report, 'data', 'permit-sources.csv')
    lines = open(path, encoding='utf-8').read().splitlines(keepends=True)
    kept = [l for l in lines if not l.startswith(FIPS + ',')]
    if kept and not kept[-1].endswith('\n'):
        kept[-1] += '\n'
    new = []
    for k, name, typ, desc, url, pref, mode, basis, frm, note in ACTIVE:
        new.append([FIPS, k, name, typ, desc, url, pref, 'active', '', VERIFIED, mode, basis, frm, '', ''])
    for k, name, typ, desc, url, access, reason in BLOCKED:
        new.append([FIPS, k, name, typ, desc, url, '', access, reason, VERIFIED, 'unknown', 'none', '', '', ''])
    out = io.StringIO(); csv.writer(out, lineterminator='\n').writerows(sorted(new, key=lambda r: r[1]))
    open(path, 'w', encoding='utf-8').write(''.join(kept) + out.getvalue())

    # 2. local progress
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    base = os.path.join(data_dir, 'artifacts', 'permits', 'denton', 'sources')
    for k, *_, note in ACTIVE:
        a = agg.get(k)
        if not a:
            sys.exit(f'no merged permits for {k}')
        body = {'source_key': k, 'state': 'TX', 'status': 'uploaded', 'records': a['n'], 'properties': len(a['pids']),
                'note': note, 'updated_at': now}
        if a['min']:
            body.update(min_date=a['min'], max_date=a['max'])
        os.makedirs(os.path.join(base, k), exist_ok=True)
        json.dump(body, open(os.path.join(base, k, 'progress.json'), 'w'), indent=1)
        print(f"{k}\t{a['n']}\t{len(a['pids'])}\t{a['min']}\t{a['max']}")


if __name__ == '__main__':
    main()
