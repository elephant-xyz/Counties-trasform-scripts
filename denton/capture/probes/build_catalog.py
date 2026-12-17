"""Build docs/denton-sources.yaml (block YAML only; the readiness validator's fallback parser has no flow maps)."""
import json, sys
J = "~/oracle-jobs/tx-denton"
facts = json.load(open(f"{J}/probes/catalog-facts.json"))

def rr(office, scope, portal=None, email=None):
    d = {"recipient_office": office, "system_scope": scope, "route": "records-first"}
    if portal: d["request_portal_url"] = portal
    if email: d["request_email"] = email
    d["sent"] = False
    return d

def row(name, status, vendor, kind, hist, access, url, notes, request=None, impl="not-started", plan=None):
    r = {"jurisdiction": name, "status": status, "vendor": vendor, "portal_kind": kind,
         "historical_records": hist, "access": access, "portal_url": url,
         "adapter_plan": plan or ("none (records request prepared, not sent)" if request else "vendor adapter not built yet"),
         "implementation_status": impl, "notes": notes}
    if request: r["records_request"] = request
    return r

S, C, U = "supported", "custodian-only", "unavailable"
J_ = [
 row("Denton County (unincorporated)", S, "tyler-energov-civic-access", "record-search", True, "anonymous", "https://dentoncountytx-energovweb.tylerhost.net/apps/selfservice#/search", "Limited TX county authority: development, floodplain, ROW, OSSF permits (no full building code). Civic Access from 2023-06; earlier in VertiGIS historical app; monthly CSV reports on dentoncounty.gov/2052. Covers CDPs Lantana, Paloma Creek, Paloma Creek South, Savannah."),
 row("Denton (city)", S, "ckan-open-data (OpenGov) + CentralSquare eTRAKiT", "open-data-bulk", True, "anonymous", "https://data.cityofdenton.com/dataset/building-safety-yearly-permits", "Yearly CSV 2020-2026 (67,542 permits; SITE_APN = DCAD prop id; CONTRACTOR_NAME, no license number). Monthly XLSX from 2016-08 not yet ingested.", impl="pilot-built", plan="job-local bulk CSV adapter (bin/denton-permit-lexicon.mjs)"),
 row("Lewisville", C, "mgo-connect", "application-intake", False, "anonymous-by-permit-number-only", "https://www.mgoconnect.org/cp/search", "Address enumeration not confirmed; aggregate metrics only.", rr("City Secretary", "MGO Connect + legacy issued building permits, all years (permit no, address, DCAD id, type, issue date, valuation, contractor and license no)", portal="https://cityoflewisville.com/city-hall/city-departments/city-secretary/open-government")),
 row("Flower Mound", S, "centralsquare-etrakit", "record-search", True, "anonymous", "https://flmd.csqrcloud.com/community-etrakit/Search/permit.aspx", "Search by permit no / address; contractor exposed."),
 row("Frisco", S, "centralsquare-etrakit", "record-search", True, "anonymous", "https://etrakit.friscotexas.gov/etrakit/Search/permit.aspx", "Mostly Collin County."),
 row("The Colony", S, "centralsquare-etrakit", "record-search", True, "anonymous", "https://tcol-trk.aspgov.com/eTRAKiT/Search/permit.aspx", ""),
 row("Little Elm", S, "mygov", "record-search", True, "anonymous", "https://public.mygov.us/little_elm_tx/lookup", "Address lookup; includes former Lincoln Park."),
 row("Carrollton", S, "cityview", "record-search", True, "anonymous", "https://cityserve.cityofcarrollton.com/CityViewPortal/Permit/Locator", "Split Denton/Dallas/Collin."),
 row("Corinth", S, "tyler-energov-civic-access", "record-search", True, "anonymous", "https://cityofcorinthtx-energovweb.tylerhost.net/apps/selfservice#/search", "Pre-2025-03-27 history in legacy eTRAKiT (URL not found)."),
 row("Highland Village", C, "unknown", "application-intake", False, "login-required", "https://www.highlandvillage.org/160/Permit-Application-Forms", "", rr("City Secretary", "building permits all years", portal="https://highlandvillage.justfoia.com/publicportal/home/newrequest")),
 row("Argyle", C, "iworq", "application-intake", False, "login-required", "https://argyletx.portal.iworq.net/portalhome/argyletx", "", rr("Town Secretary", "iWorQ permits all years", portal="https://argyletx.justfoia.com/publicportal/home/track")),
 row("Aubrey", C, "unknown", "none", False, "none", "https://www.aubreytx.gov", "GovQA 'List of Permits Issued' page not inspected.", rr("City Secretary", "permits all years", portal="https://aubreytx.govqa.us/WEBAPP/_rs/supporthome.aspx")),
 row("Sanger", C, "community-core", "application-intake", False, "login-required", "https://sangertexas.org/303/Permits", "Monthly permit report PDFs exist.", rr("City Secretary", "permits all years", portal="https://sangertexas.org/163/Public-Records-Request", email="citysecretary@sangertexas.org")),
 row("Pilot Point", S, "mygov", "record-search", True, "anonymous", "https://public.mygov.us/pilotpoint_tx/lookup", "Legacy MyGov lookup; post-MGO Connect coverage unverified."),
 row("Krum", C, "iworq", "application-intake", False, "login-required", "https://krum.portal.iworq.net/portalhome/krum", "", rr("City Secretary", "permits all years", email="developmentservices@cityofkrum.com")),
 row("Justin", C, "iworq", "application-intake", False, "login-required", "https://justintx234.portal.iworq.net/portalhome/justintx234", "Search needs access code.", rr("City Secretary", "permits all years", portal="https://cityofjustin.com/206/Open-Record-Requests", email="permits@cityofjustin.com")),
 row("Northlake", C, "opengov-permitting", "application-intake", False, "login-required", "https://northlaketx.portal.opengov.com", "", rr("Town Secretary", "OpenGov permits all years", portal="https://www.town.northlake.tx.us/250/Public-Information-Request", email="townsecretary@town.northlake.tx.us")),
 row("Roanoke", C, "none", "none", False, "none", "https://roanoketexas.gov", "PDF packets by email; includes former Marshall Creek.", rr("City Secretary", "permits all years", portal="https://roanoketexas.gov/195/Open-Records-Request")),
 row("Trophy Club", C, "tyler-energov (url not found)", "application-intake", False, "unknown", "https://www.trophyclub.org/187/Permitting", "Upgrade to supported if EnerGov CSS URL is found.", rr("Town Secretary", "EnerGov permits all years", email="permitting@trophyclub.org")),
 row("Prosper", S, "tyler-energov-civic-access", "record-search", True, "anonymous", "https://prospertx-energovweb.tylerhost.net/apps/SelfService#/search", "Mostly Collin County."),
 row("Celina", S, "mygov (legacy) / mgo-connect", "record-search", True, "anonymous", "https://public.mygov.us/celina_tx/lookup", "History before 2025-12 in MyGov."),
 row("Lake Dallas", C, "none", "none", False, "none", "https://www.lakedallas.com", "", rr("City Secretary", "permits all years", email="permits@lakedallas.com")),
 row("Hickory Creek", C, "none", "none", False, "none", "https://www.hickorycreek-tx.gov/permitting/page/permit-applications", "", rr("Town Secretary", "permits all years", portal="https://www.hickorycreek-tx.gov/sites/default/files/fileattachments/police_department/page/14161/tohc_open_records_request.pdf", email="inspections@hickorycreek-tx.gov")),
 row("Shady Shores", C, "civicgov", "application-intake", False, "login-required", "https://www.civicgov4.com/tx_shadyshores/portal/", "", rr("Town Secretary", "permits all years", email="development.permits@shady-shores.com")),
 row("Lakewood Village", C, "custom", "application-intake", False, "unknown", "https://building.lakewoodvillagetx.gov/", "", rr("Town Secretary", "permits all years", portal="https://lakewoodvillagetx.gov/government/administration/public-information-act")),
 row("Oak Point", C, "unknown", "none", False, "none", "https://www.oakpointtexas.com", "", rr("City Secretary", "permits all years", portal="https://oakpointtexas.nextrequest.com/")),
 row("Cross Roads", C, "none", "none", False, "none", "https://www.crossroadstx.gov/node/1231", "", rr("Town Secretary", "permits all years", portal="https://www.crossroadstx.gov/Faq.aspx?QID=74")),
 row("Krugerville", C, "none", "none", False, "none", "https://krugerville.org", "", rr("City Administrator/City Secretary", "permits all years", portal="https://krugerville.org/nav/city_administrator_city_secretary.php")),
 row("Providence Village", C, "none", "none", False, "none", "https://pvtx.gov/219/Building-Permits", "", rr("Town Secretary", "permits all years", email="permits@pvtx.gov")),
 row("Ponder", C, "none", "none", False, "none", "https://www.pondertx.com", "", rr("Town Secretary", "permits all years", portal="https://www.pondertx.com/")),
 row("Copper Canyon", C, "none", "none", False, "none", "https://www.coppercanyon-tx.org", "", rr("Town Secretary", "permits all years", portal="https://www.coppercanyon-tx.org/174/Public-Information-Requests")),
 row("Double Oak", S, "mygov", "record-search", True, "anonymous", "https://public.mygov.us/double_oak_tx/lookup", "MyGov vs iWorQ system of record unclear."),
 row("Bartonville", U, "cloudpermit", "application-intake", False, "login-required", "https://us.cloudpermit.com/townofbartonville/", "No anonymous search; records-request contact not found (Town Secretary via townofbartonville.com)."),
 row("Corral City", U, "none", "none", False, "none", "none", "About 100 acres; site DNS fails; reported rename to Draper (2026-10); request contact not found."),
 row("Hebron", U, "none", "none", False, "none", "none", "Tiny town; no official website; request contact not found."),
 row("Haslet", C, "unknown", "application-intake", False, "login-required", "https://www.haslet.org/644/Building-Permits-Inspections", "Mostly Tarrant County.", rr("City Secretary", "permits all years", email="Permits@haslet.org")),
 row("Southlake", S, "tyler-energov-civic-access", "record-search", True, "anonymous", "https://energov.cityofsouthlake.com/EnerGov_Prod/SelfService#/search", "Mostly Tarrant County."),
 row("Dallas", S, "socrata-open-data + accela", "open-data-bulk", True, "anonymous", "https://www.dallasopendata.com/d/e7gq-4sah", "Small Denton share; Dallas already in Atlas from Dallas CAD; contractor name, no license no."),
 row("Fort Worth", S, "arcgis-open-data + accela", "open-data-bulk", True, "anonymous", "https://services5.arcgis.com/3ddLCBXe1bRt7mzj/arcgis/rest/services/CFW_Open_Data_Development_Permits_View/FeatureServer/0", "North FW/Alliance share; no contractor field in open data."),
 row("Plano", C, "centralsquare-etrakit", "record-search", True, "login-required", "https://trakit.plano.gov/etrakit_prod/", "Search redirects to login; no account created.", rr("City Secretary", "eTRAKiT permits", portal="https://www.plano.gov/765/Open-Records-Act")),
 row("Coppell", S, "tyler-energov-civic-access", "record-search", True, "anonymous", "https://energovcss.coppelltx.gov/EnerGovProd/SelfService#/search", "Mostly Dallas County."),
 row("Grapevine", S, "mygov (legacy) / opengov", "record-search", True, "anonymous", "https://public.mygov.us/tx_grapevine/lookup", "Tiny Denton share."),
 row("Hackberry", C, "none", "none", False, "none", "https://cityofhackberry.net", "", rr("City Secretary", "permits all years", email="city@cityofhackberry.net")),
 row("Westlake", S, "mygov", "record-search", True, "anonymous", "https://public.mygov.us/westlake_tx/lookup", "Mostly Tarrant County."),
 row("DISH", U, "none", "none", False, "none", "https://www.townofdish.com", "No portal; records-request contact not found."),
 row("Lincoln Park", "excluded", "none", "none", False, "none", "none", "Disestablished 2016 (annexed by Little Elm). Counted row kept for audit."),
]
# Lincoln Park is excluded but kept, so expected = 45 live municipalities + unincorporated + 1 excluded row
# Marshall Creek (merged into Roanoke 2007) and CDPs are not jurisdictions; covered by Roanoke / unincorporated rows.

catalog = {
 "county": "Denton", "state": "TX", "slug": "denton", "fips": "48121",
 "snapshot_time": facts["snapshot_time"], "verified_at": facts["verified_at_pt"],
 "required_history_boundary": "all years each source exposes; permits pilot = City of Denton 2020-2026 bulk",
 "mode": "local (Restate 1.7.2 + Postgres 16, docker compose project oracle-tx-denton on 127.0.0.1:5433/8081/9071); no AWS",
 "parcel": facts["parcel"],
 "appraisal": facts["appraisal"],
 "corporate_registry": facts["corporate_registry"],
 "licensing": facts["licensing"],
 "places": facts["places"],
 "destination": facts["destination"],
 "publication": {"in_scope": False, "note": "user hard stop before Atlas"},
 "enrichment": {"bbb_in_scope": False},
 "approved_exceptions": [],
 "permits": {"expected_jurisdiction_count": len(J_),
   "expected_jurisdiction_basis": "Denton County unincorporated + 44 incorporated places (26 cities + 18 towns) wholly/partly in the county (Census-based municipality list) + Lincoln Park (excluded, disestablished); Marshall Creek merged into Roanoke; CDPs Lantana, Paloma Creek, Paloma Creek South, Savannah are unincorporated",
   "assumes_unified_countywide_history": False, "jurisdictions": J_},
}

def q(v):
    if v is True: return "true"
    if v is False: return "false"
    if v is None: return "null"
    if isinstance(v, (int, float)): return str(v)
    return json.dumps(str(v))

def emit(o, ind=0):
    out = []; p = " " * ind
    if isinstance(o, dict):
        for k, v in o.items():
            if isinstance(v, dict) and v:
                out.append(f"{p}{k}:"); out += emit(v, ind + 2)
            elif isinstance(v, list) and v:
                out.append(f"{p}{k}:"); out += emit(v, ind + 2)
            elif isinstance(v, (list, dict)):
                out.append(f"{p}{k}: []" if isinstance(v, list) else f"{p}{k}: null")
            else:
                out.append(f"{p}{k}: {q(v)}")
    elif isinstance(o, list):
        for it in o:
            if isinstance(it, dict):
                sub = emit(it, ind + 2)
                sub[0] = p + "- " + sub[0].lstrip()
                out += sub
            else:
                out.append(f"{p}- {q(it)}")
    return out

open(f"{J}/runtime/docs/denton-sources.yaml", "w").write("# Denton County, TX source catalog (county-discovery output; validated by validate-county-readiness.py)\n" + "\n".join(emit(catalog)) + "\n")
print("rows", len(J_))
