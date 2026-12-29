BEGIN;
-- Separate from cost, deposits and ledger. A move to a different scope never carries a price across.
CREATE TABLE stock_v2.device_prices(
 inventory_id uuid PRIMARY KEY REFERENCES stock_v2.inventory(id),
 enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 store_id uuid NOT NULL REFERENCES stock_v2.stores(id),
 partnership_id uuid REFERENCES stock_v2.partnerships(id),
 currency text NOT NULL CHECK(currency IN ('DZD','CAD')),
 amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 1 AND 99999999999999),
 revision uuid NOT NULL
);
ALTER TABLE stock_v2.device_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.device_prices FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION stock_v2.device_price(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid:=stock_v2.actor(); e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 p uuid:=(d->>'partnership_id')::uuid; i uuid:=(d->>'inventory_id')::uuid;
 cur text; old_price jsonb; r jsonb; prior stock_v2.command_results%ROWTYPE;
BEGIN
 IF k IS NULL OR octet_length(d::text)>4096 OR NOT stock_v2.is_owner(a,e) THEN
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
CREATE FUNCTION stock_v2.device_detail(d jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE detail jsonb; price jsonb;
BEGIN
 detail:=stock_v2.device_commerce(d);
 SELECT jsonb_build_object('amount_minor',dp.amount_minor::text,'currency',dp.currency,'revision',dp.revision)
 INTO price FROM stock_v2.device_prices dp JOIN stock_v2.stores st ON st.id=dp.store_id
 WHERE dp.inventory_id=(d->>'inventory_id')::uuid AND dp.enterprise_id=(d->>'enterprise_id')::uuid
 AND dp.store_id=(d->>'store_id')::uuid AND dp.partnership_id IS NOT DISTINCT FROM (d->>'partnership_id')::uuid
 AND dp.currency=CASE st.country WHEN 'DZ' THEN 'DZD' WHEN 'CA' THEN 'CAD' END;
 RETURN detail||jsonb_build_object('price',price);
END $$;
REVOKE ALL ON FUNCTION stock_v2.device_detail(jsonb),stock_v2.device_price(jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.device_detail(jsonb),stock_v2.device_price(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
  WHEN op='device.commerce' THEN stock_v2.device_detail(d)
  WHEN op='device.price.set' THEN stock_v2.device_price(d,k)
  WHEN op='partnership.center' THEN stock_v2.partner_center(d,k)
  WHEN op='finance.overview' THEN stock_v2.finance_overview(d,k)
  WHEN op='approvals.inbox' THEN stock_v2.approvals_inbox(d,k)
  WHEN op='sale.batch' THEN stock_v2.sale_batch(d,k)
  WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  WHEN op IN ('recovery.preview','recovery.status') THEN stock_v2.fifo_read(op,d,k)
  WHEN op='recovery.settlement' THEN stock_v2.fifo_settlement_read(d,k)
  WHEN op='invite.accept' THEN stock_v2.accept_invite_or_import(d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
