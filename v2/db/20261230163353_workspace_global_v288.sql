
CREATE OR REPLACE FUNCTION stock_v2.workspace_read(d jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO pg_catalog AS $fn$
DECLARE a uuid:=stock_v2.actor(); mode text:=coalesce(d->>'mode','global'); e uuid:=nullif(d->>'enterprise_id','')::uuid; p uuid:=nullif(d->>'partnership_id','')::uuid; s uuid:=nullif(d->>'store_id','')::uuid; cursor_id uuid:=nullif(d->>'after','')::uuid; needle text:=lower(trim(coalesce(d->>'search',''))); filter_status text:=coalesce(d->>'status','available'); r jsonb;
BEGIN
 IF mode NOT IN ('global','store','partner','personal') OR filter_status NOT IN ('all','available','reserved','transit','sold','incident','returned','draft') OR length(needle)>160 THEN RAISE EXCEPTION 'Invalid workspace filters'; END IF;
 WITH owned AS MATERIALIZED (SELECT enterprise_id id FROM stock_v2.memberships WHERE account_id=a AND role='owner' AND revoked_at IS NULL),
 shared AS MATERIALIZED (SELECT DISTINCT pp.partnership_id id FROM stock_v2.partnership_parties pp JOIN owned o ON o.id=pp.enterprise_id),
 own_shops AS MATERIALIZED (
 SELECT st.id,st.enterprise_id,st.name,st.country,en.name enterprise_name,
 stock_v2.can_store(a,st.enterprise_id,st.id,'stock') stock_access,stock_v2.can_store(a,st.enterprise_id,st.id,'sale') sale_access,
 (st.enterprise_id IN (SELECT id FROM owned) OR EXISTS(SELECT 1 FROM stock_v2.memberships m JOIN stock_v2.store_permissions sp ON sp.enterprise_id=m.enterprise_id AND sp.account_id=m.account_id WHERE m.account_id=a AND m.enterprise_id=st.enterprise_id AND m.revoked_at IS NULL AND (sp.permission IN ('stock','sale') OR sp.permission='lookup' AND sp.store_id=st.id))) lookup_access
 FROM stock_v2.stores st JOIN stock_v2.enterprises en ON en.id=st.enterprise_id
 ), scoped AS MATERIALIZED (
 SELECT iv.*,pr.name,pr.category,pr.tracking,pr.attributes,st.name store_name,st.country store_country,st.enterprise_name,pa.name partner_name,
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
 SELECT * FROM scoped v WHERE (financial OR operational OR status='available' AND remaining>0)
 AND (filter_status='all' OR status=filter_status) AND (status<>'available' OR remaining>0)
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
 wallets AS MATERIALIZED (
 SELECT w.id,w.name,w.currency,w.balance,w.enterprise_id,w.partnership_id,en.name enterprise_name,pa.name partner_name FROM stock_v2.cash_accounts w JOIN stock_v2.enterprises en ON en.id=w.enterprise_id LEFT JOIN stock_v2.partnerships pa ON pa.id=w.partnership_id
 WHERE (w.partnership_id IS NULL AND w.enterprise_id IN (SELECT id FROM owned) OR w.partnership_id IN (SELECT id FROM shared))
 AND (e IS NULL OR w.enterprise_id=e) AND (p IS NULL OR w.partnership_id=p) AND (s IS NULL OR w.enterprise_id=(SELECT enterprise_id FROM own_shops WHERE id=s))
 AND (mode<>'personal' OR w.partnership_id IS NULL) AND (mode<>'partner' OR w.partnership_id IS NOT NULL)
 ), sales AS MATERIALIZED (
 SELECT sa.id,sa.currency,sa.created_at,sa.enterprise_id,sa.store_id,sa.partnership_id,st.name store_name,pa.name partner_name,
 stock_v2.sale_amount(sa.id,coalesce((SELECT sum(si.amount_minor) FROM stock_v2.sale_items si WHERE si.sale_id=sa.id),0)::bigint) amount,
 coalesce((SELECT sum(py.amount_minor) FROM stock_v2.payments py WHERE py.sale_id=sa.id),0) paid,
 coalesce((SELECT sum(cw.amount_minor) FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0) written,
 (SELECT string_agg(pr.name,' · ') FROM stock_v2.sale_items si JOIN stock_v2.inventory iv ON iv.id=si.inventory_id JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE si.sale_id=sa.id) product
 FROM stock_v2.sales sa JOIN own_shops st ON st.id=sa.store_id LEFT JOIN stock_v2.partnerships pa ON pa.id=sa.partnership_id
 WHERE sa.cancelled_at IS NULL AND (sa.partnership_id IN (SELECT id FROM shared) OR sa.partnership_id IS NULL AND sa.enterprise_id IN (SELECT id FROM owned))
 AND (e IS NULL OR sa.enterprise_id=e) AND (p IS NULL OR sa.partnership_id=p) AND (s IS NULL OR sa.store_id=s) AND (mode<>'personal' OR sa.partnership_id IS NULL) AND (mode<>'partner' OR sa.partnership_id IS NOT NULL)
 ), lots AS MATERIALIZED (
 SELECT lt.id,lt.reference,lt.status,lt.created_at,lt.partnership_id,lt.source_enterprise_id,lt.destination_enterprise_id,pa.name partner_name,lc.profit_dzd_minor
 FROM stock_v2.lots lt JOIN shared sh ON sh.id=lt.partnership_id JOIN stock_v2.partnerships pa ON pa.id=lt.partnership_id LEFT JOIN stock_v2.lot_closures lc ON lc.lot_id=lt.id
 WHERE mode<>'personal' AND (p IS NULL OR lt.partnership_id=p) AND (e IS NULL OR e IN (lt.source_enterprise_id,lt.destination_enterprise_id)) AND (s IS NULL OR EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.store_id=s))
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
 'stores',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.enterprise_name,x.name),'[]') FROM (SELECT DISTINCT st.id,st.name,st.country,st.enterprise_id,st.enterprise_name FROM own_shops st WHERE st.lookup_access OR st.stock_access OR st.sale_access OR EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.store_id=st.id AND iv.partnership_id IN (SELECT id FROM shared))) x),
 'partners',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',pa.id,'name',pa.name) ORDER BY pa.name),'[]') FROM stock_v2.partnerships pa WHERE pa.id IN (SELECT id FROM shared)),
 'count',(SELECT count(*) FROM filtered),'quantity',(SELECT coalesce(sum(CASE WHEN status='sold' THEN quantity ELSE remaining END),0) FROM filtered),
 'has_more',(SELECT count(*)>50 FROM pg),
 'valuation',jsonb_build_object('count',(SELECT count(*) FROM filtered WHERE financial AND remaining>0 AND status IN ('available','reserved','transit','incident')),
 'missing_dzd',(SELECT count(*) FROM vals WHERE dzd IS NULL),'missing_cad',(SELECT count(*) FROM vals WHERE cad IS NULL),
 'dzd',(SELECT CASE WHEN count(*) FILTER(WHERE dzd IS NULL)=0 THEN round(coalesce(sum(dzd),0))::text END FROM vals),
 'cad',(SELECT CASE WHEN count(*) FILTER(WHERE cad IS NULL)=0 THEN round(coalesce(sum(cad),0))::text END FROM vals),
 'native',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT currency,round(sum(amount))::text amount_minor FROM costs GROUP BY currency)x)),
 'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'tracking',v.tracking,'status',v.status,'remaining',v.remaining,'quantity',v.quantity,'store_id',v.store_id,'store_name',v.store_name,'store_country',v.store_country,'enterprise_id',v.enterprise_id,'enterprise_name',v.enterprise_name,'partnership_id',CASE WHEN v.financial OR v.operational THEN v.partnership_id END,'partner_name',CASE WHEN v.financial THEN v.partner_name END,'can_sell',v.can_sell,'can_open',v.financial AND v.enterprise_id IN (SELECT id FROM owned) OR v.operational AND (v.partnership_id IS NULL OR stock_v2.can_store(a,v.enterprise_id,v.store_id,'stock')),'financial',v.financial,'imei',CASE WHEN v.financial OR v.operational THEN v.imei END,'color',v.attributes->>'color','storage',coalesce(v.attributes->>'storage',v.attributes->>'capacity'),'grade',coalesce(v.attributes->>'grade',v.attributes->>'condition'),'price_minor',dp.amount_minor::text,'price_currency',dp.currency,'cost_cad',val.cad::text,'cost_dzd',val.dzd::text) ORDER BY v.id),'[]') FROM (SELECT * FROM pg ORDER BY id LIMIT 50)v LEFT JOIN vals val ON val.id=v.id LEFT JOIN stock_v2.device_prices dp ON dp.inventory_id=v.id AND dp.enterprise_id=v.enterprise_id AND dp.store_id=v.store_id AND dp.partnership_id IS NOT DISTINCT FROM v.partnership_id AND dp.currency=CASE v.store_country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END),
 'wallets',(SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.enterprise_name,w.name),'[]') FROM wallets w),
 'cash_totals',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT currency,sum(balance)::text amount_minor FROM wallets GROUP BY currency)x),
 'sales_totals',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT currency,count(*) count,sum(amount)::text amount_minor,sum(paid)::text paid_minor,sum(greatest(amount-paid-written,0))::text due_minor FROM sales GROUP BY currency)x),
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
END $fn$;
REVOKE ALL ON FUNCTION stock_v2.workspace_read(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION stock_v2.workspace_checkout(op text,d jsonb,k uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO pg_catalog AS $fn$
DECLARE a uuid:=stock_v2.actor(); e uuid; s uuid; cur text; n int; found_count int; g record; item record; w uuid; c uuid; result jsonb; res jsonb; rows jsonb:='[]'; total numeric:=0; prior stock_v2.command_results%ROWTYPE; price bigint; due date; pay bigint; line jsonb;
BEGIN
 IF jsonb_typeof(d->'lines') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid checkout lines'; END IF;
 n:=jsonb_array_length(d->'lines');
 IF n NOT BETWEEN 1 AND 100 OR (SELECT count(DISTINCT (x->>'inventory_id')::uuid) FROM jsonb_array_elements(d->'lines') x)<>n THEN RAISE EXCEPTION 'Invalid checkout items'; END IF;
 IF op='workspace.checkout' THEN
 IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
 SELECT * INTO prior FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
 IF FOUND THEN
 IF prior.action<>op OR prior.payload<>d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
 IF NOT stock_v2.can_store(a,(prior.result->>'enterprise_id')::uuid,(prior.result->>'store_id')::uuid,'sale') THEN RAISE EXCEPTION 'Access revoked' USING ERRCODE='42501'; END IF;
 RETURN prior.result;
 END IF;
 END IF;
 SELECT iv.enterprise_id,iv.store_id,CASE st.country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END INTO e,s,cur FROM stock_v2.inventory iv JOIN stock_v2.stores st ON st.id=iv.store_id WHERE iv.id=(d->'lines'->0->>'inventory_id')::uuid;
 IF e IS NULL OR s IS NULL OR cur IS NULL OR NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden store' USING ERRCODE='42501'; END IF;
 -- Acquire all partnership locks before any inventory or cash rows, as in sale.batch.
 IF op='workspace.checkout' THEN PERFORM 1 FROM stock_v2.partnerships pa WHERE pa.id IN (SELECT iv.partnership_id FROM stock_v2.inventory iv WHERE iv.id IN (SELECT (x->>'inventory_id')::uuid FROM jsonb_array_elements(d->'lines') x)) ORDER BY pa.id FOR UPDATE; END IF;
 FOR item IN SELECT iv.*,pr.tracking,pa.status partner_status FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id LEFT JOIN stock_v2.partnerships pa ON pa.id=iv.partnership_id WHERE iv.id IN (SELECT (x->>'inventory_id')::uuid FROM jsonb_array_elements(d->'lines') x) LOOP
 IF item.enterprise_id<>e OR item.store_id IS DISTINCT FROM s OR item.status<>'available' OR item.remaining<1 OR item.tracking<>'serial' OR (item.partnership_id IS NOT NULL AND (item.partner_status IS DISTINCT FROM 'active' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=item.partnership_id AND pp.enterprise_id=e))) THEN RAISE EXCEPTION 'Articles indisponibles ou magasins différents'; END IF;
 END LOOP;
 SELECT count(*) INTO found_count FROM stock_v2.inventory iv WHERE iv.id IN (SELECT (x->>'inventory_id')::uuid FROM jsonb_array_elements(d->'lines') x);
 IF found_count<>n THEN RAISE EXCEPTION 'Stock introuvable'; END IF;
 IF op='workspace.checkout.options' THEN
 RETURN jsonb_build_object('enterprise_id',e,'store_id',s,'currency',cur,'owner',stock_v2.is_owner(a,e),
 'groups',(SELECT coalesce(jsonb_agg(jsonb_build_object('partnership_id',p.id,'name',coalesce(pa.name,'Stock personnel'),'wallets',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',ca.id,'name',ca.name) ORDER BY ca.name),'[]') FROM stock_v2.cash_accounts ca WHERE ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p.id AND ca.currency=cur))),'[]') FROM (SELECT DISTINCT iv.partnership_id id FROM stock_v2.inventory iv WHERE iv.id IN (SELECT (x->>'inventory_id')::uuid FROM jsonb_array_elements(d->'lines') x))p LEFT JOIN stock_v2.partnerships pa ON pa.id=p.id));
 END IF;
 IF op<>'workspace.checkout' THEN RAISE EXCEPTION 'Invalid operation'; END IF;
 c:=nullif(d->>'customer_id','')::uuid;due:=nullif(d->>'due_date','')::date;
 IF (n>1 OR due IS NOT NULL) AND c IS NULL THEN RAISE EXCEPTION 'Client obligatoire'; END IF;
 IF c IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.customers cu WHERE cu.id=c AND cu.enterprise_id=e AND NOT cu.walk_in) THEN RAISE EXCEPTION 'Client invalide'; END IF;
 PERFORM 1 FROM stock_v2.inventory iv WHERE iv.id IN (SELECT (x->>'inventory_id')::uuid FROM jsonb_array_elements(d->'lines') x) ORDER BY iv.id FOR UPDATE;
 -- Validate all lines before writing any sale; sale_batch rechecks stock and scope under locks.
 FOR line IN SELECT x FROM jsonb_array_elements(d->'lines') x LOOP
 SELECT iv.* INTO item FROM stock_v2.inventory iv WHERE iv.id=(line->>'inventory_id')::uuid;
 price:=(line->>'amount_minor')::bigint;pay:=(line->>'paid_minor')::bigint;
 IF price IS NULL OR price<=0 OR pay IS NULL OR pay<0 OR pay>price OR (pay<price AND (c IS NULL OR due IS NULL)) THEN RAISE EXCEPTION 'Prix ou paiement invalide'; END IF;
 IF NOT stock_v2.is_owner(a,e) AND NOT EXISTS(SELECT 1 FROM stock_v2.device_prices dp WHERE dp.inventory_id=item.id AND dp.enterprise_id=e AND dp.store_id=s AND dp.partnership_id IS NOT DISTINCT FROM item.partnership_id AND dp.currency=cur AND dp.amount_minor=price) THEN RAISE EXCEPTION 'Un prix de vente autorisé est nécessaire'; END IF;
 w:=nullif(line->>'wallet_id','')::uuid;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM item.partnership_id AND ca.currency=cur) THEN RAISE EXCEPTION 'Caisse incompatible'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(d->'lines') x JOIN stock_v2.inventory iv ON iv.id=(x->>'inventory_id')::uuid GROUP BY iv.partnership_id HAVING count(DISTINCT x->>'wallet_id')>1) THEN RAISE EXCEPTION 'Une caisse par espace'; END IF;
 FOR g IN SELECT iv.partnership_id p,(x->>'wallet_id')::uuid wallet,jsonb_agg(jsonb_build_object('inventory_id',iv.id,'quantity',1,'amount_minor',x->>'amount_minor','paid_minor',x->>'paid_minor') ORDER BY iv.id) lines FROM jsonb_array_elements(d->'lines') x JOIN stock_v2.inventory iv ON iv.id=(x->>'inventory_id')::uuid GROUP BY iv.partnership_id,(x->>'wallet_id')::uuid ORDER BY iv.partnership_id NULLS FIRST LOOP
 res:=stock_v2.sale_batch(jsonb_strip_nulls(jsonb_build_object('enterprise_id',e,'store_id',s,'partnership_id',g.p,'wallet_id',g.wallet,'customer_id',c,'due_date',due,'lines',g.lines)),gen_random_uuid());
 rows:=rows||(res->'sales');total:=total+(res->>'total_minor')::numeric;
 END LOOP;
 SELECT sum((x->>'paid_minor')::numeric) INTO pay FROM jsonb_array_elements(d->'lines') x;
 result:=jsonb_build_object('id',k,'enterprise_id',e,'store_id',s,'currency',cur,'total_minor',total::text,'paid_minor',pay::text,'due_minor',(total-pay)::text,'sales',rows,'created_at',now(),'product',n||' téléphone(s)');
 INSERT INTO stock_v2.command_results(actor_id,request_id,action,payload,result) VALUES(a,k,op,d,result);
 PERFORM stock_v2.log_event(a,e,NULL,op,jsonb_build_object('id',k,'count',n,'currency',cur,'total_minor',total::text,'paid_minor',pay::text));
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION stock_v2.workspace_checkout(text,jsonb,uuid) FROM PUBLIC,anon,authenticated;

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
DO $patch$ DECLARE src text; BEGIN SELECT pg_get_functiondef('stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure) INTO src; IF position($old$value NOT IN ('stock','sale','receive','customers')$old$ in src)=0 THEN RAISE EXCEPTION 'Unexpected employee permission function'; END IF; EXECUTE replace(src,$old$value NOT IN ('stock','sale','receive','customers')$old$,$new$value NOT IN ('stock','sale','receive','customers','lookup')$new$); END $patch$;
CREATE OR REPLACE FUNCTION stock_v2.partner_can_sell(a uuid, e uuid, s uuid, p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT EXISTS(SELECT 1 FROM stock_v2.partnerships pt JOIN stock_v2.partnership_parties pp ON pp.partnership_id=pt.id
 JOIN stock_v2.stores st ON st.enterprise_id=pp.enterprise_id
 WHERE pt.id=p AND pt.status='active' AND pp.enterprise_id=e AND st.id=s AND stock_v2.part_owner(a,p) AND stock_v2.is_owner(a,e))
$function$
;

DO $test$
DECLARE owner_id uuid; worker_id uuid; outsider_id uuid; en uuid; other_en uuid; s1 uuid; s2 uuid; s3 uuid; pr uuid; pr2 uuid; i1 uuid; i2 uuid; i3 uuid; w1 uuid; pa uuid; r jsonb; req uuid:=gen_random_uuid(); auth_owner jsonb; auth_worker jsonb; auth_other jsonb; rejected boolean:=false; checkout_d jsonb; before_balance bigint;
BEGIN
 BEGIN
 auth_owner:=jsonb_build_object('role','authenticated','sub','workspace88-owner-'||req,'iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e','email_verified',true,'email','workspace88-owner-'||req||'@example.invalid');
 auth_worker:=auth_owner||jsonb_build_object('sub','workspace88-worker-'||req,'email','workspace88-worker-'||req||'@example.invalid');
 auth_other:=auth_owner||jsonb_build_object('sub','workspace88-other-'||req,'email','workspace88-other-'||req||'@example.invalid');
 PERFORM set_config('request.jwt.claims',auth_owner::text,true);owner_id:=stock_v2.actor();
 PERFORM set_config('request.jwt.claims',auth_worker::text,true);worker_id:=stock_v2.actor();
 PERFORM set_config('request.jwt.claims',auth_other::text,true);outsider_id:=stock_v2.actor();
 INSERT INTO stock_v2.enterprises(name) VALUES('TEST workspace owner') RETURNING id INTO en;
 INSERT INTO stock_v2.enterprises(name) VALUES('TEST workspace outsider') RETURNING id INTO other_en;
 INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(en,owner_id,'owner'),(en,worker_id,'employee'),(other_en,outsider_id,'owner');
 INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(en,'TEST shop A','DZ') RETURNING id INTO s1;
 INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(en,'TEST shop B','DZ') RETURNING id INTO s2;
 INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(other_en,'TEST shop C','DZ') RETURNING id INTO s3;
 INSERT INTO stock_v2.store_permissions VALUES(en,s1,worker_id,'stock'),(en,s1,worker_id,'sale');
 INSERT INTO stock_v2.products(enterprise_id,category,name,tracking) VALUES(en,'phone','TEST phone','serial') RETURNING id INTO pr;
 INSERT INTO stock_v2.products(enterprise_id,category,name,tracking) VALUES(other_en,'phone','TEST outsider phone','serial') RETURNING id INTO pr2;
 INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,serial,quantity,remaining,purchase_currency,purchase_cost_minor,status,commercial_country) VALUES(en,pr,s1,'test1-'||req,1,1,'DZD',10000,'available','DZ') RETURNING id INTO i1;
 INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,serial,quantity,remaining,purchase_currency,purchase_cost_minor,status,commercial_country) VALUES(en,pr,s2,'test2-'||req,1,1,'CAD',20000,'available','DZ') RETURNING id INTO i2;
 INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,serial,quantity,remaining,purchase_currency,purchase_cost_minor,status,commercial_country) VALUES(other_en,pr2,s3,'test3-'||req,1,1,'DZD',30000,'available','DZ') RETURNING id INTO i3;
 INSERT INTO stock_v2.cash_accounts(enterprise_id,name,currency,balance) VALUES(en,'TEST caisse','DZD',1000) RETURNING id INTO w1;
 INSERT INTO stock_v2.device_prices VALUES(i1,en,s1,NULL,'DZD',25000,gen_random_uuid());
 PERFORM set_config('request.jwt.claims',auth_owner::text,true);
 r:=stock_v2.api('workspace.read','{}',NULL);
 IF (r->>'count')::int<>2 OR (r->'valuation'->>'missing_dzd')::int<>1 OR (r->'valuation'->>'missing_cad')::int<>1 OR (r->'cash_totals'->0->>'amount_minor')::int<>1000 THEN RAISE EXCEPTION 'Owner aggregate mismatch: %',r; END IF;
 r:=stock_v2.api('workspace.read',jsonb_build_object('mode','store','store_id',s1),NULL);
 IF (r->>'count')::int<>1 OR r->'valuation'->>'dzd'<>'10000' THEN RAISE EXCEPTION 'Store filter mismatch: %',r; END IF;
 PERFORM set_config('request.jwt.claims',auth_worker::text,true);
 r:=stock_v2.api('workspace.read','{}',NULL);
 IF (r->>'count')::int<>2 OR (r->>'financial')::boolean OR jsonb_array_length(r->'wallets')<>0 OR jsonb_array_length(r->'sales')<>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(r->'rows') x WHERE (x->>'id')::uuid=i2 AND ((x->>'can_sell')::boolean OR (x->>'can_open')::boolean OR x->>'imei' IS NOT NULL OR x->>'cost_cad' IS NOT NULL)) THEN RAISE EXCEPTION 'Employee permission mismatch: %',r; END IF;
 BEGIN PERFORM stock_v2.api('workspace.checkout.options',jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('inventory_id',i2))),NULL); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Remote checkout not rejected'; END IF;
 checkout_d:=jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('inventory_id',i1,'amount_minor',25000,'paid_minor',25000,'wallet_id',w1)));
 r:=stock_v2.api('workspace.checkout.options',checkout_d,NULL);
 IF r->>'store_id'<>s1::text OR r->>'currency'<>'DZD' THEN RAISE EXCEPTION 'Checkout options mismatch'; END IF;
 PERFORM set_config('request.jwt.claims',auth_owner::text,true);
 r:=stock_v2.api('workspace.checkout',checkout_d,req);
 IF r->>'total_minor'<>'25000' OR (SELECT balance FROM stock_v2.cash_accounts WHERE id=w1)<>26000 OR (SELECT remaining FROM stock_v2.inventory WHERE id=i1)<>0 THEN RAISE EXCEPTION 'Checkout posting mismatch: %',r; END IF;
 IF stock_v2.api('workspace.checkout',checkout_d,req) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Replay mismatch'; END IF;
 r:=stock_v2.api('workspace.read','{}',NULL);
 IF (r->>'count')::int<>1 OR (r->'sales_totals'->0->>'paid_minor')::int<>25000 THEN RAISE EXCEPTION 'Post-sale aggregate mismatch: %',r; END IF;
 PERFORM set_config('request.jwt.claims',auth_other::text,true);
 r:=stock_v2.api('workspace.read','{}',NULL);
 IF (r->>'count')::int<>1 OR (r->'rows'->0->>'id')<>i3::text THEN RAISE EXCEPTION 'Cross-tenant data leak'; END IF;
 RAISE EXCEPTION 'rollback workspace fixtures' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;

DO $test$
DECLARE a uuid;b uuid; en uuid; en2 uuid; s uuid; s2 uuid; pr uuid; pr2 uuid; p uuid; i1 uuid; i2 uuid; w1 uuid; w2 uuid; c uuid; r jsonb; q jsonb;k uuid:=gen_random_uuid(); claims jsonb; denied boolean:=false;
BEGIN
 BEGIN
 claims:=jsonb_build_object('role','authenticated','sub','ws88-mixed-'||k,'iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e','email_verified',true,'email','ws88-mixed-'||k||'@example.invalid');
 PERFORM set_config('request.jwt.claims',claims::text,true);a:=stock_v2.actor();
 INSERT INTO stock_v2.accounts(firebase_uid,email) VALUES('ws88-other-'||k,'ws88-other-'||k||'@example.invalid') RETURNING id INTO b;
 INSERT INTO stock_v2.enterprises(name) VALUES('TEST mixed A') RETURNING id INTO en;
 INSERT INTO stock_v2.enterprises(name) VALUES('TEST mixed B') RETURNING id INTO en2;
 INSERT INTO stock_v2.memberships VALUES(en,a,'owner',NULL),(en2,b,'owner',NULL);
 INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(en,'TEST mixed shop','DZ') RETURNING id INTO s;
 INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(en2,'TEST other shop','DZ') RETURNING id INTO s2;
 INSERT INTO stock_v2.partnerships(name,currency,status) VALUES('TEST mixed shared','DZD','active') RETURNING id INTO p;
 INSERT INTO stock_v2.partnership_parties VALUES(p,en),(p,en2);
 INSERT INTO stock_v2.products(enterprise_id,category,name,tracking) VALUES(en,'phone','TEST mixed personal','serial') RETURNING id INTO pr;
 INSERT INTO stock_v2.products(enterprise_id,partnership_id,category,name,tracking) VALUES(en,p,'phone','TEST mixed shared','serial') RETURNING id INTO pr2;
 INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,serial,quantity,remaining,purchase_currency,purchase_cost_minor,status,commercial_country) VALUES(en,pr,s,'mix1-'||k,1,1,'DZD',10000,'available','DZ') RETURNING id INTO i1;
 INSERT INTO stock_v2.inventory(enterprise_id,partnership_id,product_id,store_id,serial,quantity,remaining,purchase_currency,purchase_cost_minor,status,commercial_country) VALUES(en,p,pr2,s,'mix2-'||k,1,1,'DZD',20000,'available','DZ') RETURNING id INTO i2;
 INSERT INTO stock_v2.cash_accounts(enterprise_id,name,currency,balance) VALUES(en,'TEST personal','DZD',0) RETURNING id INTO w1;
 INSERT INTO stock_v2.cash_accounts(enterprise_id,partnership_id,name,currency,balance) VALUES(en,p,'TEST shared','DZD',0) RETURNING id INTO w2;
 INSERT INTO stock_v2.customers(enterprise_id,name,contact,walk_in) VALUES(en,'TEST client','{}',false) RETURNING id INTO c;
 IF stock_v2.partner_can_sell(a,en2,s2,p) THEN RAISE EXCEPTION 'Partner remote action exposed'; END IF;
 r:=stock_v2.api('workspace.read',jsonb_build_object('mode','partner','partnership_id',p),NULL);
 IF (r->>'count')::int<>1 OR (r->'rows'->0->>'id')<>i2::text THEN RAISE EXCEPTION 'Partner filter mismatch: %',r; END IF;
 q:=jsonb_build_object('customer_id',c,'due_date',current_date+7,'lines',jsonb_build_array(jsonb_build_object('inventory_id',i1,'amount_minor',20000,'paid_minor',10000,'wallet_id',w1),jsonb_build_object('inventory_id',i2,'amount_minor',40000,'paid_minor',20000,'wallet_id',w2)));
 r:=stock_v2.api('workspace.checkout.options',q,NULL);
 IF jsonb_array_length(r->'groups')<>2 THEN RAISE EXCEPTION 'Incorrect wallet groups'; END IF;
 r:=stock_v2.api('workspace.checkout',q,k);
 IF r->>'total_minor'<>'60000' OR r->>'paid_minor'<>'30000' OR r->>'due_minor'<>'30000' OR jsonb_array_length(r->'sales')<>2 OR (SELECT balance FROM stock_v2.cash_accounts WHERE id=w1)<>10000 OR (SELECT balance FROM stock_v2.cash_accounts WHERE id=w2)<>20000 THEN RAISE EXCEPTION 'Mixed sale posting mismatch: %',r; END IF;
 r:=stock_v2.api('workspace.read','{}',NULL);
 IF (r->'sales_totals'->0->>'due_minor')::bigint<>30000 OR (r->'cash_totals'->0->>'amount_minor')::bigint<>30000 THEN RAISE EXCEPTION 'Mixed totals mismatch: %',r; END IF;
 RAISE EXCEPTION 'rollback mixed test' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;