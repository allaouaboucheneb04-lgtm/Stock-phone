-- C03/C04, isolated FIFO settlement. Existing partnership calculation remains untouched.
-- A lot's final valuation uses its own actual assigned exchange rate, never another lot's reserve.
BEGIN;
CREATE TABLE stock_v2.fifo_settlement_evidence(
 lot_id uuid PRIMARY KEY REFERENCES stock_v2.lot_closures(lot_id),
 request_id uuid UNIQUE NOT NULL REFERENCES stock_v2.approval_requests(id),
 snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stock_v2.fifo_settlement_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.fifo_settlement_evidence FORCE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.fifo_settlement_evidence FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER immutable_fifo_settlement BEFORE UPDATE OR DELETE ON stock_v2.fifo_settlement_evidence FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation();

CREATE FUNCTION stock_v2.fifo_settlement_snapshot(p uuid,l uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE lo stock_v2.lots%ROWTYPE; ac numeric; az numeric; cc numeric; zc numeric; paid numeric; billed numeric; written numeric;
 remaining numeric; n bigint; rate numeric; cost numeric; gain numeric; recovered boolean; reasons text[]:='{}'; items jsonb; shares jsonb; special numeric; ordinary numeric; report jsonb;
BEGIN
 SELECT * INTO STRICT lo FROM stock_v2.lots WHERE id=l AND partnership_id=p;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=p) THEN RAISE EXCEPTION 'FIFO mode required';END IF;
 SELECT snapshot INTO report FROM stock_v2.fifo_settlement_evidence WHERE lot_id=l;
 IF FOUND THEN RETURN report||jsonb_build_object('closed',true,'ready',false); END IF;
 SELECT coalesce(sum(cad_minor),0),coalesce(sum(dzd_minor),0) INTO ac,az FROM stock_v2.fifo_recovery_allocations WHERE partnership_id=p AND lot_id=l;
 -- One scan of each payment stream. Multiple lines await C06, never count a receipt twice.
 WITH scoped AS (
  SELECT i.id,i.remaining,i.status,i.incident_resolution,
   CASE WHEN i.purchase_currency='CAD' THEN stock_v2.net_purchase(i.id,i.purchase_cost_minor) ELSE 0 END::numeric+
    CASE WHEN i.transport_currency='CAD' THEN i.transport_cost_minor ELSE 0 END+coalesce(ec.cad,0) AS cad,
   CASE WHEN i.purchase_currency='DZD' THEN stock_v2.net_purchase(i.id,i.purchase_cost_minor) ELSE 0 END::numeric+
    CASE WHEN i.transport_currency='DZD' THEN i.transport_cost_minor ELSE 0 END+coalesce(ec.dzd,0) AS dzd,
   coalesce(s.paid,0) AS paid,coalesce(s.billed,0) AS billed,coalesce(s.written,0) AS written
  FROM stock_v2.inventory i
  LEFT JOIN LATERAL (SELECT sum(amount_minor) FILTER(WHERE currency='CAD') cad,sum(amount_minor) FILTER(WHERE currency='DZD') dzd FROM stock_v2.inventory_extra_costs WHERE inventory_id=i.id) ec ON true
  LEFT JOIN LATERAL (
   SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)) billed,
    sum((SELECT coalesce(sum(pm.amount_minor),0) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id)) paid,
    sum(coalesce(w.amount_minor,0)) written
   FROM stock_v2.sale_items si JOIN stock_v2.sales sa ON sa.id=si.sale_id
   LEFT JOIN stock_v2.credit_writeoffs w ON w.sale_id=sa.id
   WHERE si.inventory_id=i.id AND sa.cancelled_at IS NULL AND sa.currency='DZD'
    AND NOT EXISTS(SELECT 1 FROM stock_v2.sale_items other WHERE other.sale_id=sa.id AND other.id<>si.id)
  ) s ON true
  WHERE i.lot_id=l AND i.partnership_id=p
 ), ordered AS (
  SELECT *,sum(cad) OVER(ORDER BY id) cum FROM scoped
 ), valued AS (
  SELECT *,CASE WHEN cad=0 THEN dzd WHEN ac>0 THEN dzd+round(cum*az/ac)-round((cum-cad)*az/ac) END full_cost FROM ordered
 )
 SELECT count(*),coalesce(sum(cad),0),coalesce(sum(dzd),0),coalesce(sum(valued.paid),0),coalesce(sum(valued.billed),0),coalesce(sum(valued.written),0),coalesce(sum(valued.remaining),0),
  CASE WHEN count(*) FILTER(WHERE full_cost IS NULL)=0 THEN coalesce(sum(full_cost),0) END,
  coalesce(jsonb_agg(jsonb_build_object('inventory_id',id,'cad_cost_minor',cad::text,'dzd_cost_minor',dzd::text,'paid_minor',valued.paid::text,
   'billed_minor',valued.billed::text,'written_off_minor',valued.written::text,'cost_minor',full_cost::text,'profit_minor',(valued.paid-full_cost)::text,
   'remaining',valued.remaining::text,'status',status,'incident_resolution',incident_resolution) ORDER BY id),'[]')
 INTO n,cc,zc,paid,billed,written,remaining,cost,items FROM valued;
 IF cc>0 AND ac>0 THEN rate:=az/ac; END IF;
 IF cost IS NOT NULL THEN gain:=paid-cost; END IF;
 IF n=0 OR lo.status NOT IN ('received','closing') THEN reasons:=array_append(reasons,'lot_not_received'); END IF;
 IF remaining<>0 OR EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l AND status NOT IN ('sold','returned') AND coalesce(incident_resolution,'')<>'loss') THEN reasons:=array_append(reasons,'stock_remaining'); END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.inventory i WHERE i.lot_id=l AND ((i.purchase_currency NOT IN ('CAD','DZD')) OR (i.transport_cost_minor>0 AND i.transport_currency NOT IN ('CAD','DZD')) OR EXISTS(SELECT 1 FROM stock_v2.inventory_extra_costs e WHERE e.inventory_id=i.id AND e.currency NOT IN ('CAD','DZD')))) THEN reasons:=array_append(reasons,'unsupported_currency'); END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.inventory i JOIN stock_v2.sale_items si ON si.inventory_id=i.id JOIN stock_v2.sales s ON s.id=si.sale_id WHERE i.lot_id=l AND s.cancelled_at IS NULL AND
  (s.currency<>'DZD' OR s.partnership_id IS DISTINCT FROM p OR EXISTS(SELECT 1 FROM stock_v2.sale_items t WHERE t.sale_id=s.id AND t.id<>si.id))) THEN reasons:=array_append(reasons,'unsupported_sale'); END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.inventory i WHERE i.lot_id=l AND ((i.purchase_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=i.id AND f.expense_kind='purchase')) OR
  (i.transport_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=i.id AND f.expense_kind='transport')))) OR
  EXISTS(SELECT 1 FROM stock_v2.supplier_debts sd JOIN stock_v2.inventory i ON i.id=sd.inventory_id WHERE i.lot_id=l AND sd.paid_minor<>sd.total_minor) THEN reasons:=array_append(reasons,'unsettled_funding'); END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.reservation_deposits rd JOIN stock_v2.reservations r ON r.id=rd.reservation_id JOIN stock_v2.inventory i ON i.id=r.inventory_id WHERE i.lot_id=l AND rd.status='held') THEN reasons:=array_append(reasons,'held_deposit'); END IF;
 IF billed<>paid+written THEN reasons:=array_append(reasons,'unsettled_sales'); END IF;
 IF az>paid THEN reasons:=array_append(reasons,'allocation_exceeds_receipts'); END IF;
 IF cc>0 AND ac=0 THEN reasons:=array_append(reasons,'missing_lot_rate'); END IF;
 -- A deficit can close without full CAD recovery, once all obligations are settled
 -- and no unassigned sales proceeds remain above the recorded DZD charges.
 IF cc>ac AND (gain IS NULL OR gain>=0 OR paid-az>zc) THEN reasons:=array_append(reasons,'recovery_incomplete'); END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p AND ar.status='pending' AND ar.operation<>'close_lot' AND (
  ar.payload->>'lot_id'=l::text OR EXISTS(SELECT 1 FROM stock_v2.inventory i WHERE i.lot_id=l AND ar.payload->>'inventory_id'=i.id::text) OR
  EXISTS(SELECT 1 FROM stock_v2.inventory i JOIN stock_v2.sale_items si ON si.inventory_id=i.id WHERE i.lot_id=l AND ar.payload->>'sale_id'=si.sale_id::text))) THEN reasons:=array_append(reasons,'pending_lot_approval'); END IF;
 recovered:=cost IS NOT NULL AND ac>=cc AND paid>=cost AND NOT ('unsettled_funding'=ANY(reasons) OR 'unsupported_currency'=ANY(reasons) OR 'unsupported_sale'=ANY(reasons) OR 'allocation_exceeds_receipts'=ANY(reasons));
 -- Contract shares, including separately confirmed exceptional losses. Each split
 -- preserves the exact signed amount by assigning rounding residual to last party.
 IF gain IS NOT NULL THEN
  SELECT coalesce(sum((x->>'profit_minor')::numeric),0) INTO special FROM jsonb_array_elements(items) x JOIN stock_v2.incident_loss_splits sp ON sp.inventory_id=(x->>'inventory_id')::uuid WHERE (x->>'profit_minor')::numeric<0;
  ordinary:=gain-special;
  WITH parts AS (
   SELECT enterprise_id, trunc(ordinary*(CASE WHEN ordinary>=0 THEN profit_bps ELSE loss_bps END)/10000) AS share,row_number() OVER(ORDER BY enterprise_id) rn,count(*) OVER() cnt
   FROM stock_v2.contract_shares WHERE partnership_id=p AND version=lo.contract_version
  ), exceptions AS (
   SELECT (q->>'party_id')::uuid ep,(x->>'inventory_id')::uuid iid,(x->>'profit_minor')::numeric loss,
   trunc((x->>'profit_minor')::numeric*(q->>'loss_bps')::numeric/10000) part,
   row_number() OVER(PARTITION BY x->>'inventory_id' ORDER BY q->>'party_id') rn,count(*) OVER(PARTITION BY x->>'inventory_id') cnt
   FROM jsonb_array_elements(items) x JOIN stock_v2.incident_loss_splits sp ON sp.inventory_id=(x->>'inventory_id')::uuid
   CROSS JOIN LATERAL jsonb_array_elements(sp.shares) q WHERE (x->>'profit_minor')::numeric<0
  ), extra AS (SELECT ep,sum(amount) amount FROM (SELECT ep,CASE WHEN rn=cnt THEN loss-coalesce(sum(part) OVER(PARTITION BY iid ORDER BY ep ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) ELSE part END amount FROM exceptions) t GROUP BY ep),
  final AS (SELECT enterprise_id,(CASE WHEN rn=cnt THEN ordinary-coalesce(sum(share) OVER(ORDER BY enterprise_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) ELSE share END)+coalesce(extra.amount,0) amount FROM parts LEFT JOIN extra ON ep=enterprise_id)
  SELECT coalesce(jsonb_agg(jsonb_build_object('party_id',enterprise_id,'amount_minor',amount::text) ORDER BY enterprise_id),'[]') INTO shares FROM final;
  IF jsonb_array_length(shares)<2 OR (SELECT coalesce(sum((q->>'amount_minor')::numeric),0) FROM jsonb_array_elements(shares) q)<>gain THEN reasons:=array_append(reasons,'invalid_contract_split'); END IF;
 END IF;
 RETURN jsonb_build_object('lot_id',l,'contract_version',lo.contract_version,'closed',false,'ready',cardinality(reasons)=0,'blockers',to_jsonb(reasons),
  'cad_cost_minor',cc::text,'dzd_cost_minor',zc::text,'allocated_cad_minor',ac::text,'allocated_dzd_minor',az::text,
  'unallocated_receipts_dzd_minor',(paid-az)::text,'rate',rate::text,'full_cost_dzd_minor',cost::text,'paid_dzd_minor',paid::text,
  'billed_dzd_minor',billed::text,'written_off_dzd_minor',written::text,'due_dzd_minor',(billed-paid-written)::text,
  'remaining_quantity',remaining::text,'costs_recovered',recovered,'result_dzd_minor',gain::text,'items',items,'shares',coalesce(shares,'[]'::jsonb),
  'distribution_available',false);
END $$;
CREATE FUNCTION stock_v2.fifo_settlement_fingerprint(s jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT encode(sha256(convert_to(s::text,'UTF8')),'hex')
$$;
-- Snapshot is made by the server, never trusted from a client.
CREATE FUNCTION stock_v2.fifo_prepare_closure() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s jsonb;
BEGIN
 IF NEW.operation='close_lot' AND EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=NEW.partnership_id) THEN
  s:=stock_v2.fifo_settlement_snapshot(NEW.partnership_id,(NEW.payload->>'lot_id')::uuid);
  IF s->>'ready'<>'true' THEN RAISE EXCEPTION 'FIFO lot not ready: %',s->'blockers' USING ERRCODE='23514'; END IF;
  NEW.payload:=NEW.payload||jsonb_build_object('fifo_fingerprint',stock_v2.fifo_settlement_fingerprint(s),'fifo_summary',s-'items');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fifo_prepare_closure BEFORE INSERT ON stock_v2.approval_requests FOR EACH ROW EXECUTE FUNCTION stock_v2.fifo_prepare_closure();

CREATE FUNCTION stock_v2.fifo_close_lot(req stock_v2.approval_requests) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p uuid:=req.partnership_id;l uuid:=(req.payload->>'lot_id')::uuid;s jsonb;ac bigint;az numeric;cc bigint;cost bigint;gain bigint;rate numeric;
BEGIN
 PERFORM 1 FROM stock_v2.partnerships WHERE id=p FOR UPDATE;
 PERFORM 1 FROM stock_v2.lots WHERE id=l AND partnership_id=p FOR UPDATE;
 s:=stock_v2.fifo_settlement_snapshot(p,l);
 IF s->>'ready'<>'true' OR req.payload->>'fifo_fingerprint' IS DISTINCT FROM stock_v2.fifo_settlement_fingerprint(s) THEN RAISE EXCEPTION 'FIFO settlement changed; submit a new request' USING ERRCODE='23514'; END IF;
 ac:=(s->>'allocated_cad_minor')::bigint;az:=(s->>'allocated_dzd_minor')::numeric;cc:=(s->>'cad_cost_minor')::bigint;
 cost:=(s->>'full_cost_dzd_minor')::bigint;gain:=(s->>'result_dzd_minor')::bigint;rate:=(s->>'rate')::numeric;
 INSERT INTO stock_v2.lot_closures(lot_id,cad_minor,dzd_cost_minor,rate,profit_dzd_minor,full_cost_dzd_minor,contract_version)
 VALUES(l,cc,cost-(s->>'dzd_cost_minor')::bigint,rate,gain,cost,(s->>'contract_version')::int);
 INSERT INTO stock_v2.lot_item_results(lot_id,inventory_id,revenue_dzd_minor,cost_dzd_minor,profit_dzd_minor)
 SELECT l,(x->>'inventory_id')::uuid,(x->>'paid_minor')::bigint,(x->>'cost_minor')::bigint,(x->>'profit_minor')::bigint FROM jsonb_array_elements(s->'items') x;
 INSERT INTO stock_v2.lot_profit_shares(lot_id,enterprise_id,amount_dzd_minor)
 SELECT l,(x->>'party_id')::uuid,(x->>'amount_minor')::bigint FROM jsonb_array_elements(s->'shares') x;
 -- Remove this lot's actual assigned FX, not its original CAD cost or a pooled estimate.
 IF ac>0 THEN
  UPDATE stock_v2.fx_reserves SET cad_minor=cad_minor-ac,dzd_minor=dzd_minor-az WHERE partnership_id=p AND cad_minor>=ac AND dzd_minor>=az;
  IF NOT FOUND THEN RAISE EXCEPTION 'FIFO reserve inconsistency'; END IF;
 END IF;
 INSERT INTO stock_v2.fifo_settlement_evidence(lot_id,request_id,snapshot) VALUES(l,req.id,s);
 UPDATE stock_v2.lots SET status='closed' WHERE id=l;
 RETURN (s-'items')||jsonb_build_object('closed',true,'ready',false,'profit_dzd_minor',gain);
END $$;
-- Reuse the existing approval engine and all historical paths; switch only
-- an explicitly isolated FIFO lot closure. No normal partnership is enabled.
ALTER FUNCTION stock_v2.apply_approved(uuid,stock_v2.approval_requests) RENAME TO apply_approved_legacy_023;
CREATE FUNCTION stock_v2.apply_approved(a uuid,req stock_v2.approval_requests) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF req.operation='close_lot' AND EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=req.partnership_id) THEN RETURN stock_v2.fifo_close_lot(req); END IF;
 RETURN stock_v2.apply_approved_legacy_023(a,req);
END $$;
CREATE OR REPLACE FUNCTION stock_v2.fifo_legacy_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status='applied' AND OLD.status IS DISTINCT FROM NEW.status
  AND EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=NEW.partnership_id)
  AND (NEW.operation IN ('close_partnership','liquidation','monthly_close','profit_advance','profit_repay','reinvest_profit','withdraw_profit','withdraw_capital','defer_withdrawal','deferred_pay','cancel_sale','correct_sale','supplier_resolve')
   OR (NEW.operation='close_lot' AND NOT EXISTS(SELECT 1 FROM stock_v2.fifo_settlement_evidence WHERE request_id=NEW.id))
   OR (NEW.operation='fx' AND NEW.payload->>'purpose'='profit'))
 THEN RAISE EXCEPTION 'FIFO settlement or compensation not yet available' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- Existing finance screens must not advertise legacy payout rights in FIFO mode.
ALTER FUNCTION stock_v2.lot_cash_profit(uuid,uuid) RENAME TO lot_cash_profit_legacy_023;
CREATE FUNCTION stock_v2.lot_cash_profit(p uuid,l uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE s jsonb;parts jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=p) THEN RETURN stock_v2.lot_cash_profit_legacy_023(p,l); END IF;
 s:=stock_v2.fifo_settlement_snapshot(p,l);
 SELECT coalesce(jsonb_agg(jsonb_build_object('party_id',x->>'party_id','share_minor',x->>'amount_minor','advanced_minor','0','available_minor','0','adjustment_minor',NULL) ORDER BY x->>'party_id'),'[]') INTO parts FROM jsonb_array_elements(s->'shares') x;
 RETURN jsonb_build_object('cost_minor',s->>'full_cost_dzd_minor','paid_minor',s->>'paid_dzd_minor','billed_minor',s->>'billed_dzd_minor','due_minor',s->>'due_dzd_minor','rate',s->>'rate',
  'recovered_profit_minor',CASE WHEN s->>'costs_recovered'='true' OR s->>'closed'='true' THEN s->>'result_dzd_minor' ELSE NULL END,'eligible',false,
  'reason',CASE WHEN s->>'closed'='true' THEN 'closed' ELSE 'fifo_distribution_pending' END,'shares',parts,
  'fifo_mode',true,'closure_ready',s->'ready','costs_recovered',s->'costs_recovered','blockers',s->'blockers','remaining_quantity',s->>'remaining_quantity',
  'allocated_cad_minor',s->>'allocated_cad_minor','allocated_dzd_minor',s->>'allocated_dzd_minor','unallocated_receipts_dzd_minor',s->>'unallocated_receipts_dzd_minor',
  'result_dzd_minor',s->>'result_dzd_minor');
END $$;
ALTER FUNCTION stock_v2.available_entitlement(uuid,uuid,char,text) RENAME TO available_entitlement_legacy_023;
CREATE FUNCTION stock_v2.available_entitlement(p uuid,party uuid,cur char(3),p_kind text) RETURNS bigint LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=p) THEN RETURN 0; END IF;
 RETURN stock_v2.available_entitlement_legacy_023(p,party,cur,p_kind);
END $$;
REVOKE ALL ON FUNCTION stock_v2.lot_cash_profit(uuid,uuid),stock_v2.lot_cash_profit_legacy_023(uuid,uuid),stock_v2.available_entitlement(uuid,uuid,char,text),stock_v2.available_entitlement_legacy_023(uuid,uuid,char,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION stock_v2.fifo_settlement_read(d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid;p uuid;l uuid;s jsonb;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();p:=(d->>'partnership_id')::uuid;l:=(d->>'lot_id')::uuid;
 IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden FIFO settlement' USING ERRCODE='42501';END IF;
 IF k IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.command_results WHERE actor_id=a AND request_id=k) THEN RAISE EXCEPTION 'Request ID conflict';END IF;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_modes WHERE partnership_id=p) THEN RETURN jsonb_build_object('mode','legacy','reconciliation_required',true); END IF;
 s:=stock_v2.fifo_settlement_snapshot(p,l);
 RETURN (s-'items')||jsonb_build_object('mode','isolated_fifo');
END $$;
REVOKE ALL ON FUNCTION stock_v2.fifo_settlement_snapshot(uuid,uuid),stock_v2.fifo_settlement_fingerprint(jsonb),stock_v2.fifo_prepare_closure(),stock_v2.fifo_close_lot(stock_v2.approval_requests),stock_v2.apply_approved(uuid,stock_v2.approval_requests),stock_v2.apply_approved_legacy_023(uuid,stock_v2.approval_requests),stock_v2.fifo_settlement_read(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.fifo_settlement_read(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  WHEN op IN ('recovery.preview','recovery.status') THEN stock_v2.fifo_read(op,d,k)
  WHEN op='recovery.settlement' THEN stock_v2.fifo_settlement_read(d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
