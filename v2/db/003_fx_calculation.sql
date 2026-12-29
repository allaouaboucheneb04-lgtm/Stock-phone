CREATE FUNCTION stock_v2.fx_rate(cad_minor bigint,dzd_minor numeric) RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$ SELECT CASE WHEN cad_minor>0 AND dzd_minor>0 THEN dzd_minor/cad_minor ELSE NULL END $$;
CREATE FUNCTION stock_v2.fx_remaining(cad_minor bigint,dzd_minor numeric,closed_cad_minor bigint) RETURNS TABLE(remaining_cad bigint,remaining_dzd numeric,locked_rate numeric) LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $$ BEGIN
IF cad_minor<=0 OR dzd_minor<=0 OR closed_cad_minor<=0 OR closed_cad_minor>cad_minor THEN RAISE EXCEPTION 'Invalid reserve or closure amount' USING ERRCODE='22023'; END IF;
RETURN QUERY SELECT cad_minor-closed_cad_minor, CASE WHEN cad_minor=closed_cad_minor THEN 0::numeric ELSE dzd_minor*(cad_minor-closed_cad_minor)/cad_minor END, dzd_minor/cad_minor;
END $$;
REVOKE ALL ON FUNCTION stock_v2.fx_rate(bigint,numeric), stock_v2.fx_remaining(bigint,numeric,bigint) FROM PUBLIC,anon,authenticated;
