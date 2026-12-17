#!/bin/bash
# City zoning polygons from layers published by the cities' own GIS org accounts (anonymous). One request at a time per host.
G=$HOME/oracle-jobs/tx-denton/gap-data
H="python3 -I $G/bin/arcgis_harvest.py"
Z=$G/city-zoning
$H https://services2.arcgis.com/kXGqZY4GIOcEYxoF/arcgis/rest/services/Zoning_Feature_view/FeatureServer/0 "1=1" $Z/lewisville --page 500
$H https://services8.arcgis.com/C3LC7sBRBPKmkH93/arcgis/rest/services/Zoning_Layers/FeatureServer/2 "1=1" $Z/frisco --page 500
$H https://gis-portal.cityofcorinth.com/gisserver/rest/services/CorServices/Zoning/FeatureServer/1 "1=1" $Z/corinth --page 500
$H https://services8.arcgis.com/ovJOFQdikJNb2dMW/arcgis/rest/services/Zoning/FeatureServer/0 "1=1" $Z/sanger --page 500
$H https://services1.arcgis.com/wAIqohJUCAtjSWaP/arcgis/rest/services/Argyle_Zoning_20240803/FeatureServer/0 "1=1" $Z/argyle --page 500
$H https://services1.arcgis.com/x4nhme9V33KOzAfr/arcgis/rest/services/Zoning_Districts_Open_Data/FeatureServer/12 "1=1" $Z/celina --page 500
$H https://gismaps.flower-mound.com/wafmp/rest/services/Basemap/Zoning_MS/MapServer/$1 "1=1" $Z/flower-mound --page 500
echo ALLDONE
