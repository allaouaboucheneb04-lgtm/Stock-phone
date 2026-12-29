-- C01, read foundation: distinguish actual weighted transfer history from the
-- currently unused recovery reserve. Do not change the accounting rules or
-- infer capital provenance / FIFO from transfer purpose alone.
BEGIN;
CREATE INDEX fx_destinations_partnership_page_idx ON stock_v2.fx_destinations(partnership_id,request_id);
CREATE INDEX cash_entries_fx_reference_idx ON stock_v2.cash_entries(reference_id,created_at) WHERE kind='fx_in';
CREATE FUNCTION stock_v2.fx_history(d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid;p uuid;cursor_id uuid;r jsonb;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request';END IF;
 a:=stock_v2.actor();p:=(d->>'partnership_id')::uuid;cursor_id:=(d->>'after')::uuid;
 IF p IS NULL OR NOT stock_v2.part_owner(a,p) THEN RAISE EXCEPTION 'Forbidden FX history' USING ERRCODE='42501';END IF;
 IF k IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.command_results WHERE actor_id=a AND request_id=k) THEN RAISE EXCEPTION 'Request ID conflict';END IF;
 WITH actual AS (
  SELECT f.request_id AS id,f.purpose,f.cad_minor,f.dzd_minor,
    coalesce((SELECT max(ce.created_at) FROM stock_v2.cash_entries ce JOIN stock_v2.cash_accounts cw ON cw.id=ce.wallet_id
      WHERE ce.kind='fx_in' AND ce.reference_id=f.request_id AND cw.partnership_id=p),
      ft.created_at) AS applied_at
  FROM stock_v2.fx_destinations f LEFT JOIN stock_v2.fx_transfers ft ON ft.request_id=f.request_id AND ft.partnership_id=p
  WHERE f.partnership_id=p
  UNION ALL
  SELECT ft.request_id,'recover_cost',ft.cad_minor,ft.dzd_minor,ft.created_at
  FROM stock_v2.fx_transfers ft WHERE ft.partnership_id=p
    AND NOT EXISTS(SELECT 1 FROM stock_v2.fx_destinations f WHERE f.request_id=ft.request_id AND f.partnership_id=p)
 ), history AS (
  -- Recovery history has one source of truth: immutable fx_transfers.
  SELECT coalesce(sum(cad_minor),0) AS cad,coalesce(sum(dzd_minor),0) AS dzd
  FROM stock_v2.fx_transfers WHERE partnership_id=p
 ), page AS (
  SELECT id,purpose,cad_minor::text,dzd_minor::text,
    stock_v2.fx_rate(cad_minor,dzd_minor::numeric)::text AS rate,applied_at
  FROM actual WHERE cursor_id IS NULL OR id>cursor_id ORDER BY id LIMIT 50
 )
 SELECT jsonb_build_object('historical_cad_minor',h.cad::text,'historical_dzd_minor',h.dzd::text,
  'historical_recovery_rate',CASE WHEN h.cad>0 THEN (h.dzd/h.cad)::text END,
  'current_recovery_rate',(SELECT stock_v2.fx_rate(fr.cad_minor,fr.dzd_minor)::text FROM stock_v2.fx_reserves fr WHERE fr.partnership_id=p),
  'current_cad_minor',coalesce((SELECT fr.cad_minor::text FROM stock_v2.fx_reserves fr WHERE fr.partnership_id=p),'0'),
  'rows',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY id) FROM page),'[]')) INTO r FROM history h;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION stock_v2.fx_history(jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.fx_history(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
