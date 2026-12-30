BEGIN;
CREATE TABLE stock_v2.client_rules(
 store_id uuid PRIMARY KEY REFERENCES stock_v2.stores(id),
 phone boolean NOT NULL, address boolean NOT NULL, doc4 boolean NOT NULL
);
CREATE TABLE stock_v2.client_details(
 store_id uuid NOT NULL REFERENCES stock_v2.stores(id),
 customer_id uuid NOT NULL REFERENCES stock_v2.customers(id),
 phone text, address text, doc4 text, created_here boolean NOT NULL DEFAULT false, PRIMARY KEY(store_id,customer_id)
);
CREATE UNIQUE INDEX client_phone_per_shop ON stock_v2.client_details(store_id,phone) WHERE phone IS NOT NULL;
ALTER TABLE stock_v2.client_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.client_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.client_rules,stock_v2.client_details FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION stock_v2.client_ops(op text,d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid:=stock_v2.actor(); e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 c uuid:=(d->>'customer_id')::uuid; rules jsonb; r jsonb; prior stock_v2.command_results%ROWTYPE;
 q text:=lower(trim(coalesce(d->>'search',''))); digits text:=regexp_replace(q,'[^0-9]','','g');
 nm text:=trim(d->>'name'); ph text:=nullif(regexp_replace(d->>'phone','[^0-9]','','g'),'');
 addr text:=nullif(trim(d->>'address'),''); doc text:=nullif(upper(trim(d->>'doc4')),'');
 old stock_v2.client_details%ROWTYPE;
BEGIN
 IF octet_length(d::text)>4096 OR NOT EXISTS(SELECT 1 FROM stock_v2.stores WHERE id=s AND enterprise_id=e) OR
 (stock_v2.can_store(a,e,s,'sale') IS NOT TRUE AND stock_v2.is_owner(a,e) IS NOT TRUE AND stock_v2.can_store(a,e,s,'customers') IS NOT TRUE)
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
   WHERE cu.enterprise_id=e AND NOT cu.walk_in AND (cd.customer_id IS NOT NULL OR NOT EXISTS(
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
  r:=jsonb_build_object('id',c,'name',nm,'suffix',right(ph,4));
 END IF;
 INSERT INTO stock_v2.command_results VALUES(a,k,op,d,r,now());
 INSERT INTO stock_v2.audit_log(enterprise_id,actor_id,operation,new_value) VALUES(e,a,op,CASE WHEN op='client.save' THEN jsonb_build_object('id',c,'store_id',s) ELSE r END);
 RETURN r;
END $$;
CREATE FUNCTION stock_v2.require_client_details() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s uuid; cu stock_v2.customers%ROWTYPE; cr stock_v2.client_rules%ROWTYPE; cd stock_v2.client_details%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='sale_items' THEN
  IF NEW.quantity>1 AND EXISTS(SELECT 1 FROM stock_v2.sales sa JOIN stock_v2.customers x ON x.id=sa.customer_id WHERE sa.id=NEW.sale_id AND x.walk_in) THEN RAISE EXCEPTION 'Client obligatoire pour plusieurs articles';END IF;
  RETURN NEW;
 ELSIF TG_TABLE_NAME='sales' THEN s:=NEW.store_id;
 ELSE SELECT store_id INTO s FROM stock_v2.inventory WHERE id=NEW.inventory_id;
 END IF;
 SELECT * INTO STRICT cu FROM stock_v2.customers WHERE id=NEW.customer_id AND enterprise_id=NEW.enterprise_id;
 IF cu.walk_in THEN RETURN NEW; END IF;
 SELECT * INTO cd FROM stock_v2.client_details WHERE store_id=s AND customer_id=cu.id;
 IF NOT FOUND AND EXISTS(SELECT 1 FROM stock_v2.client_details WHERE customer_id=cu.id AND created_here) THEN RAISE EXCEPTION 'Client d’un autre magasin';END IF;
 SELECT * INTO cr FROM stock_v2.client_rules WHERE store_id=s;
 IF (cr.phone AND coalesce(cd.phone,cu.contact->>'phone','')='') OR (cr.address AND cd.address IS NULL) OR (cr.doc4 AND cd.doc4 IS NULL)
 THEN RAISE EXCEPTION 'Complète la fiche client avant de continuer.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER zz_client_sale BEFORE INSERT ON stock_v2.sales FOR EACH ROW EXECUTE FUNCTION stock_v2.require_client_details();
CREATE TRIGGER zz_client_reservation BEFORE INSERT ON stock_v2.reservations FOR EACH ROW EXECUTE FUNCTION stock_v2.require_client_details();
CREATE TRIGGER zz_client_quantity BEFORE INSERT ON stock_v2.sale_items FOR EACH ROW EXECUTE FUNCTION stock_v2.require_client_details();
REVOKE ALL ON FUNCTION stock_v2.require_client_details(),stock_v2.client_ops(text,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.client_ops(text,jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION stock_v2.sale_batch(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid; e uuid; p uuid; s uuid; w uuid; c uuid; n int; locked_count int;
 old stock_v2.command_results%ROWTYPE; line jsonb; r jsonb; rows jsonb:='[]';
 due_date date; price bigint; paid bigint; qty numeric; total numeric:=0; cash numeric:=0; currency_code char(3);
BEGIN
 IF k IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 OR jsonb_typeof(d->'lines') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid checkout'; END IF;
 n:=jsonb_array_length(d->'lines');
 IF n NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Checkout requires 1 to 100 lines'; END IF;
 a:=stock_v2.actor(); e:=(d->>'enterprise_id')::uuid; p:=(d->>'partnership_id')::uuid; s:=(d->>'store_id')::uuid; w:=(d->>'wallet_id')::uuid; c:=(d->>'customer_id')::uuid;
 IF NOT stock_v2.can_store(a,e,s,'sale') OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden checkout' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
 SELECT * INTO old FROM stock_v2.command_results cr WHERE cr.actor_id=a AND cr.request_id=k;
 IF FOUND THEN
  IF old.action<>'sale.batch' OR old.payload IS DISTINCT FROM d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
  RETURN old.result;
 END IF;
 IF n>1 AND c IS NULL THEN RAISE EXCEPTION 'Client obligatoire pour plusieurs articles';END IF;
 IF p IS NOT NULL THEN
  PERFORM 1 FROM stock_v2.partnerships pt WHERE pt.id=p AND pt.status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active partnership required'; END IF;
 END IF;
 SELECT ca.currency INTO STRICT currency_code FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
 IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country='DZ') AND currency_code<>'DZD' THEN RAISE EXCEPTION 'Algerian sale must be DZD cash'; END IF;
 IF c IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.customers cu WHERE cu.id=c AND cu.enterprise_id=e AND NOT cu.walk_in) THEN RAISE EXCEPTION 'Invalid named client'; END IF;
 due_date:=(d->>'due_date')::date;
 IF (SELECT count(DISTINCT (x->>'inventory_id')::uuid) FROM jsonb_array_elements(d->'lines') x)<>n THEN RAISE EXCEPTION 'Duplicate or missing checkout item'; END IF;
 -- Lock all item rows in canonical order before taking wallet locks in the single-sale writer.
 PERFORM 1 FROM stock_v2.inventory iv WHERE iv.id IN (SELECT (x->>'inventory_id')::uuid FROM jsonb_array_elements(d->'lines') x)
 AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available' ORDER BY iv.id FOR UPDATE;
 GET DIAGNOSTICS locked_count=ROW_COUNT;
 IF locked_count<>n THEN RAISE EXCEPTION 'Checkout stock is unavailable or outside this store'; END IF;
 FOR line IN SELECT x FROM jsonb_array_elements(d->'lines') x LOOP
  price:=(line->>'amount_minor')::bigint; paid:=(line->>'paid_minor')::bigint; qty:=(line->>'quantity')::numeric;
  IF price IS NULL OR price<=0 OR paid IS NULL OR paid<0 OR paid>price OR qty IS NULL OR qty<=0 OR qty<>round(qty,3) THEN RAISE EXCEPTION 'Invalid checkout line'; END IF;
  IF (paid<price AND (c IS NULL OR due_date IS NULL)) OR (paid=price AND c IS NULL AND due_date IS NOT NULL) THEN RAISE EXCEPTION 'Named client and due date required for credit'; END IF;
  r:=stock_v2.api('sale.create',jsonb_strip_nulls(jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'wallet_id',w,'customer_id',c,'inventory_id',line->>'inventory_id','quantity',qty,'amount_minor',price,'paid_minor',paid,'due_date',CASE WHEN paid<price THEN due_date END,'warranty',nullif(line->>'warranty',''))),gen_random_uuid());
  rows:=rows||jsonb_build_array(r||jsonb_build_object('inventory_id',line->>'inventory_id','amount_minor',price::text,'paid_minor',paid::text));
  total:=total+price;cash:=cash+paid;
 END LOOP;
 r:=jsonb_build_object('id',k,'currency',currency_code,'total_minor',total::text,'paid_minor',cash::text,'due_minor',(total-cash)::text,'sales',rows);
 INSERT INTO stock_v2.command_results(actor_id,request_id,action,payload,result) VALUES(a,k,'sale.batch',d,r);
 PERFORM stock_v2.log_event(a,e,p,'sale.batch',jsonb_build_object('id',k,'count',n,'total_minor',total::text,'paid_minor',cash::text,'currency',currency_code));
 RETURN r;
END $$;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
  WHEN op IN ('client.search','client.rules','client.save','client.rules.set') THEN stock_v2.client_ops(op,d,k)
  WHEN op='device.commerce' THEN stock_v2.device_detail(d)
  WHEN op='device.specs' THEN stock_v2.device_specs(d,k)
  WHEN op='device.price.set' THEN stock_v2.device_price(d,k)
  WHEN op='partnership.center' THEN stock_v2.partner_center(d,k)
  WHEN op='finance.overview' THEN stock_v2.finance_overview(d,k)
  WHEN op='approvals.inbox' THEN stock_v2.approvals_inbox(d,k)
  WHEN op='sale.batch' THEN stock_v2.sale_batch(d,k)
  WHEN op IN ('inventory','sales') THEN stock_v2.commerce_list(op,d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  WHEN op IN ('recovery.preview','recovery.status') THEN stock_v2.fifo_read(op,d,k)
  WHEN op='recovery.settlement' THEN stock_v2.fifo_settlement_read(d,k)
  WHEN op='invite.accept' THEN stock_v2.accept_invite_or_import(d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
