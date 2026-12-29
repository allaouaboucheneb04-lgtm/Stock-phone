BEGIN;
-- Enrich only the rows already authorized and paginated by the existing readers.
CREATE FUNCTION stock_v2.commerce_list(op text,d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rows jsonb; result jsonb; e uuid:=(d->>'enterprise_id')::uuid; a uuid:=stock_v2.actor();
BEGIN
 IF op='inventory' THEN
  rows:=stock_v2.inventory_read(d,k);
  SELECT coalesce(jsonb_agg(x||jsonb_strip_nulls(jsonb_build_object(
   'locked_profit_dzd_minor',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN lr.profit_dzd_minor::text END,
   'locked_cost_dzd_minor',CASE WHEN x->>'purchase_cost_minor' IS NOT NULL THEN lr.cost_dzd_minor::text END,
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
   AND iv.status IN ('available','reserved') AND iv.enterprise_id=e
   AND stock_v2.can_store(a,e,iv.store_id,'sale');
 ELSIF op='sales' THEN
  rows:=stock_v2.api('sales',d,k);
  SELECT coalesce(jsonb_agg(x||jsonb_build_object('devices',(
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',iv.id,'name',pr.name,'imei',iv.imei,'serial',iv.serial) ORDER BY si.id),'[]')
   FROM stock_v2.sale_items si JOIN stock_v2.inventory iv ON iv.id=si.inventory_id
   JOIN stock_v2.products pr ON pr.id=iv.product_id
   WHERE si.sale_id=sa.id AND iv.enterprise_id=e AND iv.partnership_id IS NOT DISTINCT FROM sa.partnership_id
   AND sa.enterprise_id=e AND sa.store_id=(d->>'store_id')::uuid AND stock_v2.can_store(a,e,sa.store_id,'sale')
  )) ORDER BY ord),'[]') INTO result FROM jsonb_array_elements(rows) WITH ORDINALITY r(x,ord)
  JOIN stock_v2.sales sa ON sa.id=(x->>'id')::uuid;
 ELSE RAISE EXCEPTION 'Unknown list'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION stock_v2.commerce_list(text,jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.commerce_list(text,jsonb,uuid) TO authenticated;
-- Owner-only descriptive corrections. No change to identifiers, costs or stock movements.
CREATE FUNCTION stock_v2.device_specs(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid:=stock_v2.actor(); e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 p uuid:=(d->>'partnership_id')::uuid; i uuid:=(d->>'inventory_id')::uuid;
 pr stock_v2.products%ROWTYPE; prior stock_v2.command_results%ROWTYPE;
 prev jsonb; next_specs jsonb; r jsonb;
BEGIN
 IF k IS NULL OR octet_length(d::text)>4096 OR stock_v2.is_owner(a,e) IS NOT TRUE OR
 (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE enterprise_id=e AND partnership_id=p))
 THEN RAISE EXCEPTION 'Accès propriétaire requis' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
 SELECT * INTO prior FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
 IF FOUND THEN
  IF prior.action<>'device.specs' OR prior.payload<>d THEN RAISE EXCEPTION 'Request ID conflict';END IF;
  RETURN prior.result;
 END IF;
 SELECT product.* INTO STRICT pr FROM stock_v2.inventory iv JOIN stock_v2.products product ON product.id=iv.product_id
 WHERE iv.id=i AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p
 AND product.tracking='serial' AND iv.status IN ('available','reserved') FOR UPDATE OF iv,product;
 IF EXISTS(SELECT 1 FROM stock_v2.inventory WHERE product_id=pr.id AND id<>i)
 THEN RAISE EXCEPTION 'Référence partagée, correction individuelle impossible';END IF;
 prev:=jsonb_build_object('name',pr.name,'color',coalesce(pr.attributes->>'color',''),'storage',coalesce(pr.attributes->>'storage',''));
 IF d->'previous' IS DISTINCT FROM prev THEN RAISE EXCEPTION 'Actualise la fiche.';END IF;
 next_specs:=jsonb_build_object('name',trim(d->>'name'),'color',trim(coalesce(d->>'color','')),'storage',trim(coalesce(d->>'storage','')));
 IF coalesce(length(next_specs->>'name'),0) NOT BETWEEN 1 AND 150 OR length(next_specs->>'color')>60 OR length(next_specs->>'storage')>60 OR coalesce(length(trim(d->>'reason')),0)<1 THEN RAISE EXCEPTION 'Vérifie la fiche et le motif';END IF;
 UPDATE stock_v2.products SET name=next_specs->>'name',attributes=attributes||(next_specs-'name') WHERE id=pr.id;
 r:=jsonb_build_object('id',i,'specs',next_specs,'reason',d->>'reason');
 INSERT INTO stock_v2.audit_log(enterprise_id,partnership_id,actor_id,operation,old_value,new_value)
 VALUES(e,p,a,'device.specs',prev,r);
 INSERT INTO stock_v2.command_results VALUES(a,k,'device.specs',d,r,now());
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION stock_v2.device_specs(jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.device_specs(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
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
