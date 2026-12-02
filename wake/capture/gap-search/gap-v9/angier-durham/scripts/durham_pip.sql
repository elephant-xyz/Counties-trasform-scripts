INSTALL spatial; LOAD spatial;
ATTACH '${WAKE_WORK_DIR}/track-d/work/wake.duckdb' AS w (READ_ONLY);
CREATE TEMP TABLE tgt AS SELECT * FROM read_csv_auto('${WAKE_WORK_DIR}/track-e/gap-v9/angier-durham-no-permit.csv', all_varchar=true);
CREATE TEMP TABLE pts AS
 SELECT 'bp' src, attributes.PermitNum::varchar num, geometry.x::double x, geometry.y::double y FROM read_json_auto('durham-all-building-permits-wake-edge/records.ndjson')
 UNION ALL
 SELECT 'co', attributes.PermitNum::varchar, geometry.x::double, geometry.y::double FROM read_json_auto('durham-certificates-of-occupancy-wake-edge/records.ndjson');
CREATE TEMP TABLE tp AS SELECT p.property_cid, p.g FROM w.poly p JOIN tgt t USING (property_cid);
SELECT count(*) tgt_polys, (SELECT count(*) FROM tgt WHERE town='DURHAM') durham_tgt FROM tp;
SELECT ST_Extent_Agg(g) FROM tp JOIN tgt USING(property_cid) WHERE town='DURHAM';
CREATE TEMP TABLE hit AS SELECT pts.*, tp.property_cid FROM pts JOIN tp ON ST_Contains(tp.g, ST_Point(pts.x, pts.y));
SELECT src, count(*) permits, count(DISTINCT property_cid) props FROM hit GROUP BY src;
SELECT t.town, count(DISTINCT h.property_cid) FROM hit h JOIN tgt t USING(property_cid) GROUP BY 1;
