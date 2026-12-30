BEGIN;
-- Delegation is confined to a store belonging to an active partnership.
-- It never alters store memberships or the generic can_store permission.
CREATE FUNCTION stock_v2.partner_can_sell(a uuid,e uuid,s uuid,p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM stock_v2.partnerships pt JOIN stock_v2.partnership_parties pp ON pp.partnership_id=pt.id
 JOIN stock_v2.stores st ON st.enterprise_id=pp.enterprise_id
 WHERE pt.id=p AND pt.status='active' AND pp.enterprise_id=e AND st.id=s AND stock_v2.part_owner(a,p))
$$;
CREATE FUNCTION stock_v2.can_sell(a uuid,e uuid,s uuid,p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT stock_v2.can_store(a,e,s,'sale') OR stock_v2.partner_can_sell(a,e,s,p)
$$;
CREATE TABLE stock_v2.partner_clients(
 partnership_id uuid NOT NULL REFERENCES stock_v2.partnerships(id),
 store_id uuid NOT NULL REFERENCES stock_v2.stores(id),
 customer_id uuid NOT NULL REFERENCES stock_v2.customers(id),
 PRIMARY KEY(partnership_id,store_id,customer_id)
);
ALTER TABLE stock_v2.partner_clients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.partner_clients FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION stock_v2.partner_client_visible(e uuid,s uuid,p uuid,c uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM stock_v2.customers cu WHERE cu.id=c AND cu.enterprise_id=e AND NOT cu.walk_in AND (
 EXISTS(SELECT 1 FROM stock_v2.partner_clients pc WHERE pc.partnership_id=p AND pc.store_id=s AND pc.customer_id=c)
 OR EXISTS(SELECT 1 FROM stock_v2.sales sa WHERE sa.customer_id=c AND sa.enterprise_id=e AND sa.store_id=s AND sa.partnership_id=p)
 OR EXISTS(SELECT 1 FROM stock_v2.reservations rs JOIN stock_v2.inventory i ON i.id=rs.inventory_id WHERE rs.customer_id=c AND i.enterprise_id=e AND i.store_id=s AND i.partnership_id=p)
 ))
$$;
REVOKE ALL ON FUNCTION stock_v2.partner_can_sell(uuid,uuid,uuid,uuid),stock_v2.can_sell(uuid,uuid,uuid,uuid),stock_v2.partner_client_visible(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Patch the current core in place. Verify the targeted snippets exist to fail
-- closed if the underlying function ever changes incompatibly.
DO $patch$
DECLARE src text; before text; target text; replacement text;
BEGIN
 src:=pg_get_functiondef('stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure);
 before:=src;
 FOREACH target IN ARRAY ARRAY[
  'IF NOT stock_v2.can_store(a,e,s,''sale'') THEN RAISE EXCEPTION ''Forbidden sale wallet''',
  'IF NOT stock_v2.can_store(a,e,s,''sale'') THEN RAISE EXCEPTION ''Forbidden reservation''',
  'IF NOT stock_v2.can_store(a,e,s,''sale'') OR (p IS NOT NULL AND partner.status<>''active'') THEN RAISE EXCEPTION ''Forbidden sale''',
  'IF NOT stock_v2.can_store(a,e,s,''sale'') OR (p IS NOT NULL AND partner.status<>''active'') THEN RAISE EXCEPTION ''Forbidden payment'''
 ] LOOP
  IF position(target in src)=0 THEN RAISE EXCEPTION 'Core changed: %',target;END IF;
  src:=replace(src,target,replace(target,'stock_v2.can_store(a,e,s,''sale'')','stock_v2.can_sell(a,e,s,p)'));
 END LOOP;
 FOREACH target IN ARRAY ARRAY['WHEN ''sale.create'' THEN','WHEN ''reservation.create'' THEN'] LOOP
  IF position(target in src)=0 THEN RAISE EXCEPTION 'Core changed';END IF;
  src:=replace(src,target,target||E'\n  IF NOT stock_v2.can_store(a,e,s,''sale'') AND nullif(d->>''customer_id'','''') IS NOT NULL AND NOT stock_v2.partner_client_visible(e,s,p,(d->>''customer_id'')::uuid) THEN RAISE EXCEPTION ''Client outside partnership'' USING ERRCODE=''42501''; END IF;');
 END LOOP;
 EXECUTE src;
 src:=pg_get_functiondef('stock_v2.assert_current_replay_scope(uuid,text,jsonb,jsonb)'::regprocedure);
 target:='perm:=CASE WHEN op IN (''sale.create'',''payment.add'',''reservation.create'',''reservation.cancel'')';
 IF position(target in src)=0 THEN RAISE EXCEPTION 'Replay guard changed';END IF;
 src:=replace(src,target,'IF op IN (''sale.create'',''payment.add'',''reservation.create'',''reservation.cancel'') AND stock_v2.partner_can_sell(a,e,s,p) THEN RETURN; END IF;'||E'\n '||target);
 EXECUTE src;
END $patch$;
CREATE OR REPLACE FUNCTION stock_v2.device_price(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid:=stock_v2.actor(); e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 p uuid:=(d->>'partnership_id')::uuid; i uuid:=(d->>'inventory_id')::uuid;
 cur text; old_price jsonb; r jsonb; prior stock_v2.command_results%ROWTYPE;
BEGIN
 IF k IS NULL OR octet_length(d::text)>4096 OR NOT (stock_v2.is_owner(a,e) OR stock_v2.partner_can_sell(a,e,s,p)) THEN
  RAISE EXCEPTION 'Accès propriétaire requis' USING ERRCODE='42501';
 END IF;
 PERFORM stock_v2.api('sale_wallets',jsonb_build_object('enterprise_id',e,'store_id',s,'partnership_id',p),NULL);
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
 SELECT * INTO prior FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
 IF FOUND THEN
  IF prior.action<>'device.price.set' OR prior.payload<>d THEN RAISE EXCEPTION 'Request ID conflict';END IF;
  RETURN prior.result;
 END IF;
 SELECT CASE st.country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END INTO cur
 FROM stock_v2.inventory iv JOIN stock_v2.stores st ON st.id=iv.store_id AND st.enterprise_id=e
 JOIN stock_v2.products pr ON pr.id=iv.product_id AND pr.tracking='serial'
 WHERE iv.id=i AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p
 AND iv.status IN ('available','reserved') FOR UPDATE OF iv;
 IF cur IS NULL OR (d->>'currency') IS DISTINCT FROM cur THEN RAISE EXCEPTION 'Magasin, statut ou devise incompatible';END IF;
 SELECT to_jsonb(dp) INTO old_price FROM stock_v2.device_prices dp WHERE dp.inventory_id=i
 AND dp.enterprise_id=e AND dp.store_id=s AND dp.partnership_id IS NOT DISTINCT FROM p AND dp.currency=cur;
 IF (old_price->>'revision') IS DISTINCT FROM (d->>'revision') THEN RAISE EXCEPTION 'Prix modifié, actualise la fiche.'; END IF;
 INSERT INTO stock_v2.device_prices AS dp VALUES(i,e,s,p,cur,(d->>'amount_minor')::bigint,gen_random_uuid())
 ON CONFLICT(inventory_id) DO UPDATE SET enterprise_id=e,store_id=s,partnership_id=p,currency=cur,
 amount_minor=excluded.amount_minor,revision=excluded.revision RETURNING to_jsonb(dp) INTO r;
 INSERT INTO stock_v2.audit_log(enterprise_id,partnership_id,actor_id,operation,old_value,new_value)
 VALUES(e,p,a,'device.price.set',old_price,r);
 INSERT INTO stock_v2.command_results VALUES(a,k,'device.price.set',d,r,now());
 RETURN r;
END $$;
CREATE OR REPLACE FUNCTION stock_v2.client_ops(op text,d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid:=stock_v2.actor(); e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 p uuid:=(d->>'partnership_id')::uuid; delegated boolean; c uuid:=(d->>'customer_id')::uuid; rules jsonb; r jsonb; prior stock_v2.command_results%ROWTYPE;
 q text:=lower(trim(coalesce(d->>'search',''))); digits text:=regexp_replace(q,'[^0-9]','','g');
 nm text:=trim(d->>'name'); ph text:=nullif(regexp_replace(d->>'phone','[^0-9]','','g'),'');
 addr text:=nullif(trim(d->>'address'),''); doc text:=nullif(upper(trim(d->>'doc4')),'');
 old stock_v2.client_details%ROWTYPE;
BEGIN
 delegated:=NOT (stock_v2.can_store(a,e,s,'sale') OR stock_v2.is_owner(a,e) OR stock_v2.can_store(a,e,s,'customers'));
 IF octet_length(d::text)>4096 OR NOT EXISTS(SELECT 1 FROM stock_v2.stores WHERE id=s AND enterprise_id=e) OR
 (stock_v2.can_store(a,e,s,'sale') IS NOT TRUE AND stock_v2.is_owner(a,e) IS NOT TRUE AND stock_v2.can_store(a,e,s,'customers') IS NOT TRUE AND NOT stock_v2.partner_can_sell(a,e,s,p))
 THEN RAISE EXCEPTION 'Accès clients refusé' USING ERRCODE='42501';END IF;
 SELECT to_jsonb(cr)-'store_id' INTO rules FROM stock_v2.client_rules cr WHERE cr.store_id=s;
 rules:=coalesce(rules,'{}'::jsonb);
 IF op='client.rules' THEN RETURN rules; END IF;
 IF op='client.search' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(j)),'[]') INTO r FROM (
   SELECT cu.id,cu.name,right(coalesce(cd.phone,regexp_replace(cu.contact->>'phone','[^0-9]','','g')),4) AS suffix,
    (rules->>'phone'='true' AND coalesce(cd.phone,cu.contact->>'phone','')='') AS need_phone,
    (rules->>'address'='true' AND cd.address IS NULL) AS need_address,
    (rules->>'doc4'='true' AND cd.doc4 IS NULL) AS need_doc4
   FROM stock_v2.customers cu LEFT JOIN stock_v2.client_details cd ON cd.customer_id=cu.id AND cd.store_id=s
   WHERE cu.enterprise_id=e AND NOT cu.walk_in AND (NOT delegated OR stock_v2.partner_client_visible(e,s,p,cu.id)) AND (cd.customer_id IS NOT NULL OR NOT EXISTS(
    SELECT 1 FROM stock_v2.client_details x WHERE x.customer_id=cu.id AND x.created_here))
   AND (q='' OR position(q in lower(cu.name))>0 OR (length(digits)>=4 AND position(digits in coalesce(cd.phone,regexp_replace(cu.contact->>'phone','[^0-9]','','g')))>0))
   ORDER BY lower(cu.name),cu.id LIMIT 50
  ) j;
  RETURN r;
 END IF;
 IF k IS NULL OR op NOT IN ('client.rules.set','client.save') THEN RAISE EXCEPTION 'Commande invalide'; END IF;
 IF op='client.rules.set' AND stock_v2.is_owner(a,e) IS NOT TRUE THEN RAISE EXCEPTION 'Accès propriétaire requis' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
 SELECT * INTO prior FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
 IF FOUND THEN
  IF prior.action<>op OR prior.payload IS DISTINCT FROM d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
  RETURN prior.result;
 END IF;
 IF op='client.rules.set' THEN
  INSERT INTO stock_v2.client_rules AS cr VALUES(s,(d->>'phone')::boolean,(d->>'address')::boolean,(d->>'doc4')::boolean)
  ON CONFLICT(store_id) DO UPDATE SET phone=excluded.phone,address=excluded.address,doc4=excluded.doc4 RETURNING to_jsonb(cr) INTO r;
 ELSE
  IF c IS NOT NULL THEN
   IF delegated AND NOT stock_v2.partner_client_visible(e,s,p,c) THEN RAISE EXCEPTION 'Client outside partnership' USING ERRCODE='42501';END IF;
   SELECT cu.name INTO STRICT nm FROM stock_v2.customers cu WHERE cu.id=c AND cu.enterprise_id=e AND NOT cu.walk_in FOR UPDATE;
   SELECT * INTO old FROM stock_v2.client_details WHERE store_id=s AND customer_id=c;
   IF NOT FOUND AND EXISTS(SELECT 1 FROM stock_v2.client_details WHERE customer_id=c AND created_here) THEN RAISE EXCEPTION 'Autre magasin'; END IF;
   ph:=coalesce(old.phone,ph,(SELECT nullif(regexp_replace(contact->>'phone','[^0-9]','','g'),'') FROM stock_v2.customers WHERE id=c));
   addr:=coalesce(old.address,addr);doc:=coalesce(old.doc4,doc);
  END IF;
  IF coalesce(length(nm),0) NOT BETWEEN 1 AND 120 OR length(addr)>240 OR (ph IS NOT NULL AND ph !~ '^[0-9]{6,15}$') OR (doc IS NOT NULL AND doc !~ '^[A-Z0-9]{4}$') THEN RAISE EXCEPTION 'Vérifie le nom et les coordonnées'; END IF;
  IF (rules->>'phone'='true' AND ph IS NULL) OR (rules->>'address'='true' AND addr IS NULL) OR (rules->>'doc4'='true' AND doc IS NULL) THEN RAISE EXCEPTION 'Fiche client incomplète'; END IF;
  IF c IS NULL THEN
   IF ph IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.customers WHERE enterprise_id=e AND NOT walk_in AND regexp_replace(contact->>'phone','[^0-9]','','g')=ph) THEN RAISE EXCEPTION 'Téléphone déjà enregistré. Recherche le client.';END IF;
   INSERT INTO stock_v2.customers(enterprise_id,name) VALUES(e,nm) RETURNING id INTO c;
  END IF;
  BEGIN
   INSERT INTO stock_v2.client_details VALUES(s,c,ph,addr,doc,(d->>'customer_id') IS NULL)
   ON CONFLICT(store_id,customer_id) DO UPDATE SET phone=excluded.phone,address=excluded.address,doc4=excluded.doc4;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Téléphone déjà enregistré. Recherche le client.'; END;
  IF stock_v2.partner_can_sell(a,e,s,p) THEN
   INSERT INTO stock_v2.partner_clients VALUES(p,s,c) ON CONFLICT DO NOTHING;
  END IF;
  r:=jsonb_build_object('id',c,'name',nm,'suffix',right(ph,4));
 END IF;
 INSERT INTO stock_v2.command_results VALUES(a,k,op,d,r,now());
 INSERT INTO stock_v2.audit_log(enterprise_id,actor_id,operation,new_value) VALUES(e,a,op,CASE WHEN op='client.save' THEN jsonb_build_object('id',c,'store_id',s) ELSE r END);
 RETURN r;
END $$;
CREATE OR REPLACE FUNCTION stock_v2.commerce_list(op text,d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rows jsonb; result jsonb; e uuid:=(d->>'enterprise_id')::uuid; a uuid:=stock_v2.actor();
BEGIN
 IF op='inventory' THEN
  rows:=stock_v2.inventory_read(d,k);
  SELECT coalesce(jsonb_agg(x||jsonb_strip_nulls(jsonb_build_object(
   'locked_profit_dzd_minor',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN lr.profit_dzd_minor::text END,
   'locked_cost_dzd_minor',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN lr.cost_dzd_minor::text END,
   'commerce_scope',CASE WHEN stock_v2.partner_can_sell(a,iv.enterprise_id,iv.store_id,iv.partnership_id)
    THEN jsonb_build_object('enterprise_id',iv.enterprise_id,'store_id',iv.store_id,'name',st.name,'country',st.country,'price_allowed',true) END,
   'entered_at',iv.created_at,'lot_reference',lt.reference,
   'transport_currency',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN iv.transport_currency END,
   'suggested_minor',dp.amount_minor::text,'suggested_currency',dp.currency
  )) ORDER BY ord),'[]') INTO result
  FROM jsonb_array_elements(rows) WITH ORDINALITY r(x,ord)
  JOIN stock_v2.inventory iv ON iv.id=(x->>'id')::uuid
  LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=iv.id AND lr.lot_id=iv.lot_id
  LEFT JOIN stock_v2.lots lt ON lt.id=iv.lot_id AND lt.partnership_id=iv.partnership_id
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
   AND (stock_v2.partner_can_sell(a,sa.enterprise_id,sa.store_id,sa.partnership_id) OR (sa.enterprise_id=e AND sa.store_id=(d->>'store_id')::uuid AND stock_v2.can_store(a,e,sa.store_id,'sale')))
  )) ORDER BY ord),'[]') INTO result FROM jsonb_array_elements(rows) WITH ORDINALITY r(x,ord)
  JOIN stock_v2.sales sa ON sa.id=(x->>'id')::uuid;
 ELSE RAISE EXCEPTION 'Unknown list'; END IF;
 RETURN result;
END $$;
COMMIT;
