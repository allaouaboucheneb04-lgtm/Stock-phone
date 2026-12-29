-- C02: isolated FIFO journal; activation is deliberately private until C01/C03/C04/C06
-- are integrated. Never infer or rewrite historical allocations.
BEGIN;
CREATE TABLE stock_v2.fifo_recovery_modes(
 partnership_id uuid PRIMARY KEY REFERENCES stock_v2.partnerships(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stock_v2.fifo_recovery_allocations(
 request_id uuid NOT NULL REFERENCES stock_v2.fx_transfers(request_id),
 partnership_id uuid NOT NULL REFERENCES stock_v2.partnerships(id),
 payment_id uuid NOT NULL REFERENCES stock_v2.payments(id),
 sale_item_id uuid NOT NULL REFERENCES stock_v2.sale_items(id),
 lot_id uuid NOT NULL REFERENCES stock_v2.lots(id),
 inventory_id uuid NOT NULL REFERENCES stock_v2.inventory(id),
 dzd_minor bigint NOT NULL CHECK(dzd_minor>0),
 cad_minor bigint NOT NULL CHECK(cad_minor>=0),
 PRIMARY KEY(request_id,payment_id)
);
CREATE INDEX fifo_payment_idx ON stock_v2.fifo_recovery_allocations(payment_id);
CREATE INDEX fifo_lot_idx ON stock_v2.fifo_recovery_allocations(partnership_id,lot_id);
ALTER TABLE stock_v2.fifo_recovery_modes ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.fifo_recovery_modes FORCE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.fifo_recovery_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.fifo_recovery_allocations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.fifo_recovery_modes,stock_v2.fifo_recovery_allocations FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER immutable_fifo_mode BEFORE UPDATE OR DELETE ON stock_v2.fifo_recovery_modes FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation();
CREATE TRIGGER immutable_fifo_allocation BEFORE UPDATE OR DELETE ON stock_v2.fifo_recovery_allocations FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation();

CREATE FUNCTION stock_v2.fifo_mode_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM stock_v2.partnerships WHERE id=NEW.partnership_id AND status='active' FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM stock_v2.fx_destinations WHERE partnership_id=NEW.partnership_id)
  OR EXISTS(SELECT 1 FROM stock_v2.fx_transfers WHERE partnership_id=NEW.partnership_id)
  OR EXISTS(SELECT 1 FROM stock_v2.sales WHERE partnership_id=NEW.partnership_id)
  OR EXISTS(SELECT 1 FROM stock_v2.lots WHERE partnership_id=NEW.partnership_id)
  OR EXISTS(SELECT 1 FROM stock_v2.approval_requests WHERE partnership_id=NEW.partnership_id)
 THEN RAISE EXCEPTION 'FIFO requires an isolated new partnership; migration not implemented'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fifo_mode_guard BEFORE INSERT ON stock_v2.fifo_recovery_modes FOR EACH ROW EXECUTE FUNCTION stock_v2.fifo_mode_guard();

-- Only CAD-cost lots, DZD receipts, single-line sales. No implied allocation of
-- mixed invoices, DZD-only local purchases or unpaid balances. C06 pending.
CREATE FUNCTION stock_v2.fifo_plan(p uuid, total_cad bigint, total_dzd bigint)
RETURNS TABLE(payment_id uuid,sale_item_id uuid,lot_id uuid,inventory_id uuid,dzd_minor bigint,cad_minor bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 WITH eligible AS (
  SELECT pay.id AS pid,si.id AS sid,l.id AS lid,i.id AS iid,
   l.created_at AS lot_date,s.created_at AS sale_date,s.id AS sale_id,pay.received_at,
   pay.amount_minor-coalesce((SELECT sum(a.dzd_minor) FROM stock_v2.fifo_recovery_allocations a WHERE a.payment_id=pay.id),0) AS available
  FROM stock_v2.sales s
  JOIN stock_v2.sale_items si ON si.sale_id=s.id
  JOIN stock_v2.inventory i ON i.id=si.inventory_id AND i.partnership_id=p
  JOIN stock_v2.lots l ON l.id=i.lot_id AND l.partnership_id=p AND l.status<>'closed'
  JOIN stock_v2.payments pay ON pay.sale_id=s.id
  WHERE s.partnership_id=p AND s.currency='DZD' AND s.cancelled_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM stock_v2.sale_items other WHERE other.sale_id=s.id AND other.id<>si.id)
   AND EXISTS(SELECT 1 FROM stock_v2.inventory q WHERE q.lot_id=l.id AND (
    (q.purchase_currency='CAD' AND q.purchase_cost_minor>0) OR (q.transport_currency='CAD' AND q.transport_cost_minor>0)
    OR EXISTS(SELECT 1 FROM stock_v2.inventory_extra_costs e WHERE e.inventory_id=q.id AND e.currency='CAD')))
 ), ordered AS (
  SELECT *,coalesce(sum(available) OVER(ORDER BY lot_date,lid,sale_date,sale_id,received_at,pid ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS prior
  FROM eligible WHERE available>0
 ), slices AS (
  SELECT *,least(available,total_dzd-prior) AS portion FROM ordered WHERE prior<total_dzd
 )
 SELECT pid,sid,lid,iid,portion::bigint,
  (floor(total_cad::numeric*(prior+portion)/total_dzd)-floor(total_cad::numeric*prior/total_dzd))::bigint
 FROM slices WHERE total_cad>0 AND total_dzd>0 AND portion>0
 ORDER BY lot_date,lid,sale_date,sale_id,received_at,pid
$$;
CREATE FUNCTION stock_v2.fifo_allocate_transfer() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE dzd numeric;cad numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=NEW.partnership_id) THEN RETURN NEW; END IF;
 PERFORM 1 FROM stock_v2.partnerships WHERE id=NEW.partnership_id FOR UPDATE;
 INSERT INTO stock_v2.fifo_recovery_allocations(request_id,partnership_id,payment_id,sale_item_id,lot_id,inventory_id,dzd_minor,cad_minor)
 SELECT NEW.request_id,NEW.partnership_id,x.* FROM stock_v2.fifo_plan(NEW.partnership_id,NEW.cad_minor,NEW.dzd_minor) x;
 SELECT coalesce(sum(dzd_minor),0),coalesce(sum(cad_minor),0) INTO dzd,cad FROM stock_v2.fifo_recovery_allocations WHERE request_id=NEW.request_id;
 IF dzd<>NEW.dzd_minor OR cad<>NEW.cad_minor THEN RAISE EXCEPTION 'Insufficient eligible collected receipts for FIFO transfer' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fifo_allocate_transfer AFTER INSERT ON stock_v2.fx_transfers FOR EACH ROW EXECUTE FUNCTION stock_v2.fifo_allocate_transfer();

-- Block legacy settlement and corrections in isolated mode, including approval
-- paths which could otherwise consume the pooled reserve or rewrite receipts.
CREATE FUNCTION stock_v2.fifo_legacy_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status='applied' AND OLD.status IS DISTINCT FROM NEW.status
  AND EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=NEW.partnership_id)
  AND (NEW.operation IN ('close_lot','close_partnership','liquidation','monthly_close','profit_advance','profit_repay','reinvest_profit','withdraw_profit','withdraw_capital','defer_withdrawal','deferred_pay','cancel_sale','correct_sale','supplier_resolve')
   OR (NEW.operation='fx' AND NEW.payload->>'purpose'='profit'))
 THEN RAISE EXCEPTION 'FIFO settlement or compensation not yet available' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fifo_legacy_guard BEFORE UPDATE OF status ON stock_v2.approval_requests FOR EACH ROW EXECUTE FUNCTION stock_v2.fifo_legacy_guard();

CREATE FUNCTION stock_v2.fifo_read(op text,d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid;p uuid;c bigint;v bigint;r jsonb;cursor_id uuid;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();p:=(d->>'partnership_id')::uuid;
 IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden FIFO report' USING ERRCODE='42501';END IF;
 IF k IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.command_results WHERE actor_id=a AND request_id=k) THEN RAISE EXCEPTION 'Request ID conflict';END IF;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=p) THEN
  RETURN jsonb_build_object('mode','legacy','reconciliation_required',true,'settlement_available',false,'rows','[]'::jsonb);
 END IF;
 IF op='recovery.preview' THEN
  c:=(d->>'cad_minor')::bigint;v:=(d->>'dzd_minor')::bigint;
  IF c IS NULL OR v IS NULL OR c<=0 OR v<=0 THEN RAISE EXCEPTION 'Invalid transfer'; END IF;
  WITH planned AS (SELECT * FROM stock_v2.fifo_plan(p,c,v)), grouped AS (
   SELECT lot_id,sum(dzd_minor) AS dzd,sum(cad_minor) AS cad FROM planned GROUP BY lot_id
  )
  SELECT jsonb_build_object('mode','isolated_fifo','settlement_available',false,
   'fits',coalesce(sum(dzd),0)=v,'allocated_dzd_minor',coalesce(sum(dzd),0)::text,
   'rows',coalesce(jsonb_agg(jsonb_build_object('lot_id',lot_id,'dzd_minor',dzd::text,'cad_minor',cad::text) ORDER BY lot_id),'[]')) INTO r FROM grouped;
 ELSE
  cursor_id:=(d->>'after')::uuid;
  WITH page AS (SELECT id,reference FROM stock_v2.lots WHERE partnership_id=p AND (cursor_id IS NULL OR id>cursor_id) ORDER BY id LIMIT 50),
  totals AS (SELECT l.id,l.reference,
   coalesce((SELECT sum(x.cad_minor) FROM stock_v2.fifo_recovery_allocations x WHERE x.partnership_id=p AND x.lot_id=l.id),0) AS cad,
   coalesce((SELECT sum(x.dzd_minor) FROM stock_v2.fifo_recovery_allocations x WHERE x.partnership_id=p AND x.lot_id=l.id),0) AS dzd,
   coalesce((SELECT sum(CASE WHEN i.purchase_currency='CAD' THEN i.purchase_cost_minor ELSE 0 END+CASE WHEN i.transport_currency='CAD' THEN i.transport_cost_minor ELSE 0 END) FROM stock_v2.inventory i WHERE i.lot_id=l.id),0)
    +coalesce((SELECT sum(e.amount_minor) FROM stock_v2.inventory_extra_costs e JOIN stock_v2.inventory i ON i.id=e.inventory_id WHERE i.lot_id=l.id AND e.currency='CAD'),0) AS cost,
   coalesce((SELECT sum(i.remaining) FROM stock_v2.inventory i WHERE i.lot_id=l.id),0) AS remaining FROM page l)
  SELECT jsonb_build_object('mode','isolated_fifo','settlement_available',false,'rows',
   coalesce(jsonb_agg(jsonb_build_object('lot_id',id,'reference',reference,'allocated_cad_minor',cad::text,'allocated_dzd_minor',dzd::text,
    'recorded_cad_cost_minor',cost::text,'cad_cost_covered',cost>0 AND cad>=cost,'remaining_quantity',remaining::text) ORDER BY id),'[]')) INTO r FROM totals;
 END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION stock_v2.fifo_mode_guard(),stock_v2.fifo_plan(uuid,bigint,bigint),stock_v2.fifo_allocate_transfer(),stock_v2.fifo_legacy_guard(),stock_v2.fifo_read(text,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.fifo_read(text,jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  WHEN op IN ('recovery.preview','recovery.status') THEN stock_v2.fifo_read(op,d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
