-- C09: commercial destination is immutable independently of physical location.
BEGIN;
ALTER TABLE stock_v2.inventory ADD COLUMN commercial_country char(2)
 CHECK(commercial_country ~ '^[A-Z]{2}$');
-- Backfill only where evidence is unambiguous. Unknown historical rows remain
-- NULL rather than assigning an invented country; they can be reconciled later.
UPDATE stock_v2.inventory iv SET commercial_country=st.country FROM stock_v2.stores st WHERE st.id=iv.store_id;
UPDATE stock_v2.inventory iv SET commercial_country=x.country
 FROM (SELECT enterprise_id,min(country) AS country FROM stock_v2.stores GROUP BY enterprise_id HAVING count(DISTINCT country)=1) x
 WHERE iv.enterprise_id=x.enterprise_id AND iv.commercial_country IS NULL;
CREATE INDEX inventory_commercial_country_idx ON stock_v2.inventory(enterprise_id,commercial_country,partnership_id,status,id);

CREATE FUNCTION stock_v2.inventory_destination_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE actual char(2); requested text; inferred char(2);
BEGIN
 IF NEW.store_id IS NOT NULL THEN SELECT country INTO actual FROM stock_v2.stores WHERE id=NEW.store_id AND enterprise_id=NEW.enterprise_id; END IF;
 IF TG_OP='INSERT' THEN
  SELECT nullif(upper(trim(attributes->>'commercial_country')),'') INTO requested FROM stock_v2.products WHERE id=NEW.product_id AND enterprise_id=NEW.enterprise_id;
  IF requested IS NOT NULL AND requested !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'Invalid commercial country' USING ERRCODE='23514';END IF;
  SELECT min(country) INTO inferred FROM stock_v2.stores WHERE enterprise_id=NEW.enterprise_id HAVING count(DISTINCT country)=1;
  NEW.commercial_country:=coalesce(requested::char(2),NEW.commercial_country,actual,inferred);
  IF NEW.commercial_country IS NULL THEN RAISE EXCEPTION 'Specify commercial country for purchase' USING ERRCODE='23514';END IF;
 ELSIF OLD.commercial_country IS NOT NULL AND NEW.commercial_country IS DISTINCT FROM OLD.commercial_country THEN
  RAISE EXCEPTION 'Commercial destination requires a separate approved change' USING ERRCODE='23514';
 END IF;
 IF actual IS NOT NULL AND NEW.commercial_country IS DISTINCT FROM actual THEN
  -- Unknown legacy stock with verified existing store can be reconciled;
  -- moving or receiving unknown legacy stock into an arbitrary store cannot.
  IF TG_OP='UPDATE' AND OLD.commercial_country IS NULL AND OLD.store_id=NEW.store_id THEN
   NEW.commercial_country:=actual;
  ELSE
   RAISE EXCEPTION 'Physical store country differs from commercial destination' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_destination_guard BEFORE INSERT OR UPDATE OF commercial_country,store_id,enterprise_id ON stock_v2.inventory
 FOR EACH ROW EXECUTE FUNCTION stock_v2.inventory_destination_guard();

-- Independently protect every sale path including partner transfers/reprises.
CREATE FUNCTION stock_v2.sale_destination_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE destination char(2); actual char(2);
BEGIN
 SELECT iv.commercial_country,st.country INTO destination,actual
 FROM stock_v2.inventory iv JOIN stock_v2.sales sa ON sa.id=NEW.sale_id
 JOIN stock_v2.stores st ON st.id=sa.store_id AND st.enterprise_id=sa.enterprise_id
 WHERE iv.id=NEW.inventory_id AND iv.enterprise_id=NEW.enterprise_id;
 IF destination IS NULL OR actual IS DISTINCT FROM destination THEN
  RAISE EXCEPTION 'Sale store must match commercial destination' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sale_destination_guard BEFORE INSERT ON stock_v2.sale_items
 FOR EACH ROW EXECUTE FUNCTION stock_v2.sale_destination_guard();
REVOKE ALL ON FUNCTION stock_v2.inventory_destination_guard(),stock_v2.sale_destination_guard() FROM PUBLIC,anon,authenticated,service_role;
-- Enrich only rows already authorized by the central gateway. No additional
-- discovery of inventory IDs or partner/store identities.
CREATE FUNCTION stock_v2.inventory_read(d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rows jsonb; result jsonb;
BEGIN
 rows:=stock_v2.api('inventory',d,k);
 SELECT coalesce(jsonb_agg(x||jsonb_build_object('commercial_country',iv.commercial_country) ORDER BY ord),'[]')
 INTO result FROM jsonb_array_elements(rows) WITH ORDINALITY q(x,ord)
 JOIN stock_v2.inventory iv ON iv.id=(x->>'id')::uuid;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION stock_v2.inventory_read(jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.inventory_read(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='inventory' THEN stock_v2.inventory_read(d,k) ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
