P=/tmp/fb/f.py
cd $HOME/oracle-jobs/tx-denton/permit-portals/gap-sources
q(){ N=0 python3 -I $P $1 "http://web.archive.org/cdx/search/cdx?url=$2&matchType=prefix&output=json&fl=timestamp,original,statuscode,mimetype&collapse=urlkey&limit=3000" "$3"; }
q celina-tx.gov/Archive.aspx celina/raw-v2 x 2>/dev/null
q celina/raw-v2 celina-tx.gov/Archive.aspx cdx_celina_archive.json
q celina/raw-v2 www.celina-tx.gov/Archive.aspx cdx_celina_archive_www.json
q trophy-club/raw-v2 www.trophyclub.org/Archive.aspx cdx_tc_archive.json
q pilot-point/raw-v2 www.pilotpointtx.gov/ cdx_pp.json
q pilot-point/raw-v2 cityofpilotpoint.org/ cdx_pp_old.json
q ponder/raw-v2 www.pondertx.com/DocumentCenter cdx_ponder_dc.json
q sanger/raw-v2 www.sangertexas.org/DocumentCenter cdx_sanger_dc.json
q aubrey/raw-v2 www.aubreytx.gov/DocumentCenter cdx_aubrey_dc.json
q krum/raw-v2 www.cityofkrum.com/DocumentCenter cdx_krum_dc.json
