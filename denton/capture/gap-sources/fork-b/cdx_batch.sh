P=/tmp/fb/f.py
cd $HOME/oracle-jobs/tx-denton/permit-portals/gap-sources
q(){ N=0 python3 -I $P $1 "http://web.archive.org/cdx/search/cdx?url=$2&output=json&fl=timestamp,original,statuscode,mimetype&collapse=urlkey&limit=5000$3" "$4"; }
q pilot-point/raw-v2 "pilotpointtx.gov" "&matchType=domain&filter=original:.*(?i)(permit|building|inspection|ADID|DocumentCenter).*" cdx_pp_domain.json
q pilot-point/raw-v2 "cityofpilotpoint.org" "&matchType=domain&filter=original:.*(?i)(permit|building|inspection|ADID|DocumentCenter).*" cdx_pp_old.json
q celina/raw-v2 "celina-tx.gov" "&matchType=domain&filter=original:.*(?i)(permit|ADID).*" cdx_celina.json
q celina/raw-v2 "celinatx.gov" "&matchType=domain&filter=original:.*(?i)(permit|ADID).*" cdx_celina2.json
q trophy-club/raw-v2 "trophyclub.org" "&matchType=domain&filter=original:.*(?i)(permit|ADID|AMID).*" cdx_tc.json
q double-oak/raw-v2 "doubleoak.portal.iworq.net" "&matchType=host" cdx_doiworq.json
q double-oak/raw-v2 "doubleoak.texas.gov" "&matchType=domain&filter=original:.*(?i)(permit|report).*" cdx_do.json
q double-oak/raw-v2 "doubleoak.texas.gov" "&matchType=domain&filter=original:.*(?i)(permit|report).*" cdx_do.json
q ponder/raw-v2 "pondertx.com" "&matchType=domain&filter=original:.*(?i)(permit|ADID|AMID).*" cdx_ponder.json
q sanger/raw-v2 "sangertexas.org" "&matchType=domain&filter=original:.*(?i)(permit|ADID).*" cdx_sanger.json
q aubrey/raw-v2 "aubreytx.gov" "&matchType=domain&filter=original:.*(?i)(permit|ADID).*" cdx_aubrey.json
q krum/raw-v2 "cityofkrum.com" "&matchType=domain&filter=original:.*(?i)(permit|ADID).*" cdx_krum.json
