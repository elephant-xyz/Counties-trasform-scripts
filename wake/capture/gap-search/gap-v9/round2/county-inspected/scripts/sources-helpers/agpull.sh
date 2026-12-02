#!/bin/bash
# usage: agpull.sh <outdir> <layerurl> <total> <pagesize>
F=${WAKE_WORK_DIR}/track-e/gap-v9/round2/county-inspected/scripts/pfetch.py
out=$1; L=$2; tot=$3; ps=$4; off=0; i=0
while [ $off -lt $tot ]; do
  nm=$(printf "page_%04d.json" $i)
  if [ ! -s "$out/raw/$nm" ]; then
    python3 -I $F "$out" "$L/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&orderByFields=OBJECTID&resultOffset=$off&resultRecordCount=$ps&f=json" $nm || { echo "rc=$? stop"; exit 1; }
  fi
  off=$((off+ps)); i=$((i+1))
done
