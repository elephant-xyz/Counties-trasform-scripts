#!/bin/zsh
cd ${WAKE_WORK_DIR}/track-e/gap-v12
F() { python3 -I fetch.py garner "$1" --out "$2" --min-gap 8 | cut -c1-260; }
F 'https://web.archive.org/web/20030328000000id_/http://www.ci.garner.nc.us:80/insp_construction%20activity.htm' ci-insp_construction_activity-2003.htm
F 'https://web.archive.org/web/20051115000000id_/http://www.ci.garner.nc.us/inspect_cons.htm' ci-inspect_cons-2005.htm
F 'https://web.archive.org/web/20030605000000id_/http://www.ci.garner.nc.us:80/PgmSum_InspAdmEnf.htm' ci-PgmSum_InspAdmEnf-2003.htm
F 'https://web.archive.org/web/20040910000000id_/http://www.ci.garner.nc.us:80/Inspections%20Code_Enforcedb.htm' ci-Inspections_Code_Enforcedb-2004.htm
F 'https://web.archive.org/web/20030117000000id_/http://www.ci.garner.nc.us:80/Inspections%20Department%20Menu.htm' ci-Inspections_Department_Menu-2003.htm
F 'https://web.archive.org/web/20051115000000id_/http://www.ci.garner.nc.us/bldginspect.htm' ci-bldginspect-2005.htm
F 'https://web.archive.org/web/20030902000000id_/http://www.ci.garner.nc.us:80/01.pdf' ci-01-2003.pdf
F 'https://web.archive.org/web/20100615000000id_/http://www.ci.garner.nc.us:80/Departments/Inspections/ConstructionActivity.aspx' ci-ConstructionActivity-2010.htm
F 'https://web.archive.org/cdx/search/cdx?url=ci.garner.nc.us&matchType=domain&output=json&limit=3000&fl=timestamp,original,mimetype,statuscode,length&collapse=urlkey&filter=original:(?i).*(insp|permit|bldg|build|report|activ|occup|month|annual|stat|newsl|xls|csv|txt|lookup|search|query|\.asp).*' cdx-ci-filtered.json
