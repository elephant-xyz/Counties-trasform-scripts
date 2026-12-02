#!/bin/sh
# retry CDX queries while Archive is "Temporarily Offline"; one request at a time, >=8 s apart via pfetch lock
D=${WAKE_WORK_DIR}/track-e/gap-v9/garner
q() { name=$1; url=$2
  for i in 1 2 3 4 5 6 7 8; do
    "$D/scripts/pf" "$D/wayback-cdx" "$url" "$name"
    if ! grep -q "Temporarily Offline" "$D/wayback-cdx/raw/$name" 2>/dev/null; then echo "OK $name"; return 0; fi
    sleep 120
  done; echo "GAVE UP $name"; }
q cdx-apps-garnernc.txt "https://web.archive.org/cdx/search/cdx?url=apps.garnernc.gov/&matchType=prefix&fl=timestamp,original,mimetype,statuscode,length&limit=20000"
q cdx-old-inspections-prefix.txt "https://web.archive.org/cdx/search/cdx?url=www.garnernc.gov/Departments/Inspections/&matchType=prefix&fl=timestamp,original,mimetype,statuscode,length&limit=5000"
q cdx-permitdetails.txt "https://web.archive.org/cdx/search/cdx?url=garnernc.gov&matchType=domain&filter=original:.*%5BPp%5Dermit%5BDd%5Detail.*&fl=timestamp,original,mimetype,statuscode,length&limit=5000"
q cdx-garnernc-pdf.txt "https://web.archive.org/cdx/search/cdx?url=garnernc.gov&matchType=domain&filter=mimetype:application/pdf&collapse=urlkey&fl=timestamp,original,mimetype,statuscode,length&limit=20000"
q cdx-garnernc-showdoc.txt "https://web.archive.org/cdx/search/cdx?url=www.garnernc.gov/home/showpublisheddocument&matchType=prefix&collapse=urlkey&fl=timestamp,original,mimetype,statuscode,length&limit=20000"
