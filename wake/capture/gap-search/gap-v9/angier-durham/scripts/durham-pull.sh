#!/bin/bash
# Sequential pull (one client, >=2.2 s/request) of Durham layers inside the Wake-Durham target envelope.
cd ${WAKE_WORK_DIR}/track-e/gap-v9/angier-durham
B="https://services2.arcgis.com/G5vR3cOjh6g2Ed8E/arcgis/rest/services"
export ENVELOPE="-78.795,35.918,-78.772,35.927"
for L in Parcels/FeatureServer/0 Active_Addresses/FeatureServer/0 Inspections/FeatureServer/13 Inspections/FeatureServer/14 Inspections/FeatureServer/15 Inspections/FeatureServer/16 Inspections/FeatureServer/10 Inspections/FeatureServer/9 My_Building_Permit_Permits_Public/FeatureServer/0 Wheres_My_Permit_Public/FeatureServer/0; do
  n=durham-$(echo $L | sed 's#/FeatureServer/#-#')
  echo "== $L"; python3 -I scripts/arcgis-pull.py "$B/$L" "raw/$n" || { echo "FAILED $L"; }
done
echo ALLDONE
