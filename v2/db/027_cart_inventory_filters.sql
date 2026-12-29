-- One transaction / one currency / one workspace. Existing per-item sale and
-- accounting rules remain the only writer of stock, payments and receivables.
BEGIN;
CREATE FUNCTION stock_v2.sale_batch(d jsonb,k uuid) RETURNS jsonb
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
REVOKE ALL ON FUNCTION stock_v2.sale_batch(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.sale_batch(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION stock_v2.inventory_read(d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid; e uuid; p uuid; s uuid; cursor_id uuid; needle_id uuid; needle text; own boolean; shared boolean; shop boolean; result jsonb;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request';END IF;
 a:=stock_v2.actor();
 IF k IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.command_results WHERE actor_id=a AND request_id=k) THEN RAISE EXCEPTION 'Request ID conflict';END IF;
 e:=(d->>'enterprise_id')::uuid;p:=(d->>'partnership_id')::uuid;s:=(d->>'store_id')::uuid;cursor_id:=(d->>'after')::uuid;needle:=nullif(trim(d->>'search'),'');
 IF needle ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN needle_id:=needle::uuid;END IF;
 own:=stock_v2.is_owner(a,e);shared:=stock_v2.part_owner(a,p);shop:=stock_v2.can_store(a,e,s,'stock') OR stock_v2.can_store(a,e,s,'sale');
 IF p IS NOT NULL THEN
  IF NOT shared AND NOT (stock_v2.can_store(a,e,s,'stock') AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden partnership' USING ERRCODE='42501';END IF;
 ELSIF NOT own AND NOT shop THEN RAISE EXCEPTION 'Forbidden stock' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.id),'[]') INTO result FROM (
  SELECT iv.id,pr.name,pr.category,pr.tracking,
  CASE WHEN own OR shared THEN pr.attributes ELSE coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(CASE WHEN jsonb_typeof(pr.attributes)='object' THEN pr.attributes ELSE '{}' END) WHERE key IN ('brand','model','color','storage','capacity','condition','grade','battery')),'{}') END AS attributes,
  iv.imei,iv.imei2,iv.serial,iv.quantity,iv.remaining,iv.status,iv.lot_id,iv.incident_resolution,iv.commercial_country,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) THEN iv.store_id END AS store_id,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR shared THEN iv.purchase_cost_minor::text END AS purchase_cost_minor,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR shared THEN iv.purchase_currency END AS purchase_currency,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR shared THEN iv.transport_cost_minor::text END AS transport_cost_minor
  FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
  WHERE iv.partnership_id IS NOT DISTINCT FROM p AND (shared OR iv.enterprise_id=e AND (own OR (iv.store_id=s AND shop)))
  AND (needle IS NULL OR iv.imei=needle OR iv.imei2=needle OR iv.serial=needle OR iv.id=needle_id OR position(lower(needle) in lower(pr.name))>0)
  AND (nullif(d->>'status','') IS NULL OR iv.status::text=d->>'status')
  AND (nullif(d->>'commercial_country','') IS NULL OR iv.commercial_country::text=upper(d->>'commercial_country'))
  AND (nullif(d->>'category','') IS NULL OR lower(pr.category)=lower(d->>'category'))
  AND (coalesce((d->>'store_only')::boolean,false)=false OR (iv.enterprise_id=e AND iv.store_id=s))
  AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50
 ) q;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='sale.batch' THEN stock_v2.sale_batch(d,k)
  WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  WHEN op IN ('recovery.preview','recovery.status') THEN stock_v2.fifo_read(op,d,k)
  WHEN op='recovery.settlement' THEN stock_v2.fifo_settlement_read(d,k)
  WHEN op='invite.accept' THEN stock_v2.accept_invite_or_import(d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
