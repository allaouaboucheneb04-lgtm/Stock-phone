alter table stock_v2.inventory add column physical_country char(2) check(physical_country in ('CA','DZ'));
-- Existing rows are not assigned a country without verified information.
alter table stock_v2.lots alter column partnership_id drop not null;
alter table stock_v2.lots add constraint lot_personal_owner125 check(partnership_id is not null or (source_enterprise_id is not null and source_enterprise_id=destination_enterprise_id and contract_version is null));
alter table stock_v2.lots add constraint lot_owner125 foreign key(destination_enterprise_id) references stock_v2.enterprises(id);
alter table stock_v2.lots add constraint lot_id_owner125 unique(id,destination_enterprise_id);
alter table stock_v2.inventory drop constraint inventory_check;
alter table stock_v2.inventory add constraint inventory_lot_owner125 foreign key(lot_id,enterprise_id) references stock_v2.lots(id,destination_enterprise_id);
alter table stock_v2.sales alter column store_id drop not null;
create table stock_v2.stock_countries125(
 enterprise_id uuid not null references stock_v2.enterprises(id),
 country char(2) not null check(country in ('CA','DZ')),
 enabled_by uuid not null references stock_v2.accounts(id),
 enabled_at timestamptz not null default now(),
 primary key(enterprise_id,country)
);
alter table stock_v2.stock_countries125 enable row level security;
revoke all on stock_v2.stock_countries125 from public,anon,authenticated;
create function stock_v2.country_enabled125(e uuid,c text) returns boolean language sql stable set search_path=pg_catalog as $$
 select exists(select 1 from stock_v2.stock_countries125 sc where sc.enterprise_id=e and sc.country=c) or exists(select 1 from stock_v2.stores st where st.enterprise_id=e and st.country=c)
$$;
create function stock_v2.purchase_country125(e uuid,s uuid,c text) returns text language plpgsql stable set search_path=pg_catalog as $$
declare v text;
begin
 if s is not null then
  select country into v from stock_v2.stores where id=s and enterprise_id=e;
  if v is null or (nullif(c,'') is not null and c<>v) then raise exception 'Magasin ou pays d’achat invalide';end if;
 else
  v:=c;
  if v is null or not stock_v2.country_enabled125(e,v) then raise exception 'Active d’abord un stock sans magasin dans ce pays';end if;
 end if;
 if v not in ('CA','DZ') or v is null then raise exception 'Pays d’achat requis';end if;return v;
end $$;
create function stock_v2.lot_scope125() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.lot_id is not null and not exists(select 1 from stock_v2.lots lt where lt.id=new.lot_id and lt.destination_enterprise_id=new.enterprise_id and lt.partnership_id is not distinct from new.partnership_id) then raise exception 'Lot et propriétaire incompatibles';end if;
 return new;
end $$;
create trigger lot_scope125 before insert or update of lot_id,enterprise_id,partnership_id on stock_v2.inventory for each row execute function stock_v2.lot_scope125();
create function stock_v2.stock_country_api125(op text,d jsonb,k uuid) returns jsonb language plpgsql set search_path=pg_catalog as $$
declare a uuid:=stock_v2.actor();e uuid:=(d->>'enterprise_id')::uuid;c text:=d->>'country'; lid uuid:=(d->>'lot_id')::uuid; r jsonb;
begin
 if not coalesce(stock_v2.is_owner(a,e),false) then raise exception 'Accès propriétaire requis' using errcode='42501';end if;
 if op='stock.country.enable' then
  if c is null or c not in ('CA','DZ') or k is null then raise exception 'Pays requis';end if;
  insert into stock_v2.stock_countries125(enterprise_id,country,enabled_by) values(e,c,a) on conflict do nothing;
  return jsonb_build_object('ok',true);
 elsif op='stock.country.list' then
  return (select coalesce(jsonb_agg(v order by v),'[]') from (values('CA'),('DZ')) t(v) where stock_v2.country_enabled125(e,v));
 elsif op='personal.lots' then
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]') from (
   select lt.id,lt.reference,lt.created_at,lt.status,
   (select count(*) from stock_v2.inventory iv where iv.lot_id=lt.id) items,
   (select count(*) from stock_v2.inventory iv where iv.lot_id=lt.id and iv.status='sold') sold,
   (select count(*) from stock_v2.inventory iv where iv.lot_id=lt.id and iv.status='transit') transit
   from stock_v2.lots lt where lt.partnership_id is null and lt.destination_enterprise_id=e and ((d->>'before') is null or lt.id<(d->>'before')::uuid) order by lt.id desc limit 50
  ) q);
 elsif op='personal.lot' then
  select jsonb_build_object('lot',to_jsonb(lt),'items',(select coalesce(jsonb_agg(jsonb_build_object('id',iv.id,'name',pr.name,'imei',iv.imei,'imei2',iv.imei2,'status',iv.status,'store_id',iv.store_id,'country',coalesce(st.country,iv.physical_country),'purchase_cost_minor',iv.purchase_cost_minor::text,'purchase_currency',iv.purchase_currency,'transport_cost_minor',iv.transport_cost_minor::text,'transport_currency',iv.transport_currency) order by iv.id),'[]') from stock_v2.inventory iv join stock_v2.products pr on pr.id=iv.product_id left join stock_v2.stores st on st.id=iv.store_id where iv.lot_id=lt.id and iv.enterprise_id=e and iv.partnership_id is null)) into r
  from stock_v2.lots lt where lt.id=lid and lt.partnership_id is null and lt.destination_enterprise_id=e;
  if r is null then raise exception 'Lot personnel introuvable';end if;return r;
 end if;
 raise exception 'Action inconnue';
end $$;
revoke all on function stock_v2.country_enabled125(uuid,text),stock_v2.purchase_country125(uuid,uuid,text),stock_v2.lot_scope125(),stock_v2.stock_country_api125(text,jsonb,uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION stock_v2.api_core_016(op text, d jsonb DEFAULT '{}'::jsonb, k uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
 a uuid; e uuid; p uuid; s uuid; id uuid; l uuid; c uuid; w uuid; other uuid; result jsonb;
 existing stock_v2.command_results%ROWTYPE; inv stock_v2.inventory%ROWTYPE; lo stock_v2.lots%ROWTYPE;
 partner stock_v2.partnerships%ROWTYPE; rq stock_v2.approval_requests%ROWTYPE;
 invitation stock_v2.invitations%ROWTYPE; wallet stock_v2.cash_accounts%ROWTYPE;
 sale stock_v2.sales%ROWTYPE; rowdata jsonb; v_version int; countvotes int; required int;
 amount bigint; paid bigint; qty numeric(18,3); terms jsonb; n int; v_currency char(3);
 isread boolean; ok boolean; email text; kind text; threshold int; cursor_id uuid; actor_party uuid; dep stock_v2.reservation_deposits%ROWTYPE; dep_amount bigint:=0; transfer_peer uuid;
BEGIN
 IF op IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();
 isread:=op IN ('home','stores','partnership','inventory','sales','approvals','audit','invitations','invitations.sent','wallets','lots','customers','lot_detail','team','sale_wallets','finance.details','credit.schedule','reports.monthly','stock.alerts','reservation.deposits','lot.cash_profit','supplier.history','sale.corrections','finance.liquidation','reports.summary','reminders','catalog','purchase.imports','receive.lots','receive.items','notifications.get','lot.delete.preview');
 IF NOT isread THEN
  IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
  SELECT * INTO existing FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
  IF FOUND THEN
   IF existing.action<>op OR existing.payload<>d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
   RETURN existing.result;
  END IF;
 END IF;
 e:=(d->>'enterprise_id')::uuid; p:=(d->>'partnership_id')::uuid; s:=(d->>'store_id')::uuid;
 cursor_id:=(d->>'after')::uuid;
 -- Serializes shared financial or inventory changes within one partnership.
 IF p IS NOT NULL THEN
  IF NOT stock_v2.part_owner(a,p) AND NOT (op IN ('inventory','sale.create','payment.add','sales','sale_wallets','reservation.create','reservation.cancel','credit.schedule','receive.lots','receive.items','lot.receive') AND stock_v2.can_store(a,e,s,CASE WHEN op IN ('receive.lots','receive.items','lot.receive') THEN 'receive' WHEN op IN ('sale.create','payment.add','sale_wallets','reservation.create','reservation.cancel','credit.schedule') THEN 'sale' ELSE 'stock' END) AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden partnership' USING ERRCODE='42501'; END IF;
  -- Acquire both partnership locks in canonical order before any transfer vote.
  IF op='transfer.create' THEN
   transfer_peer:=(d->>'target_partnership_id')::uuid;
   IF transfer_peer IS NULL OR NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=transfer_peer AND enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden transfer'; END IF;
  ELSIF op='approval.vote' THEN
   SELECT CASE WHEN t.source_partnership=p THEN t.target_partnership ELSE t.source_partnership END INTO transfer_peer FROM stock_v2.partnership_transfers t WHERE (t.source_request=(d->>'id')::uuid AND t.source_partnership=p OR t.target_request=(d->>'id')::uuid AND t.target_partnership=p);
  END IF;
  IF transfer_peer IS NOT NULL THEN PERFORM 1 FROM stock_v2.partnerships pa WHERE pa.id IN(p,transfer_peer) ORDER BY pa.id FOR UPDATE; END IF;
  IF NOT isread THEN SELECT * INTO STRICT partner FROM stock_v2.partnerships WHERE stock_v2.partnerships.id=p FOR UPDATE; END IF;
 END IF;
 CASE op
 WHEN 'home' THEN
  SELECT jsonb_build_object('account_id',a,'enterprises',coalesce((SELECT jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'role',m.role) ORDER BY en.name) FROM stock_v2.memberships m JOIN stock_v2.enterprises en ON en.id=m.enterprise_id WHERE m.account_id=a AND m.revoked_at IS NULL),'[]'::jsonb),
   'partnerships',coalesce((SELECT jsonb_agg(jsonb_build_object('id',pa.id,'name',pa.name,'currency',pa.currency,'status',pa.status) ORDER BY pa.name) FROM stock_v2.partnerships pa WHERE stock_v2.part_owner(a,pa.id) OR EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp JOIN stock_v2.store_permissions sp ON sp.enterprise_id=pp.enterprise_id JOIN stock_v2.memberships m ON m.enterprise_id=sp.enterprise_id AND m.account_id=sp.account_id WHERE pp.partnership_id=pa.id AND sp.account_id=a AND m.revoked_at IS NULL)),'[]'::jsonb)) INTO result;
 WHEN 'enterprise.create' THEN
  INSERT INTO stock_v2.enterprises(name) VALUES(d->>'name') RETURNING stock_v2.enterprises.id INTO e;
  INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(e,a,'owner');
  result:=jsonb_build_object('id',e);
 WHEN 'stores' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT st.id,st.name,st.country FROM stock_v2.stores st WHERE st.enterprise_id=e AND (stock_v2.is_owner(a,e) OR EXISTS(SELECT 1 FROM stock_v2.store_permissions sp JOIN stock_v2.memberships m USING(enterprise_id,account_id) WHERE sp.store_id=st.id AND sp.account_id=a AND m.revoked_at IS NULL)) AND (cursor_id IS NULL OR st.id>cursor_id) ORDER BY st.id LIMIT 50) q;
 WHEN 'store.create' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(e,d->>'name',upper(d->>'country')) RETURNING stock_v2.stores.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'team' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT m.account_id,ac.email,m.role,m.revoked_at,(SELECT coalesce(jsonb_agg(jsonb_build_object('store_id',sp.store_id,'permission',sp.permission)),'[]') FROM stock_v2.store_permissions sp WHERE sp.enterprise_id=e AND sp.account_id=m.account_id) AS permissions FROM stock_v2.memberships m JOIN stock_v2.accounts ac ON ac.id=m.account_id WHERE m.enterprise_id=e AND (cursor_id IS NULL OR m.account_id>cursor_id) ORDER BY m.account_id LIMIT 50) q;
 WHEN 'employee.permissions' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.memberships m WHERE m.enterprise_id=e AND m.account_id=(d->>'account_id')::uuid AND m.role='employee' AND m.revoked_at IS NULL) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden employee or store'; END IF;
  IF jsonb_typeof(d->'permissions') IS DISTINCT FROM 'array' OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(d->'permissions') q(value) WHERE value NOT IN ('stock','sale','receive','customers','lookup')) THEN RAISE EXCEPTION 'Invalid permissions'; END IF;
  DELETE FROM stock_v2.store_permissions WHERE enterprise_id=e AND store_id=s AND account_id=(d->>'account_id')::uuid;
  INSERT INTO stock_v2.store_permissions SELECT e,s,(d->>'account_id')::uuid,value FROM jsonb_array_elements_text(d->'permissions') q(value) ON CONFLICT DO NOTHING;
  result:=jsonb_build_object('ok',true);
 WHEN 'employee.revoke' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  UPDATE stock_v2.memberships SET revoked_at=now() WHERE enterprise_id=e AND account_id=(d->>'account_id')::uuid AND role='employee' AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found'; END IF;
  DELETE FROM stock_v2.store_permissions WHERE enterprise_id=e AND account_id=(d->>'account_id')::uuid;
  result:=jsonb_build_object('ok',true);
 WHEN 'partnership.create' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  INSERT INTO stock_v2.partnerships(name,currency) VALUES(d->>'name',upper(d->>'currency')) RETURNING stock_v2.partnerships.id INTO p;
  INSERT INTO stock_v2.partnership_parties VALUES(p,e);
  result:=jsonb_build_object('id',p);
 WHEN 'invite.create' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  kind:=d->>'kind';
  IF (kind='partner' AND (p IS NULL OR partner.status<>'draft' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e))) OR (kind='employee' AND p IS NOT NULL) THEN RAISE EXCEPTION 'Invalid invitation scope'; END IF;
  IF kind='partner' AND EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=p) THEN RAISE EXCEPTION 'Contract already proposed; start a new partnership'; END IF;
  email:=lower(trim(d->>'email'));
  IF email IS NULL OR email NOT LIKE '%_@_%._%' OR length(email)>254 THEN RAISE EXCEPTION 'Invalid invitation email'; END IF;
  INSERT INTO stock_v2.invitations(enterprise_id,partnership_id,email,kind,created_by) VALUES(e,p,email,kind,a) RETURNING stock_v2.invitations.id INTO id;
  result:=jsonb_build_object('code',id);
 WHEN 'invitations' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT i.kind,i.expires_at,en.name AS from_enterprise,pa.name AS partnership FROM stock_v2.invitations i JOIN stock_v2.enterprises en ON en.id=i.enterprise_id LEFT JOIN stock_v2.partnerships pa ON pa.id=i.partnership_id JOIN stock_v2.accounts ac ON ac.id=a WHERE i.email=ac.email AND i.expires_at>now() AND i.accepted_at IS NULL ORDER BY i.expires_at LIMIT 50) q;
 WHEN 'invitations.sent' THEN
  IF e IS NULL OR NOT stock_v2.is_owner(a,e) OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden invitation scope' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (
   SELECT i.email,i.kind,i.expires_at,CASE WHEN i.accepted_at IS NOT NULL THEN 'accepted' WHEN i.expires_at<=now() THEN 'expired' WHEN i.kind='partner' AND (pa.status<>'draft' OR EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=i.partnership_id)) THEN 'blocked' ELSE 'pending' END AS status,
    CASE WHEN i.accepted_at IS NULL AND i.expires_at>now() AND (i.kind='employee' OR (pa.status='draft' AND NOT EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=i.partnership_id))) THEN i.id END AS code
   FROM stock_v2.invitations i LEFT JOIN stock_v2.partnerships pa ON pa.id=i.partnership_id
   WHERE i.enterprise_id=e AND i.partnership_id IS NOT DISTINCT FROM p
   ORDER BY i.expires_at DESC,i.id LIMIT 50
  ) q;
 WHEN 'invite.accept' THEN
  -- A cryptographically random code AND verified matching email are required.
  SELECT i.* INTO STRICT invitation FROM stock_v2.invitations i JOIN stock_v2.accounts ac ON ac.id=a AND ac.email=i.email WHERE i.id=(d->>'code')::uuid AND i.expires_at>now() AND i.accepted_at IS NULL FOR UPDATE OF i;
  IF invitation.kind='partner' THEN
   IF NOT stock_v2.is_owner(a,e) OR e=invitation.enterprise_id THEN RAISE EXCEPTION 'Recipient must own a different enterprise'; END IF;
   p:=invitation.partnership_id;
   PERFORM 1 FROM stock_v2.partnerships pa WHERE pa.id=p AND pa.status='draft' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Partnership no longer in draft'; END IF;
   IF EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=p) THEN RAISE EXCEPTION 'Contract already proposed; start a new partnership'; END IF;
   INSERT INTO stock_v2.partnership_parties VALUES(p,e);
  ELSE
   e:=invitation.enterprise_id;
   INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(e,a,'employee') ON CONFLICT(enterprise_id,account_id) DO UPDATE SET revoked_at=NULL WHERE stock_v2.memberships.role='employee';
   IF NOT FOUND THEN RAISE EXCEPTION 'Already an owner'; END IF;
  END IF;
  UPDATE stock_v2.invitations SET accepted_at=now() WHERE stock_v2.invitations.id=invitation.id;
  result:=jsonb_build_object('enterprise_id',e,'partnership_id',p);
 WHEN 'partnership' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden partnership'; END IF;
  SELECT jsonb_build_object('id',pa.id,'name',pa.name,'status',pa.status,'currency',pa.currency,'active_version',pa.active_version,
   'parties',(SELECT jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'my_enterprise',stock_v2.is_owner(a,en.id))) FROM stock_v2.partnership_parties pp JOIN stock_v2.enterprises en ON en.id=pp.enterprise_id WHERE pp.partnership_id=p),
   'contracts',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.version DESC) FROM (SELECT ct.version,ct.terms,(SELECT jsonb_agg(jsonb_build_object('enterprise_id',cs.enterprise_id,'profit_bps',cs.profit_bps,'loss_bps',cs.loss_bps,'approved',EXISTS(SELECT 1 FROM stock_v2.contract_approvals ca WHERE ca.partnership_id=p AND ca.version=ct.version AND ca.enterprise_id=cs.enterprise_id))) FROM stock_v2.contract_shares cs WHERE cs.partnership_id=p AND cs.version=ct.version) AS shares FROM stock_v2.contracts ct WHERE ct.partnership_id=p ORDER BY ct.version DESC LIMIT 10) q),'[]'),
   'fx', (SELECT jsonb_build_object('cad_minor',fr.cad_minor,'dzd_minor',fr.dzd_minor,'rate',stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor)) FROM stock_v2.fx_reserves fr WHERE fr.partnership_id=p)) INTO result FROM stock_v2.partnerships pa WHERE pa.id=p;
 WHEN 'contract.propose' THEN
  IF NOT stock_v2.part_owner(a,p) OR partner.status NOT IN ('draft','active') THEN RAISE EXCEPTION 'Forbidden contract'; END IF;
  IF jsonb_typeof(d->'shares') IS DISTINCT FROM 'array' OR jsonb_typeof(d->'terms') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid contract'; END IF;
  terms:=d->'terms'; SELECT count(*) INTO n FROM stock_v2.partnership_parties WHERE partnership_id=p;
  threshold:=coalesce((terms->>'approval_count')::int,n);
  IF n<2 OR threshold<2 OR threshold>n OR (n=2 AND threshold<>2) OR coalesce(terms->>'stock_policy','keep') NOT IN ('keep','apply_remaining') THEN RAISE EXCEPTION 'Invalid approval or stock rule'; END IF;
  SELECT coalesce(max(ct.version),0)+1 INTO v_version FROM stock_v2.contracts ct WHERE ct.partnership_id=p;
  INSERT INTO stock_v2.contracts VALUES(p,v_version,terms||jsonb_build_object('approval_count',threshold),now());
  INSERT INTO stock_v2.contract_shares(partnership_id,version,enterprise_id,profit_bps,loss_bps)
  SELECT p,v_version,(j->>'enterprise_id')::uuid,(j->>'profit_bps')::int,(j->>'loss_bps')::int FROM jsonb_array_elements(d->'shares') q(j);
  IF (SELECT count(*)=n AND coalesce(sum(cs.profit_bps),0)=10000 AND coalesce(sum(cs.loss_bps),0)=10000 FROM stock_v2.contract_shares cs WHERE cs.partnership_id=p AND cs.version=v_version) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Both profit and loss shares must total 100%%'; END IF;
  result:=jsonb_build_object('version',v_version);
 WHEN 'contract.approve' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT stock_v2.part_owner(a,p) OR partner.status NOT IN ('draft','active') THEN RAISE EXCEPTION 'Forbidden contract approval'; END IF;
  v_version:=(d->>'version')::int;
  IF v_version IS DISTINCT FROM (SELECT max(ct.version) FROM stock_v2.contracts ct WHERE ct.partnership_id=p) OR v_version<=coalesce(partner.active_version,0) THEN RAISE EXCEPTION 'Only most recent proposal can be approved'; END IF;
  INSERT INTO stock_v2.contract_approvals(partnership_id,version,enterprise_id,account_id) VALUES(p,v_version,e,a) ON CONFLICT DO NOTHING;
  ok:=stock_v2.contract_ready(p,v_version);
  IF ok THEN
   UPDATE stock_v2.partnerships SET active_version=v_version,status='active' WHERE stock_v2.partnerships.id=p;
   SELECT ct.terms INTO terms FROM stock_v2.contracts ct WHERE ct.partnership_id=p AND ct.version=v_version;
   IF terms->>'stock_policy'='apply_remaining' THEN UPDATE stock_v2.lots SET contract_version=v_version WHERE partnership_id=p AND status<>'closed' AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv JOIN stock_v2.sale_items si ON si.inventory_id=iv.id WHERE iv.lot_id=stock_v2.lots.id); END IF;
  END IF;
  result:=jsonb_build_object('active',ok,'version',v_version);
 WHEN 'wallet.create' THEN
  IF NOT stock_v2.is_owner(a,e) OR (p IS NOT NULL AND (partner.status<>'active' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e))) THEN RAISE EXCEPTION 'Forbidden wallet'; END IF;
  INSERT INTO stock_v2.cash_accounts(partnership_id,enterprise_id,name,currency) VALUES(p,e,d->>'name',upper(d->>'currency')) RETURNING stock_v2.cash_accounts.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'wallets' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden wallet'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ca.id,ca.name,ca.currency,ca.balance::text,ca.enterprise_id,(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT ce.kind,ce.party_id,ce.amount::text,ce.created_at FROM stock_v2.cash_entries ce WHERE ce.wallet_id=ca.id ORDER BY ce.created_at DESC,ce.id DESC LIMIT 10) x) AS recent_entries FROM stock_v2.cash_accounts ca WHERE (p IS NOT NULL AND ca.partnership_id=p OR p IS NULL AND ca.partnership_id IS NULL AND ca.enterprise_id=e) AND (cursor_id IS NULL OR ca.id>cursor_id) ORDER BY ca.id LIMIT 50) q;
 WHEN 'sale_wallets' THEN
  IF NOT ((s IS NULL AND p IS NULL AND stock_v2.is_owner(a,e)) OR stock_v2.can_sell(a,e,s,p)) THEN RAISE EXCEPTION 'Forbidden sale wallet'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ca.id,ca.name,ca.currency FROM stock_v2.cash_accounts ca WHERE ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p ORDER BY ca.id LIMIT 50) q;
 WHEN 'wallet.personal_fund' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Personal wallet only'; END IF;
  w:=(d->>'wallet_id')::uuid; amount:=(d->>'amount_minor')::bigint;
  IF amount IS NULL OR amount<=0 OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NULL) THEN RAISE EXCEPTION 'Invalid wallet or amount'; END IF;
  PERFORM stock_v2.post_cash(a,w,e,amount,'capital',k); result:=jsonb_build_object('ok',true);
 WHEN 'transfer.create' THEN
  result:=stock_v2.create_transfer(a,p,e,d);
  p:=NULL; -- Only the common merchant sees both references.
 WHEN 'approval.request' THEN
  IF NOT stock_v2.part_owner(a,p) OR partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden request'; END IF;
  kind:=d->>'operation'; rowdata:=d->'payload';
  IF kind IS NULL OR kind NOT IN ('capital','advance','withdraw_capital','withdraw_profit','advance_repay','expense','fx','close_lot','fund_item','cancel_sale','resolve_incident','goods_capital','supplier_credit','supplier_payment','defer_withdrawal','deferred_pay','deferred_cancel','reinvest_profit','close_partnership','deposit_refund','writeoff','profit_advance','profit_repay','supplier_resolve','correct_sale','general_expense','liquidation','monthly_close','delete_lot','capital_rate_correct') OR jsonb_typeof(rowdata) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unsupported financial operation'; END IF;
  IF kind='capital' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND ca.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Wallet or party outside partnership'; END IF;
   IF (rowdata->>'amount_minor')::bigint IS NULL OR (rowdata->>'amount_minor')::bigint<=0 THEN RAISE EXCEPTION 'Montant invalide'; END IF;
   IF EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND (ca.currency='CAD' OR (ca.currency='DZD' AND nullif(rowdata->>'initial_rate','') IS NOT NULL))) THEN rowdata:=rowdata||stock_v2.capital_fx_validate(rowdata); ELSE rowdata:=rowdata-'initial_rate'-'effective_date'; END IF;
  ELSIF kind='fx' AND rowdata->>'purpose'='capital' THEN
   rowdata:=stock_v2.capital_transfer_prepare(p,rowdata);
  ELSIF kind='capital_rate_correct' THEN
   rowdata:=stock_v2.capital_fx_prepare(p,rowdata);
   IF EXISTS(SELECT 1 FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p AND ar.operation=kind AND ar.status='pending' AND ar.payload->>'cash_entry_id'=rowdata->>'cash_entry_id') THEN RAISE EXCEPTION 'Une correction est déjà en attente'; END IF;
  ELSIF kind='liquidation' THEN
   rowdata:=rowdata||jsonb_build_object('snapshot',stock_v2.liquidation_snapshot(p));
  ELSIF kind='monthly_close' THEN
   IF (rowdata->>'month') IS NULL OR (rowdata->>'month')!~'^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Month YYYY-MM required'; END IF;
   rowdata:=rowdata||jsonb_build_object('snapshot',stock_v2.month_summary(p,((rowdata->>'month')||'-01')::date));
  ELSIF kind='supplier_resolve' THEN
   SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p AND iv.status IN ('available','incident');
   IF NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) OR rowdata->>'decision' NOT IN ('refund','replacement') THEN RAISE EXCEPTION 'Invalid supplier resolution'; END IF;
   rowdata:=rowdata||jsonb_build_object('old_imei',inv.imei,'old_serial',inv.serial);
  ELSIF kind='correct_sale' THEN
   SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(rowdata->>'sale_id')::uuid AND sa.partnership_id=p AND sa.enterprise_id=(rowdata->>'party_id')::uuid AND sa.cancelled_at IS NULL;
   SELECT stock_v2.sale_amount(si.sale_id,si.amount_minor) INTO STRICT amount FROM stock_v2.sale_items si WHERE si.sale_id=sale.id;
   SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
   SELECT coalesce(max(sc.version),0)+1 INTO v_version FROM stock_v2.sale_corrections sc WHERE sc.sale_id=sale.id;
   rowdata:=rowdata||jsonb_build_object('old_amount_minor',amount::text,'base_paid_minor',paid::text,'version',v_version);
  ELSIF kind IN ('profit_advance','profit_repay') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.lots lt WHERE lt.id=(rowdata->>'lot_id')::uuid AND lt.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND ca.partnership_id=p AND ca.currency='DZD') OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Invalid lot, wallet or party'; END IF;
  ELSIF kind='deposit_refund' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.reservations rs JOIN stock_v2.inventory iv ON iv.id=rs.inventory_id JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=rs.id WHERE rs.id=(rowdata->>'reservation_id')::uuid AND rs.enterprise_id=(rowdata->>'party_id')::uuid AND iv.partnership_id=p AND rd.status='held' AND (rs.cancelled_at IS NOT NULL OR rs.expires_at<=now())) THEN RAISE EXCEPTION 'No eligible deposit'; END IF;
  ELSIF kind='close_partnership' THEN
   IF rowdata<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid closing request'; END IF;
  ELSIF kind IN ('goods_capital','supplier_credit') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Invalid purchase or party'; END IF;
  ELSIF kind='delete_lot' THEN
   l:=(rowdata->>'lot_id')::uuid;
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
   IF e IS NULL OR NOT stock_v2.is_owner(a,e) OR e NOT IN (lo.source_enterprise_id,lo.destination_enterprise_id) OR lo.status='draft' THEN RAISE EXCEPTION 'Demande de suppression non autorisée'; END IF;
   result:=stock_v2.lot_delete_state(p,l);
   IF NOT (result->>'allowed')::boolean OR result->>'fingerprint' IS DISTINCT FROM rowdata->>'fingerprint' THEN RAISE EXCEPTION 'Lot modifié ou lié à une opération : suppression bloquée.'; END IF;
   rowdata:=jsonb_build_object('lot_id',l,'reference',result->>'reference','count',result->'count','fingerprint',result->>'fingerprint');
  ELSIF kind='close_lot' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.lots lt WHERE lt.id=(rowdata->>'lot_id')::uuid AND lt.partnership_id=p AND lt.status='received') THEN RAISE EXCEPTION 'Lot not eligible for closure'; END IF;
  ELSIF kind IN ('cancel_sale','writeoff') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.sales sa WHERE sa.id=(rowdata->>'sale_id')::uuid AND sa.partnership_id=p AND sa.enterprise_id=(rowdata->>'party_id')::uuid AND sa.cancelled_at IS NULL) THEN RAISE EXCEPTION 'Invalid sale'; END IF;
  ELSIF kind='resolve_incident' AND rowdata->>'decision'='loss' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p AND iv.status='incident') THEN RAISE EXCEPTION 'Invalid incident'; END IF;
  ELSE
   IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND ca.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Wallet or party outside partnership'; END IF;
  END IF;
  INSERT INTO stock_v2.approval_requests(partnership_id,operation,payload,requested_by,contract_version,client_request) VALUES(p,kind,rowdata,a,partner.active_version,k) RETURNING stock_v2.approval_requests.id INTO id;
  result:=jsonb_build_object('id',id,'status','pending');
 WHEN 'approvals' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden approvals'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ar.id,ar.operation,ar.payload,ar.status,ar.created_at,ar.contract_version,(SELECT coalesce(jsonb_agg(jsonb_build_object('enterprise_id',av.enterprise_id,'approved',av.approved,'reason',av.reason)),'[]') FROM stock_v2.approval_votes av WHERE av.request_id=ar.id) AS votes FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p AND (cursor_id IS NULL OR ar.id>cursor_id) ORDER BY ar.id LIMIT 50) q;
 WHEN 'approval.vote' THEN
  IF transfer_peer IS NOT NULL THEN
   result:=stock_v2.vote_transfer(a,p,e,(d->>'id')::uuid,d);
  ELSE
  IF NOT stock_v2.is_owner(a,e) OR partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden approval'; END IF;
  SELECT * INTO STRICT rq FROM stock_v2.approval_requests ar WHERE ar.id=(d->>'id')::uuid AND ar.partnership_id=p FOR UPDATE;
  IF rq.status<>'pending' OR rq.contract_version IS DISTINCT FROM partner.active_version THEN RAISE EXCEPTION 'Request not pending under current contract'; END IF;
  ok:=(d->>'approved')::boolean; IF ok IS NULL THEN RAISE EXCEPTION 'Vote required'; END IF;
  INSERT INTO stock_v2.approval_votes(request_id,partnership_id,enterprise_id,account_id,approved,reason) VALUES(rq.id,p,e,a,ok,d->>'reason');
  IF NOT ok THEN
   UPDATE stock_v2.approval_requests SET status='rejected' WHERE stock_v2.approval_requests.id=rq.id;
   result:=jsonb_build_object('status','rejected');
  ELSE
   SELECT (ct.terms->>'approval_count')::int INTO required FROM stock_v2.contracts ct WHERE ct.partnership_id=p AND ct.version=partner.active_version;
   IF rq.operation IN ('close_partnership','goods_capital','reinvest_profit','profit_advance','profit_repay','supplier_resolve','correct_sale','general_expense','liquidation','monthly_close','delete_lot','capital_rate_correct','capital') OR (rq.operation='fx' AND rq.payload->>'purpose'='capital') OR (rq.operation='resolve_incident' AND rq.payload ? 'loss_shares') THEN SELECT count(*) INTO required FROM stock_v2.partnership_parties WHERE partnership_id=p; END IF;
   SELECT count(*) INTO countvotes FROM stock_v2.approval_votes av WHERE av.request_id=rq.id AND av.approved AND stock_v2.is_owner(av.account_id,av.enterprise_id);
   IF countvotes>=required THEN
    rowdata:=stock_v2.apply_approved(a,rq);
    UPDATE stock_v2.approval_requests SET status='applied' WHERE stock_v2.approval_requests.id=rq.id;
    result:=jsonb_build_object('status','applied','result',rowdata);
   ELSE result:=jsonb_build_object('status','pending'); END IF;
  END IF;
  END IF;
 WHEN 'lot.delete.preview' THEN
  l:=(d->>'lot_id')::uuid;
  SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
  IF NOT stock_v2.is_owner(a,e) OR e IS NULL OR e NOT IN (lo.source_enterprise_id,lo.destination_enterprise_id) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  result:=stock_v2.lot_delete_state(p,l);
  IF lo.status='draft' AND e<>lo.source_enterprise_id THEN result:=result||jsonb_build_object('allowed',false,'reason','source_only'); END IF;
 WHEN 'lot.delete' THEN
  l:=(d->>'lot_id')::uuid;
  SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
  IF partner.status<>'active' OR e IS DISTINCT FROM lo.source_enterprise_id OR NOT stock_v2.is_owner(a,e) OR lo.status<>'draft' THEN RAISE EXCEPTION 'Suppression directe interdite'; END IF;
  result:=stock_v2.lot_delete_execute(a,p,l,d->>'fingerprint');
 WHEN 'lot.create' THEN
  IF NOT stock_v2.is_owner(a,e) OR (p IS NOT NULL AND (partner.status<>'active' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e))) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  other:=coalesce(nullif(d->>'destination_enterprise_id','')::uuid,e);
  IF (p IS NULL AND other<>e) OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=other)) THEN RAISE EXCEPTION 'Destination invalide';END IF;
  INSERT INTO stock_v2.lots(partnership_id,destination_enterprise_id,source_enterprise_id,reference,status,contract_version)
  VALUES(p,other,e,coalesce(nullif(trim(d->>'reference'),''),'LOT-'||substr(k::text,1,8)),CASE WHEN other=e THEN 'received' ELSE 'draft' END,CASE WHEN p IS NOT NULL THEN partner.active_version END) RETURNING stock_v2.lots.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'lots' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT lt.id,lt.reference,lt.status,lt.source_enterprise_id,lt.destination_enterprise_id,lt.contract_version,(SELECT count(*) FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id) AS items,(SELECT count(*) FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.remaining=0 AND iv.status='sold') AS sold,(SELECT lc.profit_dzd_minor::text FROM stock_v2.lot_closures lc WHERE lc.lot_id=lt.id) AS closed_profit FROM stock_v2.lots lt WHERE lt.partnership_id=p AND (cursor_id IS NULL OR lt.id>cursor_id) ORDER BY lt.id LIMIT 50) q;
 WHEN 'lot.cash_profit' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot financial detail'; END IF;
  result:=stock_v2.lot_cash_profit(p,(d->>'lot_id')::uuid);
 WHEN 'lot_detail' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  l:=(d->>'lot_id')::uuid;
  SELECT jsonb_build_object('lot',to_jsonb(lt),'closure',(SELECT to_jsonb(lc) FROM stock_v2.lot_closures lc WHERE lc.lot_id=l),'shares',(SELECT coalesce(jsonb_agg(to_jsonb(ps)),'[]') FROM stock_v2.lot_profit_shares ps WHERE ps.lot_id=l),'inventory',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') FROM (SELECT iv.id,pr.name,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.purchase_currency,iv.purchase_cost_minor::text,stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)::text AS net_purchase_cost_minor,iv.transport_currency,iv.transport_cost_minor::text,CASE WHEN lr.inventory_id IS NOT NULL THEN lr.cost_dzd_minor::text ELSE CASE WHEN iv.purchase_currency IN ('CAD','DZD') AND (iv.transport_cost_minor=0 OR iv.transport_currency IN ('CAD','DZD')) THEN (CASE WHEN iv.purchase_currency='CAD' AND stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)>0 THEN stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE stock_v2.net_purchase(iv.id,iv.purchase_cost_minor) END+CASE WHEN iv.transport_currency='CAD' AND iv.transport_cost_minor>0 THEN iv.transport_cost_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE iv.transport_cost_minor END+(SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=iv.id))::text END END AS current_dzd_cost_minor,lr.profit_dzd_minor::text AS locked_profit_dzd_minor FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id LEFT JOIN stock_v2.fx_reserves fr ON fr.partnership_id=p LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=iv.id AND lr.lot_id=l WHERE iv.lot_id=l AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q)) INTO result FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
  IF result IS NULL THEN RAISE EXCEPTION 'Lot not found'; END IF;
 WHEN 'purchase.import' THEN
  IF NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden invoice import'; END IF;
  IF jsonb_typeof(d->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'items') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Import 1 to 100 reviewed items'; END IF;
  l:=nullif(d->>'lot_id','')::uuid;
  IF coalesce((d->>'create_lot')::boolean,false) THEN
   IF l IS NOT NULL OR (p IS NOT NULL AND nullif(d->>'destination_enterprise_id','') IS NULL) THEN RAISE EXCEPTION 'New lot and destination required'; END IF;
   other:=coalesce(nullif(d->>'destination_enterprise_id','')::uuid,e);
   IF (p IS NULL AND other<>e) OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=other)) THEN RAISE EXCEPTION 'Invalid lot destination'; END IF;
   result:=stock_v2.api('lot.create',jsonb_build_object('enterprise_id',e,'partnership_id',p,'destination_enterprise_id',other,'reference','LOT-'||k::text),gen_random_uuid());
   l:=(result->>'id')::uuid;
  END IF;
  INSERT INTO stock_v2.purchase_imports(id,enterprise_id,partnership_id,supplier,invoice_reference,actor_id,item_count) VALUES(k,e,p,d->>'supplier',CASE WHEN coalesce((d->>'create_lot')::boolean,false) THEN coalesce(nullif(trim(d->>'invoice_reference'),''),'ACH-'||k::text) ELSE d->>'invoice_reference' END,a,jsonb_array_length(d->'items'));
  FOR rowdata IN SELECT value FROM jsonb_array_elements(d->'items') LOOP
   IF jsonb_typeof(rowdata) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid invoice line'; END IF;
   result:=stock_v2.api('inventory.add',jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'purchase_country',d->>'purchase_country','lot_id',l,'wallet_id',d->>'wallet_id','name',rowdata->>'name','category',rowdata->>'category','tracking',rowdata->>'tracking','imei',rowdata->>'imei','serial',rowdata->>'serial','quantity',rowdata->>'quantity','purchase_currency',rowdata->>'purchase_currency','purchase_cost_minor',rowdata->>'purchase_cost_minor','transport_currency',rowdata->>'transport_currency','transport_cost_minor',coalesce(rowdata->>'transport_cost_minor','0'),'attributes',coalesce(rowdata->'attributes','{}'::jsonb)),gen_random_uuid());
   INSERT INTO stock_v2.purchase_import_items VALUES(k,(result->>'id')::uuid);
  END LOOP;
  result:=jsonb_build_object('id',k,'imported',jsonb_array_length(d->'items'));
  IF coalesce((d->>'create_lot')::boolean,false) THEN result:=result||jsonb_build_object('lot_id',l); END IF;
 WHEN 'purchase.imports' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden invoice history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT pi.id,pi.supplier,pi.invoice_reference,pi.item_count,pi.created_at FROM stock_v2.purchase_imports pi WHERE pi.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL OR pi.enterprise_id=e) AND (cursor_id IS NULL OR pi.id>cursor_id) ORDER BY pi.id LIMIT 50) q;
 WHEN 'catalog' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden catalog'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT pr.name,pr.category,pr.tracking,pr.attributes,iv.purchase_currency AS currency,sum(iv.remaining) AS quantity,CASE WHEN sum(iv.remaining)>0 THEN round(sum(stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)::numeric*iv.remaining/iv.quantity)/sum(iv.remaining))::text END AS average_purchase_minor FROM stock_v2.products pr JOIN stock_v2.inventory iv ON iv.product_id=pr.id WHERE pr.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL OR pr.enterprise_id=e) AND (nullif(d->>'search','') IS NULL OR position(lower(d->>'search') in lower(pr.name))>0) GROUP BY pr.name,pr.category,pr.tracking,pr.attributes,iv.purchase_currency ORDER BY pr.name,pr.category,iv.purchase_currency LIMIT 100) q;
 WHEN 'receive.lots' THEN
  IF p IS NULL OR NOT stock_v2.can_store(a,e,s,'receive') THEN RAISE EXCEPTION 'Forbidden receipt'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT lt.id,lt.reference,lt.status,(SELECT count(*) FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.status='transit') AS remaining FROM stock_v2.lots lt WHERE lt.partnership_id=p AND lt.destination_enterprise_id=e AND lt.status='transit' AND (cursor_id IS NULL OR lt.id>cursor_id) ORDER BY lt.id LIMIT 50) q;
 WHEN 'receive.items' THEN
  IF p IS NULL OR NOT stock_v2.can_store(a,e,s,'receive') THEN RAISE EXCEPTION 'Forbidden receipt'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT iv.id,pr.name,iv.imei,iv.serial,iv.quantity,iv.status FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id JOIN stock_v2.lots lt ON lt.id=iv.lot_id WHERE lt.id=(d->>'lot_id')::uuid AND lt.partnership_id=p AND lt.destination_enterprise_id=e AND lt.status='transit' AND iv.status='transit' AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q;
 WHEN 'notifications.get' THEN
  SELECT coalesce((SELECT to_jsonb(np)-'account_id' FROM stock_v2.notification_preferences np WHERE account_id=a),'{"show_reminders":true,"show_approvals":true,"show_customers":true,"show_suppliers":true}'::jsonb) INTO result;
 WHEN 'notifications.set' THEN
  INSERT INTO stock_v2.notification_preferences VALUES(a,coalesce((d->>'show_reminders')::boolean,true),coalesce((d->>'show_approvals')::boolean,true),coalesce((d->>'show_customers')::boolean,true),coalesce((d->>'show_suppliers')::boolean,true)) ON CONFLICT(account_id) DO UPDATE SET show_reminders=excluded.show_reminders,show_approvals=excluded.show_approvals,show_customers=excluded.show_customers,show_suppliers=excluded.show_suppliers;
  result:=jsonb_build_object('ok',true);
 WHEN 'inventory.add' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden purchase'; END IF;
  kind:=stock_v2.purchase_country125(e,s,d->>'purchase_country');
  IF upper(d->>'purchase_currency') IS DISTINCT FROM (CASE kind WHEN 'CA' THEN 'CAD' WHEN 'DZ' THEN 'DZD' END) THEN RAISE EXCEPTION 'Devise incompatible avec le pays d’achat';END IF;
  rowdata:=coalesce(d->'attributes','{}')||jsonb_build_object('purchase_country',kind);
  -- Stock country is preserved even when an international purchase is destined elsewhere.
  IF coalesce((d->>'transport_cost_minor')::bigint,0)<>0 THEN RAISE EXCEPTION 'Le transport se renseigne à l’expédition';END IF;
  IF nullif(d#>>'{attributes,battery}','') is not null AND ((d#>>'{attributes,battery}') !~ '^[0-9]{1,3}$' or (d#>>'{attributes,battery}')::int not between 0 and 100 or d#>>'{attributes,box}'='sealed') THEN RAISE EXCEPTION 'Batterie non vérifiable ou invalide';END IF;
  l:=(d->>'lot_id')::uuid; other:=e;
  IF p IS NOT NULL THEN
   IF partner.status<>'active' OR l IS NULL THEN RAISE EXCEPTION 'Active partnership and lot required'; END IF;
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.source_enterprise_id=e AND (lt.status='draft' OR (lt.status='received' AND lt.source_enterprise_id=lt.destination_enterprise_id)) FOR UPDATE;
   other:=lo.destination_enterprise_id;
   IF lo.status='draft' THEN
 IF rowdata->>'purchase_country' IS DISTINCT FROM 'CA' OR d#>>'{attributes,commercial_country}' IS DISTINCT FROM 'DZ' THEN RAISE EXCEPTION 'Achat au Canada et destination Algérie requis';END IF;
 s:=NULL; END IF;
  ELSIF l IS NOT NULL THEN
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id IS NULL AND lt.source_enterprise_id=e AND lt.destination_enterprise_id=e AND lt.status='received' FOR UPDATE;
  END IF;
  IF (p IS NULL OR lo.status='received') AND coalesce(nullif(rowdata->>'commercial_country',''),rowdata->>'purchase_country') IS DISTINCT FROM rowdata->>'purchase_country' THEN RAISE EXCEPTION 'Stock local : le pays de destination doit être le pays d’achat';END IF;
  IF (p IS NULL OR lo.status='received') THEN rowdata:=rowdata||jsonb_build_object('commercial_country',rowdata->>'purchase_country');END IF;
  IF s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=other) THEN RAISE EXCEPTION 'Invalid store'; END IF;
  qty:=(d->>'quantity')::numeric; kind:=d->>'tracking';
  IF qty IS NULL OR qty<=0 OR (kind='serial' AND (qty<>1 OR (nullif(trim(d->>'serial'),'') IS NULL AND nullif(trim(d->>'imei'),'') IS NULL))) THEN RAISE EXCEPTION 'Invalid serialized or quantity stock'; END IF;
  IF nullif(trim(d->>'imei'),'') IS NOT NULL AND (d->>'imei') !~ '^[0-9]{15}$' THEN RAISE EXCEPTION 'Invalid IMEI'; END IF;
  v_currency:=upper(d->>'purchase_currency');
  amount:=(d->>'purchase_cost_minor')::bigint;
  IF v_currency IS NULL OR v_currency !~ '^[A-Z]{3}$' OR (nullif(d->>'transport_currency','') IS NOT NULL AND upper(d->>'transport_currency') !~ '^[A-Z]{3}$') THEN RAISE EXCEPTION 'Invalid currency'; END IF;
  IF p IS NULL AND coalesce((d->>'transport_cost_minor')::bigint,0)<>0 THEN RAISE EXCEPTION 'Record personal shipping separately'; END IF;
  INSERT INTO stock_v2.products(enterprise_id,category,name,tracking,attributes,partnership_id) VALUES(other,d->>'category',d->>'name',kind,rowdata,p) RETURNING stock_v2.products.id INTO c;
  INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,partnership_id,lot_id,serial,imei,quantity,remaining,purchase_currency,purchase_cost_minor,transport_currency,transport_cost_minor,status,purchase_reference)
  VALUES(other,c,s,p,l,nullif(trim(d->>'serial'),''),nullif(trim(d->>'imei'),''),qty,qty,v_currency,amount,nullif(upper(d->>'transport_currency'),''),coalesce((d->>'transport_cost_minor')::bigint,0),CASE WHEN p IS NOT NULL AND lo.status='draft' AND nullif(trim(d->>'imei'),'') IS NULL THEN 'transit' ELSE 'available' END,'ACH-'||substr(k::text,1,12)) RETURNING stock_v2.inventory.id INTO id;
  IF p IS NULL AND amount>0 THEN
   w:=(d->>'wallet_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.partnership_id IS NULL AND ca.enterprise_id=e AND ca.currency=v_currency) THEN RAISE EXCEPTION 'Personal purchase wallet required'; END IF;
   PERFORM stock_v2.post_cash(a,w,e,-amount,'purchase',k);
  END IF;
  result:=jsonb_build_object('id',id);
 WHEN 'lot.ship' THEN
  IF EXISTS(select 1 from stock_v2.inventory iv where iv.lot_id=(d->>'lot_id')::uuid and (iv.status='available' or iv.store_id is not null or exists(select 1 from stock_v2.parcel97 z where z.item=iv.id and z.active))) THEN RAISE EXCEPTION 'Utilise Expéditions pour ce lot';END IF;
  IF partner.status<>'active' THEN RAISE EXCEPTION 'Inactive partnership'; END IF;
  l:=(d->>'lot_id')::uuid;
  UPDATE stock_v2.lots lt SET status='transit' WHERE lt.id=l AND lt.partnership_id=p AND lt.status='draft' AND stock_v2.is_owner(a,lt.source_enterprise_id) AND EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=l);
  IF NOT FOUND THEN RAISE EXCEPTION 'Lot cannot be shipped'; END IF;
  result:=jsonb_build_object('ok',true);
 WHEN 'lot.receive' THEN
  IF partner.status<>'active' THEN RAISE EXCEPTION 'Inactive partnership'; END IF;
  l:=(d->>'lot_id')::uuid;
  SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.status='transit' FOR UPDATE;
  IF NOT (stock_v2.is_owner(a,lo.destination_enterprise_id) OR (e=lo.destination_enterprise_id AND stock_v2.can_store(a,e,s,'receive'))) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=lo.destination_enterprise_id) THEN RAISE EXCEPTION 'Invalid receiving store'; END IF;
  IF coalesce((d->>'all')::boolean,false) THEN
   UPDATE stock_v2.inventory iv SET status='available',store_id=s WHERE iv.lot_id=l AND iv.status='transit';
  ELSE
   IF jsonb_typeof(d->'ids') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'ids')=0 THEN RAISE EXCEPTION 'Choose received items'; END IF;
   IF (SELECT count(DISTINCT value::uuid) FROM jsonb_array_elements_text(d->'ids'))<>(SELECT count(*) FROM stock_v2.inventory iv WHERE iv.lot_id=l AND iv.status='transit' AND iv.id IN(SELECT value::uuid FROM jsonb_array_elements_text(d->'ids'))) THEN RAISE EXCEPTION 'Receipt conflicts with current stock; refresh and select again'; END IF;
   UPDATE stock_v2.inventory iv SET status='available',store_id=s WHERE iv.lot_id=l AND iv.status='transit' AND iv.id IN (SELECT value::uuid FROM jsonb_array_elements_text(d->'ids'));
  END IF;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n=0 THEN RAISE EXCEPTION 'No matching items received'; END IF;
  IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=l AND iv.status='transit') THEN UPDATE stock_v2.lots SET status='received' WHERE stock_v2.lots.id=l; END IF;
  result:=jsonb_build_object('received',n);
 WHEN 'incident.report' THEN
  IF partner.status<>'active' OR NOT stock_v2.is_owner(a,e) OR length(trim(coalesce(d->>'note','')))=0 THEN RAISE EXCEPTION 'Invalid incident'; END IF;
  UPDATE stock_v2.inventory iv SET status='incident',incident_note=d->>'note',incident_resolution=NULL WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.partnership_id=p AND iv.status IN ('available','transit') AND iv.remaining=iv.quantity;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item cannot be flagged'; END IF;
  -- All items have arrived or have an incident, so closing is possible once resolved.
  UPDATE stock_v2.lots lt SET status='received' WHERE lt.partnership_id=p AND lt.status='transit' AND EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id) AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.status='transit');
  result:=jsonb_build_object('ok',true);
 WHEN 'reservation.create' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') AND nullif(d->>'customer_id','') IS NOT NULL AND NOT stock_v2.partner_client_visible(e,s,p,(d->>'customer_id')::uuid) THEN RAISE EXCEPTION 'Client outside partnership' USING ERRCODE='42501'; END IF;
  IF NOT stock_v2.can_sell(a,e,s,p) THEN RAISE EXCEPTION 'Forbidden reservation'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND (iv.status='available' OR (iv.status='reserved' AND EXISTS(SELECT 1 FROM stock_v2.reservations rs WHERE rs.inventory_id=iv.id AND rs.cancelled_at IS NULL AND rs.expires_at<=now()))) FOR UPDATE;
  UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL AND expires_at<=now();
  IF (d->>'expires_at')::timestamptz<=now() OR d->>'expires_at' IS NULL THEN RAISE EXCEPTION 'Future expiry required'; END IF;
  INSERT INTO stock_v2.reservations(inventory_id,enterprise_id,customer_id,expires_at,created_by) VALUES(inv.id,e,(d->>'customer_id')::uuid,(d->>'expires_at')::timestamptz,a) RETURNING stock_v2.reservations.id INTO id;
  UPDATE stock_v2.inventory SET status='reserved' WHERE stock_v2.inventory.id=inv.id;
  amount:=coalesce((d->>'deposit_minor')::bigint,0);
  IF amount<0 THEN RAISE EXCEPTION 'Invalid deposit'; END IF;
  IF amount>0 THEN
   SELECT * INTO STRICT wallet FROM stock_v2.cash_accounts ca WHERE ca.id=(d->>'wallet_id')::uuid AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
   IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country='DZ') AND wallet.currency<>'DZD' THEN RAISE EXCEPTION 'DZD cash required'; END IF;
   PERFORM stock_v2.post_cash(a,wallet.id,e,amount,'deposit',k);
   INSERT INTO stock_v2.reservation_deposits(reservation_id,wallet_id,amount_minor) VALUES(id,wallet.id,amount);
  END IF;
  result:=jsonb_build_object('id',id,'deposit_minor',amount);
 WHEN 'reservation.deposits' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden deposits'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT rd.reservation_id,rs.enterprise_id,cu.name AS customer,rd.amount_minor::text,ca.currency,rd.status,rs.expires_at,(rs.cancelled_at IS NOT NULL OR rs.expires_at<=now()) AS refundable FROM stock_v2.reservation_deposits rd JOIN stock_v2.reservations rs ON rs.id=rd.reservation_id JOIN stock_v2.inventory iv ON iv.id=rs.inventory_id JOIN stock_v2.cash_accounts ca ON ca.id=rd.wallet_id JOIN stock_v2.customers cu ON cu.id=rs.customer_id WHERE iv.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL OR rs.enterprise_id=e) ORDER BY rd.reservation_id LIMIT 50) q;
 WHEN 'reservation.refund_personal' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden personal refund'; END IF;
  result:=stock_v2.refund_deposit(a,NULL,e,(d->>'reservation_id')::uuid,k);
 WHEN 'reservation.cancel' THEN
  IF NOT stock_v2.can_sell(a,e,s,p) THEN RAISE EXCEPTION 'Forbidden reservation'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='reserved' FOR UPDATE;
  UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL;
  UPDATE stock_v2.inventory SET status='available' WHERE stock_v2.inventory.id=inv.id;
  result:=jsonb_build_object('ok',true);
 WHEN 'sale.writeoff_personal' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Private sale only'; END IF;
  result:=stock_v2.writeoff_sale(a,NULL,e,(d->>'sale_id')::uuid,k,d->>'reason');
 WHEN 'sale.cancel_personal' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Private sale only'; END IF;
  result:=stock_v2.cancel_sale(a,(d->>'sale_id')::uuid,NULL,e,k);
 WHEN 'inventory.move' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden store'; END IF;
  UPDATE stock_v2.inventory iv SET store_id=s WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available' AND (NOT (d ? 'expected_store_id') OR iv.store_id IS NOT DISTINCT FROM (d->>'expected_store_id')::uuid);
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not movable'; END IF;
  result:=jsonb_build_object('ok',true);
 WHEN 'inventory' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'stock') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden stock'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT iv.id,pr.name,pr.category,pr.tracking,pr.attributes,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.lot_id,iv.incident_resolution,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) THEN iv.store_id END AS store_id,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.purchase_cost_minor::text END AS purchase_cost_minor,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.purchase_currency END AS purchase_currency,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.transport_cost_minor::text END AS transport_cost_minor
  FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE iv.partnership_id IS NOT DISTINCT FROM p AND
  (p IS NOT NULL AND stock_v2.part_owner(a,p) OR iv.enterprise_id=e AND (stock_v2.is_owner(a,e) OR iv.store_id=s AND (stock_v2.can_store(a,e,s,'stock') OR stock_v2.can_store(a,e,s,'sale'))))
  AND (nullif(trim(d->>'search'),'') IS NULL OR iv.imei=trim(d->>'search') OR iv.serial=trim(d->>'search') OR position(lower(trim(d->>'search')) in lower(pr.name))>0)
  AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q;
 WHEN 'stock.threshold' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden threshold'; END IF;
  INSERT INTO stock_v2.stock_thresholds(enterprise_id,store_id,partnership_id,category,product_name,minimum) VALUES(e,s,p,trim(d->>'category'),trim(d->>'name'),(d->>'minimum')::numeric)
  ON CONFLICT(enterprise_id,store_id,partnership_id,category,product_name) DO UPDATE SET minimum=excluded.minimum;
  result:=jsonb_build_object('ok',true);
 WHEN 'stock.alerts' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden threshold'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT th.id,th.category,th.product_name,th.minimum,coalesce(st.available,0) AS available FROM stock_v2.stock_thresholds th CROSS JOIN LATERAL (SELECT sum(iv.remaining) AS available FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available' AND pr.category=th.category AND pr.name=th.product_name) st WHERE th.enterprise_id=e AND th.store_id=s AND th.partnership_id IS NOT DISTINCT FROM p AND coalesce(st.available,0)<th.minimum ORDER BY th.id LIMIT 50) q;
 WHEN 'exchange.private' THEN
  -- Merchant retains trade-in privately; partnership receives a normal fully paid sale.
  -- Outer command is logged ONLY in the merchant's private enterprise audit.
  IF NOT stock_v2.is_owner(a,e) OR NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden trade-in'; END IF;
  amount:=(d->>'sale_minor')::bigint; paid:=(d->>'trade_minor')::bigint; w:=(d->>'personal_wallet_id')::uuid;
  IF amount IS NULL OR amount<=0 OR paid IS NULL OR paid<=0 THEN RAISE EXCEPTION 'Invalid trade-in valuation'; END IF;
  SELECT * INTO STRICT wallet FROM stock_v2.cash_accounts ca WHERE ca.id=(d->>'sale_wallet_id')::uuid AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
  IF wallet.currency<>'DZD' OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NULL AND ca.currency='DZD' AND ca.balance>=paid) THEN RAISE EXCEPTION 'Merchant personal DZD cash insufficient'; END IF;
  rowdata:=stock_v2.api('sale.create',jsonb_build_object('enterprise_id',e,'store_id',s,'partnership_id',p,'inventory_id',d->>'inventory_id','customer_id',d->>'customer_id','wallet_id',wallet.id,'quantity',1,'amount_minor',amount,'paid_minor',amount),gen_random_uuid());
  result:=stock_v2.api('inventory.add',jsonb_build_object('enterprise_id',e,'store_id',s,'wallet_id',w,'name',d->>'trade_name','category',d->>'trade_category','tracking','serial','imei',d->>'trade_imei','serial',d->>'trade_serial','quantity',1,'purchase_currency','DZD','purchase_cost_minor',paid),gen_random_uuid());
  result:=jsonb_build_object('sale_id',rowdata->>'id','private_inventory_id',result->>'id','customer_difference_minor',amount-paid);
  p:=NULL;
 WHEN 'customer.create' THEN
  IF NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'customers') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden customer'; END IF;
  INSERT INTO stock_v2.customers(enterprise_id,name,contact) VALUES(e,d->>'name',coalesce(d->'contact','{}')) RETURNING stock_v2.customers.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'customers' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'customers') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden customer scope'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT cu.id,cu.name,CASE WHEN stock_v2.is_owner(a,e) OR stock_v2.can_store(a,e,s,'customers') THEN cu.contact END AS contact FROM stock_v2.customers cu WHERE cu.enterprise_id=e AND (cursor_id IS NULL OR cu.id>cursor_id) ORDER BY cu.id LIMIT 50) q;
 WHEN 'sale.create' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') AND nullif(d->>'customer_id','') IS NOT NULL AND NOT stock_v2.partner_client_visible(e,s,p,(d->>'customer_id')::uuid) THEN RAISE EXCEPTION 'Client outside partnership' USING ERRCODE='42501'; END IF;
  IF NOT ((s IS NULL AND p IS NULL AND stock_v2.is_owner(a,e)) OR stock_v2.can_sell(a,e,s,p)) OR (p IS NOT NULL AND partner.status<>'active') THEN RAISE EXCEPTION 'Forbidden sale'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'inventory_id')::uuid AND iv.enterprise_id=e AND iv.store_id IS NOT DISTINCT FROM s AND iv.partnership_id IS NOT DISTINCT FROM p AND (iv.status='available' OR (iv.status='reserved' AND EXISTS(SELECT 1 FROM stock_v2.reservations rs WHERE rs.inventory_id=iv.id AND rs.cancelled_at IS NULL AND (rs.expires_at<=now() OR rs.customer_id=(d->>'customer_id')::uuid)))) FOR UPDATE;
  IF inv.status='reserved' THEN
   SELECT rd.* INTO dep FROM stock_v2.reservations rs JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=rs.id WHERE rs.inventory_id=inv.id AND rs.cancelled_at IS NULL AND rs.customer_id=(d->>'customer_id')::uuid AND rs.expires_at>now() AND rd.status='held' FOR UPDATE OF rd;
   IF FOUND THEN dep_amount:=dep.amount_minor; IF dep.wallet_id IS DISTINCT FROM (d->>'wallet_id')::uuid THEN RAISE EXCEPTION 'Sale must use deposit wallet'; END IF; END IF;
   UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL;
  END IF;
  qty:=(d->>'quantity')::numeric; amount:=(d->>'amount_minor')::bigint; paid:=coalesce((d->>'paid_minor')::bigint,0); w:=(d->>'wallet_id')::uuid; c:=(d->>'customer_id')::uuid;
  IF qty IS NULL OR qty<=0 OR qty>inv.remaining OR amount IS NULL OR amount<0 OR paid<0 OR paid+dep_amount>amount THEN RAISE EXCEPTION 'Invalid sale quantity or amount (deposit excluded from new cash)'; END IF;
  SELECT * INTO STRICT wallet FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
  IF s IS NULL AND (p IS NOT NULL OR NOT stock_v2.is_owner(a,e) OR inv.physical_country IS NULL OR inv.physical_country IS DISTINCT FROM inv.commercial_country OR wallet.currency IS DISTINCT FROM (CASE inv.physical_country WHEN 'CA' THEN 'CAD' WHEN 'DZ' THEN 'DZD' END) OR paid<>amount OR c IS NOT NULL OR qty<>1 OR inv.status<>'available' OR d ? 'schedule') THEN RAISE EXCEPTION 'Vente personnelle au comptant, téléphone local et caisse de la même devise requis';END IF;
  IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country='DZ') AND wallet.currency<>'DZD' THEN RAISE EXCEPTION 'Algerian sale must be DZD cash'; END IF;
  INSERT INTO stock_v2.sales(enterprise_id,store_id,customer_id,currency,request_id,partnership_id,wallet_id,warranty,due_date,created_by)
  VALUES(e,s,c,wallet.currency,k,p,w,d->>'warranty',(d->>'due_date')::date,a) RETURNING stock_v2.sales.id INTO id;
  INSERT INTO stock_v2.sale_items(sale_id,enterprise_id,inventory_id,quantity,amount_minor) VALUES(id,e,inv.id,qty,amount);
  UPDATE stock_v2.inventory SET remaining=remaining-qty,status=CASE WHEN remaining=qty THEN 'sold' ELSE 'available' END WHERE stock_v2.inventory.id=inv.id;
  IF paid>0 THEN
   INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(id,paid,k);
   PERFORM stock_v2.post_cash(a,w,e,paid,'sale',k);
  END IF;
  IF dep_amount>0 THEN
   INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(id,dep_amount,gen_random_uuid());
   UPDATE stock_v2.reservation_deposits SET status='applied',sale_id=id,resolved_request=k WHERE reservation_id=dep.reservation_id;
   paid:=paid+dep_amount;
  END IF;
  IF d ? 'schedule' THEN
   IF jsonb_typeof(d->'schedule') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'schedule') NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Invalid instalment schedule'; END IF;
   INSERT INTO stock_v2.credit_instalments(sale_id,number,due_date,amount_minor,base_paid_minor)
   SELECT id,ordinality::int,(j->>'due_date')::date,(j->>'amount_minor')::bigint,paid FROM jsonb_array_elements(d->'schedule') WITH ORDINALITY q(j,ordinality);
   IF (SELECT sum(ci.amount_minor) FROM stock_v2.credit_instalments ci WHERE ci.sale_id=id)<>amount-paid OR EXISTS(SELECT 1 FROM stock_v2.credit_instalments ci JOIN stock_v2.credit_instalments prev ON prev.sale_id=ci.sale_id AND prev.number=ci.number-1 WHERE ci.sale_id=id AND ci.due_date<prev.due_date) THEN RAISE EXCEPTION 'Schedule must total unpaid balance in chronological order'; END IF;
  END IF;
  result:=jsonb_build_object('id',id,'due_minor',amount-paid);
 WHEN 'payment.add' THEN
  IF NOT stock_v2.can_sell(a,e,s,p) OR (p IS NOT NULL AND partner.status<>'active') THEN RAISE EXCEPTION 'Forbidden payment'; END IF;
  SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(d->>'sale_id')::uuid AND sa.enterprise_id=e AND sa.store_id=s AND sa.partnership_id IS NOT DISTINCT FROM p AND sa.cancelled_at IS NULL FOR UPDATE;
  IF EXISTS(SELECT 1 FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sale.id) THEN RAISE EXCEPTION 'Debt already written off'; END IF;
  amount:=(d->>'amount_minor')::bigint;
  SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
  IF amount IS NULL OR amount<=0 OR amount+paid>(SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)) FROM stock_v2.sale_items si WHERE si.sale_id=sale.id) THEN RAISE EXCEPTION 'Payment exceeds debt'; END IF;
  INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(sale.id,amount,k);
  PERFORM stock_v2.post_cash(a,sale.wallet_id,e,amount,'sale',k);
  result:=jsonb_build_object('paid_minor',paid+amount);
 WHEN 'sales' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden sales'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT sa.id,sa.created_at,sa.currency,cu.name AS customer,sa.due_date,sa.warranty,sa.cancelled_at,CASE WHEN stock_v2.is_owner(a,sa.enterprise_id) THEN sa.store_id END AS store_id,
  (SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor))::text FROM stock_v2.sale_items si WHERE si.sale_id=sa.id) AS total_minor,
  (SELECT coalesce(sum(pm.amount_minor),0)::text FROM stock_v2.payments pm WHERE pm.sale_id=sa.id) AS paid_minor,coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0)::text AS written_off_minor
  FROM stock_v2.sales sa JOIN stock_v2.customers cu ON cu.id=sa.customer_id WHERE sa.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL AND stock_v2.part_owner(a,p) OR sa.enterprise_id=e AND (stock_v2.is_owner(a,e) OR sa.store_id=s AND stock_v2.can_store(a,e,s,'sale'))) AND (cursor_id IS NULL OR sa.id>cursor_id) ORDER BY sa.id LIMIT 50) q;
 WHEN 'finance.details' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden finance'; END IF;
  SELECT jsonb_build_object('goods',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT request_id,party_id,inventory_id,currency,amount_minor::text FROM stock_v2.capital_goods WHERE partnership_id=p ORDER BY request_id LIMIT 50) q),'[]'),'debts',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sd.id,sd.party_id,sd.inventory_id,sd.supplier,sd.currency,sd.total_minor::text,sd.paid_minor::text,sd.due_date FROM stock_v2.supplier_debts sd WHERE sd.partnership_id=p ORDER BY sd.id LIMIT 50) q),'[]'),'deferred',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT dw.id,dw.party_id,dw.wallet_id,dw.currency,dw.kind,dw.amount_minor::text,dw.status FROM stock_v2.deferred_withdrawals dw WHERE dw.partnership_id=p ORDER BY dw.id LIMIT 50) q),'[]'),'reinvestments',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT pr.id,pr.party_id,pr.amount_minor::text,pr.created_at FROM stock_v2.profit_reinvestments pr WHERE pr.partnership_id=p ORDER BY pr.id LIMIT 50) q),'[]')) INTO result;
 WHEN 'supplier.history' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden supplier history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT sr.request_id,sr.inventory_id,sr.decision,sr.supplier,sr.reason,sr.currency,sr.refund_minor::text,sr.old_imei,sr.old_serial,sr.new_imei,sr.new_serial,sr.created_at FROM stock_v2.supplier_returns sr JOIN stock_v2.inventory iv ON iv.id=sr.inventory_id WHERE iv.partnership_id=p AND (cursor_id IS NULL OR sr.request_id>cursor_id) ORDER BY sr.request_id LIMIT 50) q;
 WHEN 'sale.corrections' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden correction history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.version),'[]') INTO result FROM (SELECT sc.version,sc.old_amount_minor::text,sc.new_amount_minor::text,sc.base_paid_minor::text,sc.due_date,sc.schedule,sc.reason,sc.created_at FROM stock_v2.sale_corrections sc JOIN stock_v2.sales sa ON sa.id=sc.sale_id WHERE sa.partnership_id=p AND sa.id=(d->>'sale_id')::uuid ORDER BY sc.version DESC LIMIT 50) q;
 WHEN 'credit.schedule' THEN
  SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(d->>'sale_id')::uuid AND sa.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL AND stock_v2.part_owner(a,p) OR sa.enterprise_id=e AND (stock_v2.is_owner(a,e) OR sa.store_id=s AND stock_v2.can_store(a,e,s,'sale')));
  SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
  SELECT sc.schedule,sc.base_paid_minor INTO rowdata,amount FROM stock_v2.sale_corrections sc WHERE sc.sale_id=sale.id ORDER BY sc.version DESC LIMIT 1;
  IF FOUND THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('number',q.number,'due_date',q.due_date,'amount_minor',q.amount_minor::text,'paid_minor',least(q.amount_minor,greatest(0,paid-amount-q.before_minor))::text,'cancelled',sale.cancelled_at IS NOT NULL OR EXISTS(SELECT 1 FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sale.id)) ORDER BY q.number),'[]') INTO result FROM (SELECT ordinality AS number,(j->>'due_date')::date AS due_date,(j->>'amount_minor')::bigint AS amount_minor,coalesce(sum((j->>'amount_minor')::bigint) OVER(ORDER BY ordinality ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS before_minor FROM jsonb_array_elements(rowdata) WITH ORDINALITY x(j,ordinality)) q;
  ELSE
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.number),'[]') INTO result FROM (SELECT ci.number,ci.due_date,ci.amount_minor::text,least(ci.amount_minor,greatest(0,paid-ci.base_paid_minor-coalesce(sum(ci.amount_minor) OVER(ORDER BY ci.number ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)))::text AS paid_minor, sale.cancelled_at IS NOT NULL OR EXISTS(SELECT 1 FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sale.id) AS cancelled FROM stock_v2.credit_instalments ci WHERE ci.sale_id=sale.id) q;
  END IF;
 WHEN 'finance.liquidation' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden liquidation'; END IF;
  SELECT jsonb_build_object('current',stock_v2.liquidation_snapshot(p),'settled',(SELECT to_jsonb(li) FROM stock_v2.liquidations li WHERE li.partnership_id=p)) INTO result;
 WHEN 'reports.summary' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden report'; END IF;
  IF (d->>'month') IS NULL OR (d->>'month')!~'^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Month YYYY-MM required'; END IF;
  result:=stock_v2.month_summary(p,((d->>'month')||'-01')::date)||jsonb_build_object('closed',(SELECT to_jsonb(mc) FROM stock_v2.monthly_closures mc WHERE mc.partnership_id=p AND mc.month=((d->>'month')||'-01')::date));
 WHEN 'reminders' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden reminders'; END IF;
  SELECT jsonb_build_object('approvals', (SELECT count(*) FROM stock_v2.approval_requests WHERE partnership_id=p AND status='pending'),
  'customer_due',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sa.id,cu.name,sa.due_date,sa.currency,(stock_v2.sale_amount(si.sale_id,si.amount_minor)-coalesce((SELECT sum(pm.amount_minor) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id),0)-coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0))::text AS due_minor FROM stock_v2.sales sa JOIN stock_v2.customers cu ON cu.id=sa.customer_id JOIN stock_v2.sale_items si ON si.sale_id=sa.id WHERE sa.partnership_id=p AND sa.cancelled_at IS NULL AND sa.due_date<=current_date+7 AND stock_v2.sale_amount(si.sale_id,si.amount_minor)>coalesce((SELECT sum(pm.amount_minor) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id),0)+coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0) ORDER BY sa.due_date LIMIT 50) q),'[]'),
  'supplier_due',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sd.id,sd.supplier,sd.due_date,sd.currency,(sd.total_minor-sd.paid_minor)::text AS due_minor FROM stock_v2.supplier_debts sd WHERE sd.partnership_id=p AND sd.paid_minor<sd.total_minor AND sd.due_date<=current_date+7 ORDER BY sd.due_date LIMIT 50) q),'[]')) INTO result;
 WHEN 'reports.monthly' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden report'; END IF;
  IF (d->>'month') IS NULL OR (d->>'month') !~ '^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Month YYYY-MM required'; END IF;
  SELECT jsonb_build_object('cash',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT ca.currency,ce.kind,sum(ce.amount)::text AS amount_minor FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.created_at>=((d->>'month')||'-01')::date AND ce.created_at<((d->>'month')||'-01')::date+interval '1 month' GROUP BY ca.currency,ce.kind) q),'[]')) INTO result;
 WHEN 'audit' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT al.id,al.operation,al.created_at,al.new_value FROM stock_v2.audit_log al WHERE (p IS NOT NULL AND al.partnership_id=p OR p IS NULL AND al.partnership_id IS NULL AND al.enterprise_id=e) AND ((d->>'before') IS NULL OR al.id<(d->>'before')::bigint) ORDER BY al.id DESC LIMIT 50) q;
 ELSE RAISE EXCEPTION 'Unknown operation';
 END CASE;
 IF NOT isread THEN
  INSERT INTO stock_v2.command_results VALUES(a,k,op,d,result,now());
  IF p IS NOT NULL OR e IS NOT NULL THEN PERFORM stock_v2.log_event(a,e,p,op,jsonb_build_object('request_id',k,'result',CASE WHEN op='invite.create' THEN result-'code' ELSE result END)); END IF;
 END IF;
 RETURN result;
END $function$
;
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
   r:=stock_v2.api('purchase.import',jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'purchase_country',d->>'purchase_country','supplier',g->>'supplier','invoice_reference',CASE WHEN jsonb_array_length(d->'groups')=1 THEN coalesce(nullif(g->>'invoice_reference',''),'ACH-'||sid::text) ELSE coalesce(nullif(g->>'invoice_reference',''),'ACH-'||sid::text)||' / '||coalesce(g->>'destination_enterprise_id','personal') END,'wallet_id',g->>'wallet_id','lot_id',NULL,'create_lot',true,'destination_enterprise_id',g->>'destination_enterprise_id','items',g->'items'),gen_random_uuid());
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
CREATE OR REPLACE FUNCTION stock_v2.shipping97(op text, d jsonb, k uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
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
    where (stock_v2.is_owner(a,en.id) or stock_v2.is_owner(a,other.enterprise_id)) and stock_v2.country_enabled125(en.id,'CA')
    union all select en.id,en.name,st.id,st.name,null,null,true from stock_v2.enterprises en join stock_v2.stores st on st.enterprise_id=en.id and st.country='DZ'
    where stock_v2.is_owner(a,en.id) and stock_v2.country_enabled125(en.id,'CA')
   )t));
 end if;
 if op in ('ship.options','ship.new') then
  sid:=null;src:=(d->>'src')::uuid;pid:=(d->>'pid')::uuid;
  select * into strict dest from stock_v2.stores where id=(d->>'dest')::uuid and country='DZ';
  if not stock_v2.country_enabled125(src,'CA') or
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
     and ((pid is not null and lt.source_enterprise_id=src and lt.status='draft' and iv.store_id is null and iv.commercial_country='DZ' and (iv.physical_country='CA' OR iv.physical_country IS NULL) and iv.status in ('available','transit')) or (pid is null and iv.status='available' and iv.commercial_country='CA' and coalesce(iv.physical_country,(select st.country from stock_v2.stores st where st.id=iv.store_id))='CA'))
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
end $function$
;
CREATE OR REPLACE FUNCTION stock_v2.inventory_destination_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actual char(2); requested text; inferred char(2); origin text;
BEGIN
 IF NEW.store_id IS NOT NULL THEN SELECT country INTO actual FROM stock_v2.stores WHERE id=NEW.store_id AND enterprise_id=NEW.enterprise_id; END IF;
 IF TG_OP='INSERT' THEN
  SELECT nullif(upper(trim(attributes->>'commercial_country')),''),nullif(upper(trim(attributes->>'purchase_country')),'') INTO requested,origin FROM stock_v2.products WHERE id=NEW.product_id AND enterprise_id=NEW.enterprise_id;
  IF requested IS NOT NULL AND requested !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'Invalid commercial country' USING ERRCODE='23514';END IF;
  SELECT min(country) INTO inferred FROM stock_v2.stores WHERE enterprise_id=NEW.enterprise_id HAVING count(DISTINCT country)=1;
  NEW.commercial_country:=coalesce(requested::char(2),NEW.commercial_country,actual,inferred);
  NEW.physical_country:=coalesce(actual,origin::char(2),NEW.physical_country);
  IF NEW.commercial_country IS NULL THEN RAISE EXCEPTION 'Specify commercial country for purchase' USING ERRCODE='23514';END IF;
 ELSIF OLD.commercial_country='CA' AND NEW.commercial_country='DZ' AND OLD.status='transit' AND NEW.status='available' AND EXISTS(select 1 from stock_v2.parcel97 z join stock_v2.dispatch97 b on b.id=z.dispatch_id where z.item=old.id and z.received and b.dest_id=new.store_id and b.phase in ('transit','partial')) THEN NULL;
 ELSIF OLD.commercial_country IS NOT NULL AND NEW.commercial_country IS DISTINCT FROM OLD.commercial_country THEN
  RAISE EXCEPTION 'Commercial destination requires a separate approved change' USING ERRCODE='23514';
 END IF;
 IF actual IS NOT NULL THEN NEW.physical_country:=actual; END IF;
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
CREATE OR REPLACE FUNCTION stock_v2.stock_inventory_dashboard(d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a uuid:=stock_v2.actor(); e uuid:=(d->>'enterprise_id')::uuid; p uuid:=(d->>'partnership_id')::uuid; s uuid:=(d->>'store_id')::uuid; target uuid:=(d->>'stock_store')::uuid; after_id uuid:=(d->>'after')::uuid; needle text:=nullif(trim(d->>'search'),''); needle_id uuid; own boolean; shared boolean; shop boolean; financial boolean; rate numeric; result jsonb; filter_status text:=coalesce(d->>'status','available'); loc text:=coalesce(d->>'location',''); grp jsonb:=d->'group';
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 IF needle ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN needle_id:=needle::uuid; END IF;
 own:=stock_v2.is_owner(a,e); shared:=own AND stock_v2.part_owner(a,p) AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e); shop:=stock_v2.can_store(a,e,s,'stock') OR stock_v2.can_store(a,e,s,'sale');
 IF p IS NOT NULL THEN
  IF NOT shared AND NOT (stock_v2.can_store(a,e,s,'stock') AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden partnership' USING ERRCODE='42501'; END IF;
 ELSIF NOT own AND NOT shop THEN RAISE EXCEPTION 'Forbidden stock' USING ERRCODE='42501'; END IF;
 financial:=CASE WHEN p IS NULL THEN own ELSE shared END;
 IF financial AND p IS NOT NULL THEN rate:=stock_v2.valuation_rate(p); IF rate<=0 THEN rate:=NULL; END IF; END IF;
 IF filter_status NOT IN ('','available','reserved','transit','sold','incident','returned','draft') OR loc NOT IN ('','CA','DZ','transit') THEN RAISE EXCEPTION 'Invalid inventory filter'; END IF;
 WITH scope AS MATERIALIZED (
 SELECT iv.*,pr.name,pr.category,pr.tracking,
 CASE WHEN financial THEN pr.attributes ELSE coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(CASE WHEN jsonb_typeof(pr.attributes)='object' THEN pr.attributes ELSE '{}' END) WHERE key IN ('brand','model','color','storage','capacity','condition','grade','battery')),'{}') END attributes,
 st.name store_name,coalesce(st.country,iv.physical_country) store_country,lt.reference lot_reference,
 jsonb_build_array(pr.name,pr.category,coalesce(pr.attributes->>'storage',pr.attributes->>'capacity',''),coalesce(pr.attributes->>'color','')) group_key
 FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
 LEFT JOIN stock_v2.stores st ON st.id=iv.store_id LEFT JOIN stock_v2.lots lt ON lt.id=iv.lot_id AND lt.partnership_id IS NOT DISTINCT FROM iv.partnership_id
 WHERE iv.partnership_id IS NOT DISTINCT FROM p AND (shared OR iv.enterprise_id=e AND (own OR (iv.store_id=s AND shop)))
 ), base AS MATERIALIZED (
 SELECT * FROM scope iv WHERE (needle IS NULL OR iv.imei=needle OR iv.imei2=needle OR iv.serial=needle OR iv.id=needle_id OR position(lower(needle) in lower(iv.name))>0)
 AND (nullif(d->>'category','') IS NULL OR lower(iv.category)=lower(d->>'category'))
 AND (loc='' OR loc='transit' AND iv.status='transit' OR loc IN ('CA','DZ') AND iv.status<>'transit' AND iv.store_country::text=loc)
 AND (target IS NULL OR iv.store_id=target)
 AND (grp IS NULL OR grp='null'::jsonb OR iv.group_key=grp)
 ), filtered AS MATERIALIZED (
 SELECT *,CASE WHEN status='sold' THEN quantity ELSE remaining END display_quantity FROM base
 WHERE (filter_status='' OR status=filter_status) AND (status<>'available' OR remaining>0)
 ), costs AS MATERIALIZED (
 SELECT v.id, c.currency, sum(c.amount)*v.remaining/nullif(v.quantity,0) amount
 FROM filtered v CROSS JOIN LATERAL (
 SELECT v.purchase_currency::text currency, stock_v2.net_purchase(v.id,v.purchase_cost_minor)::numeric amount
 UNION ALL SELECT v.transport_currency::text,v.transport_cost_minor::numeric
 UNION ALL SELECT ec.currency::text,ec.amount_minor::numeric FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=v.id
 ) c WHERE financial AND v.status IN ('available','reserved','transit','incident') AND v.remaining>0 AND c.amount<>0 GROUP BY v.id,c.currency,v.remaining,v.quantity
 ), values_by_item AS MATERIALIZED (
 SELECT v.id,
 CASE WHEN financial AND v.status IN ('available','reserved','transit','incident') AND v.remaining>0 AND v.quantity>0 THEN
 CASE WHEN EXISTS(SELECT 1 FROM costs c WHERE c.id=v.id AND (c.currency NOT IN ('CAD','DZD') OR c.currency='CAD' AND rate IS NULL)) THEN NULL ELSE coalesce((SELECT sum(CASE WHEN c.currency='CAD' THEN c.amount*rate ELSE c.amount END) FROM costs c WHERE c.id=v.id),0) END END cost_dzd,
 CASE WHEN financial AND v.status IN ('available','reserved','transit','incident') AND v.remaining>0 AND v.quantity>0 THEN
 CASE WHEN EXISTS(SELECT 1 FROM costs c WHERE c.id=v.id AND (c.currency NOT IN ('CAD','DZD') OR c.currency='DZD' AND rate IS NULL)) THEN NULL ELSE coalesce((SELECT sum(CASE WHEN c.currency='DZD' THEN c.amount/rate ELSE c.amount END) FROM costs c WHERE c.id=v.id),0) END END cost_cad
 FROM filtered v
 ), valued AS MATERIALIZED (
 SELECT v.*,c.cost_dzd,c.cost_cad, (v.status IN ('available','reserved','transit','incident') AND v.remaining>0) in_stock
 FROM filtered v JOIN values_by_item c USING(id)
 ), page AS MATERIALIZED (
 SELECT * FROM valued WHERE after_id IS NULL OR id>after_id ORDER BY id LIMIT 51
 ), shown AS MATERIALIZED (SELECT * FROM page ORDER BY id LIMIT 50),
 native_groups AS (
 SELECT v.group_key,c.kind,c.currency,round(sum(c.amount::numeric*v.display_quantity/nullif(v.quantity,0))/nullif(sum(v.display_quantity),0))::text amount_minor,sum(v.display_quantity) quantity
 FROM valued v CROSS JOIN LATERAL (VALUES ('purchase',v.purchase_currency::text,v.purchase_cost_minor),('transport',CASE WHEN v.transport_cost_minor=0 THEN coalesce(v.transport_currency::text,v.purchase_currency::text) ELSE v.transport_currency::text END,v.transport_cost_minor)) c(kind,currency,amount)
 WHERE financial AND v.display_quantity>0 AND v.quantity>0 AND c.currency IS NOT NULL AND c.amount IS NOT NULL
 GROUP BY v.group_key,c.kind,c.currency
 ),
 groups AS (
 SELECT group_key,count(*) count,sum(display_quantity) quantity,coalesce(sum(remaining) FILTER(WHERE in_stock),0) stock_quantity,
 CASE WHEN financial THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('currency',n.currency,'amount_minor',n.amount_minor,'quantity',n.quantity) ORDER BY n.currency),'[]') FROM native_groups n WHERE n.group_key=valued.group_key AND n.kind='purchase') END purchase_average,
 CASE WHEN financial THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('currency',n.currency,'amount_minor',n.amount_minor,'quantity',n.quantity) ORDER BY n.currency),'[]') FROM native_groups n WHERE n.group_key=valued.group_key AND n.kind='transport') END transport_average,
 CASE WHEN financial AND count(*) FILTER(WHERE in_stock)>0 AND count(*) FILTER(WHERE in_stock AND cost_dzd IS NULL)=0 THEN round(sum(cost_dzd))::text END cost_dzd,
 CASE WHEN financial AND count(*) FILTER(WHERE in_stock)>0 AND count(*) FILTER(WHERE in_stock AND cost_cad IS NULL)=0 THEN round(sum(cost_cad))::text END cost_cad
 FROM valued WHERE group_key IN (SELECT group_key FROM shown) GROUP BY group_key
 )
 SELECT jsonb_build_object(
 'financial',financial,'rate',rate::text,'count',(SELECT count(*) FROM valued),'quantity',(SELECT coalesce(sum(display_quantity),0) FROM valued),
 'counts',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM (SELECT status,sum(CASE WHEN status='sold' THEN quantity ELSE remaining END) n FROM base GROUP BY status) x),
 'stores',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id),'[]') FROM (SELECT DISTINCT store_id id,store_name name,store_country country FROM scope WHERE store_id IS NOT NULL) x),
 'groups',(SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]') FROM groups g),
 'valuation',CASE WHEN financial THEN (SELECT jsonb_build_object('stock_count',count(*) FILTER(WHERE in_stock),'missing_dzd',count(*) FILTER(WHERE in_stock AND cost_dzd IS NULL),'missing_cad',count(*) FILTER(WHERE in_stock AND cost_cad IS NULL),
 'cost_dzd',CASE WHEN count(*) FILTER(WHERE in_stock AND cost_dzd IS NULL)=0 THEN round(coalesce(sum(cost_dzd),0))::text END,
 'cost_cad',CASE WHEN count(*) FILTER(WHERE in_stock AND cost_cad IS NULL)=0 THEN round(coalesce(sum(cost_cad),0))::text END,
 'native',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.currency),'[]') FROM(SELECT currency,round(sum(amount))::text amount_minor FROM costs GROUP BY currency)x)) FROM valued) END,
 'has_more',(SELECT count(*)>50 FROM page),
 'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'category',v.category,'tracking',v.tracking,'attributes',v.attributes,'imei',v.imei,'imei2',v.imei2,'serial',v.serial,'quantity',v.quantity,'remaining',v.remaining,'status',v.status,'lot_id',v.lot_id,'incident_resolution',v.incident_resolution,'commercial_country',v.commercial_country,'physical_country',v.physical_country,'store_id',CASE WHEN stock_v2.is_owner(a,v.enterprise_id) THEN v.store_id END,'store_name',v.store_name,'store_country',v.store_country,'group_key',v.group_key,'entered_at',v.created_at,'lot_reference',v.lot_reference,
 'purchase_cost_minor',CASE WHEN financial THEN v.purchase_cost_minor::text END,'purchase_currency',CASE WHEN financial THEN v.purchase_currency END,'transport_cost_minor',CASE WHEN financial THEN v.transport_cost_minor::text END,'transport_currency',CASE WHEN financial THEN v.transport_currency END,
 'cost_dzd',v.cost_dzd::text,'cost_cad',v.cost_cad::text,'extra_costs',CASE WHEN financial THEN (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT ec.currency,sum(ec.amount_minor)::text amount_minor FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=v.id GROUP BY ec.currency)x) END,
 'locked_profit_dzd_minor',CASE WHEN financial THEN lr.profit_dzd_minor::text END,'locked_cost_dzd_minor',CASE WHEN financial THEN lr.cost_dzd_minor::text END,
 'commerce_scope',CASE WHEN stock_v2.partner_can_sell(a,v.enterprise_id,v.store_id,v.partnership_id) THEN jsonb_build_object('enterprise_id',v.enterprise_id,'store_id',v.store_id,'name',v.store_name,'country',v.store_country,'price_allowed',true) END,'suggested_minor',dp.amount_minor::text,'suggested_currency',dp.currency)
 ORDER BY v.id),'[]') FROM shown v LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=v.id AND lr.lot_id=v.lot_id
 LEFT JOIN stock_v2.device_prices dp ON dp.inventory_id=v.id AND dp.enterprise_id=v.enterprise_id AND dp.store_id=v.store_id AND dp.partnership_id IS NOT DISTINCT FROM v.partnership_id AND dp.currency=CASE v.store_country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END
 AND v.status IN ('available','reserved') AND (stock_v2.partner_can_sell(a,v.enterprise_id,v.store_id,v.partnership_id) OR (v.enterprise_id=e AND stock_v2.can_store(a,e,v.store_id,'sale'))))
 ) INTO result;
 RETURN result;
END $function$
;
CREATE OR REPLACE FUNCTION stock_v2.commerce_list(op text, d jsonb, k uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE rows jsonb; result jsonb; e uuid:=(d->>'enterprise_id')::uuid; a uuid:=stock_v2.actor();
BEGIN
 IF op='inventory' THEN
  rows:=stock_v2.inventory_read(d,k);
  SELECT coalesce(jsonb_agg(x||jsonb_strip_nulls(jsonb_build_object(
   'locked_profit_dzd_minor',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN lr.profit_dzd_minor::text END,
   'locked_cost_dzd_minor',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN lr.cost_dzd_minor::text END,
   'commerce_scope',CASE WHEN stock_v2.partner_can_sell(a,iv.enterprise_id,iv.store_id,iv.partnership_id)
    THEN jsonb_build_object('enterprise_id',iv.enterprise_id,'store_id',iv.store_id,'name',st.name,'country',st.country,'price_allowed',true) END,
   'entered_at',iv.created_at,'lot_reference',lt.reference,'physical_country',iv.physical_country,
   'transport_currency',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN iv.transport_currency END,
   'suggested_minor',dp.amount_minor::text,'suggested_currency',dp.currency
  )) ORDER BY ord),'[]') INTO result
  FROM jsonb_array_elements(rows) WITH ORDINALITY r(x,ord)
  JOIN stock_v2.inventory iv ON iv.id=(x->>'id')::uuid
  LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=iv.id AND lr.lot_id=iv.lot_id
  LEFT JOIN stock_v2.lots lt ON lt.id=iv.lot_id AND lt.partnership_id IS NOT DISTINCT FROM iv.partnership_id
  LEFT JOIN stock_v2.stores st ON st.id=iv.store_id
  LEFT JOIN stock_v2.device_prices dp ON dp.inventory_id=iv.id AND dp.enterprise_id=iv.enterprise_id
   AND dp.store_id=iv.store_id AND dp.partnership_id IS NOT DISTINCT FROM iv.partnership_id
   AND dp.currency=CASE st.country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END
   AND iv.status IN ('available','reserved') AND (stock_v2.partner_can_sell(a,iv.enterprise_id,iv.store_id,iv.partnership_id) OR (iv.enterprise_id=e AND stock_v2.can_store(a,e,iv.store_id,'sale')));
 ELSIF op='sales' THEN
  rows:=stock_v2.api('sales',d,k);
  SELECT coalesce(jsonb_agg(x||jsonb_build_object('devices',(
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',iv.id,'name',pr.name,'imei',iv.imei,'serial',iv.serial) ORDER BY si.id),'[]')
   FROM stock_v2.sale_items si JOIN stock_v2.inventory iv ON iv.id=si.inventory_id
   JOIN stock_v2.products pr ON pr.id=iv.product_id
   WHERE si.sale_id=sa.id AND iv.enterprise_id=sa.enterprise_id AND iv.partnership_id IS NOT DISTINCT FROM sa.partnership_id
   AND (stock_v2.partner_can_sell(a,sa.enterprise_id,sa.store_id,sa.partnership_id) OR (sa.enterprise_id=e AND sa.store_id IS NULL AND sa.partnership_id IS NULL AND stock_v2.is_owner(a,e)) OR (sa.enterprise_id=e AND sa.store_id=(d->>'store_id')::uuid AND stock_v2.can_store(a,e,sa.store_id,'sale')))
  )) ORDER BY ord),'[]') INTO result FROM jsonb_array_elements(rows) WITH ORDINALITY r(x,ord)
  JOIN stock_v2.sales sa ON sa.id=(x->>'id')::uuid;
 ELSE RAISE EXCEPTION 'Unknown list'; END IF;
 RETURN result;
END $function$
;
CREATE OR REPLACE FUNCTION stock_v2.workspace_read(d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a uuid:=stock_v2.actor(); mode text:=coalesce(d->>'mode','global'); e uuid:=nullif(d->>'enterprise_id','')::uuid; p uuid:=nullif(d->>'partnership_id','')::uuid; s uuid:=nullif(d->>'store_id','')::uuid; cursor_id uuid:=nullif(d->>'after','')::uuid; needle text:=lower(trim(coalesce(d->>'search',''))); filter_status text:=coalesce(d->>'status','available'); loc text:=coalesce(d->>'location',''); grp jsonb:=d->'group'; stock_view boolean:=coalesce(d->>'stock_view','false')='true'; r jsonb;
BEGIN
 IF mode NOT IN ('global','store','partner','personal') OR filter_status NOT IN ('all','available','reserved','transit','sold','incident','returned','draft') OR length(needle)>160 OR loc NOT IN ('','CA','DZ','transit') THEN RAISE EXCEPTION 'Invalid workspace filters'; END IF;
 WITH owned AS MATERIALIZED (SELECT enterprise_id id FROM stock_v2.memberships WHERE account_id=a AND role='owner' AND revoked_at IS NULL),
 shared AS MATERIALIZED (SELECT DISTINCT pp.partnership_id id FROM stock_v2.partnership_parties pp JOIN owned o ON o.id=pp.enterprise_id),
 own_shops AS MATERIALIZED (
 SELECT st.id,st.enterprise_id,st.name,st.country,en.name enterprise_name,
 stock_v2.can_store(a,st.enterprise_id,st.id,'stock') stock_access,stock_v2.can_store(a,st.enterprise_id,st.id,'sale') sale_access,
 (stock_v2.can_store(a,st.enterprise_id,st.id,'stock') OR stock_v2.can_store(a,st.enterprise_id,st.id,'sale') OR stock_v2.can_store(a,st.enterprise_id,st.id,'receive') OR stock_v2.can_store(a,st.enterprise_id,st.id,'customers')) can_operate,
 (st.enterprise_id IN (SELECT id FROM owned) OR EXISTS(SELECT 1 FROM stock_v2.memberships m JOIN stock_v2.store_permissions sp ON sp.enterprise_id=m.enterprise_id AND sp.account_id=m.account_id WHERE m.account_id=a AND m.enterprise_id=st.enterprise_id AND m.revoked_at IS NULL AND (sp.permission IN ('stock','sale') OR sp.permission='lookup' AND sp.store_id=st.id))) lookup_access
 FROM stock_v2.stores st JOIN stock_v2.enterprises en ON en.id=st.enterprise_id
 ), scoped AS MATERIALIZED (
 SELECT iv.*,pr.name,pr.category,pr.tracking,pr.attributes,st.name store_name,coalesce(st.country,iv.physical_country) store_country,st.enterprise_name,pa.name partner_name,
 jsonb_build_array(pr.name,pr.category,coalesce(pr.attributes->>'storage',pr.attributes->>'capacity',''),coalesce(pr.attributes->>'color','')) group_key,
 (CASE WHEN iv.partnership_id IS NULL THEN iv.enterprise_id IN (SELECT id FROM owned) ELSE iv.partnership_id IN (SELECT id FROM shared) END) financial,
 coalesce(st.stock_access OR st.sale_access,false) operational,
 coalesce(st.sale_access,false) AND (iv.partnership_id IS NULL OR pa.status='active' AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=iv.partnership_id AND pp.enterprise_id=iv.enterprise_id)) can_sell
 FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
 LEFT JOIN own_shops st ON st.id=iv.store_id
 LEFT JOIN stock_v2.partnerships pa ON pa.id=iv.partnership_id
 WHERE (iv.partnership_id IN (SELECT id FROM shared) OR iv.partnership_id IS NULL AND iv.enterprise_id IN (SELECT id FROM owned) OR st.lookup_access OR st.stock_access OR st.sale_access)
 AND (e IS NULL OR iv.enterprise_id=e) AND (p IS NULL OR iv.partnership_id=p) AND (s IS NULL OR iv.store_id=s)
 AND (mode<>'personal' OR iv.partnership_id IS NULL) AND (mode<>'partner' OR iv.partnership_id IS NOT NULL) AND (mode<>'store' OR iv.store_id IS NOT NULL)
 ), filtered AS MATERIALIZED (
 SELECT *,CASE WHEN status='sold' THEN quantity ELSE remaining END display_quantity FROM scoped v WHERE (financial OR operational OR status='available' AND remaining>0)
 AND (filter_status='all' OR status=filter_status) AND (status<>'available' OR remaining>0)
 AND (NOT stock_view OR (loc='' OR loc='transit' AND status='transit' OR loc IN ('CA','DZ') AND status<>'transit' AND store_country::text=loc) AND (grp IS NULL OR grp='null'::jsonb OR group_key=grp))
 AND (needle='' OR position(needle in lower(name))>0 OR (financial OR operational) AND needle IN (lower(imei),lower(imei2),lower(serial),id::text))
 ), rates AS MATERIALIZED (SELECT f.partnership_id p,nullif(stock_v2.valuation_rate(f.partnership_id),0) rate FROM (SELECT DISTINCT partnership_id FROM filtered WHERE financial AND partnership_id IS NOT NULL) f),
 costs AS MATERIALIZED (
 SELECT v.id,c.currency,sum(c.amount)*v.remaining/nullif(v.quantity,0) amount FROM filtered v CROSS JOIN LATERAL (
 SELECT v.purchase_currency::text currency,stock_v2.net_purchase(v.id,v.purchase_cost_minor)::numeric amount
 UNION ALL SELECT v.transport_currency::text,v.transport_cost_minor::numeric
 UNION ALL SELECT ec.currency::text,ec.amount_minor::numeric FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=v.id
 ) c WHERE v.financial AND v.status IN ('available','reserved','transit','incident') AND v.remaining>0 AND c.amount<>0 GROUP BY v.id,c.currency,v.remaining,v.quantity
 ), vals AS MATERIALIZED (
 SELECT v.id,CASE WHEN count(*) FILTER(WHERE c.currency NOT IN ('CAD','DZD') OR c.currency='CAD' AND rt.rate IS NULL)=0 THEN sum(CASE WHEN c.currency='CAD' THEN c.amount*rt.rate ELSE c.amount END) END dzd,
 CASE WHEN count(*) FILTER(WHERE c.currency NOT IN ('CAD','DZD') OR c.currency='DZD' AND rt.rate IS NULL)=0 THEN sum(CASE WHEN c.currency='DZD' THEN c.amount/rt.rate ELSE c.amount END) END cad
 FROM filtered v JOIN costs c ON c.id=v.id LEFT JOIN rates rt ON rt.p=v.partnership_id AND rt.rate>0 GROUP BY v.id
 ), pg AS MATERIALIZED (SELECT * FROM filtered WHERE cursor_id IS NULL OR id>cursor_id ORDER BY id LIMIT 51),
 native_groups AS (
 SELECT v.group_key,c.kind,c.currency,round(sum(c.amount::numeric*v.display_quantity/nullif(v.quantity,0))/nullif(sum(v.display_quantity),0))::text amount_minor,sum(v.display_quantity) quantity
 FROM filtered v CROSS JOIN LATERAL (VALUES ('purchase',v.purchase_currency::text,v.purchase_cost_minor),('transport',CASE WHEN v.transport_cost_minor=0 THEN coalesce(v.transport_currency::text,v.purchase_currency::text) ELSE v.transport_currency::text END,v.transport_cost_minor)) c(kind,currency,amount)
 WHERE stock_view AND v.financial AND v.display_quantity>0 AND v.quantity>0 AND c.currency IS NOT NULL AND c.amount IS NOT NULL
 GROUP BY v.group_key,c.kind,c.currency
 ),
 groups AS (
 SELECT v.group_key,count(*) count,sum(v.display_quantity) quantity,bool_and(v.financial) financial,
 coalesce(sum(v.remaining) FILTER(WHERE v.status IN ('available','reserved','transit','incident') AND v.remaining>0),0) stock_quantity,
 CASE WHEN bool_and(v.financial) THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('currency',n.currency,'amount_minor',n.amount_minor,'quantity',n.quantity) ORDER BY n.currency),'[]') FROM native_groups n WHERE n.group_key=v.group_key AND n.kind='purchase') END purchase_average,
 CASE WHEN bool_and(v.financial) THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('currency',n.currency,'amount_minor',n.amount_minor,'quantity',n.quantity) ORDER BY n.currency),'[]') FROM native_groups n WHERE n.group_key=v.group_key AND n.kind='transport') END transport_average,
 CASE WHEN bool_and(v.financial) AND count(*) FILTER(WHERE v.status IN ('available','reserved','transit','incident') AND v.remaining>0)>0 AND count(*) FILTER(WHERE val.id IS NOT NULL AND val.dzd IS NULL)=0 THEN round(coalesce(sum(val.dzd),0))::text END cost_dzd,
 CASE WHEN bool_and(v.financial) AND count(*) FILTER(WHERE v.status IN ('available','reserved','transit','incident') AND v.remaining>0)>0 AND count(*) FILTER(WHERE val.id IS NOT NULL AND val.cad IS NULL)=0 THEN round(coalesce(sum(val.cad),0))::text END cost_cad
 FROM filtered v LEFT JOIN vals val ON val.id=v.id WHERE stock_view AND v.group_key IN (SELECT group_key FROM (SELECT group_key,id FROM pg ORDER BY id LIMIT 50) x) GROUP BY v.group_key
 ),
 wallets AS MATERIALIZED (
 SELECT w.id,w.name,w.currency,w.balance,w.enterprise_id,w.partnership_id,en.name enterprise_name,pa.name partner_name FROM stock_v2.cash_accounts w JOIN stock_v2.enterprises en ON en.id=w.enterprise_id LEFT JOIN stock_v2.partnerships pa ON pa.id=w.partnership_id
 WHERE (w.partnership_id IS NULL AND w.enterprise_id IN (SELECT id FROM owned) OR w.partnership_id IN (SELECT id FROM shared))
 AND (e IS NULL OR w.enterprise_id=e) AND (p IS NULL OR w.partnership_id=p) AND (s IS NULL OR w.enterprise_id=(SELECT enterprise_id FROM own_shops WHERE id=s))
 AND (mode<>'personal' OR w.partnership_id IS NULL) AND (mode<>'partner' OR w.partnership_id IS NOT NULL)
 ), sales AS MATERIALIZED (
 SELECT sa.id,sa.currency,sa.created_at,sa.enterprise_id,sa.store_id,sa.partnership_id,st.name store_name,CASE WHEN sa.partnership_id IN (SELECT id FROM shared) THEN pa.name END partner_name,
 (sa.partnership_id IN (SELECT id FROM shared) OR sa.partnership_id IS NULL AND sa.enterprise_id IN (SELECT id FROM owned)) financial,
 st.sale_access can_open,
 (SELECT si.inventory_id FROM stock_v2.sale_items si WHERE si.sale_id=sa.id ORDER BY si.id LIMIT 1) inventory_id,
 stock_v2.sale_amount(sa.id,coalesce((SELECT sum(si.amount_minor) FROM stock_v2.sale_items si WHERE si.sale_id=sa.id),0)::bigint) amount,
 coalesce((SELECT sum(py.amount_minor) FROM stock_v2.payments py WHERE py.sale_id=sa.id),0) paid,
 coalesce((SELECT sum(cw.amount_minor) FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0) written,
 (SELECT string_agg(pr.name,' · ') FROM stock_v2.sale_items si JOIN stock_v2.inventory iv ON iv.id=si.inventory_id JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE si.sale_id=sa.id) product
 FROM stock_v2.sales sa LEFT JOIN own_shops st ON st.id=sa.store_id LEFT JOIN stock_v2.partnerships pa ON pa.id=sa.partnership_id
 WHERE sa.cancelled_at IS NULL AND (sa.partnership_id IN (SELECT id FROM shared) OR sa.partnership_id IS NULL AND sa.enterprise_id IN (SELECT id FROM owned) OR st.sale_access)
 AND (e IS NULL OR sa.enterprise_id=e) AND (p IS NULL OR sa.partnership_id=p) AND (s IS NULL OR sa.store_id=s) AND (mode<>'personal' OR sa.partnership_id IS NULL) AND (mode<>'partner' OR sa.partnership_id IS NOT NULL)
 ), lots AS MATERIALIZED (
 SELECT lt.id,lt.reference,lt.status,lt.created_at,lt.partnership_id,lt.source_enterprise_id,lt.destination_enterprise_id,pa.name partner_name,lc.profit_dzd_minor
 FROM stock_v2.lots lt LEFT JOIN shared sh ON sh.id=lt.partnership_id LEFT JOIN stock_v2.partnerships pa ON pa.id=lt.partnership_id LEFT JOIN stock_v2.lot_closures lc ON lc.lot_id=lt.id
 WHERE (sh.id IS NOT NULL OR lt.partnership_id IS NULL AND lt.destination_enterprise_id IN (SELECT id FROM owned)) AND (mode<>'personal' OR lt.partnership_id IS NULL) AND (mode<>'partner' OR lt.partnership_id IS NOT NULL) AND (p IS NULL OR lt.partnership_id=p) AND (e IS NULL OR e IN (lt.source_enterprise_id,lt.destination_enterprise_id)) AND (s IS NULL OR EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.store_id=s))
 ), purchases AS MATERIALIZED (
 SELECT pi.id,pi.enterprise_id,pi.partnership_id,pi.supplier,pi.invoice_reference,pi.item_count,pi.created_at,pa.name partner_name,en.name enterprise_name
 FROM stock_v2.purchase_imports pi JOIN stock_v2.enterprises en ON en.id=pi.enterprise_id LEFT JOIN stock_v2.partnerships pa ON pa.id=pi.partnership_id
 WHERE (pi.partnership_id IN (SELECT id FROM shared) OR pi.partnership_id IS NULL AND pi.enterprise_id IN (SELECT id FROM owned)) AND (e IS NULL OR pi.enterprise_id=e) AND (p IS NULL OR pi.partnership_id=p)
 AND (s IS NULL OR pi.enterprise_id=(SELECT enterprise_id FROM own_shops WHERE id=s)) AND (mode<>'personal' OR pi.partnership_id IS NULL) AND (mode<>'partner' OR pi.partnership_id IS NOT NULL)
 ), debts AS MATERIALIZED (
 SELECT sd.id,sd.supplier,sd.currency,sd.total_minor,sd.paid_minor,sd.due_date,sd.partnership_id,sd.party_id FROM stock_v2.supplier_debts sd
 WHERE (sd.partnership_id IN (SELECT id FROM shared) OR sd.partnership_id IS NULL AND sd.party_id IN (SELECT id FROM owned)) AND (e IS NULL OR sd.party_id=e) AND (p IS NULL OR sd.partnership_id=p) AND (s IS NULL OR sd.party_id=(SELECT enterprise_id FROM own_shops WHERE id=s)) AND (mode<>'personal' OR sd.partnership_id IS NULL) AND (mode<>'partner' OR sd.partnership_id IS NOT NULL)
 )
 SELECT jsonb_build_object(
 'financial',EXISTS(SELECT 1 FROM owned) OR EXISTS(SELECT 1 FROM shared),
 'stores',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.enterprise_name,x.name),'[]') FROM (SELECT DISTINCT st.id,st.name,st.country,st.enterprise_id,st.enterprise_name,st.can_operate FROM own_shops st WHERE st.lookup_access OR st.stock_access OR st.sale_access OR EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.store_id=st.id AND iv.partnership_id IN (SELECT id FROM shared))) x),
 'partners',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',pa.id,'name',pa.name) ORDER BY pa.name),'[]') FROM stock_v2.partnerships pa WHERE pa.id IN (SELECT id FROM shared)),
 'count',(SELECT count(*) FROM filtered),'quantity',(SELECT coalesce(sum(CASE WHEN status='sold' THEN quantity ELSE remaining END),0) FROM filtered),
 'groups',CASE WHEN stock_view THEN (SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]') FROM groups g) END,
 'has_more',(SELECT count(*)>50 FROM pg),
 'valuation',jsonb_build_object('count',(SELECT count(*) FROM filtered WHERE financial AND remaining>0 AND status IN ('available','reserved','transit','incident')),
 'missing_dzd',(SELECT count(*) FROM vals WHERE dzd IS NULL),'missing_cad',(SELECT count(*) FROM vals WHERE cad IS NULL),
 'dzd',(SELECT CASE WHEN count(*) FILTER(WHERE dzd IS NULL)=0 THEN round(coalesce(sum(dzd),0))::text END FROM vals),
 'cad',(SELECT CASE WHEN count(*) FILTER(WHERE cad IS NULL)=0 THEN round(coalesce(sum(cad),0))::text END FROM vals),
 'native',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT currency,round(sum(amount))::text amount_minor FROM costs GROUP BY currency)x)),
 'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'tracking',v.tracking,'status',v.status,'remaining',v.remaining,'quantity',v.quantity,'store_id',v.store_id,'store_name',v.store_name,'store_country',v.store_country,'physical_country',v.physical_country,'enterprise_id',v.enterprise_id,'enterprise_name',v.enterprise_name,'partnership_id',CASE WHEN v.financial OR v.operational THEN v.partnership_id END,'partner_name',CASE WHEN v.financial THEN v.partner_name END,'can_sell',v.can_sell,'can_open',v.financial AND v.enterprise_id IN (SELECT id FROM owned) OR v.operational AND (v.partnership_id IS NULL OR stock_v2.can_store(a,v.enterprise_id,v.store_id,'stock')),'financial',v.financial,'group_key',CASE WHEN stock_view THEN v.group_key END,'purchase_cost_minor',CASE WHEN stock_view AND v.financial THEN v.purchase_cost_minor::text END,'purchase_currency',CASE WHEN stock_view AND v.financial THEN v.purchase_currency END,'transport_cost_minor',CASE WHEN stock_view AND v.financial THEN v.transport_cost_minor::text END,'transport_currency',CASE WHEN stock_view AND v.financial THEN v.transport_currency END,'rate',CASE WHEN stock_view AND v.financial THEN (SELECT rate::text FROM rates rt WHERE rt.p=v.partnership_id) END,'imei',CASE WHEN v.financial OR v.operational THEN v.imei END,'color',v.attributes->>'color','storage',coalesce(v.attributes->>'storage',v.attributes->>'capacity'),'grade',coalesce(v.attributes->>'grade',v.attributes->>'condition'),'price_minor',dp.amount_minor::text,'price_currency',dp.currency,'cost_cad',val.cad::text,'cost_dzd',val.dzd::text) ORDER BY v.id),'[]') FROM (SELECT * FROM pg ORDER BY id LIMIT 50)v LEFT JOIN vals val ON val.id=v.id LEFT JOIN stock_v2.device_prices dp ON dp.inventory_id=v.id AND dp.enterprise_id=v.enterprise_id AND dp.store_id=v.store_id AND dp.partnership_id IS NOT DISTINCT FROM v.partnership_id AND dp.currency=CASE v.store_country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END),
 'wallets',(SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.enterprise_name,w.name),'[]') FROM wallets w),
 'cash_totals',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT currency,sum(balance)::text amount_minor FROM wallets GROUP BY currency)x),
 'sales_totals',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT currency,count(*) count,sum(amount)::text amount_minor,sum(paid)::text paid_minor,sum(greatest(amount-paid-written,0))::text due_minor FROM sales WHERE financial GROUP BY currency)x),
 'sales',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') FROM(SELECT * FROM sales ORDER BY created_at DESC LIMIT 50)x),
 'lots',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') FROM(SELECT * FROM lots ORDER BY created_at DESC LIMIT 50)x),
 'lot_count',(SELECT count(*) FROM lots),
 'profit_dzd',(SELECT coalesce(sum(profit_dzd_minor),0)::text FROM lots),
 'purchases',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') FROM(SELECT * FROM purchases ORDER BY created_at DESC LIMIT 50)x),
 'purchase_count',(SELECT count(*) FROM purchases),
 'debts',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT currency,sum(greatest(total_minor-paid_minor,0))::text amount_minor FROM debts GROUP BY currency)x),
 'ledger',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') FROM(SELECT ce.id,ce.created_at,ce.amount,ce.kind,w.name,w.currency,w.enterprise_name,w.partner_name FROM stock_v2.cash_entries ce JOIN wallets w ON w.id=ce.wallet_id ORDER BY ce.created_at DESC LIMIT 50)x)
 ) INTO r;
 RETURN r;
END $function$
;
CREATE OR REPLACE FUNCTION stock_v2.sale_destination_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE destination char(2); actual char(2);
BEGIN
 SELECT iv.commercial_country,coalesce(st.country,CASE WHEN sa.store_id IS NULL AND sa.partnership_id IS NULL AND iv.store_id IS NULL THEN iv.physical_country END) INTO destination,actual
 FROM stock_v2.inventory iv JOIN stock_v2.sales sa ON sa.id=NEW.sale_id
 LEFT JOIN stock_v2.stores st ON st.id=sa.store_id AND st.enterprise_id=sa.enterprise_id
 WHERE iv.id=NEW.inventory_id AND iv.enterprise_id=NEW.enterprise_id;
 IF destination IS NULL OR actual IS DISTINCT FROM destination THEN
  RAISE EXCEPTION 'Sale store must match commercial destination' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION stock_v2.device_commerce(d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
 e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 p uuid:=(d->>'partnership_id')::uuid; i uuid:=(d->>'inventory_id')::uuid;
 wallets jsonb; state text; reservation jsonb; sale jsonb;
BEGIN
 -- Reuse account, membership, store sale permission and partnership checks.
 wallets:=stock_v2.api('sale_wallets',jsonb_build_object('enterprise_id',e,'store_id',s,'partnership_id',p),NULL);
 SELECT iv.status INTO state FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
 WHERE iv.id=i AND iv.enterprise_id=e AND iv.store_id IS NOT DISTINCT FROM s AND iv.partnership_id IS NOT DISTINCT FROM p AND pr.tracking='serial';
 IF NOT FOUND THEN RAISE EXCEPTION 'Device outside current store' USING ERRCODE='42501'; END IF;
 IF state='reserved' THEN
  SELECT jsonb_build_object('id',r.id,'customer_id',c.id,'customer',c.name,'expires_at',r.expires_at,
    'wallet_id',rd.wallet_id,'currency',ca.currency,'deposit_minor',coalesce(rd.amount_minor,0)::text)
  INTO reservation FROM stock_v2.reservations r JOIN stock_v2.customers c ON c.id=r.customer_id AND c.enterprise_id=e
  LEFT JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=r.id AND rd.status='held'
  LEFT JOIN stock_v2.cash_accounts ca ON ca.id=rd.wallet_id
  WHERE r.inventory_id=i AND r.enterprise_id=e AND r.cancelled_at IS NULL AND r.expires_at>now();
 ELSIF state='sold' THEN
  SELECT jsonb_build_object('id',sa.id,'customer',c.name,'currency',sa.currency,'created_at',sa.created_at,
    'total_minor',stock_v2.sale_amount(sa.id,si.amount_minor)::text,'due_date',sa.due_date,
    'written_off_minor',coalesce(cw.amount_minor,0)::text,
    'payments',(SELECT coalesce(jsonb_agg(jsonb_build_object('at',pm.received_at,'minor',pm.amount_minor::text)
      ORDER BY pm.received_at,pm.id),'[]') FROM stock_v2.payments pm WHERE pm.sale_id=sa.id))
  INTO sale FROM stock_v2.sale_items si JOIN stock_v2.sales sa ON sa.id=si.sale_id
  JOIN stock_v2.customers c ON c.id=sa.customer_id AND c.enterprise_id=e
  LEFT JOIN stock_v2.credit_writeoffs cw ON cw.sale_id=sa.id
  WHERE si.inventory_id=i AND sa.enterprise_id=e AND sa.store_id IS NOT DISTINCT FROM s AND sa.partnership_id IS NOT DISTINCT FROM p
    AND sa.cancelled_at IS NULL ORDER BY sa.created_at DESC LIMIT 1;
 END IF;
 RETURN jsonb_build_object('status',state,'reservation',reservation,'sale',sale,'wallets',wallets);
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
 IF op IN ('stock.country.enable','stock.country.list','personal.lots','personal.lot') THEN RETURN stock_v2.stock_country_api125(op,d,k);END IF;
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