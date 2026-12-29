-- Stock Phone V2: incremental access/workflow foundation. No owner/approval
-- is fabricated for legacy accounts. Apply after verified backup and staging.
BEGIN;

CREATE TABLE stock_v2.account_profiles (
 account_id uuid PRIMARY KEY REFERENCES stock_v2.accounts(id),
 first_name text NOT NULL DEFAULT '' CHECK(length(first_name)<=100),
 last_name text NOT NULL DEFAULT '' CHECK(length(last_name)<=100),
 preferences jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(preferences)='object'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stock_v2.owner_access_requests (
 account_id uuid PRIMARY KEY REFERENCES stock_v2.accounts(id),
 status text NOT NULL CHECK(status IN ('pending','approved','rejected')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 review_note text,
 CHECK((status='pending' AND reviewed_at IS NULL) OR (status<>'pending' AND reviewed_at IS NOT NULL))
);
CREATE TABLE stock_v2.platform_access_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 registration_mode text NOT NULL CHECK(registration_mode IN ('private','public')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO stock_v2.platform_access_policy VALUES(true,'private',now());
-- Only existing, legitimately active owners can continue creating enterprises.
-- No membership or identity is added, even for imported historical actors.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['account_profiles','owner_access_requests','platform_access_policy'] LOOP
  EXECUTE format('ALTER TABLE stock_v2.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE stock_v2.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON stock_v2.%I FROM PUBLIC,anon,authenticated,service_role',t);
 END LOOP;
END $$;

CREATE FUNCTION stock_v2.owner_creation_allowed(a uuid,code uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM stock_v2.memberships m WHERE m.account_id=a AND m.role='owner' AND m.revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM stock_v2.owner_access_requests rr WHERE rr.account_id=a AND rr.status='approved')
 OR EXISTS(SELECT 1 FROM stock_v2.platform_access_policy WHERE singleton AND registration_mode='public')
 OR (code IS NOT NULL AND EXISTS(SELECT 1 FROM stock_v2.invitations i JOIN stock_v2.accounts ac ON ac.id=a AND ac.email=i.email WHERE i.id=code AND i.kind='partner' AND i.accepted_at IS NULL AND i.expires_at>now()))
$$;

CREATE FUNCTION stock_v2.assert_current_replay_scope(a uuid,op text,d jsonb,r jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE e uuid:=nullif(d->>'enterprise_id','')::uuid; p uuid:=nullif(d->>'partnership_id','')::uuid;
 s uuid:=nullif(d->>'store_id','')::uuid; perm text; dest uuid;
BEGIN
 -- A replay is a read of stored results, NOT a new operation. Rights must
 -- be checked again, but state such as "already sold" must not deny a valid replay.
 IF op IN ('notifications.set','account.profile.set','account.access.request') THEN RETURN; END IF;
 IF op='enterprise.create' THEN
  IF NOT stock_v2.is_owner(a,(r->>'id')::uuid) THEN RAISE EXCEPTION 'Access revoked for existing request' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 IF op='invite.accept' THEN
  e:=(r->>'enterprise_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM stock_v2.memberships m WHERE m.enterprise_id=e AND m.account_id=a AND m.revoked_at IS NULL) THEN RAISE EXCEPTION 'Access revoked for existing invitation' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 IF op='lot.receive' THEN
  -- Receiving owner may have omitted enterprise_id in the original scope.
  SELECT destination_enterprise_id INTO dest FROM stock_v2.lots WHERE id=(d->>'lot_id')::uuid AND partnership_id=p;
  IF dest IS NULL OR NOT stock_v2.can_store(a,dest,s,'receive') THEN RAISE EXCEPTION 'Receipt access revoked' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 IF op='customer.create' THEN
  IF NOT (stock_v2.is_owner(a,e) OR stock_v2.can_store(a,e,s,'customers') OR stock_v2.can_store(a,e,s,'sale')) THEN RAISE EXCEPTION 'Customer access revoked' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 perm:=CASE WHEN op IN ('sale.create','payment.add','reservation.create','reservation.cancel') THEN 'sale' ELSE NULL END;
 IF e IS NOT NULL AND NOT (stock_v2.is_owner(a,e) OR perm IS NOT NULL AND stock_v2.can_store(a,e,s,perm)) THEN
  RAISE EXCEPTION 'Enterprise access revoked for existing request' USING ERRCODE='42501';
 END IF;
 IF p IS NOT NULL AND NOT (stock_v2.part_owner(a,p) OR perm IS NOT NULL AND stock_v2.can_store(a,e,s,perm) AND EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN
  RAISE EXCEPTION 'Partnership access revoked for existing request' USING ERRCODE='42501';
 END IF;
 IF op='transfer.create' THEN
  IF NOT stock_v2.is_owner(a,e) OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties WHERE partnership_id=(d->>'target_partnership_id')::uuid AND enterprise_id=e) THEN
   RAISE EXCEPTION 'Transfer access revoked' USING ERRCODE='42501';
  END IF;
 END IF;
 IF e IS NULL AND p IS NULL THEN RAISE EXCEPTION 'Unknown replay scope' USING ERRCODE='42501'; END IF;
END $$;

-- One API gateway. Preserve the historical dispatcher as a private core; its
-- nested inventory.add / sale.create commands call this gateway as well.
ALTER FUNCTION stock_v2.api(text,jsonb,uuid) RENAME TO api_core_016;
REVOKE ALL ON FUNCTION stock_v2.api_core_016(text,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION stock_v2.api(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a uuid; e uuid; p uuid; existing stock_v2.command_results%ROWTYPE; r jsonb; newprefs jsonb; f text; l text; code uuid;
BEGIN
 IF op IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>65536 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 a:=stock_v2.actor();
 -- Take the same advisory lock as the original core, BEFORE the cached result
 -- check. The second acquisition is reentrant, and the underlying core remains
 -- responsible for transaction integrity and exact stored-payload equality.
 IF k IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(a::text||k::text,0));
  SELECT * INTO existing FROM stock_v2.command_results WHERE actor_id=a AND request_id=k;
  IF FOUND THEN
   IF existing.action<>op OR existing.payload<>d THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
   PERFORM stock_v2.assert_current_replay_scope(a,op,d,existing.result);
   RETURN existing.result;
  END IF;
 END IF;
 IF op='account.profile' THEN
  SELECT jsonb_build_object('account_id',a,'email',ac.email,
    'first_name',coalesce(ap.first_name,''),'last_name',coalesce(ap.last_name,''),'preferences',coalesce(ap.preferences,'{}'::jsonb),
    'owner_allowed',stock_v2.owner_creation_allowed(a),
    'registration_mode',(SELECT registration_mode FROM stock_v2.platform_access_policy WHERE singleton),
    'access_status',coalesce((SELECT status FROM stock_v2.owner_access_requests WHERE account_id=a),'not_requested'))
   INTO r FROM stock_v2.accounts ac LEFT JOIN stock_v2.account_profiles ap ON ap.account_id=ac.id WHERE ac.id=a;
  RETURN r;
 ELSIF op='account.profile.set' THEN
  IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
  f:=trim(coalesce(d->>'first_name',''));l:=trim(coalesce(d->>'last_name',''));newprefs:=coalesce(d->'preferences','{}');
  IF length(f)>100 OR length(l)>100 OR jsonb_typeof(newprefs)<>'object' OR octet_length(newprefs::text)>4096
    OR newprefs-ARRAY['language','theme','density','reduced_motion','space_preference']<>'{}'::jsonb
    OR coalesce(newprefs->>'language','fr') NOT IN ('fr','ar')
    OR coalesce(newprefs->>'theme','auto') NOT IN ('light','dark','auto')
    OR coalesce(newprefs->>'density','normal') NOT IN ('compact','normal','comfort')
    OR coalesce(newprefs->>'space_preference','last') NOT IN ('last','choose')
    OR (newprefs ? 'reduced_motion' AND jsonb_typeof(newprefs->'reduced_motion')<>'boolean')
  THEN RAISE EXCEPTION 'Invalid account preferences'; END IF;
  INSERT INTO stock_v2.account_profiles(account_id,first_name,last_name,preferences) VALUES(a,f,l,newprefs)
   ON CONFLICT(account_id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,preferences=excluded.preferences,updated_at=now();
  r:=jsonb_build_object('ok',true);
 ELSIF op='account.access.request' THEN
  IF k IS NULL THEN RAISE EXCEPTION 'Request ID required'; END IF;
  INSERT INTO stock_v2.owner_access_requests(account_id,status) VALUES(a,'pending') ON CONFLICT(account_id) DO NOTHING;
  SELECT jsonb_build_object('status',status) INTO r FROM stock_v2.owner_access_requests WHERE account_id=a;
 ELSIF op='enterprise.create' THEN
  code:=nullif(d->>'invitation_code','')::uuid;
  IF NOT stock_v2.owner_creation_allowed(a,code) THEN RAISE EXCEPTION 'Private registration: owner approval or valid partner invitation required' USING ERRCODE='42501'; END IF;
  RETURN stock_v2.api_core_016(op,d,k);
 ELSE
  -- Preserve existing read/mutation contracts, with one privacy filter for
  -- arbitrary product attributes. Employees see only nonfinancial product fields.
  r:=stock_v2.api_core_016(op,d,k);
  IF op='inventory' THEN
   e:=nullif(d->>'enterprise_id','')::uuid;p:=nullif(d->>'partnership_id','')::uuid;
   IF NOT stock_v2.is_owner(a,e) AND NOT stock_v2.part_owner(a,p) THEN
    SELECT coalesce(jsonb_agg((x-'attributes')||jsonb_build_object('attributes',coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(CASE WHEN jsonb_typeof(x->'attributes')='object' THEN x->'attributes' ELSE '{}' END) WHERE key IN ('brand','model','color','storage','capacity','condition','grade','battery','imei2')),'{}')) ORDER BY ord),'[]')
     INTO r FROM jsonb_array_elements(r) WITH ORDINALITY q(x,ord);
   END IF;
  END IF;
  RETURN r;
 END IF;
 INSERT INTO stock_v2.command_results VALUES(a,k,op,d,r,now());
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION stock_v2.owner_creation_allowed(uuid,uuid),stock_v2.assert_current_replay_scope(uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION stock_v2.api(text,jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION stock_v2.api(text,jsonb,uuid) TO authenticated;
-- Replace the original facade explicitly so no stale dependency can point to
-- the renamed implementation. No additional public SECURITY DEFINER endpoint.
CREATE OR REPLACE FUNCTION public.stock_phone_v2(op text,d jsonb DEFAULT '{}'::jsonb,k uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT stock_v2.api(op,d,k) $$;
REVOKE ALL ON FUNCTION public.stock_phone_v2(text,jsonb,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.stock_phone_v2(text,jsonb,uuid) TO authenticated;
COMMIT;
