-- Wake v13 undated-permit analysis (counts are property-permit links, like the report). Run from track-b/work/full-v13/tables:
--   duckdb < ${MINING_HANDOFF_DIR}/tasks/wake-undated-analysis/analyze.sql
create temp table src as
  select source_key, source_name, lower(unnest(string_split(key_prefixes,'|'))) pfx
  from read_csv('${MINING_HANDOFF_DIR}/tasks/wake-undated-analysis/permit-sources-snapshot.csv', all_varchar=true) where fips='37183';
create temp table pi as
  select l.property_cid, x.cid, trim(permit_number) permit_number, upper(trim(permit_number)) pn, improvement_type, improvement_status,
    coalesce(permit_issue_date,application_received_date,completion_date,final_inspection_date,permit_close_date) d,
    regexp_replace(regexp_replace(lower(json_extract_string(source_http_request,'$.url')),'^https?://(web\.archive\.org/web/[0-9a-z_]+/)?(https?://)?',''),'^www\.','') u
  from read_parquet('property_has_property_improvement/*.parquet') l
  join read_parquet('property_improvement/*.parquet') x on x.cid=l.to_cid;  -- by link: one permit can belong to several properties
create temp table m as
  select u2.u, arg_max(s.source_key, length(s.pfx)) source_key from (select distinct u from pi) u2
  join src s on u2.u like s.pfx || '%' or split_part(u2.u,'/',1) like '%.' || s.pfx
  group by 1;
create temp table p as
  select pi.*, coalesce(m.source_key,'unmapped:'||split_part(pi.u,'/',1)) source_key,
    coalesce(try_cast(nullif(regexp_extract(pn,'^[A-Z]*((19|20)[0-9]{2})([^0-9]|[0-9]{4,})',1),'') as int),
             case when regexp_matches(pn,'^[0-9]{2}-') then (case when cast(left(pn,2) as int)>=50 then 1900 else 2000 end)+cast(left(pn,2) as int) end) y,
    year(try_cast(left(d,10) as date)) dy
  from pi left join m using(u);
create temp table prop as
  select property_cid, count(*) n, count(d) nd, count(*)-count(d) nu, max(dy) maxdy, max(case when d is null then y end) maxuy,
    count(*) filter (where d is null and y is null) nu_noyear
  from p group by 1;
create temp table pc as
  select property_cid, case when nd=0 then 'all undated' when maxuy>maxdy then 'latest undated'
    when nu_noyear>0 and (maxuy is null or maxuy<=maxdy) then 'undated, order unknown' else 'history-only undated' end cls
  from prop where nu>0;
create temp table und as
  select a.*, pr.nd>0 property_has_dated_permit,
    exists (select 1 from p b where b.property_cid=a.property_cid and b.pn=a.pn and b.d is not null) same_number_dated_on_property,
    (select string_agg(distinct b.source_key, ';') from p b where b.property_cid=a.property_cid and b.d is not null and b.dy=a.y and b.source_key<>a.source_key) same_year_dated_sources,
    exists (select 1 from p b where b.pn=a.pn and b.d is not null and b.property_cid<>a.property_cid) same_number_dated_elsewhere
  from p a join prop pr using(property_cid) where a.d is null;
create temp table pinfo as
  select pr.property_cid, any_value(pr.parcel_identifier) parcel_identifier, any_value(ad.unnormalized_address) address,
    coalesce(any_value(ad.city_name),'UNINCORPORATED') town
  from read_parquet('property/*.parquet') pr left join read_parquet('address/*.parquet') ad using(property_cid) group by 1;
-- 1. per-source summary
copy (
  select s.source_key, any_value(sn.source_name) source_name, count(*) permits, count(*)-count(s.d) undated_permits,
    round(100.0*(count(*)-count(s.d))/count(*),1) undated_pct,
    (select count(*) from und u where u.source_key=s.source_key and u.same_number_dated_on_property) undated_same_number_dated_same_property,
    (select count(*) from und u where u.source_key=s.source_key and u.same_number_dated_elsewhere) undated_same_number_dated_other_property,
    (select count(*) from und u where u.source_key=s.source_key and u.same_year_dated_sources is not null) undated_possible_same_job_other_source,
    (select count(*) from und u where u.source_key=s.source_key and u.y is null) undated_no_year_in_number,
    (select count(distinct property_cid) from und u where u.source_key=s.source_key) properties_with_undated_permit,
    (select count(distinct property_cid) from und u where u.source_key=s.source_key and u.property_has_dated_permit) of_which_have_dated_permit,
    (select count(distinct property_cid) from und u where u.source_key=s.source_key and not u.property_has_dated_permit) of_which_no_dated_permit
  from p s left join (select distinct source_key, source_name from src) sn using(source_key)
  group by 1 having count(*)-count(s.d)>0 order by undated_permits desc
) to 'by-source.csv' (header);
-- 2. per-town property classes (every property with a permit)
copy (select coalesce(i.town,'UNINCORPORATED') town,
    count(*) filter (where pc.cls='all undated') all_undated, count(*) filter (where pc.cls='latest undated') latest_undated,
    count(*) filter (where pc.cls='history-only undated') history_only_undated, count(*) filter (where pc.cls='undated, order unknown') order_unknown,
    count(*) filter (where pc.cls is null) fully_dated, count(*) properties
  from prop left join pc using(property_cid) left join pinfo i using(property_cid) group by 1 order by all_undated desc) to 'by-town.csv' (header);
-- 3. every property with at least one undated permit
copy (select pc.property_cid, i.parcel_identifier, i.address, i.town, pc.cls date_class, pr.n permits, pr.nd dated_permits, pr.nu undated_permits,
    pr.maxdy latest_dated_year, pr.maxuy latest_undated_year_from_number,
    (select string_agg(distinct source_key,';') from und u where u.property_cid=pc.property_cid) undated_sources
  from pc join prop pr using(property_cid) left join pinfo i using(property_cid) order by i.town, pc.cls, pc.property_cid) to 'undated-properties.csv' (header);
-- 4. every undated permit (property-permit link)
copy (select u.property_cid, i.parcel_identifier, i.town, u.source_key, u.permit_number, u.improvement_type, u.improvement_status,
    u.y year_from_number, u.property_has_dated_permit, u.same_number_dated_on_property, u.same_number_dated_elsewhere, u.same_year_dated_sources
  from und u left join pinfo i using(property_cid) order by u.source_key, i.town, u.property_cid) to 'undated-permits.csv.gz' (header, compression gzip);
select 'unmapped', count(*) from p where source_key like 'unmapped:%';
