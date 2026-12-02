-- Per-jurisdiction permit coverage of the built v4 property_improvement tables (PR #463 report format inputs).
-- Jurisdiction = parcel municipality (Wake GIS CITY_DECODE, Hub cache 2026-11-20; null = unincorporated). Run from work/full-v4.
CREATE TEMP TABLE m AS SELECT pin, property_cid FROM read_json('manifest.ndjson', columns={pin:'VARCHAR', property_cid:'VARCHAR'});
CREATE TEMP TABLE hub AS SELECT PIN_NUM AS pin, any_value(coalesce(nullif(CITY_DECODE,''),'UNINCORPORATED')) AS city FROM read_csv('../../src/hub-parcels/parcels.csv', all_varchar=true) GROUP BY 1;
CREATE TEMP TABLE parcels AS SELECT city, count(*) AS parcels FROM hub GROUP BY 1;
CREATE TEMP TABLE pi AS SELECT property_cid,
  CASE WHEN json_extract_string(source_http_request,'$.url') LIKE '%townofcary%' THEN 'cary_published'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%/Building_Permits/%' THEN 'raleigh_building_published'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%Permits_Other_Than_Buildings%' THEN 'raleigh_trade'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%a7CWfuGP5ZnLYE7I%' THEN 'wake_county'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%CO_Layer%' THEN 'apex_co'
       WHEN json_extract_string(source_http_request,'$.url') SIMILAR TO '.*View/(49427|52228|54449)' THEN 'hs_solar'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%hollyspringsnc%' THEN 'holly_springs'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%smartgovcommunity%' THEN 'garner' WHEN json_extract_string(source_http_request,'$.url') LIKE '%energovpub%' THEN 'wake_county_portal' WHEN json_extract_string(source_http_request,'$.url') LIKE '%apexnc%' THEN 'esuite_apex' WHEN json_extract_string(source_http_request,'$.url') LIKE '%fuquay-varina%' THEN 'esuite_fuquay' WHEN json_extract_string(source_http_request,'$.url') LIKE '%wakeforestnc%' THEN 'esuite_wakeforest' ELSE 'other' END AS src,
  coalesce(permit_issue_date, application_received_date, completion_date) AS d, fee
  FROM read_parquet('tables/property_improvement/*.parquet');
COPY (
SELECT coalesce(hub.city, 'UNINCORPORATED') AS jurisdiction, src, count(*) AS permits, count(DISTINCT pi.property_cid) AS properties,
  min(d) FILTER (WHERE d >= '1900-01-01') AS earliest, max(d) AS latest, count(fee) AS with_fee, any_value(parcels.parcels) AS parcels
FROM pi JOIN m USING (property_cid) LEFT JOIN hub USING (pin) LEFT JOIN parcels ON parcels.city = coalesce(hub.city, 'UNINCORPORATED')
GROUP BY ALL ORDER BY 1, 3 DESC) TO 'coverage-by-jurisdiction-source.csv' (HEADER);
COPY (
SELECT coalesce(hub.city, 'UNINCORPORATED') AS jurisdiction, any_value(parcels.parcels) AS parcels, count(*) AS permits, count(DISTINCT pi.property_cid) AS properties,
  round(1000.0 * count(*) / any_value(parcels.parcels), 1) AS permits_per_1000_parcels, min(d) FILTER (WHERE d >= '1900-01-01') AS earliest, count(fee) AS with_fee,
  string_agg(DISTINCT src, ',' ORDER BY src) AS sources
FROM pi JOIN m USING (property_cid) LEFT JOIN hub USING (pin) LEFT JOIN parcels ON parcels.city = coalesce(hub.city, 'UNINCORPORATED')
GROUP BY 1 ORDER BY 3 DESC) TO 'coverage-by-jurisdiction.csv' (HEADER);
SELECT * FROM read_csv('coverage-by-jurisdiction.csv');
