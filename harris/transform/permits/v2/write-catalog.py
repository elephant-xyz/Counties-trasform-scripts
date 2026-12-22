# Write repair/harris-tx-permits-v2/harris-tx-permit-sources.yaml (readiness permits catalog, Oracle team kit
# 0.203.0) from the jurisdiction facts below plus the counts of a v2 transform run (JSON on stdout of
# transforms/harris-tx-permits-v2/transform.mjs, passed as argv[1]).
# usage: python3 -I write-catalog.py <transform-output.json> <out.yaml>
import json, sys, datetime

run = json.load(open(sys.argv[1]))
J = run['by_jurisdiction']
TOTAL_ACCTS = 1628388
# HCAD real_acct.txt site_addr_2 (situs postal city) counts, 2026 roll; a postal city can include unincorporated land
SITUS = {'PASADENA': 41481, 'BAYTOWN': 38007, 'LA PORTE': 16985, 'DEER PARK': 11720, 'SEABROOK': 9956, 'FRIENDSWOOD': 7997,
         'BELLAIRE': 6722, 'WALLER': 6040, 'WEBSTER': 5760, 'SOUTH HOUSTON': 5456, 'PEARLAND': 3236, 'GALENA PARK': 3092,
         'JERSEY VILLAGE': 1691, 'SHOREACRES': 885, 'MISSOURI CITY': 466, 'MORGANS POINT': 185, 'KATY': 96196, 'TOMBALL': 50407,
         'HUMBLE': 76227, 'HOUSTON': 961846}
# HCAD permits.txt rows written by v1 (repair/harris-tx-permits/convert-full.json), by HCAD agency code
V1 = {'061': 484169, '040': 408409, '051': 14213, '074': 9303, '083': 7706, '071': 7638, '052': 6717, '054': 6451, '085': 4309,
      '078': 4275, '084': 2822, '066': 2794, '065': 2532, '070': 2270, '080': 2201, '076': 2184, '057': 2065, '075': 1984, '062': 1496,
      '053': 1311, '055': 1106, '079': 860, '082': 651, '056': 607, '086': 507, '060': 419, '059': 390, '072': 281, '073': 216, '058': 189, '064': 4}

def hcad(code, name):
    return J.get(f'HCAD {code} {name}', {})

# name, hcad code, hcad name, situs key, platform, portal, vendor, minable, blocker, records_request, extra
ISS = [
  ('City of Houston', '061', 'CITY OF HOUSTON', None, 'custom (Houston Permitting Center weekly Web eReport xlsx, ILMS)', 'https://www.houstonpermittingcenter.org/sold-permits-search', 'custom', True,
   "Issuer publishes only the current year's weekly Web eReport files (46 weeks, 2026-01-05..2026-11-22, building and demolition permits; no trade permits, no parcel). The eReport archive under houstontx.gov/planning/DevelopRegs/docs_pdfs/Permit_eReport/ now returns 404; iPermits (pdinet.pd.houstontx.gov/iPermits) is an obfuscated applicant portal with login; the WebFOCUS 'Sold Permits' reports on cohtora.houstontx.gov are aggregate counts by week, not records. Pre-2026 history therefore comes from HCAD permits.txt (secondary) until a records request is answered.",
   {'recipient_office': 'Houston Permitting Center, Open Records (Houston Public Works)', 'system_scope': 'ILMS issued permits, all years, with project number, permit number, address and HCAD account', 'route': 'records-first', 'request_portal_url': 'https://www.houstonpermittingcenter.org/open-records'}, 'houston'),
  ('Harris County (unincorporated)', '040', 'HARRIS COUNTY', None, 'ArcGIS FeatureServer (OCE Permits/IssuedPermits, Harris County Engineering ePermits)', 'https://www.gis.hctx.net/arcgishcpid/rest/services/Permits/IssuedPermits/FeatureServer/0', 'arcgis', True, None, None, 'harris-county'),
  ('City of Pasadena', '074', 'CITY OF PASADENA', 'PASADENA', 'Tyler EnerGov Citizen Self Service', 'https://pasadenatx-energovweb.tylerhost.net/apps/selfservice', 'energov', True, None, None, 'pasadena'),
  ('City of Baytown', '051', 'CITY OF BAYTOWN', 'BAYTOWN', 'Tyler EnerGov Citizen Self Service', 'https://css.baytown.org/EnerGov_Prod/SelfService', 'energov', True, None, None, 'baytown'),
  ('City of Katy (Harris part)', '063', 'CITY OF KATY', 'KATY', 'Tyler EnerGov Citizen Self Service', 'https://energov2.cityofkaty.com/energov_prod/selfservice', 'energov', True, None, None, 'katy'),
  ('City of Deer Park', '054', 'CITY OF DEER PARK', 'DEER PARK', 'Tyler EnerGov Citizen Self Service', 'https://cityofdeerparktx-energovweb.tylerhost.net/apps/selfservice', 'energov', True, None, None, 'deer-park'),
  ('City of La Porte', '071', 'CITY OF LAPORTE', 'LA PORTE', 'Tyler EnerGov Citizen Self Service (live from 2024-06)', 'https://laportetx-energovweb.tylerhost.net/apps/selfservice', 'energov', True, None, None, 'la-porte'),
]
ISSUER_NAME = {'houston': 'City of Houston', 'harris-county': 'Harris County (unincorporated)', 'pasadena': 'City of Pasadena', 'baytown': 'City of Baytown', 'katy': 'City of Katy', 'deer-park': 'City of Deer Park', 'la-porte': 'City of La Porte'}
SEC = [  # issuer portal not minable: HCAD permits.txt is the source (secondary)
  ('City of Tomball', '083', 'CITY OF TOMBALL', 'TOMBALL', 'Granicus SmartGov', 'https://ci-tomball-tx.smartgovcommunity.com/Public/Home', 'smartgov', 'robots.txt (User-agent: *) disallows /PermittingPublic/, /ApplicationPublic/, /Public/Report*', None),
  ('City of Bellaire', '052', 'CITY OF BELLAIRE', 'BELLAIRE', 'Granicus SmartGov', 'https://ci-bellaire-tx.smartgovcommunity.com/Public/Home', 'smartgov', 'robots.txt (User-agent: *) disallows /PermittingPublic/, /ApplicationPublic/, /Parcels/, /Public/Report*', None),
  ('West University Place', '085', 'WEST UNIVERSITY PLACE', None, 'none (paper applications; ArcGIS hub has no permit layer)', 'https://gisdatahub-westutx.hub.arcgis.com', 'none', 'no public permit search or dataset; records request only', 'https://westuniversitytx.justfoia.com'),
  ('City of South Houston', '078', 'CITY OF SOUTH HOUSTON', 'SOUTH HOUSTON', 'none (PDF applications)', 'https://southhoustontx.gov/163/Permits-Inspection', 'none', 'no online permit records', None),
  ('City of Webster', '084', 'CITY OF WEBSTER', 'WEBSTER', 'Camino (app.oncamino.com); old ArcGIS layer holds Mar-Jun 2023 only', 'https://app.oncamino.com/webster_tx/login', 'camino', 'login required; robots.txt disallows all', None),
  ('City of Jacinto City', '066', 'CITY OF JACINTO CITY', None, 'none', 'https://www.jacintocity-tx.gov', 'none', 'no online permit records (2026 site rebuild removed the old permit lists)', None),
  ('Hunters Creek Village', '065', 'HUNTERS CREEK VILLAGE', None, 'none (in-person / email)', 'https://cityofhunterscreek.com/permits/', 'none', 'no public permit search', None),
  ('Jersey Village', '070', 'JERSEY VILLAGE', 'JERSEY VILLAGE', 'VertexPlans (current); MyGov (older)', 'https://vertexplans.com/permit', 'custom', 'VertexPlans requires login; public.mygov.us robots.txt disallows all but /', None),
  ('Spring Valley Village', '080', 'CITY OF SPRING VALLEY', None, 'Granicus SmartGov; monthly "Permits Issued" PDFs on springvalleytx.com DocumentCenter (from about 2023-03)', 'https://ci-springvalleyvillage-tx.smartgovcommunity.com/Public/Home', 'smartgov', 'SmartGov robots.txt disallows permit paths; the monthly PDFs (about 3 years, no index page, document ids found only by search) are not harvested in this pass - deferred', None),
  ('City of Seabrook', '076', 'CITY OF SEABROOK', 'SEABROOK', 'none (PDF forms, permits@ email)', 'https://www.seabrooktx.gov/152/Permits', 'none', 'no public permit search; records request only', None),
  ('City of Galena Park', '057', 'CITY OF GALENA PARK', 'GALENA PARK', 'none (PDF forms, permits@ email)', 'https://cityofgalenapark-tx.gov/2156/Permits-Inspections', 'none', 'no online permit records', None),
  ('Piney Point Village', '075', 'PINEY POINT VILLAGE', None, 'none', 'https://www.cityofpineypoint.com/page/city.permits', 'none', 'no public permit search', None),
  ('City of Humble', '062', 'CITY OF HUMBLE', None, 'iWorQ', 'https://humble2.portal.iworq.net/portalhome/humble2', 'iworq', 'server answers 403 to a non-browser user agent, robots.txt included (no spoofing)', None),
  ('Bunker Hill Village', '053', 'BUNKER HILL VILLAGE', None, 'unknown (site behind ModSecurity)', 'https://www.bunkerhilltx.gov', 'unknown', 'web firewall answers 406 to scripts, robots.txt included', None),
  ('Hedwig Village', '055', 'HEDWIG VILLAGE', None, 'none (PDF forms, permits@ email)', 'https://www.thecityofhedwigvillage.com/page/services_bldgpermits', 'none', 'no public permit search', None),
  ('Southside Place', '079', 'CITY OF SOUTHSIDE PL', None, 'none', 'https://southsideplacetx.gov', 'none', 'no public permit search', None),
  ('Taylor Lake Village', '082', 'TAYLOR LAKE VILLAGE', None, 'unknown', 'https://www.taylorlakevillage.us', 'unknown', 'Cloudflare challenge (not bypassed)', None),
  ('City of El Lago', '056', 'CITY OF EL LAGO', None, 'unknown', 'https://www.ellago-tx.com', 'unknown', 'SiteGround CAPTCHA (not bypassed)', None),
  ('City of Waller (Harris part)', '086', 'CITY OF WALLER', 'WALLER', 'MyGov (per city RFQ)', 'https://www.wallertexas.gov', 'mygov', 'site answers 403 to scripts; public.mygov.us robots.txt disallows all but /', None),
  ('Hilshire Village', '060', 'HILSHIRE VILLAGE', None, 'none (email the clerk)', 'https://www.hilshirevillagetexas.com/page/permit_info', 'none', 'no public permit search', None),
  ('City of Pearland (Harris part)', '059', 'CITY OF PEARLAND', 'PEARLAND', 'Cityworks PublicAccess (from 2025-01; eTRAKiT before)', 'https://cityworks.pearlandtx.gov/publicportal/', 'cityworks', 'portal allowGuest: false (login required); city site behind Akamai 403', None),
  ('City of Morgans Point', '072', 'CITY OF MORGANS POINT', 'MORGANS POINT', 'none found', 'https://www.morganspoint-tx.com', 'none', 'no public permit search', None),
  ('City of Nassau Bay', '073', 'CITY OF NASSAU BAY', None, 'MyGov', 'https://public.mygov.us/nassau_bay_tx', 'mygov', 'public.mygov.us robots.txt disallows all but /', None),
  ('City of Friendswood (Harris part)', '058', 'CITY OF FRIENDSWOOD', 'FRIENDSWOOD', 'Cityworks PublicAccess', 'https://cityworks.friendswood.com/PublicPortal/', 'cityworks', 'portal allowGuest: false (login required)', None),
  ('City of Missouri City (Harris part)', '064', 'MISSOURI CITY', 'MISSOURI CITY', 'probably Tyler EnerGov (unconfirmed)', 'https://www.missouricitytx.gov', 'unknown', 'Cloudflare challenge (not bypassed)', None),
  ('City of League City (Harris part)', '067', 'CITY OF LEAGUE CITY', None, 'Tyler Civic Access', 'https://tylerenergovweb.leaguecitytx.gov/energov_prod/civic-access-public/home', 'energov', 'API answers {"errorCode":"challenge-required"} (bot challenge, not bypassed)', None),
  ('City of Shoreacres', None, None, 'SHOREACRES', 'none found', 'https://www.shoreacres.org', 'none', 'no public permit search found; HCAD has no Shoreacres agency code (no fallback rows)', None),
]
EMAIL = {'City of Seabrook': 'permits@seabrooktx.gov', 'City of Galena Park': 'permits@cityofgalenapark-tx.gov', 'Hedwig Village': 'permits@hedwigtx.gov'}

def share(n):
    return round(100 * n / TOTAL_ACCTS, 2) if n else None

rows = []
peer = []
for name, code, hname, situs, platform, portal, vendor, minable, blocker, rr, key in ISS:
    p = J.get(ISSUER_NAME[key], {})
    issuer_rows = p.get('joined_by_account', 0) + p.get('joined_by_address', 0) + p.get('joined_by_address_without_unit', 0) + p.get('joined_by_address_unique_without_zip', 0)
    harvested = p.get('source_role') == 'primary'
    pc = SITUS.get(situs) if situs else None
    r = {'jurisdiction': name, 'status': 'supported' if harvested else 'needs-review', 'vendor': vendor, 'platform': platform, 'portal_url': portal,
         'portal_kind': 'issuer-open-data' if vendor in ('arcgis',) else 'issuer-portal', 'source_role': 'primary', 'historical_records': True,
         'issuer_portal_minable': minable, 'harvested': harvested, 'hcad_agency_code': code,
         'rows_harvested': p.get('rows'), 'rows_joined': issuer_rows, 'earliest_record_year': int(p['first'][:4]) if p.get('first') else None,
         'latest_record': p.get('last'), 'harvested_from_year': int(p['first'][:4]) if p.get('first') else None,
         'secondary_hcad_rows_kept_before_issuer_start': p.get('hcad_rows_kept'), 'hcad_rows_superseded': p.get('hcad_rows_dropped_superseded'),
         'hcad_v1_rows': V1.get(code), 'parcel_count': pc, 'share_basis': 'situs-city-approx' if pc else ('hcad-jurs-061' if key == 'houston' else 'remainder-estimate'),
         'parcel_share_pct': share(pc)}
    if key == 'houston':
        r['parcel_count'] = 332222; r['parcel_share_pct'] = share(332222); r['historical_records'] = False
        r['note'] = 'parcel_count = real_acct.txt accounts whose jurs list holds 061 (situs postal city HOUSTON = 961,846, mostly unincorporated MUDs)'
    if key == 'harris-county':
        r['parcel_count'] = 1262935; r['parcel_share_pct'] = share(1262935); r['note'] = 'parcel_count = accounts with no city code in jurs (upper bound; jurs undercounts some cities)'
    if blocker: r['blocker'] = blocker
    if rr: r['records_request'] = rr
    if r['parcel_count']: r['rows_per_1000_parcels'] = round(1000 * (issuer_rows + (p.get('hcad_rows_kept') or 0)) / r['parcel_count'])
    rows.append(r)
for name, code, hname, situs, platform, portal, vendor, blocker, req_url in SEC:
    p = hcad(code, hname) if code else {}
    pc = SITUS.get(situs) if situs else None
    r = {'jurisdiction': name, 'status': 'supported' if code else 'unavailable', 'vendor': 'appraisal-district-open-data', 'platform': f'HCAD permits.txt (Real_acct_owner.zip); issuer platform: {platform}',
         'portal_url': 'https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip', 'issuer_portal_url': portal, 'portal_kind': 'appraisal-derived', 'source_role': 'secondary',
         'historical_records': False, 'issuer_portal_minable': False, 'blocker': blocker, 'hcad_agency_code': code,
         'rows_secondary': p.get('hcad_rows_kept', 0), 'hcad_v1_rows': V1.get(code), 'parcel_count': pc,
         'share_basis': 'situs-city-approx' if pc else 'unknown (situs postal city HOUSTON)', 'parcel_share_pct': share(pc)}
    if pc and p.get('hcad_rows_kept'): r['rows_per_1000_parcels'] = round(1000 * p['hcad_rows_kept'] / pc)
    if not code: r['status'] = 'unavailable'
    if name in EMAIL or req_url:
        r['records_request'] = {'recipient_office': f'{name} city secretary / building department', 'system_scope': 'issued building permits, all years, with address and HCAD account', 'route': 'records-first',
                                **({'request_email': EMAIL[name]} if name in EMAIL else {}), **({'request_portal_url': req_url} if req_url else {})}
    rows.append(r)
rows.append({'jurisdiction': 'City of Stafford (Harris part)', 'status': 'excluded', 'vendor': 'unknown', 'portal_url': None, 'source_role': 'primary', 'historical_records': False,
             'issuer_portal_minable': None, 'parcel_count': 716, 'share_basis': 'situs-city-approx (postal city STAFFORD; HCAD has no Stafford agency code)', 'parcel_share_pct': share(716),
             'blocker': 'Stafford is a Fort Bend County city; HCAD lists no Stafford taxing unit, so the STAFFORD postal-city accounts are unincorporated Harris County (covered by the county row)'})

# weak flags: >50% below peer median rows/1000 parcels among harvested primaries with a city parcel count, or history after issuer earliest
rates = sorted(r['rows_per_1000_parcels'] for r in rows if r.get('source_role') == 'primary' and r.get('harvested') and r.get('rows_per_1000_parcels') and r['share_basis'] == 'situs-city-approx')
med = rates[len(rates) // 2] if rates else None
for r in rows:
    flags = []
    rate = r.get('rows_per_1000_parcels')
    if med and rate is not None and r.get('share_basis') == 'situs-city-approx' and rate < med / 2: flags.append(f'{rate} rows/1000 parcels is more than 50% below the peer median {med}')
    if r['jurisdiction'] == 'City of Houston': flags.append('issuer history starts 2026-01-05 while the issuer (ILMS) holds records from about 1988 (HCAD copy from 1998); pre-2026 rows are the HCAD secondary copy')
    if r['jurisdiction'] == 'City of La Porte': flags.append('EnerGov history starts 2024-06 (system go-live); earlier permits only in the HCAD copy')
    if r.get('source_role') == 'secondary': flags.append('secondary copy only (appraiser-relevant permits, no trade permits, licence or fee data)')
    r['weak_flag'] = '; '.join(flags) if flags else 'none'

cat = {'county': 'Harris', 'state': 'TX', 'slug': 'harris-tx', 'fips': '48201', 'snapshot_time': datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ'),
       'parcel': {'canonical_source': 'tax_roll', 'gis_feature_count': None, 'assessed_parcel_count': TOTAL_ACCTS, 'discrepancy_threshold_pct': 2.0,
                  'discrepancy_explanation': 'HCAD real_acct.txt 2026 is the canonical roll; GIS parcel count not re-read for this permits catalog', 'identifier_proven': True},
       'permits': {'expected_jurisdiction_count': len(rows), 'assumes_unified_countywide_history': False, 'peer_median_rows_per_1000_parcels': med,
                   'secondary_fallback': {'source': 'HCAD permits.txt in Real_acct_owner.zip (https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip)', 'source_role': 'secondary', 'portal_kind': 'appraisal-derived',
                                          'used_for': 'jurisdictions with issuer_portal_minable false, and issuer history before the issuer portal\'s earliest record'},
                   'jurisdictions': rows},
       'stack': {'orchestrator': 'restate', 'restate_admin_url': None, 'services_registered': False, 'verified_at': None, 'publication': {'in_scope': False, 'upload_node': None}},
       'approved_exceptions': []}

def y(v, ind=0):
    sp = '  ' * ind
    if isinstance(v, dict):
        out = []
        for k, x in v.items():
            if isinstance(x, (dict, list)) and x:
                out.append(f'{sp}{k}:'); out.append(y(x, ind + 1))
            else: out.append(f'{sp}{k}: {sc(x)}')
        return '\n'.join(out)
    if isinstance(v, list):
        out = []
        for x in v:
            s = y(x, ind + 1).lstrip(); out.append(f'{sp}- {s}')
        return '\n'.join(out)
    return sp + sc(v)
def sc(x):
    if x is None: return 'null'
    if x is True: return 'true'
    if x is False: return 'false'
    if isinstance(x, (int, float)): return str(x)
    if isinstance(x, (dict, list)): return '{}' if isinstance(x, dict) else '[]'
    return json.dumps(str(x))
head = '''# Harris County, TX (FIPS 48201): readiness permits catalog, v2 (Oracle team kit 0.203.0). Generated by
# repair/harris-tx-permits-v2/scripts/write-catalog.py from the v2 transform counts. One row per issuing jurisdiction.
# Primary = harvested from the issuer's own portal (raw files + receipts under source/<jurisdiction>/).
# Secondary = HCAD permits.txt, used only where the issuer portal cannot be mined (named blocker), and for issuer
# history before the issuer portal's earliest record. parcel_count: HCAD situs postal-city counts (approximate).
'''
open(sys.argv[2], 'w').write(head + y(cat) + '\n')
print('rows', len(rows), 'median', med)
