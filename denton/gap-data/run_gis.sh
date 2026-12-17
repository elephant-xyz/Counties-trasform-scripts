#!/bin/bash
# Sequential GIS harvests (one worker per host). Rerun: resumes per page.
G=$HOME/oracle-jobs/tx-denton/gap-data
H="python3 -I $G/bin/arcgis_harvest.py"
F=https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer
$H $F/28 "DFIRM_ID like '48121C%'" $G/fema-nfhl/flood_hazard_zones --page 500
$H $F/3 "DFIRM_ID like '48121C%'" $G/fema-nfhl/firm_panels --page 500
$H $F/22 "DFIRM_ID like '48121C%'" $G/fema-nfhl/political_jurisdictions --page 500
$H $F/1 "DFIRM_ID like '48121C%'" $G/fema-nfhl/lomrs --page 500
C=https://gis.dentoncounty.gov/arcgis/rest/services
$H $C/OSSF_GC/MapServer/0 "1=1" $G/denton-county-gis/ossf --page 1000
$H $C/Utilities_GC/MapServer/4 "1=1" $G/denton-county-gis/ccn_water --page 200
$H $C/Utilities_GC/MapServer/5 "1=1" $G/denton-county-gis/ccn_sewer --page 200
$H $C/PlanningandZoning_GC/MapServer/8 "1=1" $G/denton-county-gis/zoning_classification --page 500
$H $C/Special_DistrictsGC/MapServer/0 "1=1" $G/denton-county-gis/special_districts --page 200
$H $C/HistoricalSites_GC/MapServer/0 "1=1" $G/denton-county-gis/historical_sites --page 500
echo ALLDONE
