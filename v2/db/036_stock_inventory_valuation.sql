-- Stock inventory only. Requires the deployed Stock Phone V2 schema incl. confirmed capital rate functions.
CREATE OR REPLACE FUNCTION stock_v2.stock_inventory_dashboard(d jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $fn$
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
 groups AS (
 SELECT group_key,count(*) count,sum(display_quantity) quantity,coalesce(sum(remaining) FILTER(WHERE in_stock),0) stock_quantity,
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
END $fn$;
REVOKE ALL ON FUNCTION stock_v2.stock_inventory_dashboard(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION stock_v2.stock_inventory_dashboard(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text, d jsonb DEFAULT '{}'::jsonb, k uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
  WHEN op='stock.inventory' THEN stock_v2.stock_inventory_dashboard(d)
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
$function$
;