#!/bin/bash
# ws-query.sh <layer 0|1>: query WellSeptic layer by target PIN chunks of 80 (GET), raw + receipts via pfetch
cd "$(dirname "$0")/../sources"; L=$1; i=0
split -l 80 target-pins.txt /tmp/ws-chunk-$$-
for f in /tmp/ws-chunk-$$-*; do i=$((i+1))
  w=$(awk '{printf "%s\x27%s\x27", (NR>1?",":""), $1}' $f); q=$(python3 -I -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "PIN_NUM IN ($w)")
  python3 -I ../scripts-sources/pfetch.py wellseptic "https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/WellSeptic/FeatureServer/$L/query?where=$q&outFields=*&returnGeometry=true&outSR=4326&f=json" L$L-pins-$i.json || break
done; rm -f /tmp/ws-chunk-$$-*
