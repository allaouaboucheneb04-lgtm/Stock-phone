CREATE FUNCTION stock_v2.record_fx_transfer(p_partnership uuid,p_cad bigint,p_dzd bigint,p_request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_id uuid; v_existing stock_v2.fx_transfers%ROWTYPE;
BEGIN
IF p_cad IS NULL OR p_dzd IS NULL OR p_cad<=0 OR p_dzd<=0 OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid transfer'; END IF;
PERFORM 1 FROM stock_v2.partnerships WHERE id=p_partnership AND status='active' FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Inactive partnership'; END IF;
INSERT INTO stock_v2.fx_transfers(partnership_id,cad_minor,dzd_minor,request_id) VALUES(p_partnership,p_cad,p_dzd,p_request) ON CONFLICT(request_id) DO NOTHING RETURNING id INTO v_id;
IF v_id IS NULL THEN SELECT * INTO STRICT v_existing FROM stock_v2.fx_transfers WHERE request_id=p_request; IF v_existing.partnership_id<>p_partnership OR v_existing.cad_minor<>p_cad OR v_existing.dzd_minor<>p_dzd THEN RAISE EXCEPTION 'Request conflict'; END IF; RETURN v_existing.id; END IF;
INSERT INTO stock_v2.fx_reserves AS r(partnership_id,cad_minor,dzd_minor) VALUES(p_partnership,p_cad,p_dzd) ON CONFLICT(partnership_id) DO UPDATE SET cad_minor=r.cad_minor+excluded.cad_minor,dzd_minor=r.dzd_minor+excluded.dzd_minor;
RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION stock_v2.record_fx_transfer(uuid,bigint,bigint,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION stock_v2.contract_ready(p_partnership uuid,p_version integer) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
SELECT count(*)>=2 AND count(*)=(SELECT count(*) FROM stock_v2.partnership_parties WHERE partnership_id=p_partnership) AND coalesce(sum(s.profit_bps),0)=10000 AND coalesce(sum(s.loss_bps),0)=10000 AND count(*)=count(a.account_id) AND count(*)=count(m.account_id)
FROM stock_v2.contract_shares s LEFT JOIN stock_v2.contract_approvals a USING(partnership_id,version,enterprise_id) LEFT JOIN stock_v2.memberships m ON m.enterprise_id=a.enterprise_id AND m.account_id=a.account_id AND m.role='owner' AND m.revoked_at IS NULL WHERE s.partnership_id=p_partnership AND s.version=p_version
$$;
REVOKE ALL ON FUNCTION stock_v2.contract_ready(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION stock_v2.prevent_history_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'Immutable history'; END $$;
REVOKE ALL ON FUNCTION stock_v2.prevent_history_mutation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER immutable_fx BEFORE UPDATE OR DELETE ON stock_v2.fx_transfers FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation();
CREATE TRIGGER immutable_closures BEFORE UPDATE OR DELETE ON stock_v2.lot_closures FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation();
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON stock_v2.audit_log FOR EACH ROW EXECUTE FUNCTION stock_v2.prevent_history_mutation();
