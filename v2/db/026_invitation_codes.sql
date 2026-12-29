-- Preserve existing invitation semantics; allow only the sending enterprise's
-- current owners to retrieve usable codes. The recipient must receive the code
-- out of band; the incoming metadata endpoint must not disclose it.
DO $migration$
DECLARE original text; corrected text;
BEGIN
 SELECT pg_get_functiondef('stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure) INTO original;
 corrected:=replace(original,$old$'audit','invitations','wallets'$old$,$new$'audit','invitations','invitations.sent','wallets'$new$);
 IF corrected=original THEN RAISE EXCEPTION 'Invitation read allowlist not found'; END IF;
 original:=corrected;
 corrected:=replace(original,$old$SELECT i.id,i.kind,i.expires_at,en.name AS from_enterprise$old$,$new$SELECT i.kind,i.expires_at,en.name AS from_enterprise$new$);
 IF corrected=original THEN RAISE EXCEPTION 'Incoming invitation query not found'; END IF;
 original:=corrected;
 corrected:=replace(original,$old$ WHEN 'invite.accept' THEN
  -- A cryptographically random code AND verified matching email are required.$old$,$new$ WHEN 'invitations.sent' THEN
  IF e IS NULL OR NOT stock_v2.is_owner(a,e) OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden invitation scope' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM (
   SELECT i.email,i.kind,i.expires_at,CASE WHEN i.accepted_at IS NOT NULL THEN 'accepted' WHEN i.expires_at<=now() THEN 'expired' WHEN i.kind='partner' AND (pa.status<>'draft' OR EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=i.partnership_id)) THEN 'blocked' ELSE 'pending' END AS status,
    CASE WHEN i.accepted_at IS NULL AND i.expires_at>now() AND (i.kind='employee' OR (pa.status='draft' AND NOT EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=i.partnership_id))) THEN i.id END AS code
   FROM stock_v2.invitations i LEFT JOIN stock_v2.partnerships pa ON pa.id=i.partnership_id
   WHERE i.enterprise_id=e AND i.partnership_id IS NOT DISTINCT FROM p
   ORDER BY i.expires_at DESC,i.id LIMIT 50
  ) q;
 WHEN 'invite.accept' THEN
  -- A cryptographically random code AND verified matching email are required.$new$);
 IF corrected=original THEN RAISE EXCEPTION 'Invitation dispatch point not found'; END IF;
 original:=corrected;
 corrected:=replace(original,$old$  email:=lower(trim(d->>'email'));
  IF email IS NULL OR email NOT LIKE$old$,$new$  IF kind='partner' AND EXISTS(SELECT 1 FROM stock_v2.contracts ct WHERE ct.partnership_id=p) THEN RAISE EXCEPTION 'Contract already proposed; start a new partnership'; END IF;
  email:=lower(trim(d->>'email'));
  IF email IS NULL OR email NOT LIKE$new$);
 IF corrected=original THEN RAISE EXCEPTION 'Invite creation point not found'; END IF;
 original:=corrected;
 corrected:=replace(original,$old$jsonb_build_object('request_id',k,'result',result)$old$,$new$jsonb_build_object('request_id',k,'result',CASE WHEN op='invite.create' THEN result-'code' ELSE result END)$new$);
 IF corrected=original THEN RAISE EXCEPTION 'Invitation audit point not found'; END IF;
 EXECUTE corrected;
END $migration$;
