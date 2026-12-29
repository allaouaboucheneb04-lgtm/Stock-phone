-- C10: one inventory ID, up to two immutable-as-a-pair IMEIs.
-- The active registry protects both slots across all stores/partnerships of
-- one enterprise, plus all enterprises within a partnership. Unrelated
-- enterprises are deliberately not queried or globally constrained.
BEGIN;
ALTER TABLE stock_v2.inventory ADD COLUMN imei2 text
 CHECK(imei2 IS NULL OR (imei IS NOT NULL AND imei ~ '^[0-9]{15}$' AND imei2 ~ '^[0-9]{15}$' AND imei2<>imei AND quantity=1));
ALTER TABLE stock_v2.supplier_returns ADD COLUMN old_imei2 text, ADD COLUMN new_imei2 text;
-- Backfill only supplied legacy aliases. Invalid/conflicting aliases stop
-- migration atomically: do not guess or discard an identifier.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE nullif(trim(pr.attributes->>'imei2'),'') IS NOT NULL AND pr.tracking<>'serial') THEN
  RAISE EXCEPTION 'Legacy IMEI2 requires serialized product reconciliation';
 END IF;
END $$;
UPDATE stock_v2.inventory iv SET imei2=nullif(trim(pr.attributes->>'imei2'),'')
 FROM stock_v2.products pr WHERE pr.id=iv.product_id AND pr.attributes ? 'imei2';
UPDATE stock_v2.products SET attributes=attributes-'imei2' WHERE attributes ? 'imei2';
CREATE INDEX inventory_imei2_search_idx ON stock_v2.inventory(enterprise_id,imei2,id) WHERE imei2 IS NOT NULL;
CREATE INDEX inventory_partnership_imei2_search_idx ON stock_v2.inventory(partnership_id,imei2,id) WHERE imei2 IS NOT NULL;

CREATE TABLE stock_v2.active_imeis(
 inventory_id uuid NOT NULL REFERENCES stock_v2.inventory(id) ON DELETE CASCADE,
 slot smallint NOT NULL CHECK(slot IN (1,2)),
 enterprise_id uuid NOT NULL,
 partnership_id uuid,
 imei text NOT NULL,
 PRIMARY KEY(inventory_id,slot),
 UNIQUE(enterprise_id,imei),
 UNIQUE(partnership_id,imei)
);
ALTER TABLE stock_v2.active_imeis ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.active_imeis FORCE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.active_imeis FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO stock_v2.active_imeis(inventory_id,slot,enterprise_id,partnership_id,imei)
 SELECT iv.id,x.slot,iv.enterprise_id,iv.partnership_id,x.imei
 FROM stock_v2.inventory iv CROSS JOIN LATERAL (VALUES(1,iv.imei),(2,iv.imei2)) x(slot,imei)
 WHERE iv.status NOT IN ('sold','returned') AND x.imei IS NOT NULL;
-- Old primary index is superseded by the pair registry.
DROP INDEX stock_v2.inventory_imei_idx;
CREATE INDEX inventory_enterprise_imei_search_idx ON stock_v2.inventory(enterprise_id,imei,id) WHERE imei IS NOT NULL;
CREATE INDEX inventory_partnership_imei_search_idx ON stock_v2.inventory(partnership_id,imei,id) WHERE imei IS NOT NULL;

CREATE FUNCTION stock_v2.prepare_imei_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE alias text; kind text; has_alias boolean;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT nullif(trim(attributes->>'imei2'),''),tracking,attributes ? 'imei2' INTO alias,kind,has_alias
  FROM stock_v2.products WHERE id=NEW.product_id AND enterprise_id=NEW.enterprise_id;
  NEW.imei2:=coalesce(NEW.imei2,alias);
  -- Device identifiers must not become catalogue metadata/grouping keys.
  IF has_alias THEN UPDATE stock_v2.products SET attributes=attributes-'imei2' WHERE id=NEW.product_id AND enterprise_id=NEW.enterprise_id; END IF;
 ELSE
  SELECT tracking INTO kind FROM stock_v2.products WHERE id=NEW.product_id AND enterprise_id=NEW.enterprise_id;
 END IF;
 IF NEW.imei2 IS NOT NULL AND (kind IS DISTINCT FROM 'serial' OR NEW.imei IS NULL OR NEW.imei !~ '^[0-9]{15}$' OR NEW.imei2 !~ '^[0-9]{15}$' OR NEW.imei2=NEW.imei OR NEW.quantity<>1) THEN
  RAISE EXCEPTION 'IMEI2 requires a different 15-digit IMEI1 and serialized quantity 1' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prepare_imei_pair BEFORE INSERT OR UPDATE OF imei,imei2,quantity,product_id ON stock_v2.inventory
 FOR EACH ROW EXECUTE FUNCTION stock_v2.prepare_imei_pair();

CREATE FUNCTION stock_v2.sync_active_imeis() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.imei IS NOT DISTINCT FROM NEW.imei AND OLD.imei2 IS NOT DISTINCT FROM NEW.imei2
   AND OLD.enterprise_id=NEW.enterprise_id AND OLD.partnership_id IS NOT DISTINCT FROM NEW.partnership_id
   AND (OLD.status IN ('sold','returned'))=(NEW.status IN ('sold','returned')) THEN RETURN NEW; END IF;
  DELETE FROM stock_v2.active_imeis WHERE inventory_id=OLD.id;
 END IF;
 IF NEW.status NOT IN ('sold','returned') THEN
  INSERT INTO stock_v2.active_imeis(inventory_id,slot,enterprise_id,partnership_id,imei)
   SELECT NEW.id,x.slot,NEW.enterprise_id,NEW.partnership_id,x.imei
   FROM (VALUES(1,NEW.imei),(2,NEW.imei2)) x(slot,imei) WHERE x.imei IS NOT NULL;
 END IF;
 RETURN NEW;
EXCEPTION WHEN unique_violation THEN
 RAISE EXCEPTION 'IMEI already registered in this inventory scope' USING ERRCODE='23505';
END $$;
CREATE TRIGGER sync_active_imeis AFTER INSERT OR UPDATE OF imei,imei2,enterprise_id,partnership_id,status ON stock_v2.inventory
 FOR EACH ROW EXECUTE FUNCTION stock_v2.sync_active_imeis();
REVOKE ALL ON FUNCTION stock_v2.prepare_imei_pair(),stock_v2.sync_active_imeis() FROM PUBLIC,anon,authenticated,service_role;

-- Capture the old secondary IMEI at approval creation using the same existing
-- supplier workflow. Never trust a client-supplied old identifier.
CREATE FUNCTION stock_v2.snapshot_supplier_imei2() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE old_alias text;
BEGIN
 IF NEW.operation='supplier_resolve' THEN
  SELECT imei2 INTO STRICT old_alias FROM stock_v2.inventory WHERE id=(NEW.payload->>'inventory_id')::uuid AND partnership_id=NEW.partnership_id;
  NEW.payload:=NEW.payload||jsonb_build_object('old_imei2',old_alias);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER snapshot_supplier_imei2 BEFORE INSERT ON stock_v2.approval_requests
 FOR EACH ROW EXECUTE FUNCTION stock_v2.snapshot_supplier_imei2();
REVOKE ALL ON FUNCTION stock_v2.snapshot_supplier_imei2() FROM PUBLIC,anon,authenticated,service_role;

-- Existing private workflows, updated only to carry the pair.
CREATE OR REPLACE FUNCTION stock_v2.supplier_resolve(a uuid,p uuid,d jsonb,ref uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE i stock_v2.inventory%ROWTYPE; w stock_v2.cash_accounts%ROWTYPE; decision text:=d->>'decision'; n bigint; ni text:=nullif(trim(d->>'new_imei'),''); ni2 text:=nullif(trim(d->>'new_imei2'),''); ns text:=nullif(trim(d->>'new_serial'),''); party uuid:=(d->>'party_id')::uuid;
BEGIN
 SELECT iv.* INTO STRICT i FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id WHERE iv.id=(d->>'inventory_id')::uuid AND iv.partnership_id=p AND iv.status IN ('available','incident') AND iv.remaining=iv.quantity AND iv.quantity=1 AND pr.tracking='serial' FOR UPDATE OF iv;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=party) OR EXISTS(SELECT 1 FROM stock_v2.lot_closures WHERE lot_id=i.lot_id) OR EXISTS(SELECT 1 FROM stock_v2.sale_items WHERE inventory_id=i.id) OR EXISTS(SELECT 1 FROM stock_v2.reservations rs JOIN stock_v2.reservation_deposits rd ON rd.reservation_id=rs.id WHERE rs.inventory_id=i.id AND rd.status='held') THEN RAISE EXCEPTION 'Supplier return scope or stock not eligible'; END IF;
 IF (i.imei IS DISTINCT FROM nullif(d->>'old_imei','')) OR (i.serial IS DISTINCT FROM nullif(d->>'old_serial','')) OR (i.imei2 IS DISTINCT FROM nullif(d->>'old_imei2','')) THEN RAISE EXCEPTION 'Item identity changed; submit a new request'; END IF;
 IF decision='refund' THEN
  n:=(d->>'refund_minor')::bigint;
  IF n IS NULL OR n<0 OR n>i.purchase_cost_minor OR (i.purchase_cost_minor>0 AND NOT EXISTS(SELECT 1 FROM stock_v2.inventory_funding WHERE inventory_id=i.id AND expense_kind='purchase')) THEN RAISE EXCEPTION 'Refund exceeds confirmed purchase or purchase not fully funded'; END IF;
  SELECT * INTO STRICT w FROM stock_v2.cash_accounts WHERE id=(d->>'wallet_id')::uuid AND partnership_id=p AND currency=i.purchase_currency FOR UPDATE;
  IF n>0 THEN PERFORM stock_v2.post_cash(a,w.id,party,n,'supplier_refund',ref); END IF;
  UPDATE stock_v2.inventory SET status='returned',remaining=0,incident_resolution='supplier_return' WHERE id=i.id;
  ni:=NULL; ni2:=NULL; ns:=NULL;
 ELSIF decision='replacement' THEN
  IF ni IS NULL AND ns IS NULL OR ni IS NOT NULL AND ni!~'^[0-9]{15}$' OR (ni IS NOT DISTINCT FROM i.imei AND ni2 IS NOT DISTINCT FROM i.imei2 AND ns IS NOT DISTINCT FROM i.serial) THEN RAISE EXCEPTION 'Replacement needs a different valid serial or IMEI'; END IF;
  n:=0;
  UPDATE stock_v2.inventory SET imei=ni,imei2=ni2,serial=ns,status='available',incident_resolution='supplier_replacement' WHERE id=i.id;
 ELSE RAISE EXCEPTION 'Unsupported supplier decision'; END IF;
 INSERT INTO stock_v2.supplier_returns(request_id,inventory_id,decision,supplier,reason,currency,refund_minor,old_imei,old_imei2,old_serial,new_imei,new_imei2,new_serial,actor_id)
 VALUES(ref,i.id,decision,d->>'supplier',d->>'reason',i.purchase_currency,n,i.imei,i.imei2,i.serial,ni,ni2,ns,a);
 RETURN jsonb_build_object('inventory_id',i.id,'decision',decision,'refund_minor',n,'currency',i.purchase_currency);
END $$;
CREATE OR REPLACE FUNCTION stock_v2.create_transfer(a uuid,p uuid,e uuid,d jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p2 uuid:=(d->>'target_partnership_id')::uuid; i stock_v2.inventory%ROWTYPE; pr stock_v2.products%ROWTYPE; l stock_v2.lots%ROWTYPE; w uuid:=(d->>'wallet_id')::uuid; w2 uuid:=(d->>'target_wallet_id')::uuid; n bigint:=(d->>'amount_minor')::bigint; r1 uuid; r2 uuid; v1 int; v2 int; tid uuid;
BEGIN
 IF p2 IS NULL OR p2=p OR n IS NULL OR n<=0 OR NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p2 AND enterprise_id=e) THEN RAISE EXCEPTION 'Transfer requires common merchant and both partnerships'; END IF;
 SELECT active_version INTO STRICT v1 FROM stock_v2.partnerships WHERE id=p AND status='active';
 SELECT active_version INTO STRICT v2 FROM stock_v2.partnerships WHERE id=p2 AND status='active';
 SELECT * INTO STRICT i FROM stock_v2.inventory WHERE id=(d->>'inventory_id')::uuid AND enterprise_id=e AND partnership_id=p AND status='available' AND remaining=1 AND quantity=1 AND store_id IS NOT NULL FOR UPDATE;
 SELECT * INTO STRICT pr FROM stock_v2.products WHERE id=i.product_id AND tracking='serial';
 IF NOT EXISTS(SELECT 1 FROM stock_v2.stores WHERE id=i.store_id AND enterprise_id=e AND country='DZ') THEN RAISE EXCEPTION 'Only local DZD transfers at shared merchant'; END IF;
 SELECT * INTO STRICT l FROM stock_v2.lots WHERE id=(d->>'target_lot_id')::uuid AND partnership_id=p2 AND source_enterprise_id=e AND destination_enterprise_id=e AND status='received' AND contract_version=v2;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts WHERE id=w AND partnership_id=p AND enterprise_id=e AND currency='DZD') OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts WHERE id=w2 AND partnership_id=p2 AND enterprise_id=e AND currency='DZD') THEN RAISE EXCEPTION 'DZD wallets of the common merchant required'; END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.partnership_transfers WHERE source_inventory=i.id AND status='pending') THEN RAISE EXCEPTION 'Transfer already pending'; END IF;
 INSERT INTO stock_v2.approval_requests(partnership_id,operation,payload,requested_by,contract_version,client_request)
 VALUES(p,'transfer_out',jsonb_build_object('inventory_id',i.id,'wallet_id',w,'party_id',e,'amount_minor',n::text,'product_name',pr.name,'imei',i.imei,'imei2',i.imei2,'serial',i.serial),a,v1,gen_random_uuid()) RETURNING id INTO r1;
 INSERT INTO stock_v2.approval_requests(partnership_id,operation,payload,requested_by,contract_version,client_request)
 VALUES(p2,'transfer_in',jsonb_build_object('lot_id',l.id,'wallet_id',w2,'party_id',e,'amount_minor',n::text,'product_name',pr.name,'imei',i.imei,'imei2',i.imei2,'serial',i.serial),a,v2,gen_random_uuid()) RETURNING id INTO r2;
 INSERT INTO stock_v2.partnership_transfers(source_partnership,target_partnership,merchant_id,source_inventory,source_wallet,target_wallet,target_lot,store_id,amount_minor,source_request,target_request) VALUES(p,p2,e,i.id,w,w2,l.id,i.store_id,n,r1,r2) RETURNING id INTO tid;
 RETURN jsonb_build_object('id',tid,'status','pending','source_request',r1,'target_request',r2);
END $$;
CREATE OR REPLACE FUNCTION stock_v2.vote_transfer(a uuid,p uuid,e uuid,r uuid,d jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t stock_v2.partnership_transfers%ROWTYPE; rq stock_v2.approval_requests%ROWTYPE; i stock_v2.inventory%ROWTYPE; pr stock_v2.products%ROWTYPE; l stock_v2.lots%ROWTYPE; ok boolean:=(d->>'approved')::boolean; sid uuid; iid uuid; cid uuid; pid uuid; ref uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO STRICT rq FROM stock_v2.approval_requests WHERE id=r AND partnership_id=p AND operation IN ('transfer_out','transfer_in') AND status='pending' FOR UPDATE;
 SELECT * INTO STRICT t FROM stock_v2.partnership_transfers WHERE (source_request=r OR target_request=r) AND status='pending' FOR UPDATE;
 IF ok IS NULL OR NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=e) THEN RAISE EXCEPTION 'Invalid transfer vote'; END IF;
 IF NOT ok THEN
  INSERT INTO stock_v2.approval_votes(request_id,partnership_id,enterprise_id,account_id,approved,reason) VALUES(r,p,e,a,false,d->>'reason');
  UPDATE stock_v2.approval_requests SET status='rejected' WHERE id IN (t.source_request,t.target_request);
  UPDATE stock_v2.partnership_transfers SET status='rejected' WHERE id=t.id;
  RETURN jsonb_build_object('status','rejected');
 END IF;
 IF EXISTS(SELECT 1 FROM stock_v2.approval_requests ar JOIN stock_v2.partnerships pa ON pa.id=ar.partnership_id WHERE ar.id IN(t.source_request,t.target_request) AND (ar.contract_version IS DISTINCT FROM pa.active_version OR pa.status<>'active')) THEN RAISE EXCEPTION 'Contract changed; reject and create another request'; END IF;
 INSERT INTO stock_v2.approval_votes(request_id,partnership_id,enterprise_id,account_id,approved,reason) VALUES(r,p,e,a,true,d->>'reason');
 IF EXISTS(SELECT 1 FROM stock_v2.approval_requests ar JOIN stock_v2.partnership_parties pp ON pp.partnership_id=ar.partnership_id WHERE ar.id IN(t.source_request,t.target_request) AND NOT EXISTS(SELECT 1 FROM stock_v2.approval_votes av WHERE av.request_id=ar.id AND av.enterprise_id=pp.enterprise_id AND av.approved AND stock_v2.is_owner(av.account_id,av.enterprise_id))) THEN RETURN jsonb_build_object('status','pending'); END IF;
 -- Both sets of approvals are now complete. Revalidate all mutable state.
 SELECT * INTO STRICT i FROM stock_v2.inventory WHERE id=t.source_inventory AND enterprise_id=t.merchant_id AND partnership_id=t.source_partnership AND store_id=t.store_id AND status='available' AND quantity=1 AND remaining=1 FOR UPDATE;
 IF i.imei IS DISTINCT FROM nullif(rq.payload->>'imei','') OR i.imei2 IS DISTINCT FROM nullif(rq.payload->>'imei2','') OR i.serial IS DISTINCT FROM nullif(rq.payload->>'serial','') THEN RAISE EXCEPTION 'Transfer item identity changed; submit a new request';END IF;
 SELECT * INTO STRICT pr FROM stock_v2.products WHERE id=i.product_id AND tracking='serial';
 SELECT * INTO STRICT l FROM stock_v2.lots WHERE id=t.target_lot AND partnership_id=t.target_partnership AND source_enterprise_id=t.merchant_id AND destination_enterprise_id=t.merchant_id AND status='received' FOR UPDATE;
 IF EXISTS(SELECT 1 FROM stock_v2.lot_closures WHERE lot_id=i.lot_id) OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts WHERE id=t.source_wallet AND currency='DZD' AND enterprise_id=t.merchant_id AND partnership_id=t.source_partnership) OR NOT EXISTS(SELECT 1 FROM stock_v2.cash_accounts WHERE id=t.target_wallet AND currency='DZD' AND enterprise_id=t.merchant_id AND partnership_id=t.target_partnership) THEN RAISE EXCEPTION 'Transfer no longer eligible'; END IF;
 PERFORM stock_v2.post_cash(a,t.target_wallet,t.merchant_id,-t.amount_minor,'purchase',t.target_request);
 PERFORM stock_v2.post_cash(a,t.source_wallet,t.merchant_id,t.amount_minor,'sale',t.source_request);
 INSERT INTO stock_v2.customers(enterprise_id,name,contact) VALUES(t.merchant_id,'Transfert de stock','{}') RETURNING id INTO cid;
 INSERT INTO stock_v2.sales(enterprise_id,store_id,customer_id,currency,request_id,partnership_id,wallet_id,created_by) VALUES(t.merchant_id,t.store_id,cid,'DZD',ref,t.source_partnership,t.source_wallet,a) RETURNING id INTO sid;
 INSERT INTO stock_v2.sale_items(sale_id,enterprise_id,inventory_id,quantity,amount_minor) VALUES(sid,t.merchant_id,i.id,1,t.amount_minor);
 INSERT INTO stock_v2.payments(sale_id,amount_minor,request_id) VALUES(sid,t.amount_minor,ref);
 UPDATE stock_v2.inventory SET status='sold',remaining=0 WHERE id=i.id;
 INSERT INTO stock_v2.products(enterprise_id,category,name,tracking,attributes,partnership_id) VALUES(t.merchant_id,pr.category,pr.name,pr.tracking,pr.attributes,t.target_partnership) RETURNING id INTO pid;
 INSERT INTO stock_v2.inventory(enterprise_id,product_id,store_id,partnership_id,lot_id,imei,imei2,serial,quantity,remaining,purchase_currency,purchase_cost_minor,status,purchase_reference) VALUES(t.merchant_id,pid,t.store_id,t.target_partnership,l.id,i.imei,i.imei2,i.serial,1,1,'DZD',t.amount_minor,'available','ACH-'||substr(t.target_request::text,1,12)) RETURNING id INTO iid;
 INSERT INTO stock_v2.inventory_funding VALUES(iid,'purchase','common',t.target_request);
 UPDATE stock_v2.partnership_transfers SET status='applied',source_sale=sid,target_inventory=iid WHERE id=t.id;
 UPDATE stock_v2.approval_requests SET status='applied' WHERE id IN (t.source_request,t.target_request);
 -- Separate audit records, never link the two parties' identifiers.
 PERFORM stock_v2.log_event(a,t.merchant_id,t.source_partnership,'transfer.out',jsonb_build_object('sale_id',sid,'inventory_id',i.id,'amount_minor',t.amount_minor));
 PERFORM stock_v2.log_event(a,t.merchant_id,t.target_partnership,'transfer.in',jsonb_build_object('inventory_id',iid,'amount_minor',t.amount_minor));
 RETURN jsonb_build_object('status','applied');
END $$;

-- One indexed inventory read: exact match on either IMEI, serial or UUID,
-- existing name search, cursor and original authorization/cost visibility.
CREATE OR REPLACE FUNCTION stock_v2.inventory_read(d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid; e uuid; p uuid; s uuid; cursor_id uuid; needle_id uuid; needle text; own boolean; shared boolean; shop boolean; result jsonb;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request';END IF;
 a:=stock_v2.actor();
 IF k IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.command_results WHERE actor_id=a AND request_id=k) THEN RAISE EXCEPTION 'Request ID conflict';END IF;
 e:=(d->>'enterprise_id')::uuid;p:=(d->>'partnership_id')::uuid;s:=(d->>'store_id')::uuid;cursor_id:=(d->>'after')::uuid;needle:=nullif(trim(d->>'search'),'');
 IF needle ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN needle_id:=needle::uuid;END IF;
 own:=stock_v2.is_owner(a,e);shared:=stock_v2.part_owner(a,p);shop:=stock_v2.can_store(a,e,s,'stock') OR stock_v2.can_store(a,e,s,'sale');
 IF p IS NOT NULL THEN
  IF NOT shared AND NOT (stock_v2.can_store(a,e,s,'stock') AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=p AND enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden partnership' USING ERRCODE='42501';END IF;
 ELSIF NOT own AND NOT shop THEN RAISE EXCEPTION 'Forbidden stock' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.id),'[]') INTO result FROM (
  SELECT iv.id,pr.name,pr.category,pr.tracking,
  CASE WHEN own OR shared THEN pr.attributes ELSE coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(CASE WHEN jsonb_typeof(pr.attributes)='object' THEN pr.attributes ELSE '{}' END) WHERE key IN ('brand','model','color','storage','capacity','condition','grade','battery')),'{}') END AS attributes,
  iv.imei,iv.imei2,iv.serial,iv.quantity,iv.remaining,iv.status,iv.lot_id,iv.incident_resolution,iv.commercial_country,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) THEN iv.store_id END AS store_id,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR shared THEN iv.purchase_cost_minor::text END AS purchase_cost_minor,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR shared THEN iv.purchase_currency END AS purchase_currency,
  CASE WHEN stock_v2.is_owner(a,iv.enterprise_id) OR shared THEN iv.transport_cost_minor::text END AS transport_cost_minor
  FROM stock_v2.inventory iv JOIN stock_v2.products pr ON pr.id=iv.product_id
  WHERE iv.partnership_id IS NOT DISTINCT FROM p AND (shared OR iv.enterprise_id=e AND (own OR (iv.store_id=s AND shop)))
  AND (needle IS NULL OR iv.imei=needle OR iv.imei2=needle OR iv.serial=needle OR iv.id=needle_id OR position(lower(needle) in lower(pr.name))>0)
  AND (cursor_id IS NULL OR iv.id>cursor_id) ORDER BY iv.id LIMIT 50
 ) q;
 RETURN result;
END $$;

-- Lot/receipt and supplier history retain their established authorization and
-- pagination. Enrich only IDs already returned by that gateway.
CREATE FUNCTION stock_v2.inventory_related_read(op text,d jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rows jsonb; r jsonb; result jsonb;
BEGIN
 IF op NOT IN ('lot_detail','receive.items','supplier.history') THEN RAISE EXCEPTION 'Invalid inventory read';END IF;
 r:=stock_v2.api(op,d,k);
 IF op='supplier.history' THEN
  SELECT coalesce(jsonb_agg(x||jsonb_build_object('old_imei2',sr.old_imei2,'new_imei2',sr.new_imei2) ORDER BY ord),'[]') INTO result
  FROM jsonb_array_elements(r) WITH ORDINALITY q(x,ord) JOIN stock_v2.supplier_returns sr ON sr.request_id=(x->>'request_id')::uuid;
  RETURN result;
 END IF;
 rows:=CASE WHEN op='lot_detail' THEN r->'inventory' ELSE r END;
 SELECT coalesce(jsonb_agg(x||jsonb_build_object('imei2',iv.imei2,'commercial_country',iv.commercial_country) ORDER BY ord),'[]') INTO result
 FROM jsonb_array_elements(rows) WITH ORDINALITY q(x,ord) JOIN stock_v2.inventory iv ON iv.id=(x->>'id')::uuid;
 RETURN CASE WHEN op='lot_detail' THEN r||jsonb_build_object('inventory',result) ELSE result END;
END $$;
REVOKE ALL ON FUNCTION stock_v2.inventory_related_read(text,jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.inventory_related_read(text,jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
