BEGIN;
CREATE TABLE stock_v2.stock_thresholds(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 store_id uuid NOT NULL, partnership_id uuid REFERENCES stock_v2.partnerships(id),
 category text NOT NULL CHECK(length(trim(category)) BETWEEN 1 AND 200),
 product_name text NOT NULL CHECK(length(trim(product_name)) BETWEEN 1 AND 200),
 minimum numeric(18,3) NOT NULL CHECK(minimum>0),
 FOREIGN KEY(enterprise_id,store_id) REFERENCES stock_v2.stores(enterprise_id,id),
 FOREIGN KEY(partnership_id,enterprise_id) REFERENCES stock_v2.partnership_parties(partnership_id,enterprise_id),
 UNIQUE NULLS NOT DISTINCT (enterprise_id,store_id,partnership_id,category,product_name)
);
ALTER TABLE stock_v2.stock_thresholds ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.stock_thresholds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.stock_thresholds FROM PUBLIC,anon,authenticated;
CREATE INDEX IF NOT EXISTS inventory_imei_search_idx ON stock_v2.inventory(imei) WHERE imei IS NOT NULL;
CREATE INDEX IF NOT EXISTS inventory_serial_search_idx ON stock_v2.inventory(serial) WHERE serial IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_threshold_scope_idx ON stock_v2.stock_thresholds(enterprise_id,store_id,partnership_id);
CREATE OR REPLACE FUNCTION stock_v2.api(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL)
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
 isread:=op IN ('home','stores','partnership','inventory','sales','approvals','audit','invitations','wallets','lots','customers','lot_detail','team','sale_wallets','finance.details','credit.schedule','reports.monthly','stock.alerts');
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
 WHEN 'approval.request' THEN
  IF NOT stock_v2.part_owner(a,p) OR partner.status<>'active' THEN RAISE EXCEPTION 'Forbidden request'; END IF;
  kind:=d->>'operation'; rowdata:=d->'payload';
  IF kind IS NULL OR kind NOT IN ('capital','advance','withdraw_capital','withdraw_profit','advance_repay','expense','fx','close_lot','fund_item','cancel_sale','resolve_incident','goods_capital','supplier_credit','supplier_payment','defer_withdrawal','deferred_pay','deferred_cancel','reinvest_profit','close_partnership') OR jsonb_typeof(rowdata) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unsupported financial operation'; END IF;
  IF kind='close_partnership' THEN
   IF rowdata<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid closing request'; END IF;
  ELSIF kind IN ('goods_capital','supplier_credit') THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory iv WHERE iv.id=(rowdata->>'inventory_id')::uuid AND iv.partnership_id=p) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=(rowdata->>'party_id')::uuid) THEN RAISE EXCEPTION 'Invalid purchase or party'; END IF;
  ELSIF kind='close_lot' THEN
   IF NOT EXISTS(SELECT 1 FROM stock_v2.lots lt WHERE lt.id=(rowdata->>'lot_id')::uuid AND lt.partnership_id=p AND lt.status='received') THEN RAISE EXCEPTION 'Lot not eligible for closure'; END IF;
  ELSIF kind='cancel_sale' THEN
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
   IF rq.operation IN ('close_partnership','goods_capital','reinvest_profit') THEN SELECT count(*) INTO required FROM stock_v2.partnership_parties WHERE partnership_id=p; END IF;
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
  SELECT jsonb_build_object('lot',to_jsonb(lt),'closure',(SELECT to_jsonb(lc) FROM stock_v2.lot_closures lc WHERE lc.lot_id=l),'shares',(SELECT coalesce(jsonb_agg(to_jsonb(ps)),'[]') FROM stock_v2.lot_profit_shares ps WHERE ps.lot_id=l),'inventory',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') FROM (SELECT iv.id,pr.name,iv.imei,iv.serial,iv.quantity,iv.remaining,iv.status,iv.purchase_currency,iv.purchase_cost_minor::text,iv.transport_currency,iv.transport_cost_minor::text,CASE WHEN lr.inventory_id IS NOT NULL THEN lr.cost_dzd_minor::text ELSE CASE WHEN iv.purchase_currency IN ('CAD','DZD') AND (iv.transport_cost_minor=0 OR iv.transport_currency IN ('CAD','DZD')) THEN (CASE WHEN iv.purchase_currency='CAD' THEN iv.purchase_cost_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE iv.purchase_cost_minor END+CASE WHEN iv.transport_currency='CAD' THEN iv.transport_cost_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE iv.transport_cost_minor END+(SELECT coalesce(sum(CASE WHEN ec.currency='CAD' THEN ec.amount_minor*stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor) ELSE ec.amount_minor END),0) FROM stock_v2.inventory_extra_costs ec WHERE ec.inventory_id=iv.id))::text END END AS current_dzd_cost_minor,lr.profit_dzd_minor::text AS locked_profit_dzd_minor FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id LEFT JOIN stock_v2.fx_reserves fr ON fr.partnership_id=p LEFT JOIN stock_v2.lot_item_results lr ON lr.inventory_id=iv.id AND lr.lot_id=l WHERE iv.lot_id=l AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50) q)) INTO result FROM stock_v2.lots lt WHERE lt.id=l AND lt.partnership_id=p;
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
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='available' FOR UPDATE;
  IF (d->>'expires_at')::timestamptz<=now() OR d->>'expires_at' IS NULL THEN RAISE EXCEPTION 'Future expiry required'; END IF;
  INSERT INTO stock_v2.reservations(inventory_id,enterprise_id,customer_id,expires_at,created_by) VALUES(inv.id,e,(d->>'customer_id')::uuid,(d->>'expires_at')::timestamptz,a) RETURNING stock_v2.reservations.id INTO id;
  UPDATE stock_v2.inventory SET status='reserved' WHERE stock_v2.inventory.id=inv.id;
  result:=jsonb_build_object('id',id);
 WHEN 'reservation.cancel' THEN
  IF NOT stock_v2.can_store(a,e,s,'sale') THEN RAISE EXCEPTION 'Forbidden reservation'; END IF;
  SELECT * INTO STRICT inv FROM stock_v2.inventory iv WHERE iv.id=(d->>'id')::uuid AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND iv.status='reserved' FOR UPDATE;
  UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL;
  UPDATE stock_v2.inventory SET status='available' WHERE stock_v2.inventory.id=inv.id;
  result:=jsonb_build_object('ok',true);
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
  IF inv.status='reserved' THEN UPDATE stock_v2.reservations SET cancelled_at=now() WHERE inventory_id=inv.id AND cancelled_at IS NULL; END IF;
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
 WHEN 'finance.details' THEN
  IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden finance'; END IF;
  SELECT jsonb_build_object('goods',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT request_id,party_id,inventory_id,currency,amount_minor::text FROM stock_v2.capital_goods WHERE partnership_id=p ORDER BY request_id LIMIT 50) q),'[]'),'debts',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT sd.id,sd.party_id,sd.inventory_id,sd.supplier,sd.currency,sd.total_minor::text,sd.paid_minor::text,sd.due_date FROM stock_v2.supplier_debts sd WHERE sd.partnership_id=p ORDER BY sd.id LIMIT 50) q),'[]'),'deferred',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT dw.id,dw.party_id,dw.wallet_id,dw.currency,dw.kind,dw.amount_minor::text,dw.status FROM stock_v2.deferred_withdrawals dw WHERE dw.partnership_id=p ORDER BY dw.id LIMIT 50) q),'[]'),'reinvestments',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT pr.id,pr.party_id,pr.amount_minor::text,pr.created_at FROM stock_v2.profit_reinvestments pr WHERE pr.partnership_id=p ORDER BY pr.id LIMIT 50) q),'[]')) INTO result;
 WHEN 'credit.schedule' THEN
  SELECT * INTO STRICT sale FROM stock_v2.sales sa WHERE sa.id=(d->>'sale_id')::uuid AND sa.partnership_id IS NOT DISTINCT FROM p AND (p IS NOT NULL AND stock_v2.part_owner(a,p) OR sa.enterprise_id=e AND (stock_v2.is_owner(a,e) OR sa.store_id=s AND stock_v2.can_store(a,e,s,'sale')));
  SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sale.id;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.number),'[]') INTO result FROM (SELECT ci.number,ci.due_date,ci.amount_minor::text,least(ci.amount_minor,greatest(0,paid-ci.base_paid_minor-coalesce(sum(ci.amount_minor) OVER(ORDER BY ci.number ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)))::text AS paid_minor, sale.cancelled_at IS NOT NULL AS cancelled FROM stock_v2.credit_instalments ci WHERE ci.sale_id=sale.id) q;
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
