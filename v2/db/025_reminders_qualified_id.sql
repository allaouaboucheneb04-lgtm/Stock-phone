-- Correct the ambiguous supplier debt id in the existing read endpoint.
-- Preserve all other SQL, ownership, security attributes and grants.
DO $migration$
DECLARE original text; corrected text;
BEGIN
 SELECT pg_get_functiondef('stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure) INTO original;
 corrected := replace(original,$old$SELECT id,supplier,due_date,currency,(total_minor-paid_minor)::text AS due_minor FROM stock_v2.supplier_debts WHERE partnership_id=p AND paid_minor<total_minor AND due_date<=current_date+7 ORDER BY due_date LIMIT 50$old$,$new$SELECT sd.id,sd.supplier,sd.due_date,sd.currency,(sd.total_minor-sd.paid_minor)::text AS due_minor FROM stock_v2.supplier_debts sd WHERE sd.partnership_id=p AND sd.paid_minor<sd.total_minor AND sd.due_date<=current_date+7 ORDER BY sd.due_date LIMIT 50$new$);
 IF corrected=original THEN RAISE EXCEPTION 'Unexpected api_core_016 definition'; END IF;
 IF length(original)-length(replace(original,$old$SELECT id,supplier,due_date,currency,(total_minor-paid_minor)::text AS due_minor FROM stock_v2.supplier_debts WHERE partnership_id=p AND paid_minor<total_minor AND due_date<=current_date+7 ORDER BY due_date LIMIT 50$old$,''))<>length($old$SELECT id,supplier,due_date,currency,(total_minor-paid_minor)::text AS due_minor FROM stock_v2.supplier_debts WHERE partnership_id=p AND paid_minor<total_minor AND due_date<=current_date+7 ORDER BY due_date LIMIT 50$old$) THEN RAISE EXCEPTION 'Expected exactly one target'; END IF;
 EXECUTE corrected;
END $migration$;
