create or replace table comb as
select a.source, a.permit, a.cohort, a.truth_pin, a.cls addr_cls,
  case when a.cls in ('unique','one_pin_multi_property') then a.pins[1] end addr_pin,
  case when p.permit is null then 'no_point' when p.nprop=0 then 'no_polygon' when len(p.pins)=1 then (case when p.nprop=1 then 'unique' else 'one_pin_multi_property' end) else 'multi_pin' end pip_cls,
  case when len(p.pins)=1 then p.pins[1] end pip_pin
from addr_cls a left join pip p using (source, permit, cohort);
create or replace table comb2 as select *,
  case when addr_pin is not null and pip_pin is not null and addr_pin=pip_pin then 'agree'
       when addr_pin is not null and pip_pin is not null then 'conflict'
       when pip_pin is not null then 'pip_only'
       when addr_pin is not null then 'addr_only'
       else 'neither' end verdict
from comb;
