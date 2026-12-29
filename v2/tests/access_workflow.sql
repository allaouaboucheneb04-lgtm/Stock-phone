-- Test with 017 applied. Uses entirely fictional users/companies; rolls back.
BEGIN;
UPDATE stock_v2.platform_access_policy SET registration_mode='private';
CREATE FUNCTION pg_temp.login(who text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub','v2-access-'||who,'email',who||'@example.invalid','email_verified',true,'iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e')::text,true); END $$;
CREATE FUNCTION pg_temp.cmd(op text,d jsonb DEFAULT '{}',k uuid DEFAULT gen_random_uuid()) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.stock_phone_v2(op,d,k) $$;
CREATE TEMP TABLE access_results(name text PRIMARY KEY);
GRANT ALL ON access_results TO authenticated;
-- A platform operator approved a pre-existing, fictional owner; never approve
-- actual accounts as part of a test.
INSERT INTO stock_v2.accounts(firebase_uid,email) VALUES('v2-access-owner','owner@example.invalid');
INSERT INTO stock_v2.owner_access_requests(account_id,status,reviewed_at,review_note)
 SELECT id,'approved',now(),'TEST FIXTURE' FROM stock_v2.accounts WHERE firebase_uid='v2-access-owner';
SET LOCAL ROLE authenticated;
DO $$
DECLARE e uuid; s uuid; p uuid; i uuid; code uuid; emp uuid; er jsonb; j jsonb; req uuid:=gen_random_uuid(); c uuid; denied boolean; payload jsonb; shop uuid; cp uuid; invite uuid; item uuid; w uuid;
BEGIN
 PERFORM pg_temp.login('stranger');
 denied:=false;BEGIN PERFORM pg_temp.cmd('invitations.sent',jsonb_build_object('enterprise_id',e,'partnership_id',p),NULL);EXCEPTION WHEN OTHERS THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Foreign sender invitation exposed';END IF;
 denied:=false;BEGIN PERFORM pg_temp.cmd('enterprise.create','{"name":"Unauthorised"}');EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Private owner gate failed'; END IF;
 j:=pg_temp.cmd('account.access.request', '{}');
 IF j->>'status'<>'pending' OR (pg_temp.cmd('account.profile')->>'owner_allowed')::boolean THEN RAISE EXCEPTION 'Self-approved owner request'; END IF;
 PERFORM pg_temp.cmd('account.profile.set','{"first_name":"Test","last_name":"Only","preferences":{"language":"ar","theme":"dark","density":"compact","reduced_motion":true}}');
 j:=pg_temp.cmd('account.profile');IF j->>'first_name'<>'Test' OR j->'preferences'->>'language'<>'ar' THEN RAISE EXCEPTION 'Profile not persisted';END IF;
 denied:=false;BEGIN PERFORM pg_temp.cmd('account.profile.set','{"preferences":{"role":"owner"}}');EXCEPTION WHEN OTHERS THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Profile privilege injection accepted';END IF;
 INSERT INTO access_results VALUES('Private owner enrollment, verified profile and no self elevation');
 PERFORM pg_temp.login('owner');
 e:=(pg_temp.cmd('enterprise.create','{"name":"TEST access store"}')->>'id')::uuid;
 s:=(pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',e,'name','TEST DZ','country','DZ'))->>'id')::uuid;
 code:=(pg_temp.cmd('invite.create',jsonb_build_object('enterprise_id',e,'kind','employee','email','employee@example.invalid'))->>'code')::uuid;
 PERFORM pg_temp.login('employee');
 j:=pg_temp.cmd('invite.accept',jsonb_build_object('code',code),gen_random_uuid());emp:=(pg_temp.cmd('home')->>'account_id')::uuid;
 PERFORM pg_temp.login('owner');
 PERFORM pg_temp.cmd('employee.permissions',jsonb_build_object('enterprise_id',e,'store_id',s,'account_id',emp,'permissions',jsonb_build_array('sale','stock')));
 -- Owner adds stock with a deliberately confidential arbitrary attribute.
 w:=(pg_temp.cmd('wallet.create',jsonb_build_object('enterprise_id',e,'name','TEST Cash','currency','DZD'))->>'id')::uuid;
 PERFORM pg_temp.cmd('wallet.personal_fund',jsonb_build_object('enterprise_id',e,'wallet_id',w,'amount_minor','100000'));
 i:=(pg_temp.cmd('inventory.add',jsonb_build_object('enterprise_id',e,'store_id',s,'wallet_id',w,'name','TEST device','category','Phone','tracking','serial','imei','200000000000001','quantity',1,'purchase_currency','DZD','purchase_cost_minor','100','attributes',jsonb_build_object('model','Test','supplier_cost','SECRET_FIXTURE')))->>'id')::uuid;
 PERFORM pg_temp.login('employee');
 j:=pg_temp.cmd('inventory',jsonb_build_object('enterprise_id',e,'store_id',s));
 IF jsonb_array_length(j)<>1 OR j->0->'attributes' ? 'supplier_cost' OR j->0->'attributes'->>'model'<>'Test' THEN RAISE EXCEPTION 'Employee attribute privacy failed'; END IF;
 payload:=jsonb_build_object('enterprise_id',e,'store_id',s,'name','TEST customer');
 c:=(pg_temp.cmd('customer.create',payload,req)->>'id')::uuid;
 IF pg_temp.cmd('customer.create',payload,req)->>'id'<>c::text THEN RAISE EXCEPTION 'Authorized replay differs';END IF;
 PERFORM pg_temp.login('owner');
 PERFORM pg_temp.cmd('employee.revoke',jsonb_build_object('enterprise_id',e,'account_id',emp));
 PERFORM pg_temp.login('employee');
 denied:=false;BEGIN PERFORM pg_temp.cmd('customer.create',payload,req);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Revoked employee read cached result';END IF;
 denied:=false;BEGIN PERFORM stock_v2.api_core_016('home','{}',NULL);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Private dispatcher directly accessible';END IF;
 INSERT INTO access_results VALUES('Replay revalidates revoked permissions; private core and confidential attributes protected');
 PERFORM pg_temp.login('owner');
 p:=(pg_temp.cmd('partnership.create',jsonb_build_object('enterprise_id',e,'name','TEST deal','currency','CAD'))->>'id')::uuid;
 invite:=(pg_temp.cmd('invite.create',jsonb_build_object('enterprise_id',e,'partnership_id',p,'kind','partner','email','invited@example.invalid'))->>'code')::uuid;
 j:=pg_temp.cmd('invitations.sent',jsonb_build_object('enterprise_id',e,'partnership_id',p),NULL);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j) x WHERE x->>'code'=invite::text AND x->>'status'='pending') THEN RAISE EXCEPTION 'Sender cannot recover invitation code';END IF;

 PERFORM pg_temp.login('stranger');
 denied:=false;BEGIN PERFORM pg_temp.cmd('enterprise.create',jsonb_build_object('name','Wrong email','invitation_code',invite));EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Invitation bypass with wrong email';END IF;
 PERFORM pg_temp.login('invited');
 j:=pg_temp.cmd('invitations','{}',NULL);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j) x WHERE x->>'kind'='partner') OR EXISTS(SELECT 1 FROM jsonb_array_elements(j) x WHERE x ? 'id' OR x ? 'code') THEN RAISE EXCEPTION 'Incoming invitation missing or disclosed the secret';END IF;
 shop:=(pg_temp.cmd('enterprise.create',jsonb_build_object('name','TEST partner','invitation_code',invite))->>'id')::uuid;
 j:=pg_temp.cmd('invite.accept',jsonb_build_object('enterprise_id',shop,'code',invite));
 IF j->>'partnership_id'<>p::text THEN RAISE EXCEPTION 'Invitation flow failed';END IF;
 PERFORM pg_temp.login('owner');
 j:=pg_temp.cmd('invitations.sent',jsonb_build_object('enterprise_id',e,'partnership_id',p),NULL);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j) x WHERE x->>'status'='accepted' AND x->>'code' IS NULL) THEN RAISE EXCEPTION 'Accepted code still exposed';END IF;
 INSERT INTO access_results VALUES('Valid partner code and verified matching email permit onboarding, wrong email refused');
END $$;
RESET ROLE;
SELECT array_agg(name ORDER BY name) AS passed,count(*) AS total FROM access_results;
ROLLBACK;
