BEGIN;
ALTER TABLE stock_v2.cash_entries DROP CONSTRAINT cash_entries_kind_check;
ALTER TABLE stock_v2.cash_entries ADD CHECK(kind IN ('capital','advance','advance_repay','expense','sale','refund','fx_out','fx_in','withdraw_capital','withdraw_profit','purchase','supplier_repay','deposit','deposit_refund','profit_advance','profit_repay','supplier_refund','general_expense','liquidation_payout'));
CREATE TABLE stock_v2.general_expenses(
 id uuid PRIMARY KEY REFERENCES stock_v2.approval_requests(id),
 partnership_id uuid NOT NULL REFERENCES stock_v2.partnerships(id),
 wallet_id uuid NOT NULL REFERENCES stock_v2.cash_accounts(id),
 party_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000),
 contract_version int NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX general_expenses_partnership_idx ON stock_v2.general_expenses(partnership_id,created_at);
CREATE TABLE stock_v2.general_expense_shares(
 expense_id uuid NOT NULL REFERENCES stock_v2.general_expenses(id),
 party_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 PRIMARY KEY(expense_id,party_id)
);
CREATE TABLE stock_v2.incident_loss_splits(
 inventory_id uuid PRIMARY KEY REFERENCES stock_v2.inventory(id),
 request_id uuid NOT NULL UNIQUE REFERENCES stock_v2.approval_requests(id),
 shares jsonb NOT NULL CHECK(jsonb_typeof(shares)='array'),
 note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000)
);
CREATE TABLE stock_v2.liquidations(
 partnership_id uuid PRIMARY KEY REFERENCES stock_v2.partnerships(id),
 request_id uuid NOT NULL UNIQUE REFERENCES stock_v2.approval_requests(id),
 snapshot jsonb NOT NULL,
 payouts jsonb NOT NULL CHECK(jsonb_typeof(payouts)='array'),
 note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stock_v2.monthly_closures(
 partnership_id uuid NOT NULL REFERENCES stock_v2.partnerships(id),
 month date NOT NULL CHECK(extract(day from month)=1),
 request_id uuid NOT NULL UNIQUE REFERENCES stock_v2.approval_requests(id),
 snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(partnership_id,month)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['general_expenses','general_expense_shares','incident_loss_splits','liquidations','monthly_closures'] LOOP
 EXECUTE format('ALTER TABLE stock_v2.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE stock_v2.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON stock_v2.%I FROM PUBLIC,anon,authenticated,service_role',t);
 EXECUTE format('CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON stock_v2.%I FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation()',t);
 END LOOP;
END $$;
CREATE FUNCTION stock_v2.valid_loss_split(p uuid,shares jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF jsonb_typeof(shares) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 RETURN (SELECT count(*)=count(DISTINCT (q->>'party_id')::uuid) AND count(*)=(SELECT count(*) FROM stock_v2.partnership_parties WHERE partnership_id=p) AND coalesce(sum((q->>'loss_bps')::int),0)=10000 AND bool_and((q->>'loss_bps')::int BETWEEN 0 AND 10000 AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(q->>'party_id')::uuid)) FROM jsonb_array_elements(shares) q);
END $$;
-- Monthly operational summary: cash entries by currency, historic lot outcomes,
-- sales recorded in the month (current effective price), payments received in the month.
CREATE FUNCTION stock_v2.month_summary(p uuid,m date) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
 'month',m,
 'cash',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT ca.currency,ce.kind,sum(ce.amount)::text AS amount_minor FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.created_at>=m AND ce.created_at<m+interval '1 month' GROUP BY ca.currency,ce.kind ORDER BY ca.currency,ce.kind) q),'[]'),
 'sales',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sa.currency,count(*) AS sales_count,sum(stock_v2.sale_amount(si.sale_id,si.amount_minor))::text AS billed_minor FROM stock_v2.sales sa JOIN stock_v2.sale_items si ON si.sale_id=sa.id WHERE sa.partnership_id=p AND sa.cancelled_at IS NULL AND sa.created_at>=m AND sa.created_at<m+interval '1 month' GROUP BY sa.currency) q),'[]'),
 'paid',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sa.currency,sum(pm.amount_minor)::text AS paid_minor FROM stock_v2.sales sa JOIN stock_v2.payments pm ON pm.sale_id=sa.id WHERE sa.partnership_id=p AND sa.cancelled_at IS NULL AND pm.received_at>=m AND pm.received_at<m+interval '1 month' GROUP BY sa.currency) q),'[]'),
 'closed_lots',(SELECT count(*) FROM stock_v2.lot_closures lc JOIN stock_v2.lots lo ON lo.id=lc.lot_id WHERE lo.partnership_id=p AND lc.closed_at>=m AND lc.closed_at<m+interval '1 month'),
 'lot_profit_minor',(SELECT coalesce(sum(lc.profit_dzd_minor),0)::text FROM stock_v2.lot_closures lc JOIN stock_v2.lots lo ON lo.id=lc.lot_id WHERE lo.partnership_id=p AND lc.closed_at>=m AND lc.closed_at<m+interval '1 month'),
 'general_expense_minor',(SELECT coalesce(sum(ge.amount_minor),0)::text FROM stock_v2.general_expenses ge WHERE ge.partnership_id=p AND ge.created_at>=m AND ge.created_at<m+interval '1 month'),
 'party_results',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT pp.enterprise_id AS party_id,(coalesce((SELECT sum(ps.amount_dzd_minor) FROM stock_v2.lot_profit_shares ps JOIN stock_v2.lot_closures lc ON lc.lot_id=ps.lot_id JOIN stock_v2.lots lo ON lo.id=lc.lot_id WHERE lo.partnership_id=p AND ps.enterprise_id=pp.enterprise_id AND lc.closed_at>=m AND lc.closed_at<m+interval '1 month'),0)-coalesce((SELECT sum(gs.amount_minor) FROM stock_v2.general_expense_shares gs JOIN stock_v2.general_expenses ge ON ge.id=gs.expense_id WHERE ge.partnership_id=p AND gs.party_id=pp.enterprise_id AND ge.created_at>=m AND ge.created_at<m+interval '1 month'),0))::text AS net_minor FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p) q),'[]')
 )
$$;
CREATE FUNCTION stock_v2.liquidation_snapshot(p uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
 'wallets',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'currency',currency,'balance',balance::text,'name',name) ORDER BY id) FROM stock_v2.cash_accounts WHERE partnership_id=p),'[]'),
 'rights',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.party_id,q.currency) FROM (SELECT pp.enterprise_id AS party_id,c.currency,stock_v2.available_entitlement(p,pp.enterprise_id,c.currency,'withdraw_capital')::text AS capital_minor,CASE WHEN c.currency='DZD' THEN stock_v2.available_entitlement(p,pp.enterprise_id,c.currency,'withdraw_profit')::text END AS profit_minor FROM stock_v2.partnership_parties pp CROSS JOIN (SELECT DISTINCT currency FROM stock_v2.cash_accounts WHERE partnership_id=p UNION SELECT currency FROM stock_v2.capital_goods WHERE partnership_id=p UNION SELECT 'DZD'::char(3)) c WHERE pp.partnership_id=p) q),'[]'),
 'open_lots',(SELECT count(*) FROM stock_v2.lots WHERE partnership_id=p AND status<>'closed'),
 'open_suppliers',(SELECT count(*) FROM stock_v2.supplier_debts WHERE partnership_id=p AND paid_minor<>total_minor),
 'reserved_deposits',(SELECT count(*) FROM stock_v2.reservation_deposits rd JOIN stock_v2.cash_accounts ca ON ca.id=rd.wallet_id WHERE ca.partnership_id=p AND rd.status='held'),
 'pending_withdrawals',(SELECT count(*) FROM stock_v2.deferred_withdrawals WHERE partnership_id=p AND status='pending'),
 'fx_cad_minor',coalesce((SELECT cad_minor::text FROM stock_v2.fx_reserves WHERE partnership_id=p),'0'),
 'fx_dzd_minor',coalesce((SELECT dzd_minor::text FROM stock_v2.fx_reserves WHERE partnership_id=p),'0')
 )
$$;
CREATE FUNCTION stock_v2.final_liquidation(a uuid,p uuid,d jsonb,ref uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE snap jsonb; x record; j jsonb; k int:=0; payouts jsonb:=d->'payouts'; w stock_v2.cash_accounts%ROWTYPE;
BEGIN
 snap:=stock_v2.liquidation_snapshot(p);
 IF snap IS DISTINCT FROM d->'snapshot' THEN RAISE EXCEPTION 'Balances changed; submit a new liquidation agreement'; END IF;
 IF (snap->>'open_lots')::int<>0 OR (snap->>'open_suppliers')::int<>0 OR (snap->>'reserved_deposits')::int<>0 OR (snap->>'pending_withdrawals')::int<>0 OR EXISTS(SELECT 1 FROM stock_v2.approval_requests WHERE partnership_id=p AND status='pending' AND id<>ref) OR EXISTS(SELECT 1 FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.kind IN ('advance','advance_repay') GROUP BY ca.currency,ce.party_id HAVING sum(ce.amount)<>0) THEN RAISE EXCEPTION 'Settle lots, debts, deposits, advances and other requests first'; END IF;
 IF (d->>'accept_final_settlement')::boolean IS DISTINCT FROM true OR jsonb_typeof(payouts) IS DISTINCT FROM 'array' OR jsonb_array_length(payouts)>200 THEN RAISE EXCEPTION 'Explicit final settlement and payout breakdown required'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(payouts) q WHERE (q->>'amount_minor')::bigint IS NULL OR (q->>'amount_minor')::bigint<=0 OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(q->>'party_id')::uuid) OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.partnership_id=p AND ca.id=(q->>'wallet_id')::uuid)) THEN RAISE EXCEPTION 'Invalid payout'; END IF;
 FOR w IN SELECT * FROM stock_v2.cash_accounts WHERE partnership_id=p ORDER BY id FOR UPDATE LOOP
  IF w.balance<>coalesce((SELECT sum((q->>'amount_minor')::bigint) FROM jsonb_array_elements(payouts) q WHERE (q->>'wallet_id')::uuid=w.id),0) THEN RAISE EXCEPTION 'Every wallet must be fully distributed at actual balance'; END IF;
 END LOOP;
 FOR x IN SELECT (q->>'wallet_id')::uuid AS wid,(q->>'party_id')::uuid AS party,sum((q->>'amount_minor')::bigint)::bigint AS n FROM jsonb_array_elements(payouts) q GROUP BY 1,2 ORDER BY 1,2 LOOP
  PERFORM stock_v2.post_cash(a,x.wid,x.party,-x.n,'liquidation_payout',gen_random_uuid());
 END LOOP;
 INSERT INTO stock_v2.liquidations VALUES(p,ref,snap,payouts,d->>'note',now());
 -- Recovery reserve is an accounting memorandum, not actual cash.
 UPDATE stock_v2.fx_reserves SET cad_minor=0,dzd_minor=0 WHERE partnership_id=p;
 UPDATE stock_v2.partnerships SET status='closed' WHERE id=p;
 RETURN jsonb_build_object('status','closed','settlement',ref);
END $$;
REVOKE ALL ON FUNCTION stock_v2.valid_loss_split(uuid,jsonb),stock_v2.month_summary(uuid,date),stock_v2.liquidation_snapshot(uuid),stock_v2.final_liquidation(uuid,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION stock_v2.available_entitlement(p uuid,party uuid,cur char(3),p_kind text) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE cap bigint:=0;
BEGIN
 IF EXISTS(SELECT 1 FROM stock_v2.liquidations WHERE partnership_id=p) THEN RETURN 0; END IF;
 IF p_kind='withdraw_capital' THEN
 SELECT coalesce(sum(ce.amount),0) INTO cap FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ca.currency=cur AND ce.party_id=party AND ce.kind IN ('capital','withdraw_capital');
 cap:=cap+(SELECT coalesce(sum(g.amount_minor),0) FROM stock_v2.capital_goods g WHERE g.partnership_id=p AND g.party_id=party AND g.currency=cur);
 IF cur='DZD' THEN cap:=cap+(SELECT coalesce(sum(r.amount_minor),0) FROM stock_v2.profit_reinvestments r WHERE r.partnership_id=p AND r.party_id=party); END IF;
 ELSIF p_kind='withdraw_profit' AND cur='DZD' THEN
 SELECT coalesce(sum(ps.amount_dzd_minor),0) INTO cap FROM stock_v2.lot_profit_shares ps JOIN stock_v2.lots lo ON lo.id=ps.lot_id WHERE lo.partnership_id=p AND ps.enterprise_id=party;
 cap:=cap+(SELECT coalesce(sum(ce.amount),0) FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.party_id=party AND ce.kind IN ('withdraw_profit','profit_advance','profit_repay'));
 cap:=cap-(SELECT coalesce(sum(gs.amount_minor),0) FROM stock_v2.general_expense_shares gs JOIN stock_v2.general_expenses ge ON ge.id=gs.expense_id WHERE ge.partnership_id=p AND gs.party_id=party);
 cap:=cap-(SELECT coalesce(sum(r.amount_minor),0) FROM stock_v2.profit_reinvestments r WHERE r.partnership_id=p AND r.party_id=party);
 ELSE RAISE EXCEPTION 'Unsupported entitlement';
 END IF;
 RETURN cap-(SELECT coalesce(sum(w.amount_minor),0) FROM stock_v2.deferred_withdrawals w WHERE w.partnership_id=p AND w.party_id=party AND w.currency=cur AND w.kind=p_kind AND w.status='pending');
END $$;
CREATE OR REPLACE FUNCTION stock_v2.close_lot(a uuid,p uuid,l uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE r stock_v2.fx_reserves%ROWTYPE; lot stock_v2.lots%ROWTYPE; c bigint; dr numeric; rate numeric;
 item record; costs bigint; rev bigint; total bigint:=0; total_cost bigint:=0; share record; allocated bigint:=0; n int; i int:=0; v int; amount bigint; ordinary bigint; loss_total bigint:=0; extra bigint; lossrow record; splitrow record; loss_allocated bigint; loss_index int;
BEGIN
 SELECT * INTO STRICT lot FROM stock_v2.lots WHERE id=l AND partnership_id=p FOR UPDATE;
 IF lot.status NOT IN ('received','closing') THEN RAISE EXCEPTION 'Lot not received or already closed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l) OR EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l AND ((status NOT IN ('sold','returned') AND coalesce(incident_resolution,'')<>'loss') OR remaining<>0 OR purchase_currency NOT IN ('CAD','DZD') OR (transport_cost_minor>0 AND transport_currency NOT IN ('CAD','DZD')))) THEN RAISE EXCEPTION 'Lot stock or unsupported currency unresolved'; END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.inventory inv WHERE inv.lot_id=l AND ((inv.purchase_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=inv.id AND f.expense_kind='purchase')) OR (inv.transport_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=inv.id AND f.expense_kind='transport')))) THEN RAISE EXCEPTION 'Purchase or transport financing is not confirmed'; END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.sales s JOIN stock_v2.sale_items si ON si.sale_id=s.id JOIN stock_v2.inventory inv ON inv.id=si.inventory_id WHERE inv.lot_id=l AND s.cancelled_at IS NULL AND (s.currency<>'DZD' OR ((SELECT coalesce(sum(amount_minor),0) FROM stock_v2.payments WHERE sale_id=s.id)+coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=s.id),0))<>(SELECT sum(stock_v2.sale_amount(sale_id,amount_minor)) FROM stock_v2.sale_items WHERE sale_id=s.id))) THEN RAISE EXCEPTION 'Lot sales not fully settled in DZD'; END IF;
 SELECT coalesce(sum(CASE WHEN purchase_currency='CAD' THEN stock_v2.net_purchase(id,purchase_cost_minor) ELSE 0 END+CASE WHEN transport_currency='CAD' THEN transport_cost_minor ELSE 0 END),0) INTO c FROM stock_v2.inventory WHERE lot_id=l;
 c:=c+(SELECT coalesce(sum(ec.amount_minor),0) FROM stock_v2.inventory_extra_costs ec JOIN stock_v2.inventory iv ON iv.id=ec.inventory_id WHERE iv.lot_id=l AND ec.currency='CAD');
 SELECT * INTO r FROM stock_v2.fx_reserves WHERE partnership_id=p FOR UPDATE;
 IF c>0 THEN
  IF r.cad_minor IS NULL OR r.cad_minor<c THEN RAISE EXCEPTION 'Not enough recovery transfers to close this lot'; END IF;
  SELECT remaining_dzd,locked_rate INTO dr,rate FROM stock_v2.fx_remaining(r.cad_minor,r.dzd_minor,c);
 ELSE
  rate:=NULL; dr:=coalesce(r.dzd_minor,0);
 END IF;
 INSERT INTO stock_v2.lot_closures(lot_id,cad_minor,dzd_cost_minor,rate,profit_dzd_minor,full_cost_dzd_minor,contract_version)
 SELECT l,c,CASE WHEN c=0 THEN 0 ELSE r.dzd_minor-dr END,rate,coalesce(sum(sales.revenue-round((CASE WHEN inv.purchase_currency='CAD' AND stock_v2.net_purchase(inv.id,inv.purchase_cost_minor)>0 THEN stock_v2.net_purchase(inv.id,inv.purchase_cost_minor)*rate ELSE stock_v2.net_purchase(inv.id,inv.purchase_cost_minor) END)+(CASE WHEN inv.transport_currency='CAD' AND inv.transport_cost_minor>0 THEN inv.transport_cost_minor*rate ELSE inv.transport_cost_minor END)+(SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*rate ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=inv.id))),0), coalesce(sum(round((CASE WHEN inv.purchase_currency='CAD' AND stock_v2.net_purchase(inv.id,inv.purchase_cost_minor)>0 THEN stock_v2.net_purchase(inv.id,inv.purchase_cost_minor)*rate ELSE stock_v2.net_purchase(inv.id,inv.purchase_cost_minor) END)+(CASE WHEN inv.transport_currency='CAD' AND inv.transport_cost_minor>0 THEN inv.transport_cost_minor*rate ELSE inv.transport_cost_minor END)+(SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*rate ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=inv.id))),0),lot.contract_version
 FROM stock_v2.inventory inv CROSS JOIN LATERAL (SELECT coalesce(sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)-coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=si.sale_id),0)),0) AS revenue FROM stock_v2.sale_items si JOIN stock_v2.sales s ON s.id=si.sale_id WHERE si.inventory_id=inv.id AND s.cancelled_at IS NULL) sales WHERE inv.lot_id=l;
 FOR item IN SELECT inv.*, (SELECT coalesce(sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)-coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=si.sale_id),0)),0) FROM stock_v2.sale_items si JOIN stock_v2.sales s ON s.id=si.sale_id WHERE si.inventory_id=inv.id AND s.cancelled_at IS NULL) revenue FROM stock_v2.inventory inv WHERE inv.lot_id=l LOOP
  costs:=round((CASE WHEN item.purchase_currency='CAD' AND stock_v2.net_purchase(item.id,item.purchase_cost_minor)>0 THEN stock_v2.net_purchase(item.id,item.purchase_cost_minor)*rate ELSE stock_v2.net_purchase(item.id,item.purchase_cost_minor) END)+(CASE WHEN item.transport_currency='CAD' AND item.transport_cost_minor>0 THEN item.transport_cost_minor*rate ELSE item.transport_cost_minor END)+(SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*rate ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=item.id)); rev:=item.revenue;
  INSERT INTO stock_v2.lot_item_results VALUES(l,item.id,rev,costs,rev-costs);
  total:=total+rev-costs; total_cost:=total_cost+costs;
 END LOOP;
 v:=lot.contract_version;
 SELECT count(*) INTO n FROM stock_v2.contract_shares WHERE partnership_id=p AND version=v;
 IF n<2 THEN RAISE EXCEPTION 'No active contract'; END IF;
 SELECT coalesce(sum(lr.profit_dzd_minor),0) INTO loss_total FROM stock_v2.lot_item_results lr JOIN stock_v2.incident_loss_splits sp ON sp.inventory_id=lr.inventory_id WHERE lr.lot_id=l AND lr.profit_dzd_minor<0;
 ordinary:=total-loss_total;
 FOR share IN SELECT * FROM stock_v2.contract_shares WHERE partnership_id=p AND version=v ORDER BY enterprise_id LOOP
  i:=i+1; amount:=CASE WHEN i=n THEN ordinary-allocated ELSE trunc(ordinary::numeric*(CASE WHEN ordinary>=0 THEN share.profit_bps ELSE share.loss_bps END)/10000)::bigint END;
  allocated:=allocated+amount; extra:=0;
  FOR lossrow IN SELECT lr.profit_dzd_minor,sp.shares FROM stock_v2.lot_item_results lr JOIN stock_v2.incident_loss_splits sp ON sp.inventory_id=lr.inventory_id WHERE lr.lot_id=l AND lr.profit_dzd_minor<0 LOOP
   loss_allocated:=0; loss_index:=0;
   FOR splitrow IN SELECT (q->>'party_id')::uuid AS ep,(q->>'loss_bps')::int AS bps FROM jsonb_array_elements(lossrow.shares) q ORDER BY 1 LOOP
    loss_index:=loss_index+1; costs:=CASE WHEN loss_index=jsonb_array_length(lossrow.shares) THEN lossrow.profit_dzd_minor-loss_allocated ELSE trunc(lossrow.profit_dzd_minor::numeric*splitrow.bps/10000)::bigint END;
    loss_allocated:=loss_allocated+costs;
    IF splitrow.ep=share.enterprise_id THEN extra:=extra+costs; END IF;
   END LOOP;
  END LOOP;
  INSERT INTO stock_v2.lot_profit_shares VALUES(l,share.enterprise_id,amount+extra);
 END LOOP;
 IF c>0 THEN UPDATE stock_v2.fx_reserves SET cad_minor=r.cad_minor-c,dzd_minor=dr WHERE partnership_id=p; END IF;
 UPDATE stock_v2.lots SET status='closed' WHERE id=l;
 RETURN jsonb_build_object('rate',rate,'profit_dzd_minor',total,'cost_dzd_minor',total_cost,'lot_id',l);
END $$;
CREATE OR REPLACE FUNCTION stock_v2.lot_cash_profit(p uuid,l uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE lo stock_v2.lots%ROWTYPE; cl stock_v2.lot_closures%ROWTYPE; c numeric; z numeric; paid numeric; billed numeric; debt numeric; rate numeric; balance_recovery bigint; costs numeric; eligible boolean; reason text; shares jsonb; gain numeric;
BEGIN
 SELECT * INTO STRICT lo FROM stock_v2.lots WHERE id=l AND partnership_id=p;
 SELECT * INTO cl FROM stock_v2.lot_closures WHERE lot_id=l;
 SELECT coalesce(sum(CASE WHEN purchase_currency='CAD' THEN stock_v2.net_purchase(id,purchase_cost_minor) ELSE 0 END+CASE WHEN transport_currency='CAD' THEN transport_cost_minor ELSE 0 END),0),coalesce(sum(CASE WHEN purchase_currency='DZD' THEN stock_v2.net_purchase(id,purchase_cost_minor) ELSE 0 END+CASE WHEN transport_currency='DZD' THEN transport_cost_minor ELSE 0 END),0) INTO c,z FROM stock_v2.inventory WHERE lot_id=l;
 SELECT c+coalesce(sum(ec.amount_minor) FILTER(WHERE ec.currency='CAD'),0),z+coalesce(sum(ec.amount_minor) FILTER(WHERE ec.currency='DZD'),0) INTO c,z FROM stock_v2.inventory_extra_costs ec JOIN stock_v2.inventory iv ON iv.id=ec.inventory_id WHERE iv.lot_id=l;
 SELECT coalesce(sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)),0),coalesce(sum((SELECT coalesce(sum(pm.amount_minor),0) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id)),0),coalesce(sum(cw.amount_minor),0) INTO billed,paid,debt
 FROM stock_v2.inventory iv JOIN stock_v2.sale_items si ON si.inventory_id=iv.id JOIN stock_v2.sales sa ON sa.id=si.sale_id LEFT JOIN stock_v2.credit_writeoffs cw ON cw.sale_id=sa.id WHERE iv.lot_id=l AND sa.cancelled_at IS NULL AND sa.currency='DZD';
 SELECT stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor),fr.cad_minor INTO rate,balance_recovery FROM stock_v2.fx_reserves fr WHERE fr.partnership_id=p;
 IF cl.lot_id IS NOT NULL THEN
  costs:=cl.full_cost_dzd_minor; rate:=cl.rate; gain:=cl.profit_dzd_minor; reason:='closed';
 ELSIF EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l AND (purchase_currency NOT IN ('CAD','DZD') OR (transport_cost_minor>0 AND transport_currency NOT IN ('CAD','DZD')))) OR EXISTS(SELECT 1 FROM stock_v2.inventory_extra_costs ec JOIN stock_v2.inventory iv ON iv.id=ec.inventory_id WHERE iv.lot_id=l AND ec.currency NOT IN ('CAD','DZD')) OR EXISTS(SELECT 1 FROM stock_v2.inventory iv JOIN stock_v2.sale_items si ON si.inventory_id=iv.id JOIN stock_v2.sales sa ON sa.id=si.sale_id WHERE iv.lot_id=l AND sa.cancelled_at IS NULL AND sa.currency<>'DZD') THEN
  reason:='unsupported_currency';
 ELSIF c>0 AND rate IS NULL THEN reason:='missing_rate';
 ELSE
  SELECT coalesce(sum(round(CASE WHEN iv.purchase_currency='CAD' AND stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)>0 THEN stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)*rate ELSE stock_v2.net_purchase(iv.id,iv.purchase_cost_minor) END+CASE WHEN iv.transport_currency='CAD' AND iv.transport_cost_minor>0 THEN iv.transport_cost_minor*rate ELSE iv.transport_cost_minor END+ (SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*rate ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=iv.id))),0) INTO costs FROM stock_v2.inventory iv WHERE iv.lot_id=l;
  gain:=greatest(0,paid-costs);
  IF lo.status<>'received' OR NOT EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l) THEN reason:='not_received';
  ELSIF EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=l AND ((iv.purchase_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=iv.id AND f.expense_kind='purchase')) OR (iv.transport_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=iv.id AND f.expense_kind='transport')))) THEN reason:='unfunded';
  ELSIF c>0 AND coalesce(balance_recovery,0)<c THEN reason:='insufficient_recovery';
  ELSIF paid<=costs THEN reason:='cost_not_recovered';
  ELSIF EXISTS(SELECT 1 FROM stock_v2.incident_loss_splits sp JOIN stock_v2.inventory iv ON iv.id=sp.inventory_id WHERE iv.lot_id=l) THEN reason:='exceptional_loss';
  ELSE reason:='eligible'; END IF;
 END IF;
 eligible:=reason='eligible';
 -- Round all but the last share down, like final lot allocation.
 SELECT coalesce(jsonb_agg(jsonb_build_object('party_id',q.enterprise_id,'share_minor',q.share::text,'advanced_minor',q.advanced::text,'available_minor',(CASE WHEN eligible THEN greatest(0,q.share-q.advanced) ELSE 0 END)::text,'adjustment_minor',(CASE WHEN reason='closed' THEN q.share-q.advanced ELSE NULL END)::text) ORDER BY q.enterprise_id),'[]') INTO shares
 FROM (SELECT cs.enterprise_id,CASE WHEN reason='closed' THEN coalesce(ps.amount_dzd_minor,0) ELSE floor(coalesce(gain,0)*cs.profit_bps/10000) END AS share,coalesce((SELECT sum(pa.amount_minor) FROM stock_v2.profit_advances pa WHERE pa.lot_id=l AND pa.party_id=cs.enterprise_id),0) AS advanced FROM stock_v2.contract_shares cs LEFT JOIN stock_v2.lot_profit_shares ps ON ps.lot_id=l AND ps.enterprise_id=cs.enterprise_id WHERE cs.partnership_id=p AND cs.version=lo.contract_version) q;
 RETURN jsonb_build_object('cost_minor',costs::text,'paid_minor',paid::text,'billed_minor',billed::text,'due_minor',(billed-paid-debt)::text,'recovered_profit_minor',gain::text,'rate',CASE WHEN c=0 THEN NULL ELSE rate END,'eligible',eligible,'reason',reason,'shares',shares);
END $$;
CREATE OR REPLACE FUNCTION stock_v2.apply_approved(a uuid,req stock_v2.approval_requests) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE d jsonb:=req.payload; p uuid:=req.partnership_id; w stock_v2.cash_accounts%ROWTYPE; w2 stock_v2.cash_accounts%ROWTYPE; party uuid; amount bigint; cap bigint; result jsonb; purpose text; cad bigint; dzd bigint; item stock_v2.inventory%ROWTYPE; cost_kind text; payment_source text; debt stock_v2.supplier_debts%ROWTYPE; deferred stock_v2.deferred_withdrawals%ROWTYPE; withdrawal_kind text;
BEGIN
 IF req.operation='general_expense' THEN
  SELECT * INTO STRICT w FROM stock_v2.cash_accounts WHERE id=(d->>'wallet_id')::uuid AND partnership_id=p AND currency='DZD' FOR UPDATE;
  party:=(d->>'party_id')::uuid; amount:=(d->>'amount_minor')::bigint;
  IF amount IS NULL OR amount<=0 OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=party) THEN RAISE EXCEPTION 'Invalid general expense'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,'general_expense',req.id);
  INSERT INTO stock_v2.general_expenses VALUES(req.id,p,w.id,party,amount,d->>'note',req.contract_version,now());
  INSERT INTO stock_v2.general_expense_shares
  SELECT req.id,enterprise_id,CASE WHEN rn=cnt THEN amount-coalesce(sum(part) OVER(ORDER BY enterprise_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) ELSE part END
  FROM (SELECT enterprise_id,trunc(amount::numeric*loss_bps/10000)::bigint AS part,row_number() OVER(ORDER BY enterprise_id) rn,count(*) OVER() cnt FROM stock_v2.contract_shares WHERE partnership_id=p AND version=req.contract_version) q;
  RETURN jsonb_build_object('amount_minor',amount,'currency','DZD');
 END IF;
 IF req.operation='liquidation' THEN RETURN stock_v2.final_liquidation(a,p,d,req.id); END IF;
 IF req.operation='monthly_close' THEN
  IF (d->>'month')!~'^[0-9]{4}-[0-9]{2}$' OR ((d->>'month')||'-01')::date>=date_trunc('month',now())::date THEN RAISE EXCEPTION 'Only past months may be closed'; END IF;
  result:=stock_v2.month_summary(p,((d->>'month')||'-01')::date);
  IF result IS DISTINCT FROM d->'snapshot' THEN RAISE EXCEPTION 'Report changed; submit new closing request'; END IF;
  INSERT INTO stock_v2.monthly_closures VALUES(p,((d->>'month')||'-01')::date,req.id,result,now());
  RETURN jsonb_build_object('month',d->>'month','closed',true);
 END IF;
 IF req.operation='supplier_resolve' THEN RETURN stock_v2.supplier_resolve(a,p,d,req.id); END IF;
 IF req.operation='correct_sale' THEN RETURN stock_v2.correct_sale(a,p,d,req.id); END IF;
 IF req.operation IN ('profit_advance','profit_repay') THEN
  SELECT * INTO STRICT w FROM stock_v2.cash_accounts WHERE id=(d->>'wallet_id')::uuid AND partnership_id=p AND currency='DZD' FOR UPDATE;
  party:=(d->>'party_id')::uuid; amount:=(d->>'amount_minor')::bigint;
  IF amount IS NULL OR amount<=0 THEN RAISE EXCEPTION 'Invalid profit settlement amount'; END IF;
  result:=stock_v2.lot_cash_profit(p,(d->>'lot_id')::uuid);
  SELECT x INTO result FROM jsonb_array_elements(result->'shares') x WHERE x->>'party_id'=party::text;
  IF result IS NULL THEN RAISE EXCEPTION 'Invalid party or lot'; END IF;
  IF req.operation='profit_advance' THEN
   IF amount>(result->>'available_minor')::bigint THEN RAISE EXCEPTION 'Profit not recovered or advance exceeds current share'; END IF;
   PERFORM stock_v2.post_cash(a,w.id,party,-amount,'profit_advance',req.id);
  ELSE
   IF amount>(result->>'advanced_minor')::bigint THEN RAISE EXCEPTION 'Repayment exceeds outstanding advances'; END IF;
   PERFORM stock_v2.post_cash(a,w.id,party,amount,'profit_repay',req.id);
  END IF;
  INSERT INTO stock_v2.profit_advances(request_id,lot_id,party_id,amount_minor,actor_id) VALUES(req.id,(d->>'lot_id')::uuid,party,CASE WHEN req.operation='profit_advance' THEN amount ELSE -amount END,a);
  RETURN jsonb_build_object('lot_id',d->>'lot_id','amount_minor',amount,'operation',req.operation);
 END IF;
 IF req.operation='writeoff' THEN RETURN stock_v2.writeoff_sale(a,p,(d->>'party_id')::uuid,(d->>'sale_id')::uuid,req.id,d->>'reason'); END IF;
 IF req.operation='deposit_refund' THEN
  RETURN stock_v2.refund_deposit(a,p,(d->>'party_id')::uuid,(d->>'reservation_id')::uuid,req.id);
 END IF;
 IF req.operation='close_partnership' THEN
  IF EXISTS(SELECT 1 FROM stock_v2.lots WHERE partnership_id=p AND status<>'closed') OR EXISTS(SELECT 1 FROM stock_v2.cash_accounts WHERE partnership_id=p AND balance<>0) OR EXISTS(SELECT 1 FROM stock_v2.supplier_debts WHERE partnership_id=p AND paid_minor<>total_minor) OR EXISTS(SELECT 1 FROM stock_v2.deferred_withdrawals WHERE partnership_id=p AND status='pending') OR EXISTS(SELECT 1 FROM stock_v2.reservation_deposits rd JOIN stock_v2.cash_accounts ca ON ca.id=rd.wallet_id WHERE ca.partnership_id=p AND rd.status='held') OR EXISTS(SELECT 1 FROM stock_v2.fx_reserves WHERE partnership_id=p AND cad_minor<>0) OR EXISTS(SELECT 1 FROM stock_v2.approval_requests WHERE partnership_id=p AND status='pending' AND id<>req.id) THEN RAISE EXCEPTION 'Settle stock, cash, debts, requests and recovery reserve before closing'; END IF;
  IF EXISTS(SELECT 1 FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.kind IN ('advance','advance_repay') GROUP BY ca.currency,ce.party_id HAVING sum(ce.amount)<>0) THEN RAISE EXCEPTION 'Outstanding advances'; END IF;
  IF EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp CROSS JOIN (SELECT DISTINCT currency FROM stock_v2.cash_accounts WHERE partnership_id=p UNION SELECT currency FROM stock_v2.capital_goods WHERE partnership_id=p UNION SELECT 'DZD'::char(3)) currencies WHERE pp.partnership_id=p AND (stock_v2.available_entitlement(p,pp.enterprise_id,currencies.currency,'withdraw_capital')<>0 OR (currencies.currency='DZD' AND stock_v2.available_entitlement(p,pp.enterprise_id,'DZD','withdraw_profit')<>0))) THEN RAISE EXCEPTION 'Outstanding capital or profit allocation requires settlement'; END IF;
  UPDATE stock_v2.partnerships SET status='closed' WHERE id=p;
  RETURN jsonb_build_object('status','closed');
 END IF;
 IF req.operation IN ('goods_capital','supplier_credit') THEN
  party:=(d->>'party_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=party) THEN RAISE EXCEPTION 'Invalid party'; END IF;
  SELECT * INTO STRICT item FROM stock_v2.inventory WHERE id=(d->>'inventory_id')::uuid AND partnership_id=p FOR UPDATE;
  IF item.purchase_cost_minor<=0 OR EXISTS(SELECT 1 FROM stock_v2.lot_closures WHERE lot_id=item.lot_id) OR EXISTS(SELECT 1 FROM stock_v2.inventory_funding WHERE inventory_id=item.id AND expense_kind='purchase') OR EXISTS(SELECT 1 FROM stock_v2.supplier_debts WHERE inventory_id=item.id) THEN RAISE EXCEPTION 'Purchase already financed or closed'; END IF;
  IF req.operation='goods_capital' THEN
   INSERT INTO stock_v2.capital_goods VALUES(req.id,p,party,item.id,item.purchase_currency,item.purchase_cost_minor);
   INSERT INTO stock_v2.inventory_funding VALUES(item.id,'purchase','goods',req.id);
  ELSE
   INSERT INTO stock_v2.supplier_debts(id,partnership_id,inventory_id,party_id,supplier,currency,total_minor,due_date) VALUES(req.id,p,item.id,party,d->>'supplier',item.purchase_currency,item.purchase_cost_minor,(d->>'due_date')::date);
  END IF;
  RETURN jsonb_build_object('id',req.id,'amount_minor',item.purchase_cost_minor,'currency',item.purchase_currency);
 END IF;
 IF req.operation='cancel_sale' THEN
  RETURN stock_v2.cancel_sale(a,(d->>'sale_id')::uuid,p,(d->>'party_id')::uuid,req.id);
 END IF;
 IF req.operation='resolve_incident' AND d->>'decision'='loss' THEN
  UPDATE stock_v2.inventory SET incident_resolution='loss',remaining=0 WHERE id=(d->>'inventory_id')::uuid AND partnership_id=p AND status='incident' AND remaining=quantity AND incident_resolution IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Incident no longer eligible'; END IF;
  IF d ? 'loss_shares' THEN
   IF stock_v2.valid_loss_split(p,d->'loss_shares') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Exceptional loss percentages must total 100 percent'; END IF;
   INSERT INTO stock_v2.incident_loss_splits VALUES((d->>'inventory_id')::uuid,req.id,d->'loss_shares',d->>'note');
  END IF;
  RETURN jsonb_build_object('decision','loss','inventory_id',d->>'inventory_id');
 END IF;
 IF req.operation='close_lot' THEN
  RETURN stock_v2.close_lot(a,p,(d->>'lot_id')::uuid);
 END IF;
 SELECT * INTO STRICT w FROM stock_v2.cash_accounts WHERE id=(d->>'wallet_id')::uuid AND partnership_id=p FOR UPDATE;
 party:=(d->>'party_id')::uuid;
 IF party IS NULL OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=party) THEN RAISE EXCEPTION 'Invalid party'; END IF;
 IF req.operation='supplier_payment' THEN
  SELECT * INTO STRICT debt FROM stock_v2.supplier_debts WHERE id=(d->>'debt_id')::uuid AND partnership_id=p FOR UPDATE;
  amount:=(d->>'amount_minor')::bigint;
  IF debt.currency<>w.currency OR debt.party_id<>party OR amount IS NULL OR amount<=0 OR amount>debt.total_minor-debt.paid_minor THEN RAISE EXCEPTION 'Invalid supplier repayment'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,'supplier_repay',req.id);
  UPDATE stock_v2.supplier_debts SET paid_minor=paid_minor+amount WHERE id=debt.id;
  IF debt.paid_minor+amount=debt.total_minor THEN INSERT INTO stock_v2.inventory_funding VALUES(debt.inventory_id,'purchase','supplier',req.id); END IF;
  RETURN jsonb_build_object('paid_minor',debt.paid_minor+amount,'remaining_minor',debt.total_minor-debt.paid_minor-amount);
 END IF;
 IF req.operation IN ('deferred_pay','deferred_cancel') THEN
  SELECT * INTO STRICT deferred FROM stock_v2.deferred_withdrawals WHERE id=(d->>'deferred_id')::uuid AND partnership_id=p AND status='pending' FOR UPDATE;
  IF deferred.wallet_id<>w.id OR deferred.party_id<>party THEN RAISE EXCEPTION 'Withdrawal scope mismatch'; END IF;
  UPDATE stock_v2.deferred_withdrawals SET status=CASE WHEN req.operation='deferred_pay' THEN 'paid' ELSE 'cancelled' END,resolved_by=req.id WHERE id=deferred.id;
  IF req.operation='deferred_pay' THEN
   IF deferred.amount_minor>stock_v2.available_entitlement(p,party,w.currency,deferred.kind) THEN RAISE EXCEPTION 'Entitlement no longer sufficient'; END IF;
   PERFORM stock_v2.post_cash(a,w.id,party,-deferred.amount_minor,deferred.kind,req.id);
  END IF;
  RETURN jsonb_build_object('id',deferred.id,'status',CASE WHEN req.operation='deferred_pay' THEN 'paid' ELSE 'cancelled' END);
 END IF;
 IF req.operation='resolve_incident' THEN
  IF d->>'decision' IS DISTINCT FROM 'repair' THEN RAISE EXCEPTION 'Unsupported incident decision'; END IF;
  SELECT * INTO STRICT item FROM stock_v2.inventory WHERE id=(d->>'inventory_id')::uuid AND partnership_id=p AND status='incident' AND incident_resolution IS NULL FOR UPDATE;
  amount:=(d->>'amount_minor')::bigint; payment_source:=d->>'payment_source';
  IF amount IS NULL OR amount<0 OR payment_source IS NULL OR payment_source NOT IN ('common','capital','advance') OR w.currency NOT IN ('CAD','DZD') THEN RAISE EXCEPTION 'Invalid repair'; END IF;
  IF amount>0 THEN
   IF payment_source<>'common' THEN PERFORM stock_v2.post_cash(a,w.id,party,amount,payment_source,req.id); END IF;
   PERFORM stock_v2.post_cash(a,w.id,party,-amount,'expense',req.id);
   INSERT INTO stock_v2.inventory_extra_costs(inventory_id,request_id,currency,amount_minor,note) VALUES(item.id,req.id,w.currency,amount,coalesce(d->>'note','Repair'));
  END IF;
  UPDATE stock_v2.inventory SET status='available',incident_resolution='repair' WHERE id=item.id;
  RETURN jsonb_build_object('decision','repair','inventory_id',item.id);
 END IF;
 IF req.operation='fund_item' THEN
  SELECT * INTO STRICT item FROM stock_v2.inventory WHERE id=(d->>'inventory_id')::uuid AND partnership_id=p FOR UPDATE;
  IF EXISTS(SELECT 1 FROM stock_v2.lot_closures WHERE lot_id=item.lot_id) THEN RAISE EXCEPTION 'Closed lot'; END IF;
  cost_kind:=d->>'cost_kind'; payment_source:=d->>'payment_source';
  IF cost_kind='purchase' AND w.currency=item.purchase_currency THEN amount:=item.purchase_cost_minor;
  ELSIF cost_kind='transport' AND w.currency=item.transport_currency THEN amount:=item.transport_cost_minor;
  ELSE RAISE EXCEPTION 'Incompatible cost currency'; END IF;
  IF amount<=0 OR payment_source IS NULL OR payment_source NOT IN ('common','capital','advance') THEN RAISE EXCEPTION 'Invalid funding'; END IF;
  IF cost_kind='purchase' AND EXISTS(SELECT 1 FROM stock_v2.supplier_debts WHERE inventory_id=item.id) THEN RAISE EXCEPTION 'Use supplier debt repayment'; END IF;
  INSERT INTO stock_v2.inventory_funding VALUES(item.id,cost_kind,payment_source,req.id);
  IF payment_source<>'common' THEN PERFORM stock_v2.post_cash(a,w.id,party,amount,payment_source,req.id); END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,CASE WHEN cost_kind='purchase' THEN 'purchase' ELSE 'expense' END,req.id);
  RETURN jsonb_build_object('inventory_id',item.id,'amount_minor',amount);
 END IF;
 IF req.operation='fx' THEN
  SELECT * INTO STRICT w2 FROM stock_v2.cash_accounts WHERE id=(d->>'destination_wallet_id')::uuid AND partnership_id=p FOR UPDATE;
  purpose:=d->>'purpose'; cad:=(d->>'cad_minor')::bigint; dzd:=(d->>'dzd_minor')::bigint;
  IF w.currency<>'DZD' OR w2.currency<>'CAD' OR cad<=0 OR dzd<=0 OR purpose NOT IN ('recover_cost','capital','profit','other') OR purpose IS NULL THEN RAISE EXCEPTION 'Invalid FX destination'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-dzd,'fx_out',req.id); PERFORM stock_v2.post_cash(a,w2.id,party,cad,'fx_in',req.id);
  INSERT INTO stock_v2.fx_destinations VALUES(req.id,p,purpose,cad,dzd);
  IF purpose='recover_cost' THEN PERFORM stock_v2.record_fx_transfer(p,cad,dzd,req.id); END IF;
  RETURN jsonb_build_object('rate',dzd::numeric/cad,'purpose',purpose);
 END IF;
 amount:=(d->>'amount_minor')::bigint;
 IF amount IS NULL OR amount<=0 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
 IF req.operation='defer_withdrawal' THEN
  withdrawal_kind:=d->>'withdrawal_kind';
  IF withdrawal_kind NOT IN ('withdraw_capital','withdraw_profit') OR withdrawal_kind IS NULL OR amount>stock_v2.available_entitlement(p,party,w.currency,withdrawal_kind) THEN RAISE EXCEPTION 'Insufficient entitlement for deferred withdrawal'; END IF;
  INSERT INTO stock_v2.deferred_withdrawals(id,partnership_id,party_id,wallet_id,currency,kind,amount_minor) VALUES(req.id,p,party,w.id,w.currency,withdrawal_kind,amount);
  RETURN jsonb_build_object('id',req.id,'status','pending');
 ELSIF req.operation='reinvest_profit' THEN
  IF w.currency<>'DZD' OR amount>stock_v2.available_entitlement(p,party,'DZD','withdraw_profit') THEN RAISE EXCEPTION 'Insufficient finalized DZD profit'; END IF;
  INSERT INTO stock_v2.profit_reinvestments VALUES(req.id,p,party,amount,now());
  RETURN jsonb_build_object('id',req.id,'amount_minor',amount);
 ELSIF req.operation IN ('capital','advance') THEN
  PERFORM stock_v2.post_cash(a,w.id,party,amount,req.operation,req.id);
 ELSIF req.operation IN ('withdraw_capital','advance_repay') THEN
  SELECT coalesce(sum(ce.amount),0) INTO cap FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ca.currency=w.currency AND ce.party_id=party AND ce.kind IN (CASE WHEN req.operation='withdraw_capital' THEN 'capital' ELSE 'advance' END,req.operation);
  IF req.operation='withdraw_capital' THEN cap:=stock_v2.available_entitlement(p,party,w.currency,'withdraw_capital'); END IF;
  IF amount>cap THEN RAISE EXCEPTION 'Withdrawal exceeds recorded contribution or advance'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,req.operation,req.id);
 ELSIF req.operation='withdraw_profit' THEN
  IF w.currency<>'DZD' THEN RAISE EXCEPTION 'Profit withdrawal uses DZD settlement'; END IF;
  SELECT coalesce(sum(ps.amount_dzd_minor),0) INTO cap FROM stock_v2.lot_profit_shares ps JOIN stock_v2.lots lo ON lo.id=ps.lot_id WHERE lo.partnership_id=p AND ps.enterprise_id=party;
  cap:=cap+(SELECT coalesce(sum(ce.amount),0) FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.party_id=party AND ce.kind='withdraw_profit');
  cap:=stock_v2.available_entitlement(p,party,w.currency,'withdraw_profit');
  IF amount>cap THEN RAISE EXCEPTION 'Not enough finalized profit'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,'withdraw_profit',req.id);
 ELSIF req.operation='expense' THEN
  -- General expenses are tracked separately; do not silently deduct twice from lots.
  IF length(trim(coalesce(d->>'note','')))=0 THEN RAISE EXCEPTION 'Expense description required'; END IF;
  SELECT * INTO STRICT item FROM stock_v2.inventory WHERE id=(d->>'inventory_id')::uuid AND partnership_id=p AND lot_id IS NOT NULL FOR UPDATE;
  IF EXISTS(SELECT 1 FROM stock_v2.lot_closures WHERE lot_id=item.lot_id) OR w.currency NOT IN ('CAD','DZD') THEN RAISE EXCEPTION 'Expense must belong to an open lot and CAD/DZD currency'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,'expense',req.id);
  INSERT INTO stock_v2.inventory_extra_costs(inventory_id,request_id,currency,amount_minor,note) VALUES(item.id,req.id,w.currency,amount,d->>'note');
 ELSE RAISE EXCEPTION 'Unsupported operation';
 END IF;
 RETURN jsonb_build_object('amount_minor',amount,'wallet_id',w.id);
END $$;
CREATE OR REPLACE FUNCTION stock_v2.api(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid; e uuid; p uuid; s uuid; id uuid; l uuid; c uuid; w uuid; other uuid; result jsonb;
 existing stock_v2.command_results%ROWTYPE; inv stock_v2.inventory%ROWTYPE; lo stock_v2.lots%ROWTYPE;
 partner stock_v2.partnerships%ROWTYPE; rq stock_v2.approval_requests%ROWTYPE;
 invitation stock_v2.invitations%ROWTYPE; wallet stock_v2.cash_accounts%ROWTYPE;
 sale stock_v2.sales%ROWTYPE; rowdata jsonb; v_version int; countvotes int; required int;
 amount bigint; paid bigint; qty numeric(18,3); terms jsonb; n int; v_currency char(3);
 isread boolean; ok boolean; email text; kind text; threshold int; cursor_id uuid; actor_party uuid; dep stock_v2.reservation_deposits%ROWTYPE; dep_amount bigint:=0; transfer_peer uuid;
BEGIN
 IF op IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();
 isread:=op IN ('home','stores','partnership','inventory','sales','approvals','audit','invitations','wallets','lots','customers','lot_detail','team','sale_wallets','finance.details','credit.schedule','reports.monthly','stock.alerts','reservation.deposits','lot.cash_profit','supplier.history','sale.corrections','finance.liquidation','reports.summary','reminders');
 IF NOT isread THEN
  IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
  SELECT * INTO existing FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
  IF FOUND THEN
   IF existing.action<>op OR existing.payload<>d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
   RETURN existing.result;
  END IF;
 END IF;
 e:=(d->>'enterprise_id')::uuid; p:=(d->>'partnership_id')::uuid; s:=(d->>'store_id')::uuid;
 cursor_id:=(d->>'after')::uuid;
 -- Serializes shared financial or inventory changes within one partnership.
 IF p IS NOT NULL THEN
  IF NOT stock_v2.part_owner(a,p) AND NOT (op IN ('inventory','sale.create','payment.add','sales','lot_detail','sale_wallets','reservation.create','reservation.cancel','credit.schedule') AND stock_v2.can_store(a,e,s,CASE WHEN op IN ('sale.create','payment.add','sale_wallets','reservation.create','reservation.cancel','credit.schedule') THEN 'sale' ELSE 'stock' END) AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden partnership' USING ERRCODE='42501'; END IF;
  -- Acquire both partnership locks in canonical order before any transfer vote.
  IF op='transfer.create' THEN
   transfer_peer:=(d->>'target_partnership_id')::uuid;
   IF transfer_peer IS NULL OR NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=transfer_peer AND enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden transfer'; END IF;
  ELSIF op='approval.vote' THEN
   SELECT CASE WHEN t.source_partnership=p THEN t.target_partnership ELSE t.source_partnership END INTO transfer_peer FROM stock_v2.partnership_transfers t WHERE (t.source_request=(d->>'id')::uuid AND t.source_partnership=p OR t.target_request=(d->>'id')::uuid AND t.target_partnership=p);
  END IF;
  IF transfer_peer IS NOT NULL THEN PERFORM 1 FROM stock_v2.partnerships pa WHERE pa.id IN(p,transfer_peer) ORDER BY pa.id FOR UPDATE; END IF;
  IF NOT isread THEN SELECT * INTO STRICT partner FROM stock_v2.partnerships WHERE stock_v2.partnerships.id=p FOR UPDATE; END IF;
 END IF;
 CASE op
 WHEN 'home' THEN
  SELECT jsonb_build_object('account_id',a,'enterprises',coalesce((SELECT jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'role',m.role) ORDER BY en.name) FROM stock_v2.memberships m JOIN stock_v2.enterprises en ON en.id=m.enterprise_id WHERE m.account_id=a AND m.revoked_at IS NULL),'[]'::jsonb),
   'partnerships',coalesce((SELECT jsonb_agg(jsonb_build_object('id',pa.id,'name',pa.name,'currency',pa.currency,'status',pa.status) ORDER BY pa.name) FROM stock_v2.partnerships pa WHERE stock_v2.part_owner(a,pa.id)),'[]'::jsonb)) INTO result;
 WHEN 'enterprise.create' THEN
  INSERT INTO stock_v2.enterprises(name) VALUES(d->>'name') RETURNING stock_v2.enterprises.id INTO e;
  INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(e,a,'owner');
  result:=jsonb_build_object('id',e);
 WHEN 'stores' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT st.id,st.name,st.country FROM stock_v2.stores st WHERE st.enterprise_id=e AND (stock_v2.is_owner(a,e) OR EXISTS(SELECT 1 FROM stock_v2.store_permissions sp JOIN stock_v2.memberships m USING(enterprise_id,account_id) WHERE sp.store_id=st.id AND sp.account_id=a AND m.revoked_at IS NULL)) AND (cursor_id IS NULL OR st.id>cursor_id) ORDER BY st.id LIMIT 50) q;
 WHEN 'store.create' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  INSERT INTO stock_v2.stores(enterprise_id,name,country) VALUES(e,d->>'name',upper(d->>'country')) RETURNING stock_v2.stores.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'team' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT m.account_id,ac.email,m.role,m.revoked_at,(SELECT coalesce(jsonb_agg(jsonb_build_object('store_id',sp.store_id,'permission',sp.permission)),'[]') FROM stock_v2.store_permissions sp WHERE sp.enterprise_id=e AND sp.account_id=m.account_id) AS permissions FROM stock_v2.memberships m JOIN stock_v2.accounts ac ON ac.id=m.account_id WHERE m.enterprise_id=e AND (cursor_id IS NULL OR m.account_id>cursor_id) ORDER BY m.account_id LIMIT 50) q;
 WHEN 'employee.permissions' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.memberships m WHERE m.enterprise_id=e AND m.account_id=(d->>'account_id')::uuid AND m.role='employee' AND m.revoked_at IS NULL) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden employee or store'; END IF;
  IF jsonb_typeof(d->'permissions') IS DISTINCT FROM 'array' OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(d->'permissions') q(value) WHERE value NOT IN ('stock','sale','receive','customers')) THEN RAISE EXCEPTION 'Invalid permissions'; END IF;
  DELETE FROM stock_v2.store_permissions WHERE enterprise_id=e AND store_id=s AND account_id=(d->>'account_id')::uuid;
  INSERT INTO stock_v2.store_permissions SELECT e,s,(d->>'account_id')::uuid,value FROM jsonb_array_elements_text(d->'permissions') q(value) ON CONFLICT DO NOTHING;
  result:=jsonb_build_object('ok',true);
 WHEN 'employee.revoke' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  UPDATE stock_v2.memberships SET revoked_at=now() WHERE enterprise_id=e AND account_id=(d->>'account_id')::uuid AND role='employee' AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found'; END IF;
  DELETE FROM stock_v2.store_permissions WHERE enterprise_id=e AND account_id=(d->>'account_id')::uuid;
  result:=jsonb_build_object('ok',true);
 WHEN 'partnership.create' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  INSERT INTO stock_v2.partnerships(name,currency) VALUES(d->>'name',upper(d->>'currency')) RETURNING stock_v2.partnerships.id INTO p;
  INSERT INTO stock_v2.partnership_parties VALUES(p,e);
  result:=jsonb_build_object('id',p);
 WHEN 'invite.create' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden enterprise'; END IF;
  kind:=d->>'kind';
  IF (kind='partner' AND (p IS NULL OR partner.status<>'draft' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e))) OR (kind='employee' AND p IS NOT NULL) THEN RAISE EXCEPTION 'Invalid invitation scope'; END IF;
  email:=lower(trim(d->>'email'));
  IF email IS NULL OR email NOT LIKE '%_@_%._%' OR length(email)>254 THEN RAISE EXCEPTION 'Invalid invitation email'; END IF;
  INSERT INTO stock_v2.invitations(enterprise_id,partnership_id,email,kind,created_by) VALUES(e,p,email,kind,a) RETURNING stock_v2.invitations.id INTO id;
  result:=jsonb_build_object('code',id);
 WHEN 'invitations' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT i.id,i.kind,i.expires_at,en.name AS from_enterprise,pa.name AS partnership FROM stock_v2.invitations i JOIN stock_v2.enterprises en ON en.id=i.enterprise_id LEFT JOIN stock_v2.partnerships pa ON pa.id=i.partnership_id JOIN stock_v2.accounts ac ON ac.id=a WHERE i.email=ac.email AND i.expires_at>now() AND i.accepted_at IS NULL ORDER BY i.expires_at LIMIT 50) q;
 WHEN 'invite.accept' THEN
  -- A cryptographically random code AND verified matching email are required.
  SELECT i.* INTO STRICT invitation FROM stock_v2.invitations i JOIN stock_v2.accounts ac ON ac.id=a AND ac.email=i.email WHERE i.id=(d->>'code')::uuid AND i.expires_at>now() AND i.accepted_at IS NULL FOR UPDATE OF i;
  IF invitation.kind='partner' THEN
   IF NOT stock_v2.is_owner(a,e) OR e=invitation.enterprise_id THEN RAISE EXCEPTION 'Recipient must own a different enterprise'; END IF;
   p:=invitation.partnership_id;
   PERFORM 1 FROM stock_v2.partnerships pa WHERE pa.id=p AND pa.status='draft' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Partnership no longer in draft'; END IF;
   IF EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=p) THEN RAISE EXCEPTION 'Contract already proposed; start a new partnership'; END IF;
   INSERT INTO stock_v2.partnership_parties VALUES(p,e);
  ELSE
   e:=invitation.enterprise_id;
   INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(e,a,'employee') ON CONFLICT(enterprise_id,account_id) DO UPDATE SET revoked_at=NULL WHERE stock_v2.memberships.role='employee';
   IF NOT FOUND THEN RAISE EXCEPTION 'Already an owner'; END IF;
  END IF;
  UPDATE stock_v2.invitations SET accepted_at=now() WHERE stock_v2.invitations.id=invitation.id;
  result:=jsonb_build_object('enterprise_id',e,'partnership_id',p);
 WHEN 'partnership' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden partnership'; END IF;
  SELECT jsonb_build_object('id',pa.id,'name',pa.name,'status',pa.status,'currency',pa.currency,'active_version',pa.active_version,
   'parties',(SELECT jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'my_enterprise',stock_v2.is_owner(a,en.id))) FROM stock_v2.partnership_parties pp JOIN stock_v2.enterprises en ON en.id=pp.enterprise_id WHERE pp.partnership_id=p),
   'contracts',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.version DESC) FROM (SELECT ct.version,ct.terms,(SELECT jsonb_agg(jsonb_build_object('enterprise_id',cs.enterprise_id,'profit_bps',cs.profit_bps,'loss_bps',cs.loss_bps,'approved',EXISTS(SELECT 1 FROM stock_v2.contract_approvals ca WHERE ca.partnership_id=p AND ca.version=ct.version AND ca.enterprise_id=cs.enterprise_id))) FROM stock_v2.contract_shares cs WHERE cs.partnership_id=p AND cs.version=ct.version) AS shares FROM stock_v2.contracts ct WHERE ct.partnership_id=p ORDER BY ct.version DESC LIMIT 10) q),'[]'),
   'fx', (SELECT jsonb_build_object('cad_minor',fr.cad_minor,'dzd_minor',fr.dzd_minor,'rate',stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor)) FROM stock_v2.fx_reserves fr WHERE fr.partnership_id=p)) INTO result FROM stock_v2.partnerships pa WHERE pa.id=p;
 WHEN 'contract.propose' THEN
  IF NOT stock_v2.part_owner(a,p) OR partner.status NOT IN ('draft','active') THEN RAISE EXCEPTION 'Forbidden contract'; END IF;
  IF jsonb_typeof(d->'shares') IS DISTINCT FROM 'array' OR jsonb_typeof(d->'terms') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid contract'; END IF;
  terms:=d->'terms'; SELECT count(*) INTO n FROM stock_v2.partnership_parties WHERE partnership_id=p;
  threshold:=coalesce((terms->>'approval_count')::int,n);
  IF n<2 OR threshold<2 OR threshold>n OR (n=2 AND threshold<>2) OR coalesce(terms->>'stock_policy','keep') NOT IN ('keep','apply_remaining') THEN RAISE EXCEPTION 'Invalid approval or stock rule'; END IF;
  SELECT coalesce(max(ct.version),0)+1 INTO v_version FROM stock_v2.contracts ct WHERE ct.partnership_id=p;
  INSERT INTO stock_v2.contracts VALUES(p,v_version,terms||jsonb_build_object('approval_count',threshold),now());
  INSERT INTO stock_v2.contract_shares(partnership_id,version,enterprise_id,profit_bps,loss_bps)
  SELECT p,v_version,(j->>'enterprise_id')::uuid,(j->>'profit_bps')::int,(j->>'loss_bps')::int FROM jsonb_array_elements(d->'shares') q(j);
  IF (SELECT count(*)=n AND coalesce(sum(cs.profit_bps),0)=10000 AND coalesce(sum(cs.loss_bps),0)=10000 FROM stock_v2.contract_shares cs WHERE cs.partnership_id=p AND cs.version=v_version) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Both profit and loss shares must total 100%%'; END IF;
  result:=jsonb_build_object('version',v_version);
 WHEN 'contract.approve' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT stock_v2.part_owner(a,p) OR partner.status NOT IN ('draft','active') THEN RAISE EXCEPTION 'Forbidden contract approval'; END IF;
  v_version:=(d->>'version')::int;
  IF v_version IS DISTINCT FROM (SELECT max(ct.version) FROM stock_v2.contracts ct WHERE ct.partnership_id=p) OR v_version<=coalesce(partner.active_version,0) THEN RAISE EXCEPTION 'Only most recent proposal can be approved'; END IF;
  INSERT INTO stock_v2.contract_approvals(partnership_id,version,enterprise_id,account_id) VALUES(p,v_version,e,a) ON CONFLICT DO NOTHING;
  ok:=stock_v2.contract_ready(p,v_version);
  IF ok THEN
   UPDATE stock_v2.partnerships SET active_version=v_version,status='active' WHERE stock_v2.partnerships.id=p;
   SELECT ct.terms INTO terms FROM stock_v2.contracts ct WHERE ct.partnership_id=p AND ct.version=v_version;
   IF terms->>'stock_policy'='apply_remaining' THEN UPDATE stock_v2.lots SET contract_version=v_version WHERE partnership_id=p AND status<>'closed' AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv JOIN stock_v2.sale_items si ON si.inventory_id=iv.id WHERE iv.lot_id=stock_v2.lots.id); END IF;
  END IF;
  result:=jsonb_build_object('active',ok,'version',v_version);
 WHEN 'wallet.create' THEN
  IF NOT stock_v2.is_owner(a,e) OR (p IS NOT NULL AND (partner.status<>'active' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e))) THEN RAISE EXCEPTION 'Forbidden wallet'; END IF;
  INSERT INTO stock_v2.cash_accounts(partnership_id,enterprise_id,name,currency) VALUES(p,e,d->>'name',upper(d->>'currency')) RETURNING stock_v2.cash_accounts.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'wallets' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden wallet'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ca.id,ca.name,ca.currency,ca.balance::text,ca.enterprise_id,(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT ce.kind,ce.party_id,ce.amount::text,ce.created_at FROM stock_v2.cash_entries ce WHERE ce.wallet_id=ca.id ORDER BY ce.created_at DESC,ce.id DESC LIMIT 10) x) AS recent_entries FROM stock_v2.cash_accounts ca WHERE (p IS NOT NULL AND ca.partnership_id=p OR p IS NULL AND ca.partnership_id IS NULL AND ca.enterprise_id=e) AND (cursor_id IS NULL OR ca.id>cursor_id) ORDER BY ca.id LIMIT 50) q;
 WHEN 'sale_wallets' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden sale wallet'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ca.id,ca.name,ca.currency FROM stock_v2.cash_accounts ca WHERE ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p ORDER BY ca.id LIMIT 50) q;
 WHEN 'wallet.personal_fund' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Personal wallet only'; END IF;
  w:=(d->>'wallet_id')::uuid; amount:=(d->>'amount_minor')::bigint;
  IF amount IS NULL OR amount<=0 OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NULL) THEN RAISE EXCEPTION 'Invalid wallet or amount'; END IF;
  PERFORM stock_v2.post_cash(a,w,e,amount,'capital',k); result:=jsonb_build_object('ok',true);
 WHEN 'transfer.create' THEN
  result:=stock_v2.create_transfer(a,p,e,d);
  p:=NULL; -- Only the common merchant sees both references.
 WHEN 'approval.request' THEN
  IF NOT stock_v2.part_owner(a,p) OR partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden request'; END IF;
  kind:=d->>'operation'; rowdata:=d->'payload';
  IF kind IS NULL OR kind NOT IN ('capital','advance','withdraw_capital','withdraw_profit','advance_repay','expense','fx','close_lot','fund_item','cancel_sale','resolve_incident','goods_capital','supplier_credit','supplier_payment','defer_withdrawal','deferred_pay','deferred_cancel','reinvest_profit','close_partnership','deposit_refund','writeoff','profit_advance','profit_repay','supplier_resolve','correct_sale','general_expense','liquidation','monthly_close') OR jsonb_typeof(rowdata) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unsupported financial operation'; END IF;
  IF kind='liquidation' THEN
   rowdata:=rowdata||jsonb_build_object('snapshot',stock_v2.liquidation_snapshot(p));
  ELSIF kind='monthly_close' THEN
   IF (rowdata->>'month') IS NULL OR (rowdata->>'month')!~'^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Month YYYY-MM required'; END IF;
   rowdata:=rowdata||jsonb_build_object('snapshot',stock_v2.month_summary(p,((rowdata->>'month')||'-01')::date));
  ELSIF kind='supplier_resolve' THEN
   SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p AND iv.status IN ('available','incident');
   IF NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) OR rowdata->>'decision' NOT IN ('refund','replacement') THEN RAISE EXCEPTION 'Invalid supplier resolution'; END IF;
   rowdata:=rowdata||jsonb_build_object('old_imei',inv.imei,'old_serial',inv.serial);
  ELSIF kind='correct_sale' THEN
   SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(rowdata->>'sale_id')::uuid AND sa.partnership_id=p AND sa.enterprise_id=(rowdata->>'party_id')::uuid AND sa.cancelled_at IS NULL;
   SELECT stock_v2.sale_amount(si.sale_id,si.amount_minor) INTO STRICT amount FROM stock_v2.sale_items si WHERE si.sale_id=sale.id;
   SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
   SELECT coalesce(max(sc.version),0)+1 INTO v_version FROM stock_v2.sale_corrections sc WHERE sc.sale_id=sale.id;
   rowdata:=rowdata||jsonb_build_object('old_amount_minor',amount::text,'base_paid_minor',paid::text,'version',v_version);
  ELSIF kind IN ('profit_advance','profit_repay') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.lots lt WHERE lt.id=(rowdata->>'lot_id')::uuid AND lt.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND ca.partnership_id=p AND ca.currency='DZD') OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Invalid lot, wallet or party'; END IF;
  ELSIF kind='deposit_refund' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.reservations rs JOIN stock_v2.inventory iv ON iv.id=rs.inventory_id JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=rs.id WHERE rs.id=(rowdata->>'reservation_id')::uuid AND rs.enterprise_id=(rowdata->>'party_id')::uuid AND iv.partnership_id=p AND rd.status='held' AND (rs.cancelled_at IS NOT NULL OR rs.expires_at<=now())) THEN RAISE EXCEPTION 'No eligible deposit'; END IF;
  ELSIF kind='close_partnership' THEN
   IF rowdata<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid closing request'; END IF;
  ELSIF kind IN ('goods_capital','supplier_credit') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Invalid purchase or party'; END IF;
  ELSIF kind='close_lot' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.lots lt WHERE lt.id=(rowdata->>'lot_id')::uuid AND lt.partnership_id=p AND lt.status='received') THEN RAISE EXCEPTION 'Lot not eligible for closure'; END IF;
  ELSIF kind IN ('cancel_sale','writeoff') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.sales sa WHERE sa.id=(rowdata->>'sale_id')::uuid AND sa.partnership_id=p AND sa.enterprise_id=(rowdata->>'party_id')::uuid AND sa.cancelled_at IS NULL) THEN RAISE EXCEPTION 'Invalid sale'; END IF;
  ELSIF kind='resolve_incident' AND rowdata->>'decision'='loss' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p AND iv.status='incident') THEN RAISE EXCEPTION 'Invalid incident'; END IF;
  ELSE
   IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND ca.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Wallet or party outside partnership'; END IF;
  END IF;
  INSERT INTO stock_v2.approval_requests(partnership_id,operation,payload,requested_by,contract_version,client_request) VALUES(p,kind,rowdata,a,partner.active_version,k) RETURNING stock_v2.approval_requests.id INTO id;
  result:=jsonb_build_object('id',id,'status','pending');
 WHEN 'approvals' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden approvals'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ar.id,ar.operation,ar.payload,ar.status,ar.created_at,ar.contract_version,(SELECT coalesce(jsonb_agg(jsonb_build_object('enterprise_id',av.enterprise_id,'approved',av.approved,'reason',av.reason)),'[]') FROM stock_v2.approval_votes av WHERE av.request_id=ar.id) AS votes FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p AND (cursor_id IS NULL OR ar.id>cursor_id) ORDER BY ar.id LIMIT 50) q;
 WHEN 'approval.vote' THEN
  IF transfer_peer IS NOT NULL THEN
   result:=stock_v2.vote_transfer(a,p,e,(d->>'id')::uuid,d);
  ELSE
  IF NOT stock_v2.is_owner(a,e) OR partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden approval'; END IF;
  SELECT * INTO STRICT rq FROM stock_v2.approval_requests ar WHERE ar.id=(d->>'id')::uuid AND ar.partnership_id=p FOR UPDATE;
  IF rq.status<>'pending' OR rq.contract_version IS DISTINCT FROM partner.active_version THEN RAISE EXCEPTION 'Request not pending under current contract'; END IF;
  ok:=(d->>'approved')::boolean; IF ok IS NULL THEN RAISE EXCEPTION 'Vote required'; END IF;
  INSERT INTO stock_v2.approval_votes(request_id,partnership_id,enterprise_id,account_id,approved,reason) VALUES(rq.id,p,e,a,ok,d->>'reason');
  IF NOT ok THEN
   UPDATE stock_v2.approval_requests SET status='rejected' WHERE stock_v2.approval_requests.id=rq.id;
   result:=jsonb_build_object('status','rejected');
  ELSE
   SELECT (ct.terms->>'approval_count')::int INTO required FROM stock_v2.contracts ct WHERE ct.partnership_id=p AND ct.version=partner.active_version;
   IF rq.operation IN ('close_partnership','goods_capital','reinvest_profit','profit_advance','profit_repay','supplier_resolve','correct_sale','general_expense','liquidation','monthly_close') OR (rq.operation='resolve_incident' AND rq.payload ? 'loss_shares') THEN SELECT count(*) INTO required FROM stock_v2.partnership_parties WHERE partnership_id=p; END IF;
   SELECT count(*) INTO countvotes FROM stock_v2.approval_votes av WHERE av.request_id=rq.id AND av.approved AND stock_v2.is_owner(av.account_id,av.enterprise_id);
   IF countvotes>=required THEN
    rowdata:=stock_v2.apply_approved(a,rq);
    UPDATE stock_v2.approval_requests SET status='applied' WHERE stock_v2.approval_requests.id=rq.id;
    result:=jsonb_build_object('status','applied','result',rowdata);
   ELSE result:=jsonb_build_object('status','pending'); END IF;
  END IF;
  END IF;
 WHEN 'lot.create' THEN
  IF NOT stock_v2.is_owner(a,e) OR partner.status<>'active' OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  other:=(d->>'destination_enterprise_id')::uuid;
  INSERT INTO stock_v2.lots(partnership_id,destination_enterprise_id,source_enterprise_id,reference,status,contract_version)
  VALUES(p,other,e,coalesce(nullif(trim(d->>'reference'),''),'LOT-'||substr(k::text,1,8)),CASE WHEN other=e THEN 'received' ELSE 'draft' END,partner.active_version) RETURNING stock_v2.lots.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'lots' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT lt.id,lt.reference,lt.status,lt.source_enterprise_id,lt.destination_enterprise_id,lt.contract_version,(SELECT count(*) FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id) AS items,(SELECT count(*) FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.remaining=0 AND iv.status='sold') AS sold,(SELECT lc.profit_dzd_minor::text FROM stock_v2.lot_closures lc WHERE lc.lot_id=lt.id) AS closed_profit FROM stock_v2.lots lt WHERE lt.partnership_id=p AND (cursor_id IS NULL OR lt.id>cursor_id) ORDER BY lt.id LIMIT 50) q;
 WHEN 'lot.cash_profit' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot financial detail'; END IF;
  result:=stock_v2.lot_cash_profit(p,(d->>'lot_id')::uuid);
 WHEN 'lot_detail' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  l:=(d->>'lot_id')::uuid;
  SELECT jsonb_build_object('lot',to_jsonb(lt),'closure',(SELECT to_jsonb(lc) FROM stock_v2.lot_closures lc WHERE lc.lot_id=l),'shares',(SELECT coalesce(jsonb_agg(to_jsonb(ps)),'[]') FROM stock_v2.lot_profit_shares ps WHERE ps.lot_id=l),'inventory',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') FROM (SELECT iv.id,pr.name,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.purchase_currency,iv.purchase_cost_minor::text,stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)::text AS net_purchase_cost_minor,iv.transport_currency,iv.transport_cost_minor::text,CASE WHEN lr.inventory_id IS NOT NULL THEN lr.cost_dzd_minor::text ELSE CASE WHEN iv.purchase_currency IN ('CAD','DZD') AND (iv.transport_cost_minor=0 OR iv.transport_currency IN ('CAD','DZD')) THEN (CASE WHEN iv.purchase_currency='CAD' AND stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)>0 THEN stock_v2.net_purchase(iv.id,iv.purchase_cost_minor)*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE stock_v2.net_purchase(iv.id,iv.purchase_cost_minor) END+CASE WHEN iv.transport_currency='CAD' AND iv.transport_cost_minor>0 THEN iv.transport_cost_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE iv.transport_cost_minor END+(SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=iv.id))::text END END AS current_dzd_cost_minor,lr.profit_dzd_minor::text AS locked_profit_dzd_minor FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id LEFT JOIN stock_v2.fx_reserves fr ON fr.partnership_id=p LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=iv.id AND lr.lot_id=l WHERE iv.lot_id=l AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q)) INTO result FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
  IF result IS NULL THEN RAISE EXCEPTION 'Lot not found'; END IF;
 WHEN 'inventory.add' THEN
  IF NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden purchase'; END IF;
  l:=(d->>'lot_id')::uuid; other:=e;
  IF p IS NOT NULL THEN
   IF partner.status<>'active' OR l IS NULL THEN RAISE EXCEPTION 'Active partnership and lot required'; END IF;
   SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.source_enterprise_id=e AND (lt.status='draft' OR (lt.status='received' AND lt.source_enterprise_id=lt.destination_enterprise_id)) FOR UPDATE;
   other:=lo.destination_enterprise_id;
   IF lo.status='draft' THEN s:=NULL; END IF;
  ELSIF l IS NOT NULL THEN RAISE EXCEPTION 'Unexpected lot';
  END IF;
  IF s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=other) THEN RAISE EXCEPTION 'Invalid store'; END IF;
  qty:=(d->>'quantity')::numeric; kind:=d->>'tracking';
  IF qty IS NULL OR qty<=0 OR (kind='serial' AND (qty<>1 OR (nullif(trim(d->>'serial'),'') IS NULL AND nullif(trim(d->>'imei'),'') IS NULL))) THEN RAISE EXCEPTION 'Invalid serialized or quantity stock'; END IF;
  IF nullif(trim(d->>'imei'),'') IS NOT NULL AND (d->>'imei') !~ '^[0-9]{15}$' THEN RAISE EXCEPTION 'Invalid IMEI'; END IF;
  v_currency:=upper(d->>'purchase_currency');
  amount:=(d->>'purchase_cost_minor')::bigint;
  IF v_currency IS NULL OR v_currency !~ '^[A-Z]{3}$' OR (nullif(d->>'transport_currency','') IS NOT NULL AND upper(d->>'transport_currency') !~ '^[A-Z]{3}$') THEN RAISE EXCEPTION 'Invalid currency'; END IF;
  IF p IS NULL AND coalesce((d->>'transport_cost_minor')::bigint,0)<>0 THEN RAISE EXCEPTION 'Record personal shipping separately'; END IF;
  INSERT INTO stock_v2.products(enterprise_id,category,name,tracking,attributes,partnership_id) VALUES(other,d->>'category',d->>'name',kind,coalesce(d->'attributes','{}'),p) RETURNING stock_v2.products.id INTO c;
  INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,partnership_id,lot_id,serial,imei,quantity,remaining,purchase_currency,purchase_cost_minor,transport_currency,transport_cost_minor,status,purchase_reference)
  VALUES(other,c,s,p,l,nullif(trim(d->>'serial'),''),nullif(trim(d->>'imei'),''),qty,qty,v_currency,amount,nullif(upper(d->>'transport_currency'),''),coalesce((d->>'transport_cost_minor')::bigint,0),CASE WHEN p IS NOT NULL AND lo.status='draft' THEN 'transit' ELSE 'available' END,'ACH-'||substr(k::text,1,12)) RETURNING stock_v2.inventory.id INTO id;
  IF p IS NULL AND amount>0 THEN
   w:=(d->>'wallet_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.partnership_id IS NULL AND ca.enterprise_id=e AND ca.currency=v_currency) THEN RAISE EXCEPTION 'Personal purchase wallet required'; END IF;
   PERFORM stock_v2.post_cash(a,w,e,-amount,'purchase',k);
  END IF;
  result:=jsonb_build_object('id',id);
 WHEN 'lot.ship' THEN
  IF partner.status<>'active' THEN RAISE EXCEPTION 'Inactive partnership'; END IF;
  l:=(d->>'lot_id')::uuid;
  UPDATE stock_v2.lots lt SET status='transit' WHERE lt.id=l AND lt.partnership_id=p AND lt.status='draft' AND stock_v2.is_owner(a,lt.source_enterprise_id) AND EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=l);
  IF NOT FOUND THEN RAISE EXCEPTION 'Lot cannot be shipped'; END IF;
  result:=jsonb_build_object('ok',true);
 WHEN 'lot.receive' THEN
  IF partner.status<>'active' THEN RAISE EXCEPTION 'Inactive partnership'; END IF;
  l:=(d->>'lot_id')::uuid;
  SELECT * INTO STRICT lo FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p AND lt.status='transit' FOR UPDATE;
  IF NOT stock_v2.is_owner(a,lo.destination_enterprise_id) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=lo.destination_enterprise_id) THEN RAISE EXCEPTION 'Invalid receiving store'; END IF;
  IF coalesce((d->>'all')::boolean,false) THEN
   UPDATE stock_v2.inventory iv SET status='available',store_id=s WHERE iv.lot_id=l AND iv.status='transit';
  ELSE
   IF jsonb_typeof(d->'ids') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'ids')=0 THEN RAISE EXCEPTION 'Choose received items'; END IF;
   UPDATE stock_v2.inventory iv SET status='available',store_id=s WHERE iv.lot_id=l AND iv.status='transit' AND iv.id IN (SELECT value::uuid FROM jsonb_array_elements_text(d->'ids'));
  END IF;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n=0 THEN RAISE EXCEPTION 'No matching items received'; END IF;
  IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=l AND iv.status='transit') THEN UPDATE stock_v2.lots SET status='received' WHERE stock_v2.lots.id=l; END IF;
  result:=jsonb_build_object('received',n);
 WHEN 'incident.report' THEN
  IF partner.status<>'active' OR NOT stock_v2.is_owner(a,e) OR length(trim(coalesce(d->>'note','')))=0 THEN RAISE EXCEPTION 'Invalid incident'; END IF;
  UPDATE stock_v2.inventory iv SET status='incident',incident_note=d->>'note',incident_resolution=NULL WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.partnership_id=p AND iv.status IN ('available','transit') AND iv.remaining=iv.quantity;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item cannot be flagged'; END IF;
  -- All items have arrived or have an incident, so closing is possible once resolved.
  UPDATE stock_v2.lots lt SET status='received' WHERE lt.partnership_id=p AND lt.status='transit' AND EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id) AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.lot_id=lt.id AND iv.status='transit');
  result:=jsonb_build_object('ok',true);
 WHEN 'reservation.create' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden reservation'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND (iv.status='available' OR (iv.status='reserved' AND EXISTS(SELECT 1 FROM stock_v2.reservations rs WHERE rs.inventory_id=iv.id AND rs.cancelled_at IS NULL AND rs.expires_at<=now()))) FOR UPDATE;
  UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL AND expires_at<=now();
  IF (d->>'expires_at')::timestamptz<=now() OR d->>'expires_at' IS NULL THEN RAISE EXCEPTION 'Future expiry required'; END IF;
  INSERT INTO stock_v2.reservations(inventory_id,enterprise_id,customer_id,expires_at,created_by) VALUES(inv.id,e,(d->>'customer_id')::uuid,(d->>'expires_at')::timestamptz,a) RETURNING stock_v2.reservations.id INTO id;
  UPDATE stock_v2.inventory SET status='reserved' WHERE stock_v2.inventory.id=inv.id;
  amount:=coalesce((d->>'deposit_minor')::bigint,0);
  IF amount<0 THEN RAISE EXCEPTION 'Invalid deposit'; END IF;
  IF amount>0 THEN
   SELECT * INTO STRICT wallet FROM stock_v2.cash_accounts ca WHERE ca.id=(d->>'wallet_id')::uuid AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
   IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country='DZ') AND wallet.currency<>'DZD' THEN RAISE EXCEPTION 'DZD cash required'; END IF;
   PERFORM stock_v2.post_cash(a,wallet.id,e,amount,'deposit',k);
   INSERT INTO stock_v2.reservation_deposits(reservation_id,wallet_id,amount_minor) VALUES(id,wallet.id,amount);
  END IF;
  result:=jsonb_build_object('id',id,'deposit_minor',amount);
 WHEN 'reservation.deposits' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden deposits'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT rd.reservation_id,rs.enterprise_id,cu.name AS customer,rd.amount_minor::text,ca.currency,rd.status,rs.expires_at,(rs.cancelled_at IS NOT NULL OR rs.expires_at<=now()) AS refundable FROM stock_v2.reservation_deposits rd JOIN stock_v2.reservations rs ON rs.id=rd.reservation_id JOIN stock_v2.inventory iv ON iv.id=rs.inventory_id JOIN stock_v2.cash_accounts ca ON ca.id=rd.wallet_id JOIN stock_v2.customers cu ON cu.id=rs.customer_id WHERE iv.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL OR rs.enterprise_id=e) ORDER BY rd.reservation_id LIMIT 50) q;
 WHEN 'reservation.refund_personal' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Forbidden personal refund'; END IF;
  result:=stock_v2.refund_deposit(a,NULL,e,(d->>'reservation_id')::uuid,k);
 WHEN 'reservation.cancel' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden reservation'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='reserved' FOR UPDATE;
  UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL;
  UPDATE stock_v2.inventory SET status='available' WHERE stock_v2.inventory.id=inv.id;
  result:=jsonb_build_object('ok',true);
 WHEN 'sale.writeoff_personal' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Private sale only'; END IF;
  result:=stock_v2.writeoff_sale(a,NULL,e,(d->>'sale_id')::uuid,k,d->>'reason');
 WHEN 'sale.cancel_personal' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Private sale only'; END IF;
  result:=stock_v2.cancel_sale(a,(d->>'sale_id')::uuid,NULL,e,k);
 WHEN 'inventory.move' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden store'; END IF;
  UPDATE stock_v2.inventory iv SET store_id=s WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available';
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not movable'; END IF;
  result:=jsonb_build_object('ok',true);
 WHEN 'inventory' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'stock') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden stock'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT iv.id,pr.name,pr.category,pr.tracking,pr.attributes,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.lot_id,iv.incident_resolution,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) THEN iv.store_id END AS store_id,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.purchase_cost_minor::text END AS purchase_cost_minor,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.purchase_currency END AS purchase_currency,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.transport_cost_minor::text END AS transport_cost_minor
  FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE iv.partnership_id IS NOT DISTINCT FROM p AND
  (p IS NOT NULL AND stock_v2.part_owner(a,p) OR iv.enterprise_id=e AND (stock_v2.is_owner(a,e) OR iv.store_id=s AND (stock_v2.can_store(a,e,s,'stock') OR stock_v2.can_store(a,e,s,'sale'))))
  AND (nullif(trim(d->>'search'),'') IS NULL OR iv.imei=trim(d->>'search') OR iv.serial=trim(d->>'search') OR position(lower(trim(d->>'search')) in lower(pr.name))>0)
  AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q;
 WHEN 'stock.threshold' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden threshold'; END IF;
  INSERT INTO stock_v2.stock_thresholds(enterprise_id,store_id,partnership_id,category,product_name,minimum) VALUES(e,s,p,trim(d->>'category'),trim(d->>'name'),(d->>'minimum')::numeric)
  ON CONFLICT(enterprise_id,store_id,partnership_id,category,product_name) DO UPDATE SET minimum=excluded.minimum;
  result:=jsonb_build_object('ok',true);
 WHEN 'stock.alerts' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden threshold'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT th.id,th.category,th.product_name,th.minimum,coalesce(st.available,0) AS available FROM stock_v2.stock_thresholds th CROSS JOIN LATERAL (SELECT sum(iv.remaining) AS available FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available' AND pr.category=th.category AND pr.name=th.product_name) st WHERE th.enterprise_id=e AND th.store_id=s AND th.partnership_id IS NOT DISTINCT FROM p AND coalesce(st.available,0)<th.minimum ORDER BY th.id LIMIT 50) q;
 WHEN 'exchange.private' THEN
  -- Merchant retains trade-in privately; partnership receives a normal fully paid sale.
  -- Outer command is logged ONLY in the merchant's private enterprise audit.
  IF NOT stock_v2.is_owner(a,e) OR NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden trade-in'; END IF;
  amount:=(d->>'sale_minor')::bigint; paid:=(d->>'trade_minor')::bigint; w:=(d->>'personal_wallet_id')::uuid;
  IF amount IS NULL OR amount<=0 OR paid IS NULL OR paid<=0 THEN RAISE EXCEPTION 'Invalid trade-in valuation'; END IF;
  SELECT * INTO STRICT wallet FROM stock_v2.cash_accounts ca WHERE ca.id=(d->>'sale_wallet_id')::uuid AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
  IF wallet.currency<>'DZD' OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NULL AND ca.currency='DZD' AND ca.balance>=paid) THEN RAISE EXCEPTION 'Merchant personal DZD cash insufficient'; END IF;
  rowdata:=stock_v2.api('sale.create',jsonb_build_object('enterprise_id',e,'store_id',s,'partnership_id',p,'inventory_id',d->>'inventory_id','customer_id',d->>'customer_id','wallet_id',wallet.id,'quantity',1,'amount_minor',amount,'paid_minor',amount),gen_random_uuid());
  result:=stock_v2.api('inventory.add',jsonb_build_object('enterprise_id',e,'store_id',s,'wallet_id',w,'name',d->>'trade_name','category',d->>'trade_category','tracking','serial','imei',d->>'trade_imei','serial',d->>'trade_serial','quantity',1,'purchase_currency','DZD','purchase_cost_minor',paid),gen_random_uuid());
  result:=jsonb_build_object('sale_id',rowdata->>'id','private_inventory_id',result->>'id','customer_difference_minor',amount-paid);
  p:=NULL;
 WHEN 'customer.create' THEN
  IF NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'customers') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden customer'; END IF;
  INSERT INTO stock_v2.customers(enterprise_id,name,contact) VALUES(e,d->>'name',coalesce(d->'contact','{}')) RETURNING stock_v2.customers.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'customers' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'customers') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden customer scope'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT cu.id,cu.name,CASE WHEN stock_v2.is_owner(a,e) OR stock_v2.can_store(a,e,s,'customers') THEN cu.contact END AS contact FROM stock_v2.customers cu WHERE cu.enterprise_id=e AND (cursor_id IS NULL OR cu.id>cursor_id) ORDER BY cu.id LIMIT 50) q;
 WHEN 'sale.create' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') OR (p IS NOT NULL AND partner.status<>'active') THEN RAISE EXCEPTION 'Forbidden sale'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'inventory_id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND (iv.status='available' OR (iv.status='reserved' AND EXISTS(SELECT 1 FROM stock_v2.reservations rs WHERE rs.inventory_id=iv.id AND rs.cancelled_at IS NULL AND (rs.expires_at<=now() OR rs.customer_id=(d->>'customer_id')::uuid)))) FOR UPDATE;
  IF inv.status='reserved' THEN
   SELECT rd.* INTO dep FROM stock_v2.reservations rs JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=rs.id WHERE rs.inventory_id=inv.id AND rs.cancelled_at IS NULL AND rs.customer_id=(d->>'customer_id')::uuid AND rs.expires_at>now() AND rd.status='held' FOR UPDATE OF rd;
   IF FOUND THEN dep_amount:=dep.amount_minor; IF dep.wallet_id IS DISTINCT FROM (d->>'wallet_id')::uuid THEN RAISE EXCEPTION 'Sale must use deposit wallet'; END IF; END IF;
   UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL;
  END IF;
  qty:=(d->>'quantity')::numeric; amount:=(d->>'amount_minor')::bigint; paid:=coalesce((d->>'paid_minor')::bigint,0); w:=(d->>'wallet_id')::uuid; c:=(d->>'customer_id')::uuid;
  IF qty IS NULL OR qty<=0 OR qty>inv.remaining OR amount IS NULL OR amount<0 OR paid<0 OR paid+dep_amount>amount THEN RAISE EXCEPTION 'Invalid sale quantity or amount (deposit excluded from new cash)'; END IF;
  SELECT * INTO STRICT wallet FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p;
  IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country='DZ') AND wallet.currency<>'DZD' THEN RAISE EXCEPTION 'Algerian sale must be DZD cash'; END IF;
  INSERT INTO stock_v2.sales(enterprise_id,store_id,customer_id,currency,request_id,partnership_id,wallet_id,warranty,due_date,created_by)
  VALUES(e,s,c,wallet.currency,k,p,w,d->>'warranty',(d->>'due_date')::date,a) RETURNING stock_v2.sales.id INTO id;
  INSERT INTO stock_v2.sale_items(sale_id,enterprise_id,inventory_id,quantity,amount_minor) VALUES(id,e,inv.id,qty,amount);
  UPDATE stock_v2.inventory SET remaining=remaining-qty,status=CASE WHEN remaining=qty THEN 'sold' ELSE 'available' END WHERE stock_v2.inventory.id=inv.id;
  IF paid>0 THEN
   INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(id,paid,k);
   PERFORM stock_v2.post_cash(a,w,e,paid,'sale',k);
  END IF;
  IF dep_amount>0 THEN
   INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(id,dep_amount,gen_random_uuid());
   UPDATE stock_v2.reservation_deposits SET status='applied',sale_id=id,resolved_request=k WHERE reservation_id=dep.reservation_id;
   paid:=paid+dep_amount;
  END IF;
  IF d ? 'schedule' THEN
   IF jsonb_typeof(d->'schedule') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'schedule') NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Invalid instalment schedule'; END IF;
   INSERT INTO stock_v2.credit_instalments(sale_id,number,due_date,amount_minor,base_paid_minor)
   SELECT id,ordinality::int,(j->>'due_date')::date,(j->>'amount_minor')::bigint,paid FROM jsonb_array_elements(d->'schedule') WITH ORDINALITY q(j,ordinality);
   IF (SELECT sum(ci.amount_minor) FROM stock_v2.credit_instalments ci WHERE ci.sale_id=id)<>amount-paid OR EXISTS(SELECT 1 FROM stock_v2.credit_instalments ci JOIN stock_v2.credit_instalments prev ON prev.sale_id=ci.sale_id AND prev.number=ci.number-1 WHERE ci.sale_id=id AND ci.due_date<prev.due_date) THEN RAISE EXCEPTION 'Schedule must total unpaid balance in chronological order'; END IF;
  END IF;
  result:=jsonb_build_object('id',id,'due_minor',amount-paid);
 WHEN 'payment.add' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') OR (p IS NOT NULL AND partner.status<>'active') THEN RAISE EXCEPTION 'Forbidden payment'; END IF;
  SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(d->>'sale_id')::uuid AND sa.enterprise_id=e AND sa.store_id=s AND sa.partnership_id IS NOT DISTINCT FROM p AND sa.cancelled_at IS NULL FOR UPDATE;
  IF EXISTS(SELECT 1 FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sale.id) THEN RAISE EXCEPTION 'Debt already written off'; END IF;
  amount:=(d->>'amount_minor')::bigint;
  SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
  IF amount IS NULL OR amount<=0 OR amount+paid>(SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)) FROM stock_v2.sale_items si WHERE si.sale_id=sale.id) THEN RAISE EXCEPTION 'Payment exceeds debt'; END IF;
  INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(sale.id,amount,k);
  PERFORM stock_v2.post_cash(a,sale.wallet_id,e,amount,'sale',k);
  result:=jsonb_build_object('paid_minor',paid+amount);
 WHEN 'sales' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden sales'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT sa.id,sa.created_at,sa.currency,cu.name AS customer,sa.due_date,sa.warranty,sa.cancelled_at,CASE WHEN stock_v2.is_owner(a,sa.enterprise_id) THEN sa.store_id END AS store_id,
  (SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor))::text FROM stock_v2.sale_items si WHERE si.sale_id=sa.id) AS total_minor,
  (SELECT coalesce(sum(pm.amount_minor),0)::text FROM stock_v2.payments pm WHERE pm.sale_id=sa.id) AS paid_minor,coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0)::text AS written_off_minor
  FROM stock_v2.sales sa JOIN stock_v2.customers cu ON cu.id=sa.customer_id WHERE sa.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL AND stock_v2.part_owner(a,p) OR sa.enterprise_id=e AND (stock_v2.is_owner(a,e) OR sa.store_id=s AND stock_v2.can_store(a,e,s,'sale'))) AND (cursor_id IS NULL OR sa.id>cursor_id) ORDER BY sa.id LIMIT 50) q;
 WHEN 'finance.details' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden finance'; END IF;
  SELECT jsonb_build_object('goods',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT request_id,party_id,inventory_id,currency,amount_minor::text FROM stock_v2.capital_goods WHERE partnership_id=p ORDER BY request_id LIMIT 50) q),'[]'),'debts',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sd.id,sd.party_id,sd.inventory_id,sd.supplier,sd.currency,sd.total_minor::text,sd.paid_minor::text,sd.due_date FROM stock_v2.supplier_debts sd WHERE sd.partnership_id=p ORDER BY sd.id LIMIT 50) q),'[]'),'deferred',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT dw.id,dw.party_id,dw.wallet_id,dw.currency,dw.kind,dw.amount_minor::text,dw.status FROM stock_v2.deferred_withdrawals dw WHERE dw.partnership_id=p ORDER BY dw.id LIMIT 50) q),'[]'),'reinvestments',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT pr.id,pr.party_id,pr.amount_minor::text,pr.created_at FROM stock_v2.profit_reinvestments pr WHERE pr.partnership_id=p ORDER BY pr.id LIMIT 50) q),'[]')) INTO result;
 WHEN 'supplier.history' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden supplier history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT sr.request_id,sr.inventory_id,sr.decision,sr.supplier,sr.reason,sr.currency,sr.refund_minor::text,sr.old_imei,sr.old_serial,sr.new_imei,sr.new_serial,sr.created_at FROM stock_v2.supplier_returns sr JOIN stock_v2.inventory iv ON iv.id=sr.inventory_id WHERE iv.partnership_id=p AND (cursor_id IS NULL OR sr.request_id>cursor_id) ORDER BY sr.request_id LIMIT 50) q;
 WHEN 'sale.corrections' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden correction history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.version),'[]') INTO result FROM (SELECT sc.version,sc.old_amount_minor::text,sc.new_amount_minor::text,sc.base_paid_minor::text,sc.due_date,sc.schedule,sc.reason,sc.created_at FROM stock_v2.sale_corrections sc JOIN stock_v2.sales sa ON sa.id=sc.sale_id WHERE sa.partnership_id=p AND sa.id=(d->>'sale_id')::uuid ORDER BY sc.version DESC LIMIT 50) q;
 WHEN 'credit.schedule' THEN
  SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(d->>'sale_id')::uuid AND sa.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL AND stock_v2.part_owner(a,p) OR sa.enterprise_id=e AND (stock_v2.is_owner(a,e) OR sa.store_id=s AND stock_v2.can_store(a,e,s,'sale')));
  SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
  SELECT sc.schedule,sc.base_paid_minor INTO rowdata,amount FROM stock_v2.sale_corrections sc WHERE sc.sale_id=sale.id ORDER BY sc.version DESC LIMIT 1;
  IF FOUND THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('number',q.number,'due_date',q.due_date,'amount_minor',q.amount_minor::text,'paid_minor',least(q.amount_minor,greatest(0,paid-amount-q.before_minor))::text,'cancelled',sale.cancelled_at IS NOT NULL OR EXISTS(SELECT 1 FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sale.id)) ORDER BY q.number),'[]') INTO result FROM (SELECT ordinality AS number,(j->>'due_date')::date AS due_date,(j->>'amount_minor')::bigint AS amount_minor,coalesce(sum((j->>'amount_minor')::bigint) OVER(ORDER BY ordinality ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS before_minor FROM jsonb_array_elements(rowdata) WITH ORDINALITY x(j,ordinality)) q;
  ELSE
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.number),'[]') INTO result FROM (SELECT ci.number,ci.due_date,ci.amount_minor::text,least(ci.amount_minor,greatest(0,paid-ci.base_paid_minor-coalesce(sum(ci.amount_minor) OVER(ORDER BY ci.number ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)))::text AS paid_minor, sale.cancelled_at IS NOT NULL OR EXISTS(SELECT 1 FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sale.id) AS cancelled FROM stock_v2.credit_instalments ci WHERE ci.sale_id=sale.id) q;
  END IF;
 WHEN 'finance.liquidation' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden liquidation'; END IF;
  SELECT jsonb_build_object('current',stock_v2.liquidation_snapshot(p),'settled',(SELECT to_jsonb(li) FROM stock_v2.liquidations li WHERE li.partnership_id=p)) INTO result;
 WHEN 'reports.summary' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden report'; END IF;
  IF (d->>'month') IS NULL OR (d->>'month')!~'^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Month YYYY-MM required'; END IF;
  result:=stock_v2.month_summary(p,((d->>'month')||'-01')::date)||jsonb_build_object('closed',(SELECT to_jsonb(mc) FROM stock_v2.monthly_closures mc WHERE mc.partnership_id=p AND mc.month=((d->>'month')||'-01')::date));
 WHEN 'reminders' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden reminders'; END IF;
  SELECT jsonb_build_object('approvals', (SELECT count(*) FROM stock_v2.approval_requests WHERE partnership_id=p AND status='pending'),
  'customer_due',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sa.id,cu.name,sa.due_date,sa.currency,(stock_v2.sale_amount(si.sale_id,si.amount_minor)-coalesce((SELECT sum(pm.amount_minor) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id),0)-coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0))::text AS due_minor FROM stock_v2.sales sa JOIN stock_v2.customers cu ON cu.id=sa.customer_id JOIN stock_v2.sale_items si ON si.sale_id=sa.id WHERE sa.partnership_id=p AND sa.cancelled_at IS NULL AND sa.due_date<=current_date+7 AND stock_v2.sale_amount(si.sale_id,si.amount_minor)>coalesce((SELECT sum(pm.amount_minor) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id),0)+coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0) ORDER BY sa.due_date LIMIT 50) q),'[]'),
  'supplier_due',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id,supplier,due_date,currency,(total_minor-paid_minor)::text AS due_minor FROM stock_v2.supplier_debts WHERE partnership_id=p AND paid_minor<total_minor AND due_date<=current_date+7 ORDER BY due_date LIMIT 50) q),'[]')) INTO result;
 WHEN 'reports.monthly' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden report'; END IF;
  IF (d->>'month') IS NULL OR (d->>'month') !~ '^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Month YYYY-MM required'; END IF;
  SELECT jsonb_build_object('cash',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT ca.currency,ce.kind,sum(ce.amount)::text AS amount_minor FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.created_at>=((d->>'month')||'-01')::date AND ce.created_at<((d->>'month')||'-01')::date+interval '1 month' GROUP BY ca.currency,ce.kind) q),'[]')) INTO result;
 WHEN 'audit' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) OR p IS NOT NULL AND NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden history'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT al.id,al.operation,al.created_at,al.new_value FROM stock_v2.audit_log al WHERE (p IS NOT NULL AND al.partnership_id=p OR p IS NULL AND al.partnership_id IS NULL AND al.enterprise_id=e) AND ((d->>'before') IS NULL OR al.id<(d->>'before')::bigint) ORDER BY al.id DESC LIMIT 50) q;
 ELSE RAISE EXCEPTION 'Unknown operation';
 END CASE;
 IF NOT isread THEN
  INSERT INTO stock_v2.command_results VALUES(a,k,op,d,result,now());
  IF p IS NOT NULL OR e IS NOT NULL THEN PERFORM stock_v2.log_event(a,e,p,op,jsonb_build_object('request_id',k,'result',result)); END IF;
 END IF;
 RETURN result;
END $$;
COMMIT;
