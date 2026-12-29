-- C08: anonymous walk-in cash sales, without duplicating the accounting engine.
BEGIN;
ALTER TABLE stock_v2.customers ADD COLUMN walk_in boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX one_walk_in_per_enterprise ON stock_v2.customers(enterprise_id) WHERE walk_in;

-- One technical bucket per enterprise, not an invented named customer. The
-- existing FK, sale reports and payment accounting stay intact.
CREATE FUNCTION stock_v2.sale_walk_in_customer() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.customer_id IS NULL THEN
  INSERT INTO stock_v2.customers(enterprise_id,name,walk_in)
  VALUES(NEW.enterprise_id,'Vente comptant — sans client',true)
  ON CONFLICT(enterprise_id) WHERE walk_in DO UPDATE SET walk_in=true
  RETURNING id INTO NEW.customer_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sale_walk_in_customer BEFORE INSERT ON stock_v2.sales
 FOR EACH ROW EXECUTE FUNCTION stock_v2.sale_walk_in_customer();

-- Payments are inserted after the sale by the existing transactional core.
-- Validate at transaction end so an unpaid anonymous sale cannot commit, even
-- when called directly through the public RPC or by a future batch path.
CREATE FUNCTION stock_v2.assert_walk_in_paid() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid uuid; sa stock_v2.sales%ROWTYPE; total numeric; paid numeric;
BEGIN
 IF TG_TABLE_NAME='sales' THEN sid:=NEW.id; ELSE sid:=NEW.sale_id; END IF;
 SELECT * INTO sa FROM stock_v2.sales WHERE id=sid;
 IF NOT FOUND OR sa.cancelled_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM stock_v2.customers WHERE id=sa.customer_id AND walk_in) THEN RETURN NEW; END IF;
 SELECT sum(stock_v2.sale_amount(si.sale_id,si.amount_minor)) INTO total FROM stock_v2.sale_items si WHERE si.sale_id=sid;
 SELECT coalesce(sum(pm.amount_minor),0) INTO paid FROM stock_v2.payments pm WHERE pm.sale_id=sid;
 IF total IS NULL OR paid IS DISTINCT FROM total OR sa.due_date IS NOT NULL
    OR EXISTS(SELECT 1 FROM stock_v2.credit_instalments ci WHERE ci.sale_id=sid) THEN
  RAISE EXCEPTION 'Client required for credit, due date or instalments' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER walk_in_sale_paid AFTER INSERT OR UPDATE ON stock_v2.sales
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION stock_v2.assert_walk_in_paid();
CREATE CONSTRAINT TRIGGER walk_in_sale_items_paid AFTER INSERT ON stock_v2.sale_items
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION stock_v2.assert_walk_in_paid();
CREATE CONSTRAINT TRIGGER walk_in_payments_paid AFTER INSERT ON stock_v2.payments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION stock_v2.assert_walk_in_paid();
CREATE CONSTRAINT TRIGGER walk_in_instalments_paid AFTER INSERT ON stock_v2.credit_instalments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION stock_v2.assert_walk_in_paid();
CREATE CONSTRAINT TRIGGER walk_in_correction_paid AFTER INSERT ON stock_v2.sale_corrections
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION stock_v2.assert_walk_in_paid();

CREATE FUNCTION stock_v2.reject_walk_in_reservation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM stock_v2.customers WHERE id=NEW.customer_id AND walk_in) THEN
  RAISE EXCEPTION 'Named client required for reservation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER reservation_named_client BEFORE INSERT OR UPDATE OF customer_id ON stock_v2.reservations
 FOR EACH ROW EXECUTE FUNCTION stock_v2.reject_walk_in_reservation();
REVOKE ALL ON FUNCTION stock_v2.sale_walk_in_customer(),stock_v2.assert_walk_in_paid(),stock_v2.reject_walk_in_reservation() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
