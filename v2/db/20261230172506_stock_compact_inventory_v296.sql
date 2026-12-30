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
 st.name store_name,st.country store_country,lt.reference lot_reference,
 jsonb_build_array(pr.name,pr.category,coalesce(pr.attributes->>'storage',pr.attributes->>'capacity',''),coalesce(pr.attributes->>'color','')) group_key
 FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
 LEFT JOIN stock_v2.stores st ON st.id=iv.store_id LEFT JOIN stock_v2.lots lt ON lt.id=iv.lot_id AND lt.partnership_id=iv.partnership_id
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
 'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'category',v.category,'tracking',v.tracking,'attributes',v.attributes,'imei',v.imei,'imei2',v.imei2,'serial',v.serial,'quantity',v.quantity,'remaining',v.remaining,'status',v.status,'lot_id',v.lot_id,'incident_resolution',v.incident_resolution,'commercial_country',v.commercial_country,'store_id',CASE WHEN stock_v2.is_owner(a,v.enterprise_id) THEN v.store_id END,'store_name',v.store_name,'store_country',v.store_country,'group_key',v.group_key,'entered_at',v.created_at,'lot_reference',v.lot_reference,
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
 SELECT iv.*,pr.name,pr.category,pr.tracking,pr.attributes,st.name store_name,st.country store_country,st.enterprise_name,pa.name partner_name,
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
 FROM stock_v2.sales sa JOIN own_shops st ON st.id=sa.store_id LEFT JOIN stock_v2.partnerships pa ON pa.id=sa.partnership_id
 WHERE sa.cancelled_at IS NULL AND (sa.partnership_id IN (SELECT id FROM shared) OR sa.partnership_id IS NULL AND sa.enterprise_id IN (SELECT id FROM owned) OR st.sale_access)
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
 'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'tracking',v.tracking,'status',v.status,'remaining',v.remaining,'quantity',v.quantity,'store_id',v.store_id,'store_name',v.store_name,'store_country',v.store_country,'enterprise_id',v.enterprise_id,'enterprise_name',v.enterprise_name,'partnership_id',CASE WHEN v.financial OR v.operational THEN v.partnership_id END,'partner_name',CASE WHEN v.financial THEN v.partner_name END,'can_sell',v.can_sell,'can_open',v.financial AND v.enterprise_id IN (SELECT id FROM owned) OR v.operational AND (v.partnership_id IS NULL OR stock_v2.can_store(a,v.enterprise_id,v.store_id,'stock')),'financial',v.financial,'group_key',CASE WHEN stock_view THEN v.group_key END,'purchase_cost_minor',CASE WHEN stock_view AND v.financial THEN v.purchase_cost_minor::text END,'purchase_currency',CASE WHEN stock_view AND v.financial THEN v.purchase_currency END,'transport_cost_minor',CASE WHEN stock_view AND v.financial THEN v.transport_cost_minor::text END,'transport_currency',CASE WHEN stock_view AND v.financial THEN v.transport_currency END,'rate',CASE WHEN stock_view AND v.financial THEN (SELECT rate::text FROM rates rt WHERE rt.p=v.partnership_id) END,'imei',CASE WHEN v.financial OR v.operational THEN v.imei END,'color',v.attributes->>'color','storage',coalesce(v.attributes->>'storage',v.attributes->>'capacity'),'grade',coalesce(v.attributes->>'grade',v.attributes->>'condition'),'price_minor',dp.amount_minor::text,'price_currency',dp.currency,'cost_cad',val.cad::text,'cost_dzd',val.dzd::text) ORDER BY v.id),'[]') FROM (SELECT * FROM pg ORDER BY id LIMIT 50)v LEFT JOIN vals val ON val.id=v.id LEFT JOIN stock_v2.device_prices dp ON dp.inventory_id=v.id AND dp.enterprise_id=v.enterprise_id AND dp.store_id=v.store_id AND dp.partnership_id IS NOT DISTINCT FROM v.partnership_id AND dp.currency=CASE v.store_country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END),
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
