-- Explicit, one-time migration ownership claims. Contains NO real identities or tokens.
BEGIN;
CREATE TABLE stock_v2.import_owner_claims(
 code_hash text PRIMARY KEY CHECK(code_hash ~ '^[0-9a-f]{64}$'),
 enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id),
 email text NOT NULL CHECK(email=lower(trim(email)) AND length(email) BETWEEN 3 AND 320),
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz,
 claimed_by uuid REFERENCES stock_v2.accounts(id),
 CHECK((claimed_at IS NULL)=(claimed_by IS NULL))
);
CREATE INDEX import_owner_claim_scope_idx ON stock_v2.import_owner_claims(enterprise_id,email);
ALTER TABLE stock_v2.import_owner_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_v2.import_owner_claims FORCE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.import_owner_claims FROM PUBLIC,anon,authenticated,service_role;
-- Normal partner/employee invitation acceptance remains on the existing gateway.
CREATE FUNCTION stock_v2.accept_invite_or_import(d jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid; email_address text; token_hash text; claim stock_v2.import_owner_claims%ROWTYPE; result jsonb; old stock_v2.command_results%ROWTYPE;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();
 IF k IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0)); END IF;
 token_hash:=encode(sha256(convert_to(lower(trim(coalesce(d->>'code',''))),'UTF8')),'hex');
 SELECT * INTO claim FROM stock_v2.import_owner_claims WHERE code_hash=token_hash FOR UPDATE;
 IF NOT FOUND THEN RETURN stock_v2.api('invite.accept',d,k); END IF;
 IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
 SELECT * INTO old FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
 IF FOUND AND (old.action<>'invite.accept' OR old.payload IS DISTINCT FROM ((d-'code')||jsonb_build_object('code_hash',token_hash))) THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
 -- actor() has validated the current auth session and confirmed email. For a
 -- migration claim additionally restrict issuer to the Supabase identity.
 SELECT ac.email INTO email_address FROM stock_v2.accounts ac WHERE ac.id=a AND ac.firebase_uid LIKE 'supabase:%';
 IF auth.jwt()->>'iss' IS DISTINCT FROM 'https://jeobjmenhpctigjpzbod.supabase.co/auth/v1' OR email_address IS DISTINCT FROM claim.email THEN
  RAISE EXCEPTION 'Invitation invalid for your verified account' USING ERRCODE='42501';
 END IF;
 IF claim.claimed_by IS NOT NULL THEN
  IF claim.claimed_by<>a OR NOT stock_v2.is_owner(a,claim.enterprise_id) THEN RAISE EXCEPTION 'Invitation invalid or access revoked' USING ERRCODE='42501'; END IF;
 ELSE
  IF claim.expires_at<=now() THEN RAISE EXCEPTION 'Invitation expired' USING ERRCODE='42501'; END IF;
  INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(claim.enterprise_id,a,'owner') ON CONFLICT DO NOTHING;
  IF NOT stock_v2.is_owner(a,claim.enterprise_id) THEN RAISE EXCEPTION 'Existing membership requires administrator review' USING ERRCODE='42501'; END IF;
  UPDATE stock_v2.import_owner_claims SET claimed_by=a,claimed_at=now() WHERE code_hash=token_hash;
  PERFORM stock_v2.log_event(a,claim.enterprise_id,NULL,'legacy.owner_claim',jsonb_build_object('source_sha256',claim.source_sha256,'role','owner'));
 END IF;
 result:=jsonb_build_object('enterprise_id',claim.enterprise_id,'status','accepted','migration',true);
 INSERT INTO stock_v2.command_results(actor_id,request_id,action,payload,result) VALUES(a,k,'invite.accept',(d-'code')||jsonb_build_object('code_hash',token_hash),result) ON CONFLICT DO NOTHING;
 -- Do not persist the clear code, even in a private command ledger. The replay comparison uses the hash instead.
 RETURN result;
END $$;
-- All public routes retain existing authorizations; only invite.accept uses
-- the one-time claim helper, with fallback to the original gateway.
REVOKE ALL ON FUNCTION stock_v2.accept_invite_or_import(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.accept_invite_or_import(jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN op='inventory' THEN stock_v2.inventory_read(d,k)
  WHEN op IN ('lot_detail','receive.items','supplier.history') THEN stock_v2.inventory_related_read(op,d,k)
  WHEN op='fx.history' THEN stock_v2.fx_history(d,k)
  WHEN op IN ('recovery.preview','recovery.status') THEN stock_v2.fifo_read(op,d,k)
  WHEN op='recovery.settlement' THEN stock_v2.fifo_settlement_read(d,k)
  WHEN op='invite.accept' THEN stock_v2.accept_invite_or_import(d,k)
  ELSE stock_v2.api(op,d,k) END
$$;
COMMIT;
