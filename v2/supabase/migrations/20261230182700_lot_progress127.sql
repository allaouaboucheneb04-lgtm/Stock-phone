create table stock_v2.receipt_checks127(
 actor uuid not null,dispatch_id uuid not null references stock_v2.dispatch97(id) on delete cascade,
 item uuid not null references stock_v2.inventory(id) on delete cascade,
 primary key(actor,dispatch_id,item)
);
alter table stock_v2.receipt_checks127 enable row level security;
revoke all on stock_v2.receipt_checks127 from public,anon,authenticated;
create index receipt_item127 on stock_v2.receipt_checks127(dispatch_id,item);
-- V2.127. Preserve existing grants and the shipping write paths.
do $migration$
declare f text:=pg_get_functiondef('stock_v2.shipping97(text,jsonb,uuid)'::regprocedure);
begin
 if position('ship.progress' in f)>0 or position($tag$ if op='ship.lookup' then$tag$ in f)=0 then raise exception 'Unexpected shipping97 revision'; end if;
 f:=replace(f,$a$  update stock_v2.parcel97 set received=true$a$,$b$  delete from stock_v2.receipt_checks127 q where q.dispatch_id=sid and q.item=any(ids);
  update stock_v2.parcel97 set received=true$b$);
 execute replace(f,$tag$ if op='ship.lookup' then$tag$,$patch$ if op='ship.check127' then
  select * into strict h from stock_v2.dispatch97 where id=sid for update;
  select * into strict dest from stock_v2.stores where id=h.dest_id;
  if h.phase not in ('partial','transit') or not coalesce(stock_v2.can_store(a,dest.enterprise_id,dest.id,'receive'),false)
     or (h.partnership_id is not null and not exists(select from stock_v2.partnerships p where p.id=h.partnership_id and p.status='active'))
     then raise exception 'Réception non autorisée' using errcode='42501';end if;
  if d ? 'item' then
   i:=(d->>'item')::uuid;
   if h.rev is distinct from (d->>'rev')::int or not exists(select from stock_v2.parcel97 z where z.dispatch_id=sid and z.item=i and z.active and not z.received)
     then raise exception 'Actualise cette expédition';end if;
   if d->>'checked'='true' then
    insert into stock_v2.receipt_checks127(actor,dispatch_id,item) values(a,sid,i) on conflict do nothing;
   else
    delete from stock_v2.receipt_checks127 q where q.actor=a and q.dispatch_id=sid and q.item=i;
   end if;
  end if;
  return (select coalesce(jsonb_agg(q.item),'[]') from stock_v2.receipt_checks127 q join stock_v2.parcel97 z using(dispatch_id,item)
      where q.actor=a and q.dispatch_id=sid and z.active and not z.received);
 end if;
 if op='ship.progress' then
  -- Only owners of the lot parties. Never expose unrelated items from mixed shipments.
  return (select coalesce(jsonb_object_agg(l.id,jsonb_build_object(
    'dz',exists(select from stock_v2.inventory iv where iv.lot_id=l.id and iv.status='transit' and iv.commercial_country='DZ'),
    'ready',exists(select from stock_v2.stores st where st.enterprise_id=l.destination_enterprise_id and st.country='DZ'),
    'destination',l.destination_enterprise_id,'source',l.source_enterprise_id,
    'waiting',(select count(*) from stock_v2.inventory iv where iv.lot_id=l.id and iv.store_id is null and iv.status in ('available','transit')
      and iv.commercial_country='DZ' and not exists(select from stock_v2.parcel97 z where z.item=iv.id and z.active)),
    'trips',(select coalesce(jsonb_agg(t order by t.created_at desc),'[]') from (
      select b.id,b.phase,b.created_at,st.name,count(*) n,count(*) filter(where z.received) received,
      stock_v2.can_store(a,st.enterprise_id,st.id,'receive') receiver
      from stock_v2.inventory iv join stock_v2.parcel97 z on z.item=iv.id join stock_v2.dispatch97 b on b.id=z.dispatch_id
      join stock_v2.stores st on st.id=b.dest_id where iv.lot_id=l.id and b.phase<>'cancelled'
      and (stock_v2.is_owner(a,b.source_id) or stock_v2.can_store(a,st.enterprise_id,st.id,'receive'))
      group by b.id,st.id)t)
    )),'{}') from stock_v2.lots l where l.id in (select value::uuid from jsonb_array_elements_text(d->'lots') limit 100)
    and (stock_v2.is_owner(a,l.source_enterprise_id) or stock_v2.is_owner(a,l.destination_enterprise_id)));
 end if;
 if op='ship.legacy' then
  return (select case when count(*)=1 then jsonb_agg(matches)->0 end from (select jsonb_build_object('lot',l.id,'enterprise',l.destination_enterprise_id,'partner',l.partnership_id,'item',iv.id) matches
    from stock_v2.inventory iv join stock_v2.lots l on l.id=iv.lot_id join stock_v2.partnerships p on p.id=l.partnership_id
    where l.status='transit' and p.status='active' and iv.status='transit' and nullif(trim(d->>'code'),'') in (iv.imei,iv.imei2,iv.serial)
    and not exists(select from stock_v2.parcel97 z where z.item=iv.id and z.active)
    and stock_v2.is_owner(a,l.destination_enterprise_id)
    limit 2) hits);
 end if;
 if op='ship.lookup' then$patch$);
end $migration$;