BEGIN;
-- Enrich only the spaces already visible to the authenticated caller.
CREATE FUNCTION stock_v2.workspace_home(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h jsonb; a uuid;
BEGIN
 h:=stock_v2.api('home',d,k); a:=(h->>'account_id')::uuid;
 RETURN h||jsonb_build_object(
 'enterprises',coalesce((SELECT jsonb_agg(x||jsonb_build_object(
 'store_count',(SELECT count(*) FROM stock_v2.stores st WHERE st.enterprise_id=(x->>'id')::uuid AND (x->>'role'='owner' OR stock_v2.can_store(a,st.enterprise_id,st.id,'stock'))),
 'inventory_count',CASE WHEN x->>'role'='owner' THEN (SELECT count(*) FROM stock_v2.inventory i WHERE i.enterprise_id=(x->>'id')::uuid) END)
 ORDER BY x->>'name',x->>'id') FROM jsonb_array_elements(h->'enterprises') x),'[]'),
 'partnerships',coalesce((SELECT jsonb_agg(x||jsonb_build_object(
 'parties',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',en.id,'name',en.name) ORDER BY en.name,en.id),'[]') FROM stock_v2.partnership_parties pp JOIN stock_v2.enterprises en ON en.id=pp.enterprise_id WHERE pp.partnership_id=(x->>'id')::uuid AND (stock_v2.part_owner(a,pp.partnership_id) OR EXISTS(SELECT 1 FROM jsonb_array_elements(h->'enterprises') m WHERE m->>'id'=en.id::text))),
 'acting_enterprise_ids',(SELECT coalesce(jsonb_agg(pp.enterprise_id ORDER BY pp.enterprise_id),'[]') FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=(x->>'id')::uuid AND (stock_v2.is_owner(a,pp.enterprise_id) OR EXISTS(SELECT 1 FROM stock_v2.store_permissions sp JOIN stock_v2.memberships m USING(enterprise_id,account_id) WHERE sp.enterprise_id=pp.enterprise_id AND sp.account_id=a AND m.revoked_at IS NULL))))
 ORDER BY x->>'name',x->>'id') FROM jsonb_array_elements(h->'partnerships') x),'[]'));
END $$;

CREATE FUNCTION stock_v2.finance_overview(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid:=stock_v2.actor(); p uuid:=(d->>'partnership_id')::uuid; e uuid:=(d->>'enterprise_id')::uuid;
BEGIN
 IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden finance scope' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'parties',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.party_id,q.currency) FROM (
 SELECT pp.enterprise_id party_id,c.currency,
 coalesce(sum(ce.amount) FILTER(WHERE ce.kind='capital'),0)::text paid_capital_minor,
 (-coalesce(sum(ce.amount) FILTER(WHERE ce.kind='withdraw_capital'),0))::text withdrawn_capital_minor,
 coalesce(sum(ce.amount) FILTER(WHERE ce.kind IN ('advance','advance_repay')),0)::text advance_due_minor,
 (SELECT coalesce(sum(g.amount_minor),0)::text FROM stock_v2.capital_goods g WHERE g.partnership_id=p AND g.party_id=pp.enterprise_id AND g.currency=c.currency) goods_minor,
 CASE WHEN c.currency='DZD' THEN (SELECT coalesce(sum(r.amount_minor),0)::text FROM stock_v2.profit_reinvestments r WHERE r.partnership_id=p AND r.party_id=pp.enterprise_id) ELSE '0' END reinvested_minor,
 stock_v2.available_entitlement(p,pp.enterprise_id,c.currency,'withdraw_capital')::text capital_minor,
 CASE WHEN c.currency='DZD' THEN stock_v2.available_entitlement(p,pp.enterprise_id,c.currency,'withdraw_profit')::text END profit_minor
 FROM stock_v2.partnership_parties pp CROSS JOIN (SELECT DISTINCT currency FROM stock_v2.cash_accounts WHERE partnership_id=p UNION SELECT currency FROM stock_v2.capital_goods WHERE partnership_id=p UNION SELECT 'DZD'::char(3)) c
 LEFT JOIN stock_v2.cash_accounts ca ON ca.partnership_id=p AND ca.currency=c.currency
 LEFT JOIN stock_v2.cash_entries ce ON ce.wallet_id=ca.id AND ce.party_id=pp.enterprise_id
 WHERE pp.partnership_id=p GROUP BY pp.enterprise_id,c.currency) q),'[]'),
 'wallets',coalesce((SELECT jsonb_agg(jsonb_build_object('id',ca.id,'enterprise_id',ca.enterprise_id,'name',ca.name,'currency',ca.currency,'balance',ca.balance::text,'ledger_balance',coalesce((SELECT sum(ce.amount) FROM stock_v2.cash_entries ce WHERE ce.wallet_id=ca.id),0)::text) ORDER BY ca.currency,ca.id) FROM stock_v2.cash_accounts ca WHERE ca.partnership_id=p),'[]'),
 'pending',(SELECT count(*) FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p AND ar.status='pending'));
END $$;
-- Pending operations must never disappear behind the imported history.
CREATE FUNCTION stock_v2.approvals_inbox(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid:=stock_v2.actor(); p uuid:=(d->>'partnership_id')::uuid; e uuid:=(d->>'enterprise_id')::uuid;
BEGIN
 IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden approval scope' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY (q.status='pending') DESC,q.created_at DESC,q.id) FROM (
 SELECT ar.id,ar.operation,ar.payload,ar.status,ar.created_at,ar.contract_version,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('enterprise_id',av.enterprise_id,'approved',av.approved,'reason',av.reason,'signed_by_me',av.account_id=a)),'[]') FROM stock_v2.approval_votes av WHERE av.request_id=ar.id) votes
 FROM stock_v2.approval_requests ar WHERE ar.partnership_id=p ORDER BY (ar.status='pending') DESC,ar.created_at DESC,ar.id LIMIT 50) q),'[]');
END $$;
-- An owner with two enterprises must not sign for both sides of one agreement.
CREATE FUNCTION stock_v2.independent_party_signature() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='contract_approvals' THEN
  IF EXISTS(SELECT 1 FROM stock_v2.contract_approvals ca WHERE ca.partnership_id=NEW.partnership_id AND ca.version=NEW.version AND ca.account_id=NEW.account_id AND ca.enterprise_id<>NEW.enterprise_id) THEN RAISE EXCEPTION 'Une autre personne propriétaire doit confirmer pour la seconde partie'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM stock_v2.approval_votes av WHERE av.request_id=NEW.request_id AND av.account_id=NEW.account_id AND av.enterprise_id<>NEW.enterprise_id) THEN RAISE EXCEPTION 'Une autre personne propriétaire doit confirmer pour la seconde partie'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_contract_signature BEFORE INSERT ON stock_v2.contract_approvals FOR EACH ROW EXECUTE FUNCTION stock_v2.independent_party_signature();
CREATE TRIGGER independent_finance_signature BEFORE INSERT ON stock_v2.approval_votes FOR EACH ROW EXECUTE FUNCTION stock_v2.independent_party_signature();
REVOKE ALL ON FUNCTION stock_v2.workspace_home(jsonb,uuid),stock_v2.finance_overview(jsonb,uuid),stock_v2.approvals_inbox(jsonb,uuid),stock_v2.independent_party_signature() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION stock_v2.workspace_home(jsonb,uuid),stock_v2.finance_overview(jsonb,uuid),stock_v2.approvals_inbox(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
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
