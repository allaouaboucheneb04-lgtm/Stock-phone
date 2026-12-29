BEGIN;
-- Resolve by immutable inventory id, never by customer name or current sales page.
CREATE FUNCTION stock_v2.device_commerce(d jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 e uuid:=(d->>'enterprise_id')::uuid; s uuid:=(d->>'store_id')::uuid;
 p uuid:=(d->>'partnership_id')::uuid; i uuid:=(d->>'inventory_id')::uuid;
 wallets jsonb; state text; reservation jsonb; sale jsonb;
BEGIN
 -- Reuse account, membership, store sale permission and partnership checks.
 wallets:=stock_v2.api('sale_wallets',jsonb_build_object('enterprise_id',e,'store_id',s,'partnership_id',p),NULL);
 SELECT iv.status INTO state FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
 WHERE iv.id=i AND iv.enterprise_id=e AND iv.store_id=s AND iv.partnership_id IS NOT DISTINCT FROM p AND pr.tracking='serial';
 IF NOT FOUND THEN RAISE EXCEPTION 'Device outside current store' USING ERRCODE='42501'; END IF;
 IF state='reserved' THEN
  SELECT jsonb_build_object('id',r.id,'customer_id',c.id,'customer',c.name,'expires_at',r.expires_at,
    'wallet_id',rd.wallet_id,'currency',ca.currency,'deposit_minor',coalesce(rd.amount_minor,0)::text)
  INTO reservation FROM stock_v2.reservations r JOIN stock_v2.customers c ON c.id=r.customer_id AND c.enterprise_id=e
  LEFT JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=r.id AND rd.status='held'
  LEFT JOIN stock_v2.cash_accounts ca ON ca.id=rd.wallet_id
  WHERE r.inventory_id=i AND r.enterprise_id=e AND r.cancelled_at IS NULL AND r.expires_at>now();
 ELSIF state='sold' THEN
  SELECT jsonb_build_object('id',sa.id,'customer',c.name,'currency',sa.currency,'created_at',sa.created_at,
    'total_minor',stock_v2.sale_amount(sa.id,si.amount_minor)::text,'due_date',sa.due_date,
    'written_off_minor',coalesce(cw.amount_minor,0)::text,
    'payments',(SELECT coalesce(jsonb_agg(jsonb_build_object('at',pm.received_at,'minor',pm.amount_minor::text)
      ORDER BY pm.received_at,pm.id),'[]') FROM stock_v2.payments pm WHERE pm.sale_id=sa.id))
  INTO sale FROM stock_v2.sale_items si JOIN stock_v2.sales sa ON sa.id=si.sale_id
  JOIN stock_v2.customers c ON c.id=sa.customer_id AND c.enterprise_id=e
  LEFT JOIN stock_v2.credit_writeoffs cw ON cw.sale_id=sa.id
  WHERE si.inventory_id=i AND sa.enterprise_id=e AND sa.store_id=s AND sa.partnership_id IS NOT DISTINCT FROM p
    AND sa.cancelled_at IS NULL ORDER BY sa.created_at DESC LIMIT 1;
 END IF;
 RETURN jsonb_build_object('status',state,'reservation',reservation,'sale',sale,'wallets',wallets);
END $$;
REVOKE ALL ON FUNCTION stock_v2.device_commerce(jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.device_commerce(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='home' THEN stock_v2.workspace_home(d,k)
  WHEN op='device.commerce' THEN stock_v2.device_commerce(d)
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
