-- Permit coverage of the built property_improvement tables by parcel municipality (Wake GIS CITY_DECODE, Hub cache
-- 2026-11-20; null = unincorporated) and by source. Run from work/full.
CREATE TEMP TABLE m AS SELECT pin, property_cid FROM read_json('manifest.ndjson', columns={pin:'VARCHAR', property_cid:'VARCHAR'});
CREATE TEMP TABLE hub AS SELECT PIN_NUM AS pin, any_value(CITY_DECODE) AS city FROM read_csv('../../src/hub-parcels/parcels.csv', all_varchar=true) GROUP BY 1;
CREATE TEMP TABLE pi AS SELECT property_cid,
  CASE WHEN json_extract_string(source_http_request,'$.url') LIKE '%townofcary%' THEN 'cary_published'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%/Building_Permits/%' THEN 'raleigh_building_published'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%Permits_Other_Than_Buildings%' THEN 'raleigh_trade_new'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%a7CWfuGP5ZnLYE7I%' THEN 'wake_county_new'
       WHEN json_extract_string(source_http_request,'$.url') LIKE '%hollyspringsnc%' THEN 'holly_springs_new' ELSE 'other' END AS src
  FROM read_parquet('tables/property_improvement/*.parquet');
COPY (
SELECT coalesce(nullif(hub.city,''), 'UNINCORPORATED') AS parcel_municipality, src, count(*) AS permits, count(DISTINCT pi.property_cid) AS properties
FROM pi JOIN m USING (property_cid) LEFT JOIN hub USING (pin)
GROUP BY ALL ORDER BY 1, 2) TO 'coverage-by-municipality.csv' (HEADER);
SELECT coalesce(nullif(hub.city,''), 'UNINCORPORATED') AS parcel_municipality, count(*) AS permits, count(DISTINCT pi.property_cid) AS properties,
  string_agg(DISTINCT src, ',' ORDER BY src) AS sources
FROM pi JOIN m USING (property_cid) LEFT JOIN hub USING (pin) GROUP BY 1 ORDER BY 2 DESC;
SELECT src, count(*) FROM pi GROUP BY 1 ORDER BY 2 DESC;
