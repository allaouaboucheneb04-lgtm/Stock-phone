BEGIN;
CREATE TEMP TABLE claim_results(name text PRIMARY KEY); GRANT ALL ON claim_results TO authenticated;
CREATE TEMP TABLE claim_fixture(enterprise uuid,owner_uid uuid,owner_session uuid,other_uid uuid,other_session uuid,token uuid,request uuid);
GRANT SELECT ON claim_fixture TO authenticated;
DO $$
DECLARE e uuid;u uuid:=gen_random_uuid();s uuid:=gen_random_uuid();v uuid:=gen_random_uuid();t uuid:=gen_random_uuid();c uuid:=gen_random_uuid();
BEGIN
 INSERT INTO stock_v2.enterprises(name) VALUES('Synthetic imported merchant') RETURNING id INTO e;
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(u,'migration-owner@example.invalid',now()),(v,'wrong-owner@example.invalid',now());
 INSERT INTO auth.sessions(id,user_id) VALUES(s,u),(t,v);
 INSERT INTO stock_v2.import_owner_claims(code_hash,enterprise_id,email,source_sha256,expires_at)
 VALUES(encode(sha256(convert_to(c::text,'UTF8')),'hex'),e,'migration-owner@example.invalid',repeat('a',64),now()+interval '1 day');
 INSERT INTO claim_fixture VALUES(e,u,s,v,t,c,gen_random_uuid());
END $$;
CREATE FUNCTION pg_temp.claim_login(u uuid,s uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u,'iss','https://jeobjmenhpctigjpzbod.supabase.co/auth/v1','session_id',s)::text,true);END $$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE f claim_fixture%ROWTYPE;r jsonb;denied boolean;a uuid;
BEGIN
 SELECT * INTO f FROM claim_fixture;
 PERFORM pg_temp.claim_login(f.other_uid,f.other_session);
 denied:=false;BEGIN PERFORM public.stock_phone_v2('invite.accept',jsonb_build_object('code',f.token),gen_random_uuid());EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Wrong email claimed import'; END IF;
 INSERT INTO claim_results VALUES('Valid code with a different verified email cannot claim owner');
 PERFORM pg_temp.claim_login(f.owner_uid,f.owner_session);
 r:=public.stock_phone_v2('invite.accept',jsonb_build_object('code',f.token),f.request);
 IF r->>'enterprise_id'<>f.enterprise::text OR r->>'migration'<>'true' THEN RAISE EXCEPTION 'Claim failed %',r; END IF;
 IF public.stock_phone_v2('invite.accept',jsonb_build_object('code',f.token),f.request)<>r THEN RAISE EXCEPTION 'Replay mismatch'; END IF;
 r:=public.stock_phone_v2('home');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'enterprises') x WHERE x->>'id'=f.enterprise::text AND x->>'role'='owner') THEN RAISE EXCEPTION 'Imported owner not visible'; END IF;
 a:=(r->>'account_id')::uuid;
 INSERT INTO claim_results VALUES('Matching Supabase verified email and one-time code grants intended owner only; replay safe');
 RESET ROLE;
 IF (SELECT count(*) FROM stock_v2.memberships WHERE enterprise_id=f.enterprise)<>1 OR EXISTS(SELECT 1 FROM stock_v2.command_results WHERE actor_id=a AND request_id=f.request AND payload ? 'code') THEN RAISE EXCEPTION 'Ownership duplicated or code stored'; END IF;
 UPDATE stock_v2.memberships SET revoked_at=now() WHERE enterprise_id=f.enterprise AND account_id=a;
 SET LOCAL ROLE authenticated;
 denied:=false;BEGIN PERFORM public.stock_phone_v2('invite.accept',jsonb_build_object('code',f.token),gen_random_uuid());EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Revoked owner reactivated'; END IF;
 INSERT INTO claim_results VALUES('Revoked owner cannot reuse a consumed code; clear token not persisted');
END $$;
RESET ROLE;
SELECT count(*) AS total,array_agg(name ORDER BY name) passed FROM claim_results;
ROLLBACK;
