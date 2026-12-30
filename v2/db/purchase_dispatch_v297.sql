create table stock_v2.dispatch97(
 id uuid primary key, source_id uuid not null references stock_v2.enterprises, dest_id uuid not null references stock_v2.stores,
 partnership_id uuid references stock_v2.partnerships, phase text not null check(phase in ('request','packing','transit','partial','received','cancelled')),
 mode text not null check(mode in ('full','part','mixed')), origin uuid, wishes text, carrier text,
 quote jsonb, proposal jsonb, approved jsonb, rev int not null default 1, created_at timestamptz default now());
create table stock_v2.parcel97(
 dispatch_id uuid references stock_v2.dispatch97, item uuid references stock_v2.inventory, checked boolean default false,
 received boolean default false, active boolean default true, primary key(dispatch_id,item));
create unique index parcel97_active on stock_v2.parcel97(item) where active;
create table stock_v2.events97(id bigint generated always as identity primary key, dispatch_id uuid references stock_v2.dispatch97,actor uuid references stock_v2.accounts, action text, details jsonb, created_at timestamptz default now());
create index events97_ship on stock_v2.events97(dispatch_id,id);
alter table stock_v2.dispatch97 enable row level security;
alter table stock_v2.parcel97 enable row level security;
alter table stock_v2.events97 enable row level security;
revoke all on stock_v2.dispatch97,stock_v2.parcel97,stock_v2.events97 from public,anon,authenticated;
create function stock_v2.guard97() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if old.store_id is null and old.lot_id is not null and old.status='available' and exists(select 1 from stock_v2.lots lt where lt.id=old.lot_id and lt.status='draft' and lt.source_enterprise_id<>lt.destination_enterprise_id) and not (new.status='transit' and new.store_id is null and exists(select 1 from stock_v2.parcel97 z join stock_v2.dispatch97 b on b.id=z.dispatch_id where z.item=old.id and z.checked and b.phase='packing')) then raise exception 'En attente d’expédition';end if;
 if exists(select 1 from stock_v2.parcel97 z where z.item=old.id and z.active) then raise exception 'Appareil affecté à une expédition';end if;
 return new;
end $$;
revoke all on function stock_v2.guard97() from public,anon,authenticated;
create trigger guard97 before update of status,remaining,store_id,imei,imei2,lot_id on stock_v2.inventory for each row execute function stock_v2.guard97();
create function stock_v2.shipping97(op text,d jsonb,k uuid) returns jsonb language plpgsql set search_path=pg_catalog as $$
declare
 a uuid:=stock_v2.actor(); h stock_v2.dispatch97%rowtype; dest stock_v2.stores%rowtype; src uuid; pid uuid; sid uuid:=nullif(d->>'id','')::uuid;
 x stock_v2.inventory%rowtype; sendok boolean; recvok boolean; boss boolean; ids uuid[]; checkedids uuid[]; i uuid; cnt int; fees jsonb; res jsonb; v jsonb; cur text; prev stock_v2.command_results%rowtype;
begin
 if op='ship.lookup' then
  return (select jsonb_build_object('id',b.id,'item',iv.id) from stock_v2.dispatch97 b join stock_v2.parcel97 z on z.dispatch_id=b.id join stock_v2.inventory iv on iv.id=z.item join stock_v2.stores st on st.id=b.dest_id
   where z.active and nullif(trim(d->>'code'),'') is not null and b.phase in ('transit','partial') and (d->>'code') in (iv.imei,iv.imei2,iv.serial) and stock_v2.can_store(a,st.enterprise_id,st.id,'receive') limit 1);
 end if;
 if op='ship.list' then
  return jsonb_build_object('rows',(select coalesce(jsonb_agg(t order by t.created_at desc),'[]') from (
   select b.id,b.phase,b.created_at,st.name,b.rev,(select count(*) from stock_v2.parcel97 z where z.dispatch_id=b.id) n
   from stock_v2.dispatch97 b join stock_v2.stores st on st.id=b.dest_id where stock_v2.is_owner(a,b.source_id) or stock_v2.can_store(a,st.enterprise_id,st.id,'receive') order by b.created_at desc limit 150)t),
   'routes',(select coalesce(jsonb_agg(t),'[]') from (
    select distinct en.id src,en.name source_name,st.id dest,st.name,pp.partnership_id pid,pa.name partner,stock_v2.is_owner(a,en.id) sender
    from stock_v2.partnership_parties pp join stock_v2.partnerships pa on pa.id=pp.partnership_id and pa.status='active'
    join stock_v2.enterprises en on en.id=pp.enterprise_id join stock_v2.partnership_parties other on other.partnership_id=pa.id and other.enterprise_id<>en.id
    join stock_v2.stores st on st.enterprise_id=other.enterprise_id and st.country='DZ'
    where (stock_v2.is_owner(a,en.id) or stock_v2.is_owner(a,other.enterprise_id)) and exists(select 1 from stock_v2.stores ca where ca.enterprise_id=en.id and ca.country='CA')
    union all select en.id,en.name,st.id,st.name,null,null,true from stock_v2.enterprises en join stock_v2.stores st on st.enterprise_id=en.id and st.country='DZ'
    where stock_v2.is_owner(a,en.id) and exists(select 1 from stock_v2.stores ca where ca.enterprise_id=en.id and ca.country='CA')
   )t));
 end if;
 if op in ('ship.options','ship.new') then
  sid:=null;src:=(d->>'src')::uuid;pid:=(d->>'pid')::uuid;
  select * into strict dest from stock_v2.stores where id=(d->>'dest')::uuid and country='DZ';
  if not exists(select 1 from stock_v2.stores where enterprise_id=src and country='CA') or
   (pid is null and src<>dest.enterprise_id) or (pid is not null and (src=dest.enterprise_id or not exists(select 1 from stock_v2.partnership_parties pp join stock_v2.partnership_parties oo using(partnership_id) join stock_v2.partnerships pa on pa.id=pp.partnership_id where pp.partnership_id=pid and pp.enterprise_id=src and oo.enterprise_id=dest.enterprise_id and pa.status='active'))) then raise exception 'Trajet non autorisé';end if;
 else
  select * into strict h from stock_v2.dispatch97 where id=sid for update;
  select * into strict dest from stock_v2.stores where id=h.dest_id;
  src:=h.source_id;pid:=h.partnership_id;
 end if;
 sendok:=coalesce(stock_v2.is_owner(a,src),false);boss:=coalesce(stock_v2.is_owner(a,dest.enterprise_id),false);
 recvok:=boss or coalesce(stock_v2.can_store(a,dest.enterprise_id,dest.id,'receive'),false);
 if not (sendok or boss or (recvok and op in ('ship.get','ship.receive','ship.incident'))) then raise exception 'Accès refusé';end if;
 if pid is not null then perform 1 from stock_v2.partnerships where id=pid and status='active' for update;if not found then raise exception 'Partenariat inactif';end if;end if;
 if op in ('ship.options','ship.get') then
  res:=jsonb_build_object('sender',sendok,'receiver',recvok,'owner',boss,'destination',dest.name,'doc',case when sid is not null then to_jsonb(h) end,
   'items',(select coalesce(jsonb_agg(jsonb_build_object('id',iv.id,'name',pr.name,'imei',iv.imei,'imei2',iv.imei2,'checked',z.checked,'received',z.received,'box',pr.attributes->>'box','battery',pr.attributes->>'battery') order by iv.id),'[]') from stock_v2.parcel97 z join stock_v2.inventory iv on iv.id=z.item join stock_v2.products pr on pr.id=iv.product_id where z.dispatch_id=sid),
   'history',(select coalesce(jsonb_agg(jsonb_build_object('action',ev.action,'at',ev.created_at,'note',ev.details->>'note','actor',ev.actor) order by ev.id desc),'[]') from stock_v2.events97 ev where ev.dispatch_id=sid and (sendok or boss)));
  if op='ship.options' or (sendok and h.phase in ('packing','request')) then
   res:=res||jsonb_build_object('stock',(select coalesce(jsonb_agg(t order by t.name,t.imei),'[]') from (
    select iv.id,pr.name,iv.imei,iv.imei2,coalesce(iv.lot_id,pi.import_id) origin,coalesce(lt.reference,imp.invoice_reference,'Unitaire') ref
    from stock_v2.inventory iv join stock_v2.products pr on pr.id=iv.product_id left join stock_v2.lots lt on lt.id=iv.lot_id
    left join stock_v2.purchase_import_items pi on pi.inventory_id=iv.id left join stock_v2.purchase_imports imp on imp.id=pi.import_id
    where iv.partnership_id is not distinct from pid and iv.enterprise_id=dest.enterprise_id and iv.imei is not null and iv.remaining=1 and iv.quantity=1 and pr.tracking='serial'
     and ((pid is not null and lt.source_enterprise_id=src and lt.status='draft' and iv.store_id is null and iv.commercial_country='DZ' and iv.status in ('available','transit')) or (pid is null and iv.status='available' and iv.commercial_country='CA'))
     and not exists(select 1 from stock_v2.parcel97 z where z.item=iv.id and z.active and z.dispatch_id is distinct from sid)
   )t));
  end if;
  return res;
 end if;
 if k is null then raise exception 'Identifiant requis';end if;
 perform pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
 select * into prev from stock_v2.command_results where actor_id=a and request_id=k;
 if found then if prev.action<>op or prev.payload<>d then raise exception 'Conflit';end if;return prev.result;end if;
 if op<>'ship.new' and h.rev is distinct from (d->>'rev')::int then raise exception 'Expédition modifiée, actualise la fiche';end if;
 ids:=array(select distinct value::uuid from jsonb_array_elements_text(coalesce(d->'ids','[]')) order by 1);
 checkedids:=array(select distinct value::uuid from jsonb_array_elements_text(coalesce(d->'checked','[]')) order by 1);
 if cardinality(ids)>300 or cardinality(ids)<>jsonb_array_length(coalesce(d->'ids','[]')) then raise exception 'Sélection invalide';end if;
 if op='ship.new' then
  if not sendok and not boss then raise exception 'Accès refusé';end if;
  sid:=gen_random_uuid();
  insert into stock_v2.dispatch97(id,source_id,dest_id,partnership_id,phase,mode,origin,wishes)
  values(sid,src,dest.id,pid,case when sendok then 'packing' else 'request' end,d->>'mode',(d->>'origin')::uuid,left(d->>'wishes',1500)) returning * into h;
 elsif op='ship.cancel' and (sendok or boss and h.phase='request') and h.phase in ('packing','request') then
  update stock_v2.parcel97 set active=false where dispatch_id=sid;
  update stock_v2.dispatch97 set phase='cancelled' where id=sid;
 elsif op='ship.pack' and sendok and h.phase in ('packing','request') then
  update stock_v2.dispatch97 set phase='packing' where id=sid;
 elsif op='ship.send' and sendok and h.phase='packing' then
  if nullif(trim(d->>'carrier'),'') is null or not exists(select 1 from stock_v2.parcel97 where dispatch_id=sid) or exists(select 1 from stock_v2.parcel97 where dispatch_id=sid and not checked) then raise exception 'Vérifie tous les appareils et le transporteur';end if;
  update stock_v2.parcel97 set active=false where dispatch_id=sid;
  update stock_v2.inventory set status='transit' where id in(select item from stock_v2.parcel97 where dispatch_id=sid);
  update stock_v2.parcel97 set active=true where dispatch_id=sid;
  update stock_v2.dispatch97 set carrier=left(d->>'carrier',120),phase='transit' where id=sid;
 elsif op='ship.receive' and recvok and h.phase in ('transit','partial') then
  if cardinality(ids)=0 then raise exception 'Scanne les appareils reçus';end if;
  update stock_v2.parcel97 set received=true,active=false where dispatch_id=sid and active and item=any(ids);
  get diagnostics cnt=row_count;
  if cnt<>cardinality(ids) then raise exception 'Appareil inattendu ou déjà reçu';end if;
  update stock_v2.inventory set store_id=dest.id,status='available',commercial_country='DZ' where id=any(ids) and status='transit' and enterprise_id=dest.enterprise_id;
  get diagnostics cnt=row_count;if cnt<>cardinality(ids) then raise exception 'Stock modifié';end if;
  update stock_v2.dispatch97 set phase=case when exists(select 1 from stock_v2.parcel97 where dispatch_id=sid and active) then 'partial' else 'received' end where id=sid;
  update stock_v2.lots lt set status='received' where lt.id in(select iv.lot_id from stock_v2.inventory iv where iv.id=any(ids)) and lt.status='draft' and not exists(select 1 from stock_v2.inventory iv where iv.lot_id=lt.id and iv.store_id is null);
 elsif op='ship.incident' and h.phase in ('transit','partial','received') and nullif(trim(d->>'note'),'') is not null then null;
 elsif op='ship.fee' and boss and h.phase in ('transit','partial','received') and h.approved is null then null;
 elsif op='ship.reject' and sendok and h.proposal is not null and h.approved is null and nullif(trim(d->>'note'),'') is not null then
  update stock_v2.dispatch97 set proposal=null where id=sid;
 elsif op='ship.approve' and sendok and h.proposal is not null and h.approved is null then
  if pid is not null and a=(select ev.actor from stock_v2.events97 ev where ev.dispatch_id=sid and ev.action='ship.fee' order by ev.id desc limit 1) then raise exception 'Confirmation par un partenaire distinct requise';end if;
  if exists(select 1 from stock_v2.inventory iv join stock_v2.parcel97 z on z.item=iv.id where z.dispatch_id=sid and (iv.transport_cost_minor<>0 or exists(select 1 from stock_v2.lot_closures lc where lc.lot_id=iv.lot_id))) then raise exception 'Transport déjà affecté ou lot clôturé';end if;
  update stock_v2.inventory iv set transport_currency=h.proposal->>'currency',transport_cost_minor=(h.proposal->'fees'->>iv.id::text)::bigint from stock_v2.parcel97 z where z.item=iv.id and z.dispatch_id=sid;
  update stock_v2.dispatch97 set approved=h.proposal where id=sid;
 else raise exception 'Action interdite ou état incompatible';end if;
 if op in ('ship.new','ship.pack') then
  if cardinality(ids)=0 and (h.phase<>'request' or nullif(trim(h.wishes),'') is null) then raise exception 'Sélection vide';end if;
  if not (checkedids<@ids) or (not sendok and cardinality(checkedids)>0) then raise exception 'Contrôle invalide';end if;
  perform 1 from stock_v2.inventory where id=any(ids) order by id for update;
  v:=stock_v2.shipping97('ship.options',jsonb_build_object('src',src,'dest',dest.id,'pid',pid),null);
  if op='ship.pack' then v:=stock_v2.shipping97('ship.get',jsonb_build_object('id',sid),null);end if;
  if h.mode<>'mixed' and h.origin is null then raise exception 'Lot requis';end if;
  if exists(select 1 from unnest(ids) u where not exists(select 1 from jsonb_array_elements(v->'stock') j where (j->>'id')::uuid=u and (h.mode='mixed' or (j->>'origin')::uuid=h.origin))) then raise exception 'IMEI hors du lot ou indisponible';end if;
  if h.mode='full' and exists(select 1 from jsonb_array_elements(v->'stock') j where (j->>'origin')::uuid=h.origin and not ((j->>'id')::uuid=any(ids))) then raise exception 'Lot incomplet';end if;
  delete from stock_v2.parcel97 where dispatch_id=sid;
  insert into stock_v2.parcel97(dispatch_id,item,checked,active) select sid,u,u=any(checkedids),sendok from unnest(ids) u;
 end if;
 if op in ('ship.send','ship.fee') then
  fees:=d->'fees';cur:=d->>'currency';
  if cur is null or cur not in ('CAD','DZD') or jsonb_typeof(fees) is distinct from 'object' or exists(select 1 from stock_v2.parcel97 z where z.dispatch_id=sid and coalesce(fees->>z.item::text,'') !~ '^[0-9]{1,12}$') or (select count(*) from jsonb_object_keys(fees))<>(select count(*) from stock_v2.parcel97 where dispatch_id=sid) then raise exception 'Tarif incomplet';end if;
  v:=jsonb_build_object('currency',cur,'fees',fees,'total',(select sum(value::bigint) from jsonb_each_text(fees)));
  if op='ship.send' then update stock_v2.dispatch97 set quote=v where id=sid;else update stock_v2.dispatch97 set proposal=v where id=sid;end if;
 end if;
 update stock_v2.dispatch97 set rev=rev+1 where id=sid returning jsonb_build_object('id',id,'rev',rev,'phase',phase) into res;
 insert into stock_v2.events97(dispatch_id,actor,action,details) values(sid,a,op,d);
 insert into stock_v2.command_results values(a,k,op,d,res,now());return res;
end $$;
revoke all on function stock_v2.shipping97(text,jsonb,uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION stock_v2.inventory_destination_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actual char(2); requested text; inferred char(2);
BEGIN
 IF NEW.store_id IS NOT NULL THEN SELECT country INTO actual FROM stock_v2.stores WHERE id=NEW.store_id AND enterprise_id=NEW.enterprise_id; END IF;
 IF TG_OP='INSERT' THEN
  SELECT nullif(upper(trim(attributes->>'commercial_country')),'') INTO requested FROM stock_v2.products WHERE id=NEW.product_id AND enterprise_id=NEW.enterprise_id;
  IF requested IS NOT NULL AND requested !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'Invalid commercial country' USING ERRCODE='23514';END IF;
  SELECT min(country) INTO inferred FROM stock_v2.stores WHERE enterprise_id=NEW.enterprise_id HAVING count(DISTINCT country)=1;
  NEW.commercial_country:=coalesce(requested::char(2),NEW.commercial_country,actual,inferred);
  IF NEW.commercial_country IS NULL THEN RAISE EXCEPTION 'Specify commercial country for purchase' USING ERRCODE='23514';END IF;
 ELSIF OLD.commercial_country='CA' AND NEW.commercial_country='DZ' AND OLD.status='transit' AND NEW.status='available' AND EXISTS(select 1 from stock_v2.parcel97 z join stock_v2.dispatch97 b on b.id=z.dispatch_id where z.item=old.id and z.received and b.dest_id=new.store_id and b.phase in ('transit','partial')) THEN NULL;
 ELSIF OLD.commercial_country IS NOT NULL AND NEW.commercial_country IS DISTINCT FROM OLD.commercial_country THEN
  RAISE EXCEPTION 'Commercial destination requires a separate approved change' USING ERRCODE='23514';
 END IF;
 IF actual IS NOT NULL AND NEW.commercial_country IS DISTINCT FROM actual THEN
  -- Unknown legacy stock with verified existing store can be reconciled;
  -- moving or receiving unknown legacy stock into an arbitrary store cannot.
  IF TG_OP='UPDATE' AND OLD.commercial_country IS NULL AND OLD.store_id=NEW.store_id THEN
   NEW.commercial_country:=actual;
  ELSE
   RAISE EXCEPTION 'Physical store country differs from commercial destination' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $function$
;
do $patch$
declare src text:=pg_get_functiondef('stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure);
begin
if position($old$  l:=(d->>'lot_id')::uuid; other:=e;
  IF p IS NOT NULL THEN
   IF partner.status<>'active' OR l IS NULL THEN RAISE EXCEPTION 'Active partnership and lot required'; END IF;
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.source_enterprise_id=e AND (lt.status='draft' OR (lt.status='received' AND lt.source_enterprise_id=lt.destination_enterprise_id)) FOR UPDATE;
   other:=lo.destination_enterprise_id;
   IF lo.status='draft' THEN s:=NULL; END IF;
  ELSIF l IS NOT NULL THEN RAISE EXCEPTION 'Unexpected lot';
  END IF;
$old$ in src)=0 then raise exception 'Version incompatible';end if;
src:=replace(src,$old$  l:=(d->>'lot_id')::uuid; other:=e;
  IF p IS NOT NULL THEN
   IF partner.status<>'active' OR l IS NULL THEN RAISE EXCEPTION 'Active partnership and lot required'; END IF;
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.source_enterprise_id=e AND (lt.status='draft' OR (lt.status='received' AND lt.source_enterprise_id=lt.destination_enterprise_id)) FOR UPDATE;
   other:=lo.destination_enterprise_id;
   IF lo.status='draft' THEN s:=NULL; END IF;
  ELSIF l IS NOT NULL THEN RAISE EXCEPTION 'Unexpected lot';
  END IF;
$old$,$new$  IF NOT EXISTS(select 1 from stock_v2.stores st where st.id=s and st.enterprise_id=e and st.country in ('CA','DZ') and upper(d->>'purchase_currency')=case when st.country='CA' then 'CAD' else 'DZD' end) THEN RAISE EXCEPTION 'Choisis un magasin acheteur autorisé dans le pays de la devise';END IF;
  IF coalesce((d->>'transport_cost_minor')::bigint,0)<>0 THEN RAISE EXCEPTION 'Le transport se renseigne à l’expédition';END IF;
  IF nullif(d#>>'{attributes,battery}','') is not null AND ((d#>>'{attributes,battery}') !~ '^[0-9]{1,3}$' or (d#>>'{attributes,battery}')::int not between 0 and 100 or d#>>'{attributes,box}'='sealed') THEN RAISE EXCEPTION 'Batterie non vérifiable ou invalide';END IF;
  l:=(d->>'lot_id')::uuid; other:=e;
  IF p IS NOT NULL THEN
   IF partner.status<>'active' OR l IS NULL THEN RAISE EXCEPTION 'Active partnership and lot required'; END IF;
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.source_enterprise_id=e AND (lt.status='draft' OR (lt.status='received' AND lt.source_enterprise_id=lt.destination_enterprise_id)) FOR UPDATE;
   other:=lo.destination_enterprise_id;
   IF lo.status='draft' THEN
 IF NOT EXISTS(select 1 from stock_v2.stores st where st.id=s and st.country='CA') OR NOT EXISTS(select 1 from stock_v2.stores st where st.enterprise_id=other and st.country='DZ') OR d#>>'{attributes,commercial_country}' IS DISTINCT FROM 'DZ' THEN RAISE EXCEPTION 'Compte Canada et destination Algérie requis';END IF;
 s:=NULL; END IF;
  ELSIF l IS NOT NULL THEN RAISE EXCEPTION 'Unexpected lot';
  END IF;
$new$);
src:=replace(src,$old$CASE WHEN p IS NOT NULL AND lo.status='draft' THEN 'transit' ELSE 'available' END$old$,$new$CASE WHEN p IS NOT NULL AND lo.status='draft' AND nullif(trim(d->>'imei'),'') IS NULL THEN 'transit' ELSE 'available' END$new$);
src:=replace(src,$old$ WHEN 'lot.ship' THEN$old$,$new$ WHEN 'lot.ship' THEN
  IF EXISTS(select 1 from stock_v2.inventory iv where iv.lot_id=(d->>'lot_id')::uuid and (iv.status='available' or iv.store_id is not null or exists(select 1 from stock_v2.parcel97 z where z.item=iv.id and z.active))) THEN RAISE EXCEPTION 'Utilise Expéditions pour ce lot';END IF;$new$);
execute src;end $patch$;
CREATE OR REPLACE FUNCTION stock_v2.purchase_session_api(op text, d jsonb, k uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE rec record; a uuid:=stock_v2.actor(); e uuid:=nullif(d->>'enterprise_id','')::uuid; p uuid:=nullif(d->>'partnership_id','')::uuid; s uuid:=nullif(d->>'store_id','')::uuid;
 sid uuid:=nullif(d->>'session_id','')::uuid; row stock_v2.purchase_sessions%ROWTYPE; mode text; obs uuid; st jsonb; r jsonb; result jsonb:='[]'; g jsonb; n int:=0; own boolean; msg text;
BEGIN
 IF NOT coalesce(stock_v2.is_owner(a,e),false) OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden purchase session' USING ERRCODE='42501'; END IF;
 IF op='purchase.session.list' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'owned',q.actor_id=a AND q.enterprise_id=e,'status',q.status,'revision',q.revision,'updated_at',q.updated_at,'access',q.access,'show_prices',q.show_prices,'observer_id',q.observer_id,'store_id',q.store_id,'supplier',CASE WHEN q.actor_id=a AND q.enterprise_id=e THEN q.state->>'supplier' ELSE NULL END,'source',en.name) ORDER BY q.updated_at DESC) FROM (SELECT * FROM stock_v2.purchase_sessions ps WHERE ps.partnership_id IS NOT DISTINCT FROM p AND (ps.actor_id=a AND ps.enterprise_id=e OR ps.observer_id=e AND ps.access<>'private') AND ps.status='draft' ORDER BY ps.updated_at DESC LIMIT 30) q JOIN stock_v2.enterprises en ON en.id=q.enterprise_id),'[]');
 END IF;
 IF sid IS NULL THEN RAISE EXCEPTION 'Session ID required'; END IF;
 SELECT * INTO row FROM stock_v2.purchase_sessions WHERE id=sid FOR UPDATE;
 IF NOT FOUND THEN
  IF op<>'purchase.session.save' OR (d->>'revision')::int IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.stores WHERE id=s AND enterprise_id=e) THEN RAISE EXCEPTION 'Invalid store'; END IF;
  INSERT INTO stock_v2.purchase_sessions(id,actor_id,enterprise_id,partnership_id,store_id,revision) VALUES(sid,a,e,p,s,0) RETURNING * INTO row;
 END IF;
 own:=row.actor_id=a AND row.enterprise_id=e;
 IF row.partnership_id IS DISTINCT FROM p OR NOT (own OR coalesce(row.observer_id=e AND row.access<>'private',false)) THEN RAISE EXCEPTION 'Forbidden purchase session' USING ERRCODE='42501'; END IF;
 IF op='purchase.session.get' THEN
  RETURN jsonb_build_object('id',sid,'owned',own,'status',row.status,'revision',row.revision,'access',row.access,'observer_id',row.observer_id,'show_prices',row.show_prices,'store_id',row.store_id,'messages',row.messages,'result',CASE WHEN own THEN row.commit_result ELSE NULL END,'state',CASE WHEN own THEN row.state ELSE jsonb_build_object('preview',coalesce((SELECT jsonb_agg(CASE WHEN row.show_prices THEN jsonb_build_object('name',x->>'name','quantity',x->>'quantity','price',x->>'price','currency',x->>'currency') ELSE jsonb_build_object('name',x->>'name','quantity',x->>'quantity') END) FROM jsonb_array_elements(coalesce(row.state->'preview','[]')) x),'[]')) END);
 END IF;
 IF op='purchase.session.finalize' AND own AND row.status='completed' THEN
  IF row.commit_payload IS DISTINCT FROM d THEN RAISE EXCEPTION 'Session already finalized'; END IF; RETURN row.commit_result;
 END IF;
 IF row.status<>'draft' THEN RAISE EXCEPTION 'Session closed'; END IF;
 IF op='purchase.session.comment' THEN
  IF NOT own AND row.access<>'suggest' THEN RAISE EXCEPTION 'Comments not permitted'; END IF;
  msg:=trim(coalesce(d->>'message','')); IF length(msg) NOT BETWEEN 1 AND 500 OR jsonb_array_length(row.messages)>=100 THEN RAISE EXCEPTION 'Invalid message or session limit'; END IF;
  UPDATE stock_v2.purchase_sessions SET messages=messages||jsonb_build_array(jsonb_build_object('text',msg,'sender',CASE WHEN own THEN 'buyer' ELSE 'partner' END,'at',now())),updated_at=now() WHERE id=sid;
  RETURN jsonb_build_object('ok',true);
 END IF;
 IF NOT own THEN RAISE EXCEPTION 'Only the buyer can edit or finalize'; END IF;
 IF row.store_id IS DISTINCT FROM s OR row.revision IS DISTINCT FROM (d->>'revision')::int THEN RAISE EXCEPTION 'Session has changed; reload before continuing'; END IF;
 IF op='purchase.session.save' THEN
  mode:=d->>'access'; obs:=nullif(d->>'observer_id','')::uuid; st:=d->'state';
  IF mode NOT IN ('private','view','suggest') OR mode IS NULL OR jsonb_typeof(st) IS DISTINCT FROM 'object' OR octet_length(st::text)>60000 OR jsonb_typeof(st->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(st->'rows')>100 OR jsonb_typeof(st->'preview') IS DISTINCT FROM 'array' OR jsonb_array_length(st->'preview')>100 THEN RAISE EXCEPTION 'Invalid session data'; END IF;
  IF mode='private' THEN obs:=NULL; ELSIF p IS NULL OR obs IS NULL OR obs=e OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=obs) THEN RAISE EXCEPTION 'Invalid observer'; END IF;
  UPDATE stock_v2.purchase_sessions SET state=st,access=mode,observer_id=obs,show_prices=coalesce((d->>'show_prices')::boolean,false),revision=revision+1,updated_at=now() WHERE id=sid RETURNING revision INTO n;
  RETURN jsonb_build_object('id',sid,'revision',n);
 ELSIF op='purchase.session.cancel' THEN UPDATE stock_v2.purchase_sessions SET status='cancelled',updated_at=now() WHERE id=sid; RETURN jsonb_build_object('ok',true);
 ELSIF op='purchase.session.finalize' THEN
  IF jsonb_typeof(d->'groups') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'groups') NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Invalid purchase groups'; END IF;
  FOR g IN SELECT value FROM jsonb_array_elements(d->'groups') LOOP
   IF jsonb_typeof(g->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(g->'items')<1 THEN RAISE EXCEPTION 'Empty purchase group'; END IF;
   n:=n+jsonb_array_length(g->'items'); IF n>100 THEN RAISE EXCEPTION 'Maximum 100 items'; END IF;
   r:=stock_v2.api('purchase.import',jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'supplier',g->>'supplier','invoice_reference',CASE WHEN jsonb_array_length(d->'groups')=1 THEN coalesce(nullif(g->>'invoice_reference',''),'ACH-'||sid::text) ELSE coalesce(nullif(g->>'invoice_reference',''),'ACH-'||sid::text)||' / '||coalesce(g->>'destination_enterprise_id','personal') END,'wallet_id',g->>'wallet_id','lot_id',NULL,'create_lot',p IS NOT NULL,'destination_enterprise_id',g->>'destination_enterprise_id','items',g->'items'),gen_random_uuid());
   if p is not null and d->>'settlement' in ('full','credit') then
    if r->>'id' is null then raise exception 'Import introuvable';end if;
    for rec in select iv.id,iv.purchase_currency from stock_v2.purchase_import_items pi join stock_v2.inventory iv on iv.id=pi.inventory_id where pi.import_id=(r->>'id')::uuid and iv.partnership_id=p loop
     if d->>'settlement'='full' and not exists(select 1 from stock_v2.cash_accounts w where w.id=(d->>'fund')::uuid and w.partnership_id=p and w.currency=rec.purchase_currency) then raise exception 'Caisse incompatible';end if;
     perform stock_v2.api('approval.request',jsonb_build_object('partnership_id',p,'operation',case when d->>'settlement'='full' then 'fund_item' else 'supplier_credit' end,'payload',jsonb_build_object('inventory_id',rec.id,'wallet_id',d->>'fund','cost_kind','purchase','payment_source','common','party_id',e,'supplier',g->>'supplier')),gen_random_uuid());
    end loop;
    if not found then raise exception 'Aucun appareil à financer';end if;
   end if;
   result:=result||jsonb_build_array(r);
  END LOOP;
  r:=jsonb_build_object('imported',n,'groups',result);
  UPDATE stock_v2.purchase_sessions SET status='completed',commit_payload=d,commit_result=r,updated_at=now() WHERE id=sid; RETURN r;
 END IF;
 RAISE EXCEPTION 'Unknown purchase session operation';
END $function$
;
CREATE OR REPLACE FUNCTION stock_v2.api(op text, d jsonb DEFAULT '{}'::jsonb, k uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a uuid; e uuid; p uuid; existing stock_v2.command_results%ROWTYPE; r jsonb; newprefs jsonb; f text; l text; code uuid;
BEGIN
 IF op IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();
 IF op like 'ship.%' THEN RETURN stock_v2.shipping97(op,d,k); END IF;
 IF op='workspace.read' THEN RETURN stock_v2.workspace_read(d); END IF;
 IF op IN ('workspace.checkout.options','workspace.checkout') THEN RETURN stock_v2.workspace_checkout(op,d,k); END IF;
 IF op IN ('purchase.session.list','purchase.session.get','purchase.session.save','purchase.session.comment','purchase.session.cancel','purchase.session.finalize') THEN RETURN stock_v2.purchase_session_api(op,d,k); END IF;
 -- Take the same advisory lock as the original core, BEFORE the cached result
 -- check. The second acquisition is reentrant, and the underlying core remains
 -- responsible for transaction integrity and exact stored-payload equality.
 IF k IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
  SELECT * INTO existing FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
  IF FOUND THEN
   IF existing.action<>op OR existing.payload<>d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
   PERFORM stock_v2.assert_current_replay_scope(a,op,d,existing.result);
   RETURN existing.result;
  END IF;
 END IF;
 IF op='account.profile' THEN
  SELECT jsonb_build_object('account_id',a,'email',ac.email,
    'first_name',coalesce(ap.first_name,''),'last_name',coalesce(ap.last_name,''),'preferences',coalesce(ap.preferences,'{}'::jsonb),
    'owner_allowed',stock_v2.owner_creation_allowed(a),
    'registration_mode',(SELECT registration_mode FROM stock_v2.platform_access_policy WHERE singleton),
    'access_status',coalesce((SELECT status FROM stock_v2.owner_access_requests WHERE account_id=a),'not_requested'))
   INTO r FROM stock_v2.accounts ac LEFT JOIN stock_v2.account_profiles ap ON ap.account_id=ac.id WHERE ac.id=a;
  RETURN r;
 ELSIF op='account.profile.set' THEN
  IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
  f:=trim(coalesce(d->>'first_name',''));l:=trim(coalesce(d->>'last_name',''));newprefs:=coalesce(d->'preferences','{}');
  IF length(f)>100 OR length(l)>100 OR jsonb_typeof(newprefs)<>'object' OR octet_length(newprefs::text)>4096
    OR newprefs-ARRAY['language','theme','density','reduced_motion','space_preference']<>'{}'::jsonb
    OR coalesce(newprefs->>'language','fr') NOT IN ('fr','ar')
    OR coalesce(newprefs->>'theme','auto') NOT IN ('light','dark','auto')
    OR coalesce(newprefs->>'density','normal') NOT IN ('compact','normal','comfort')
    OR coalesce(newprefs->>'space_preference','last') NOT IN ('last','choose')
    OR (newprefs ? 'reduced_motion' AND jsonb_typeof(newprefs->'reduced_motion')<>'boolean')
  THEN RAISE EXCEPTION 'Invalid account preferences'; END IF;
  INSERT INTO stock_v2.account_profiles(account_id,first_name,last_name,preferences) VALUES(a,f,l,newprefs)
   ON CONFLICT(account_id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,preferences=excluded.preferences,updated_at=now();
  r:=jsonb_build_object('ok',true);
 ELSIF op='account.access.request' THEN
  IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
  INSERT INTO stock_v2.owner_access_requests(account_id,status) VALUES(a,'pending') ON CONFLICT(account_id) DO NOTHING;
  SELECT jsonb_build_object('status',status) INTO r FROM stock_v2.owner_access_requests WHERE account_id=a;
 ELSIF op='enterprise.create' THEN
  code:=nullif(d->>'invitation_code','')::uuid;
  IF NOT stock_v2.owner_creation_allowed(a,code) THEN RAISE EXCEPTION 'Private registration: owner approval or valid partner invitation required' USING ERRCODE='42501'; END IF;
  RETURN stock_v2.api_core_016(op,d,k);
 ELSE
  -- Preserve existing read/mutation contracts, with one privacy filter for
  -- arbitrary product attributes. Employees see only nonfinancial product fields.
  r:=stock_v2.api_core_016(op,d,k);
  IF op='partnership' THEN r:=r||jsonb_build_object('valuation',stock_v2.capital_fx_state((d->>'partnership_id')::uuid)-'rows'); END IF;
  IF op='inventory' THEN
   e:=nullif(d->>'enterprise_id','')::uuid;p:=nullif(d->>'partnership_id','')::uuid;
   IF NOT stock_v2.is_owner(a,e) AND NOT stock_v2.part_owner(a,p) THEN
    SELECT coalesce(jsonb_agg((x-'attributes')||jsonb_build_object('attributes',coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(CASE WHEN jsonb_typeof(x->'attributes')='object' THEN x->'attributes' ELSE '{}' END) WHERE key IN ('brand','model','color','storage','capacity','condition','grade','battery','imei2')),'{}')) ORDER BY ord),'[]')
     INTO r FROM jsonb_array_elements(r) WITH ORDINALITY q(x,ord);
   END IF;
  END IF;
  RETURN r;
 END IF;
 INSERT INTO stock_v2.command_results VALUES(a,k,op,d,r,now());
 RETURN r;
END $function$
;