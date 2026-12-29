-- Stock Phone V2, development only. Amounts are minor units (centimes).
-- No direct client access to private tables. Authenticated wrapper + guarded API.
BEGIN;
ALTER TABLE stock_v2.accounts ADD COLUMN email text;
ALTER TABLE stock_v2.partnerships ADD COLUMN active_version integer;
ALTER TABLE stock_v2.lots ADD COLUMN source_enterprise_id uuid REFERENCES stock_v2.enterprises(id);
ALTER TABLE stock_v2.lots ADD COLUMN contract_version integer;
ALTER TABLE stock_v2.lot_closures DROP CONSTRAINT lot_closures_cad_minor_check;
ALTER TABLE stock_v2.lot_closures DROP CONSTRAINT lot_closures_dzd_cost_minor_check;
ALTER TABLE stock_v2.lot_closures ALTER COLUMN rate DROP NOT NULL;
ALTER TABLE stock_v2.lot_closures ADD CHECK(cad_minor>=0 AND dzd_cost_minor>=0);
ALTER TABLE stock_v2.lot_closures ADD COLUMN full_cost_dzd_minor bigint;
ALTER TABLE stock_v2.lot_closures ADD COLUMN contract_version integer;
ALTER TABLE stock_v2.products ADD COLUMN partnership_id uuid REFERENCES stock_v2.partnerships(id);
ALTER TABLE stock_v2.inventory ADD COLUMN remaining numeric(18,3);
UPDATE stock_v2.inventory SET remaining=CASE WHEN status='sold' THEN 0 ELSE quantity END;
ALTER TABLE stock_v2.inventory ALTER COLUMN remaining SET NOT NULL;
ALTER TABLE stock_v2.inventory ADD CHECK(remaining>=0 AND remaining<=quantity);
ALTER TABLE stock_v2.inventory ADD COLUMN purchase_reference text;
ALTER TABLE stock_v2.inventory ADD COLUMN incident_note text;
ALTER TABLE stock_v2.sales ADD COLUMN partnership_id uuid REFERENCES stock_v2.partnerships(id);
ALTER TABLE stock_v2.sales ADD COLUMN wallet_id uuid;
ALTER TABLE stock_v2.sales ADD COLUMN cancelled_at timestamptz;
ALTER TABLE stock_v2.sales ADD COLUMN warranty text;
ALTER TABLE stock_v2.sales ADD COLUMN due_date date;
ALTER TABLE stock_v2.sales ADD COLUMN created_by uuid REFERENCES stock_v2.accounts(id);
ALTER TABLE stock_v2.approval_requests ADD COLUMN contract_version integer;
ALTER TABLE stock_v2.approval_requests ADD COLUMN client_request uuid UNIQUE;
CREATE TABLE stock_v2.invitations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 partnership_id uuid REFERENCES stock_v2.partnerships(id),
 email text NOT NULL, kind text NOT NULL CHECK(kind IN ('employee','partner')),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 accepted_at timestamptz, created_by uuid NOT NULL REFERENCES stock_v2.accounts(id),
 CHECK((kind='partner')=(partnership_id IS NOT NULL))
);
CREATE TABLE stock_v2.cash_accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 partnership_id uuid REFERENCES stock_v2.partnerships(id),
 enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 balance bigint NOT NULL DEFAULT 0 CHECK(balance>=0),
 FOREIGN KEY(partnership_id,enterprise_id) REFERENCES stock_v2.partnership_parties(partnership_id,enterprise_id),
 UNIQUE(id,currency)
);
ALTER TABLE stock_v2.sales ADD FOREIGN KEY(wallet_id,currency) REFERENCES stock_v2.cash_accounts(id,currency);
CREATE TABLE stock_v2.cash_entries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 wallet_id uuid NOT NULL REFERENCES stock_v2.cash_accounts(id),
 party_id uuid REFERENCES stock_v2.enterprises(id),
 amount bigint NOT NULL CHECK(amount<>0),
 kind text NOT NULL CHECK(kind IN ('capital','advance','advance_repay','expense','sale','refund','fx_out','fx_in','withdraw_capital','withdraw_profit','purchase','supplier_repay')),
 reference_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES stock_v2.accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(wallet_id,kind,reference_id)
);
CREATE TABLE stock_v2.fx_destinations(
 request_id uuid PRIMARY KEY REFERENCES stock_v2.approval_requests(id),
 partnership_id uuid NOT NULL REFERENCES stock_v2.partnerships(id),
 purpose text NOT NULL CHECK(purpose IN ('recover_cost','capital','profit','other')),
 cad_minor bigint NOT NULL CHECK(cad_minor>0), dzd_minor bigint NOT NULL CHECK(dzd_minor>0)
);
CREATE TABLE stock_v2.lot_item_results(
 lot_id uuid NOT NULL REFERENCES stock_v2.lot_closures(lot_id),
 inventory_id uuid NOT NULL REFERENCES stock_v2.inventory(id),
 revenue_dzd_minor bigint NOT NULL, cost_dzd_minor bigint NOT NULL,
 profit_dzd_minor bigint NOT NULL,
 PRIMARY KEY(lot_id,inventory_id)
);
CREATE TABLE stock_v2.lot_profit_shares(
 lot_id uuid NOT NULL REFERENCES stock_v2.lot_closures(lot_id),
 enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 amount_dzd_minor bigint NOT NULL,
 PRIMARY KEY(lot_id,enterprise_id)
);
CREATE TABLE stock_v2.inventory_funding(
 inventory_id uuid NOT NULL REFERENCES stock_v2.inventory(id),
 expense_kind text NOT NULL CHECK(expense_kind IN ('purchase','transport')),
 payment_source text NOT NULL CHECK(payment_source IN ('common','capital','advance')),
 request_id uuid NOT NULL UNIQUE REFERENCES stock_v2.approval_requests(id),
 PRIMARY KEY(inventory_id,expense_kind)
);
CREATE TABLE stock_v2.command_results(
 actor_id uuid NOT NULL REFERENCES stock_v2.accounts(id), request_id uuid NOT NULL,
 action text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,request_id)
);
CREATE INDEX invitation_email_idx ON stock_v2.invitations(email) WHERE accepted_at IS NULL;
CREATE INDEX inventory_store_idx ON stock_v2.inventory(enterprise_id,store_id,status,id);
CREATE INDEX sales_partner_idx ON stock_v2.sales(partnership_id,created_at DESC,id);
CREATE INDEX sales_store_idx ON stock_v2.sales(enterprise_id,store_id,created_at DESC,id);
CREATE INDEX sale_item_inventory_idx ON stock_v2.sale_items(inventory_id);
CREATE INDEX payment_sale_idx ON stock_v2.payments(sale_id);
CREATE INDEX cash_scope_idx ON stock_v2.cash_accounts(partnership_id,enterprise_id);
CREATE INDEX cash_entry_party_idx ON stock_v2.cash_entries(wallet_id,party_id,kind);
CREATE INDEX approvals_scope_idx ON stock_v2.approval_requests(partnership_id,status,created_at DESC);
CREATE INDEX stores_enterprise_idx ON stock_v2.stores(enterprise_id);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['invitations','cash_accounts','cash_entries','fx_destinations','lot_item_results','lot_profit_shares','inventory_funding','command_results'] LOOP
 EXECUTE format('ALTER TABLE stock_v2.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE stock_v2.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON stock_v2.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['cash_entries','fx_destinations','lot_item_results','lot_profit_shares','inventory_funding','command_results','contracts','contract_shares','contract_approvals','approval_votes'] LOOP
 EXECUTE format('CREATE TRIGGER immutable_row BEFORE UPDATE OR DELETE ON stock_v2.%I FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation()',t);
 END LOOP;
END $$;

-- Native Supabase accounts for isolated testing; Firebase only if the configured
-- third-party integration verifies the project's JWT AND role claim is present.
CREATE FUNCTION stock_v2.actor() RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE j jsonb:=auth.jwt(); uid text; mail text; a uuid;
BEGIN
 IF j->>'role' IS DISTINCT FROM 'authenticated' OR nullif(j->>'sub','') IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
 END IF;
 IF j->>'iss'='https://securetoken.google.com/stock-phone-8179e' AND j->>'aud'='stock-phone-8179e' AND j->>'email_verified'='true' THEN
  uid:=j->>'sub'; mail:=lower(trim(j->>'email'));
 ELSIF j->>'iss'='https://jeobjmenhpctigjpzbod.supabase.co/auth/v1' THEN
  SELECT 'supabase:'||u.id::text,lower(u.email) INTO uid,mail
  FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
  WHERE u.id=(j->>'sub')::uuid AND s.id=(j->>'session_id')::uuid
  AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<now())
  AND (s.not_after IS NULL OR s.not_after>now());
 ELSE RAISE EXCEPTION 'Untrusted identity' USING ERRCODE='42501';
 END IF;
 IF uid IS NULL OR mail IS NULL OR mail='' OR length(uid)>200 THEN RAISE EXCEPTION 'Verified email required' USING ERRCODE='42501'; END IF;
 INSERT INTO stock_v2.accounts(firebase_uid,email) VALUES(uid,mail)
 ON CONFLICT(firebase_uid) DO UPDATE SET email=excluded.email WHERE stock_v2.accounts.email IS DISTINCT FROM excluded.email RETURNING id INTO a;
 IF a IS NULL THEN SELECT id INTO STRICT a FROM stock_v2.accounts WHERE firebase_uid=uid; END IF;
 RETURN a;
END $$;
CREATE FUNCTION stock_v2.is_owner(a uuid,e uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM stock_v2.memberships WHERE account_id=a AND enterprise_id=e AND role='owner' AND revoked_at IS NULL)
$$;
CREATE FUNCTION stock_v2.part_owner(a uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND stock_v2.is_owner(a,pp.enterprise_id))
$$;
CREATE FUNCTION stock_v2.can_store(a uuid,e uuid,s uuid,perm text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e)
 AND (stock_v2.is_owner(a,e) OR EXISTS(SELECT 1 FROM stock_v2.store_permissions sp JOIN stock_v2.memberships m USING(enterprise_id,account_id) WHERE sp.account_id=a AND sp.enterprise_id=e AND sp.store_id=s AND sp.permission=perm AND m.revoked_at IS NULL))
$$;
CREATE FUNCTION stock_v2.log_event(a uuid,e uuid,p uuid,op text,data jsonb) RETURNS void LANGUAGE sql SET search_path=pg_catalog AS $$
 INSERT INTO stock_v2.audit_log(enterprise_id,partnership_id,actor_id,operation,new_value) VALUES(e,p,a,op,data)
$$;
CREATE FUNCTION stock_v2.post_cash(a uuid,w uuid,party uuid,amount bigint,kind text,ref uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF amount IS NULL OR amount=0 THEN RAISE EXCEPTION 'Amount must be nonzero'; END IF;
 UPDATE stock_v2.cash_accounts SET balance=balance+amount WHERE id=w AND balance+amount>=0;
 IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient cash or unknown wallet'; END IF;
 INSERT INTO stock_v2.cash_entries(wallet_id,party_id,amount,kind,reference_id,actor_id) VALUES(w,party,amount,kind,ref,a);
END $$;

-- Close a fully settled CAD/DZD lot. Refuse unsupported costs rather than
-- invent an exchange rate. Allocate exact rounded profit with remainder to last party.
CREATE FUNCTION stock_v2.close_lot(a uuid,p uuid,l uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE r stock_v2.fx_reserves%ROWTYPE; lot stock_v2.lots%ROWTYPE; c bigint; dr numeric; rate numeric;
 item record; costs bigint; rev bigint; total bigint:=0; total_cost bigint:=0; share record; allocated bigint:=0; n int; i int:=0; v int; amount bigint;
BEGIN
 SELECT * INTO STRICT lot FROM stock_v2.lots WHERE id=l AND partnership_id=p FOR UPDATE;
 IF lot.status NOT IN ('received','closing') THEN RAISE EXCEPTION 'Lot not received or already closed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l) OR EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=l AND (status<>'sold' OR remaining<>0 OR purchase_currency NOT IN ('CAD','DZD') OR (transport_cost_minor>0 AND transport_currency NOT IN ('CAD','DZD')))) THEN RAISE EXCEPTION 'Lot stock or unsupported currency unresolved'; END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.inventory inv WHERE inv.lot_id=l AND ((inv.purchase_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=inv.id AND f.expense_kind='purchase')) OR (inv.transport_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding f WHERE f.inventory_id=inv.id AND f.expense_kind='transport')))) THEN RAISE EXCEPTION 'Purchase or transport financing is not confirmed'; END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.sales s JOIN stock_v2.sale_items si ON si.sale_id=s.id JOIN stock_v2.inventory inv ON inv.id=si.inventory_id WHERE inv.lot_id=l AND s.cancelled_at IS NULL AND (s.currency<>'DZD' OR (SELECT coalesce(sum(amount_minor),0) FROM stock_v2.payments WHERE sale_id=s.id)<>(SELECT sum(amount_minor) FROM stock_v2.sale_items WHERE sale_id=s.id))) THEN RAISE EXCEPTION 'Lot sales not fully settled in DZD'; END IF;
 SELECT coalesce(sum(CASE WHEN purchase_currency='CAD' THEN purchase_cost_minor ELSE 0 END+CASE WHEN transport_currency='CAD' THEN transport_cost_minor ELSE 0 END),0) INTO c FROM stock_v2.inventory WHERE lot_id=l;
 SELECT * INTO r FROM stock_v2.fx_reserves WHERE partnership_id=p FOR UPDATE;
 IF c>0 THEN
  IF r.cad_minor IS NULL OR r.cad_minor<c THEN RAISE EXCEPTION 'Not enough recovery transfers to close this lot'; END IF;
  SELECT remaining_dzd,locked_rate INTO dr,rate FROM stock_v2.fx_remaining(r.cad_minor,r.dzd_minor,c);
 ELSE
  rate:=NULL; dr:=coalesce(r.dzd_minor,0);
 END IF;
 INSERT INTO stock_v2.lot_closures(lot_id,cad_minor,dzd_cost_minor,rate,profit_dzd_minor,full_cost_dzd_minor,contract_version)
 SELECT l,c,CASE WHEN c=0 THEN 0 ELSE r.dzd_minor-dr END,rate,coalesce(sum(sales.revenue-round((CASE WHEN inv.purchase_currency='CAD' THEN inv.purchase_cost_minor*rate ELSE inv.purchase_cost_minor END)+(CASE WHEN inv.transport_currency='CAD' THEN inv.transport_cost_minor*rate ELSE inv.transport_cost_minor END))),0), coalesce(sum(round((CASE WHEN inv.purchase_currency='CAD' THEN inv.purchase_cost_minor*rate ELSE inv.purchase_cost_minor END)+(CASE WHEN inv.transport_currency='CAD' THEN inv.transport_cost_minor*rate ELSE inv.transport_cost_minor END))),0),lot.contract_version
 FROM stock_v2.inventory inv CROSS JOIN LATERAL (SELECT coalesce(sum(si.amount_minor),0) AS revenue FROM stock_v2.sale_items si JOIN stock_v2.sales s ON s.id=si.sale_id WHERE si.inventory_id=inv.id AND s.cancelled_at IS NULL) sales WHERE inv.lot_id=l;
 FOR item IN SELECT inv.*, (SELECT coalesce(sum(si.amount_minor),0) FROM stock_v2.sale_items si JOIN stock_v2.sales s ON s.id=si.sale_id WHERE si.inventory_id=inv.id AND s.cancelled_at IS NULL) revenue FROM stock_v2.inventory inv WHERE inv.lot_id=l LOOP
  costs:=round((CASE WHEN item.purchase_currency='CAD' THEN item.purchase_cost_minor*rate ELSE item.purchase_cost_minor END)+(CASE WHEN item.transport_currency='CAD' THEN item.transport_cost_minor*rate ELSE item.transport_cost_minor END)); rev:=item.revenue;
  INSERT INTO stock_v2.lot_item_results VALUES(l,item.id,rev,costs,rev-costs);
  total:=total+rev-costs; total_cost:=total_cost+costs;
 END LOOP;
 v:=lot.contract_version;
 SELECT count(*) INTO n FROM stock_v2.contract_shares WHERE partnership_id=p AND version=v;
 IF n<2 THEN RAISE EXCEPTION 'No active contract'; END IF;
 FOR share IN SELECT * FROM stock_v2.contract_shares WHERE partnership_id=p AND version=v ORDER BY enterprise_id LOOP
  i:=i+1; amount:=CASE WHEN i=n THEN total-allocated ELSE trunc(total::numeric*(CASE WHEN total>=0 THEN share.profit_bps ELSE share.loss_bps END)/10000)::bigint END;
  INSERT INTO stock_v2.lot_profit_shares VALUES(l,share.enterprise_id,amount); allocated:=allocated+amount;
 END LOOP;
 IF c>0 THEN UPDATE stock_v2.fx_reserves SET cad_minor=r.cad_minor-c,dzd_minor=dr WHERE partnership_id=p; END IF;
 UPDATE stock_v2.lots SET status='closed' WHERE id=l;
 RETURN jsonb_build_object('rate',rate,'profit_dzd_minor',total,'cost_dzd_minor',total_cost,'lot_id',l);
END $$;

-- Financial requests have immutable payloads, independent enterprise votes,
-- and are executed in the same transaction as the final required vote.
CREATE FUNCTION stock_v2.apply_approved(a uuid,req stock_v2.approval_requests) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE d jsonb:=req.payload; p uuid:=req.partnership_id; w stock_v2.cash_accounts%ROWTYPE; w2 stock_v2.cash_accounts%ROWTYPE; party uuid; amount bigint; cap bigint; result jsonb; purpose text; cad bigint; dzd bigint; item stock_v2.inventory%ROWTYPE; cost_kind text; payment_source text;
BEGIN
 IF req.operation='close_lot' THEN
  RETURN stock_v2.close_lot(a,p,(d->>'lot_id')::uuid);
 END IF;
 SELECT * INTO STRICT w FROM stock_v2.cash_accounts WHERE id=(d->>'wallet_id')::uuid AND partnership_id=p FOR UPDATE;
 party:=(d->>'party_id')::uuid;
 IF party IS NULL OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=party) THEN RAISE EXCEPTION 'Invalid party'; END IF;
 IF req.operation='fund_item' THEN
  SELECT * INTO STRICT item FROM stock_v2.inventory WHERE id=(d->>'inventory_id')::uuid AND partnership_id=p FOR UPDATE;
  IF EXISTS(SELECT 1 FROM stock_v2.lot_closures WHERE lot_id=item.lot_id) THEN RAISE EXCEPTION 'Closed lot'; END IF;
  cost_kind:=d->>'cost_kind'; payment_source:=d->>'payment_source';
  IF cost_kind='purchase' AND w.currency=item.purchase_currency THEN amount:=item.purchase_cost_minor;
  ELSIF cost_kind='transport' AND w.currency=item.transport_currency THEN amount:=item.transport_cost_minor;
  ELSE RAISE EXCEPTION 'Incompatible cost currency'; END IF;
  IF amount<=0 OR payment_source IS NULL OR payment_source NOT IN ('common','capital','advance') THEN RAISE EXCEPTION 'Invalid funding'; END IF;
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
 IF req.operation IN ('capital','advance') THEN
  PERFORM stock_v2.post_cash(a,w.id,party,amount,req.operation,req.id);
 ELSIF req.operation IN ('withdraw_capital','advance_repay') THEN
  SELECT coalesce(sum(ce.amount),0) INTO cap FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ca.currency=w.currency AND ce.party_id=party AND ce.kind IN (CASE WHEN req.operation='withdraw_capital' THEN 'capital' ELSE 'advance' END,req.operation);
  IF amount>cap THEN RAISE EXCEPTION 'Withdrawal exceeds recorded contribution or advance'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,req.operation,req.id);
 ELSIF req.operation='withdraw_profit' THEN
  IF w.currency<>'DZD' THEN RAISE EXCEPTION 'Profit withdrawal uses DZD settlement'; END IF;
  SELECT coalesce(sum(ps.amount_dzd_minor),0) INTO cap FROM stock_v2.lot_profit_shares ps JOIN stock_v2.lots lo ON lo.id=ps.lot_id WHERE lo.partnership_id=p AND ps.enterprise_id=party;
  cap:=cap+(SELECT coalesce(sum(ce.amount),0) FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts ca ON ca.id=ce.wallet_id WHERE ca.partnership_id=p AND ce.party_id=party AND ce.kind='withdraw_profit');
  IF amount>cap THEN RAISE EXCEPTION 'Not enough finalized profit'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,'withdraw_profit',req.id);
 ELSIF req.operation='expense' THEN
  -- General expenses are tracked separately; do not silently deduct twice from lots.
  IF length(trim(coalesce(d->>'note','')))=0 THEN RAISE EXCEPTION 'Expense description required'; END IF;
  PERFORM stock_v2.post_cash(a,w.id,party,-amount,'expense',req.id);
 ELSE RAISE EXCEPTION 'Unsupported operation';
 END IF;
 RETURN jsonb_build_object('amount_minor',amount,'wallet_id',w.id);
END $$;

-- Single typed command boundary. Every action gets its identity from verified JWT;
-- no caller-supplied actor ID. No generic SQL or table access. Mutations are idempotent.
CREATE FUNCTION stock_v2.api(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a uuid; e uuid; p uuid; s uuid; id uuid; l uuid; c uuid; w uuid; other uuid; result jsonb;
 existing stock_v2.command_results%ROWTYPE; inv stock_v2.inventory%ROWTYPE; lo stock_v2.lots%ROWTYPE;
 partner stock_v2.partnerships%ROWTYPE; rq stock_v2.approval_requests%ROWTYPE;
 invitation stock_v2.invitations%ROWTYPE; wallet stock_v2.cash_accounts%ROWTYPE;
 sale stock_v2.sales%ROWTYPE; rowdata jsonb; v_version int; countvotes int; required int;
 amount bigint; paid bigint; qty numeric(18,3); terms jsonb; n int; v_currency char(3);
 isread boolean; ok boolean; email text; kind text; threshold int; cursor_id uuid; actor_party uuid;
BEGIN
 IF op IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();
 isread:=op IN ('home','stores','partnership','inventory','sales','approvals','audit','invitations','wallets','lots','customers','lot_detail','team');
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
  IF NOT stock_v2.part_owner(a,p) AND NOT (op IN ('inventory','sale.create','payment.add','sales','lot_detail') AND stock_v2.can_store(a,e,s,CASE WHEN op IN ('sale.create','payment.add') THEN 'sale' ELSE 'stock' END) AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden partnership' USING ERRCODE='42501'; END IF;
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
 WHEN 'wallet.personal_fund' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) THEN RAISE EXCEPTION 'Personal wallet only'; END IF;
  w:=(d->>'wallet_id')::uuid; amount:=(d->>'amount_minor')::bigint;
  IF amount IS NULL OR amount<=0 OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=w AND ca.enterprise_id=e AND ca.partnership_id IS NULL) THEN RAISE EXCEPTION 'Invalid wallet or amount'; END IF;
  PERFORM stock_v2.post_cash(a,w,e,amount,'capital',k); result:=jsonb_build_object('ok',true);
 WHEN 'approval.request' THEN
  IF NOT stock_v2.part_owner(a,p) OR partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden request'; END IF;
  kind:=d->>'operation'; rowdata:=d->'payload';
  IF kind IS NULL OR kind NOT IN ('capital','advance','withdraw_capital','withdraw_profit','advance_repay','expense','fx','close_lot','fund_item') OR jsonb_typeof(rowdata) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unsupported financial operation'; END IF;
  IF kind='close_lot' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.lots lt WHERE lt.id=(rowdata->>'lot_id')::uuid AND lt.partnership_id=p AND lt.status='received') THEN RAISE EXCEPTION 'Lot not eligible for closure'; END IF;
  ELSE
   IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts ca WHERE ca.id=(rowdata->>'wallet_id')::uuid AND ca.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Wallet or party outside partnership'; END IF;
  END IF;
  INSERT INTO stock_v2.approval_requests(partnership_id,operation,payload,requested_by,contract_version,client_request) VALUES(p,kind,rowdata,a,partner.active_version,k) RETURNING stock_v2.approval_requests.id INTO id;
  result:=jsonb_build_object('id',id,'status','pending');
 WHEN 'approvals' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden approvals'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT ar.id,ar.operation,ar.payload,ar.status,ar.created_at,ar.contract_version,(SELECT coalesce(jsonb_agg(jsonb_build_object('enterprise_id',av.enterprise_id,'approved',av.approved,'reason',av.reason)),'[]') FROM stock_v2.approval_votes av WHERE av.request_id=ar.id) AS votes FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p AND (cursor_id IS NULL OR ar.id>cursor_id) ORDER BY ar.id LIMIT 50) q;
 WHEN 'approval.vote' THEN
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
   SELECT count(*) INTO countvotes FROM stock_v2.approval_votes av WHERE av.request_id=rq.id AND av.approved AND stock_v2.is_owner(av.account_id,av.enterprise_id);
   IF countvotes>=required THEN
    rowdata:=stock_v2.apply_approved(a,rq);
    UPDATE stock_v2.approval_requests SET status='applied' WHERE stock_v2.approval_requests.id=rq.id;
    result:=jsonb_build_object('status','applied','result',rowdata);
   ELSE result:=jsonb_build_object('status','pending'); END IF;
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
 WHEN 'lot_detail' THEN
  IF NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden lot'; END IF;
  l:=(d->>'lot_id')::uuid;
  SELECT jsonb_build_object('lot',to_jsonb(lt),'closure',(SELECT to_jsonb(lc) FROM stock_v2.lot_closures lc WHERE lc.lot_id=l),'shares',(SELECT coalesce(jsonb_agg(to_jsonb(ps)),'[]') FROM stock_v2.lot_profit_shares ps WHERE ps.lot_id=l),'inventory',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') FROM (SELECT iv.id,pr.name,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.purchase_currency,iv.purchase_cost_minor::text,iv.transport_currency,iv.transport_cost_minor::text,CASE WHEN iv.purchase_currency IN ('CAD','DZD') AND (iv.transport_cost_minor=0 OR iv.transport_currency IN ('CAD','DZD')) THEN (CASE WHEN iv.purchase_currency='CAD' THEN iv.purchase_cost_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE iv.purchase_cost_minor END+CASE WHEN iv.transport_currency='CAD' THEN iv.transport_cost_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE iv.transport_cost_minor END)::text END AS current_dzd_cost_minor,lr.profit_dzd_minor::text AS locked_profit_dzd_minor FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id LEFT JOIN stock_v2.fx_reserves fr ON fr.partnership_id=p LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=iv.id AND lr.lot_id=l WHERE iv.lot_id=l AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q)) INTO result FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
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
 WHEN 'inventory.move' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden store'; END IF;
  UPDATE stock_v2.inventory iv SET store_id=s WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available';
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not movable'; END IF;
  result:=jsonb_build_object('ok',true);
 WHEN 'inventory' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'stock') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden stock'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT iv.id,pr.name,pr.category,pr.tracking,pr.attributes,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.lot_id,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) THEN iv.store_id END AS store_id,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.purchase_cost_minor::text END AS purchase_cost_minor,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.purchase_currency END AS purchase_currency,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR stock_v2.part_owner(a,p) THEN iv.transport_cost_minor::text END AS transport_cost_minor
  FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE iv.partnership_id IS NOT DISTINCT FROM p AND
  (p IS NOT NULL AND stock_v2.part_owner(a,p) OR iv.enterprise_id=e AND (stock_v2.is_owner(a,e) OR iv.store_id=s AND (stock_v2.can_store(a,e,s,'stock') OR stock_v2.can_store(a,e,s,'sale'))))
  AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q;
 WHEN 'customer.create' THEN
  IF NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'customers') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden customer'; END IF;
  INSERT INTO stock_v2.customers(enterprise_id,name,contact) VALUES(e,d->>'name',coalesce(d->'contact','{}')) RETURNING stock_v2.customers.id INTO id;
  result:=jsonb_build_object('id',id);
 WHEN 'customers' THEN
  IF p IS NOT NULL OR NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'customers') AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden customer scope'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT cu.id,cu.name,CASE WHEN stock_v2.is_owner(a,e) OR stock_v2.can_store(a,e,s,'customers') THEN cu.contact END AS contact FROM stock_v2.customers cu WHERE cu.enterprise_id=e AND (cursor_id IS NULL OR cu.id>cursor_id) ORDER BY cu.id LIMIT 50) q;
 WHEN 'sale.create' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') OR (p IS NOT NULL AND partner.status<>'active') THEN RAISE EXCEPTION 'Forbidden sale'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'inventory_id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available' FOR UPDATE;
  qty:=(d->>'quantity')::numeric; amount:=(d->>'amount_minor')::bigint; paid:=coalesce((d->>'paid_minor')::bigint,0); w:=(d->>'wallet_id')::uuid; c:=(d->>'customer_id')::uuid;
  IF qty IS NULL OR qty<=0 OR qty>inv.remaining OR amount IS NULL OR amount<0 OR paid<0 OR paid>amount THEN RAISE EXCEPTION 'Invalid sale quantity or amount'; END IF;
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
  result:=jsonb_build_object('id',id,'due_minor',amount-paid);
 WHEN 'payment.add' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') OR (p IS NOT NULL AND partner.status<>'active') THEN RAISE EXCEPTION 'Forbidden payment'; END IF;
  SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(d->>'sale_id')::uuid AND sa.enterprise_id=e AND sa.store_id=s AND sa.partnership_id IS NOT DISTINCT FROM p AND sa.cancelled_at IS NULL FOR UPDATE;
  amount:=(d->>'amount_minor')::bigint;
  SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
  IF amount IS NULL OR amount<=0 OR amount+paid>(SELECT sum(si.amount_minor) FROM stock_v2.sale_items si WHERE si.sale_id=sale.id) THEN RAISE EXCEPTION 'Payment exceeds debt'; END IF;
  INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(sale.id,amount,k);
  PERFORM stock_v2.post_cash(a,sale.wallet_id,e,amount,'sale',k);
  result:=jsonb_build_object('paid_minor',paid+amount);
 WHEN 'sales' THEN
  IF p IS NULL AND NOT stock_v2.is_owner(a,e) AND NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden sales'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (SELECT sa.id,sa.created_at,sa.currency,cu.name AS customer,sa.due_date,sa.warranty,sa.cancelled_at,CASE WHEN stock_v2.is_owner(a,sa.enterprise_id) THEN sa.store_id END AS store_id,
  (SELECT sum(si.amount_minor)::text FROM stock_v2.sale_items si WHERE si.sale_id=sa.id) AS total_minor,
  (SELECT coalesce(sum(pm.amount_minor),0)::text FROM stock_v2.payments pm WHERE pm.sale_id=sa.id) AS paid_minor
  FROM stock_v2.sales sa JOIN stock_v2.customers cu ON cu.id=sa.customer_id WHERE sa.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL AND stock_v2.part_owner(a,p) OR sa.enterprise_id=e AND (stock_v2.is_owner(a,e) OR sa.store_id=s AND stock_v2.can_store(a,e,s,'sale'))) AND (cursor_id IS NULL OR sa.id>cursor_id) ORDER BY sa.id LIMIT 50) q;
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

-- Never expose private tables/functions as REST schemas. Grant only the narrow wrapper.
REVOKE ALL ON ALL TABLES IN SCHEMA stock_v2 FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA stock_v2 FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA stock_v2 TO authenticated;
GRANT EXECUTE ON FUNCTION stock_v2.api(text,jsonb,uuid) TO authenticated;
CREATE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT stock_v2.api(op,d,k)
$$;
REVOKE ALL ON FUNCTION public.stock_phone_v2(text,jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.stock_phone_v2(text,jsonb,uuid) TO authenticated;
COMMIT;
