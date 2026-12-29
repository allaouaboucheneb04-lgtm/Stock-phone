BEGIN;
-- Only the owner of an enterprise with a registered store can send a partner
-- invitation. Existing invitations, contracts and employee invitations remain valid.
CREATE FUNCTION stock_v2.guard_partner_invitation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind='partner' AND (NOT stock_v2.is_owner(NEW.created_by,NEW.enterprise_id)
    OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.enterprise_id=NEW.enterprise_id)) THEN
  RAISE EXCEPTION 'Seul le propriétaire d’un magasin peut envoyer une invitation partenaire' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER partner_invitation_store_owner BEFORE INSERT ON stock_v2.invitations FOR EACH ROW EXECUTE FUNCTION stock_v2.guard_partner_invitation();
-- Versioned commercial notes are explicit documentary conditions, not executable formulas.
CREATE FUNCTION stock_v2.guard_contract_notes() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.terms ? 'commercial_notes' AND (jsonb_typeof(NEW.terms->'commercial_notes') IS DISTINCT FROM 'string' OR length(NEW.terms->>'commercial_notes')>4000) THEN
  RAISE EXCEPTION 'Conditions commerciales : 4000 caractères maximum';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER contract_notes_validation BEFORE INSERT ON stock_v2.contracts FOR EACH ROW EXECUTE FUNCTION stock_v2.guard_contract_notes();
-- Existing partnership authorization is retained. The selected acting side is
-- verified again, and only the current partnership's totals are returned.
CREATE FUNCTION stock_v2.partner_center(d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid:=stock_v2.actor(); p uuid:=(d->>'partnership_id')::uuid; e uuid:=(d->>'enterprise_id')::uuid; h jsonb;
BEGIN
 IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e) THEN RAISE EXCEPTION 'Forbidden partnership scope' USING ERRCODE='42501';END IF;
 h:=stock_v2.api('partnership',d,k);
 RETURN h||jsonb_build_object(
 'can_invite',EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.enterprise_id=e),
 'contracts',coalesce((SELECT jsonb_agg(q.c ORDER BY q.version DESC) FROM (
 SELECT ct.version,jsonb_build_object('version',ct.version,'terms',ct.terms,'created_at',ct.created_at,
 'shares',(SELECT jsonb_agg(jsonb_build_object('enterprise_id',cs.enterprise_id,'profit_bps',cs.profit_bps,'loss_bps',cs.loss_bps,
  'approved',ca.account_id IS NOT NULL,'signed_by_me',coalesce(ca.account_id=a,false)) ORDER BY cs.enterprise_id)
  FROM stock_v2.contract_shares cs LEFT JOIN stock_v2.contract_approvals ca USING(partnership_id,version,enterprise_id) WHERE cs.partnership_id=p AND cs.version=ct.version)) AS c
 FROM stock_v2.contracts ct WHERE ct.partnership_id=p AND (ct.version=(h->>'active_version')::int OR ct.version IN(SELECT c2.version FROM stock_v2.contracts c2 WHERE c2.partnership_id=p ORDER BY c2.version DESC LIMIT 50))) q),'[]'),
 'contract_count',(SELECT count(*) FROM stock_v2.contracts ct WHERE ct.partnership_id=p),
 'stock',jsonb_build_object('total',(SELECT count(*) FROM stock_v2.inventory i WHERE i.partnership_id=p),'available',(SELECT count(*) FROM stock_v2.inventory i WHERE i.partnership_id=p AND i.status='available'),'sold',(SELECT count(*) FROM stock_v2.inventory i WHERE i.partnership_id=p AND i.status='sold'),'transit',(SELECT count(*) FROM stock_v2.inventory i WHERE i.partnership_id=p AND i.status='transit')),
 'sales',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.currency) FROM (
 SELECT s.currency,sum(s.total)::text billed_minor,sum(s.paid)::text paid_minor,sum(greatest(s.total-s.paid-s.written_off,0))::text receivable_minor
 FROM (SELECT sa.currency,coalesce((SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)) FROM stock_v2.sale_items si WHERE si.sale_id=sa.id),0) total,coalesce((SELECT sum(pm.amount_minor) FROM stock_v2.payments pm WHERE pm.sale_id=sa.id),0) paid,coalesce((SELECT cw.amount_minor FROM stock_v2.credit_writeoffs cw WHERE cw.sale_id=sa.id),0) written_off FROM stock_v2.sales sa WHERE sa.partnership_id=p AND sa.cancelled_at IS NULL) s GROUP BY s.currency) x),'[]'),
 'supplier_debts',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.currency) FROM (SELECT sd.currency,sum(sd.total_minor-sd.paid_minor)::text due_minor FROM stock_v2.supplier_debts sd WHERE sd.partnership_id=p GROUP BY sd.currency) x),'[]'));
END $$;
REVOKE ALL ON FUNCTION stock_v2.guard_partner_invitation(),stock_v2.guard_contract_notes(),stock_v2.partner_center(jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION stock_v2.partner_center(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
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
