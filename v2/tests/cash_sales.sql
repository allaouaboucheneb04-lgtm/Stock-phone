-- Synthetic integration fixtures only. Force deferred constraints inside each
-- subtransaction to test the same guard PostgreSQL runs at COMMIT.
BEGIN;
UPDATE stock_v2.platform_access_policy SET registration_mode='public';
CREATE FUNCTION pg_temp.login() RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"walk-in-test-owner","email":"cash@example.invalid","email_verified":true,"iss":"https://securetoken.google.com/stock-phone-8179e","aud":"stock-phone-8179e"}',true);END $$;
CREATE FUNCTION pg_temp.cmd(op text,d jsonb DEFAULT '{}',k uuid DEFAULT gen_random_uuid()) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.stock_phone_v2(op,d,k) $$;
CREATE TEMP TABLE cash_results(name text PRIMARY KEY);GRANT ALL ON cash_results TO authenticated;
SET LOCAL ROLE authenticated;
DO $$
DECLARE e uuid;s uuid;w uuid;i uuid;j uuid;cid uuid;sa uuid;k uuid:=gen_random_uuid();d jsonb;r jsonb;denied boolean;
BEGIN
 PERFORM pg_temp.login();
 e:=(pg_temp.cmd('enterprise.create','{"name":"Cash fixture"}')->>'id')::uuid;
 s:=(pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',e,'name','Fixture DZ','country','DZ'))->>'id')::uuid;
 w:=(pg_temp.cmd('wallet.create',jsonb_build_object('enterprise_id',e,'name','Fixture cash','currency','DZD'))->>'id')::uuid;
 PERFORM pg_temp.cmd('wallet.personal_fund',jsonb_build_object('enterprise_id',e,'wallet_id',w,'amount_minor','100000'));
 d:=jsonb_build_object('enterprise_id',e,'store_id',s,'wallet_id',w,'name','Fixture device','category','Phone','tracking','serial','quantity',1,'purchase_currency','DZD','purchase_cost_minor','1000');
 i:=(pg_temp.cmd('inventory.add',d||'{"imei":"200000000000041"}')->>'id')::uuid;
 j:=(pg_temp.cmd('inventory.add',d||'{"imei":"200000000000042"}')->>'id')::uuid;
 d:=jsonb_build_object('enterprise_id',e,'store_id',s,'wallet_id',w,'inventory_id',i,'quantity',1,'amount_minor',1500,'paid_minor',1500);
 r:=pg_temp.cmd('sale.create',d,k);sa:=(r->>'id')::uuid;
 SET CONSTRAINTS ALL IMMEDIATE;SET CONSTRAINTS ALL DEFERRED;
 IF r->>'due_minor'<>'0' OR pg_temp.cmd('sale.create',d,k)<>r THEN RAISE EXCEPTION 'Walk-in sale/replay failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(pg_temp.cmd('sales',jsonb_build_object('enterprise_id',e,'store_id',s))) x WHERE x->>'id'=sa::text AND x->>'paid_minor'='1500' AND x->>'customer'='Vente comptant — sans client') THEN RAISE EXCEPTION 'Missing sale';END IF;
 INSERT INTO cash_results VALUES('Full cash sale without customer, exact receipt, replay and history');
 d:=d||jsonb_build_object('inventory_id',j,'paid_minor',500);
 denied:=false;BEGIN PERFORM pg_temp.cmd('sale.create',d);SET CONSTRAINTS ALL IMMEDIATE;EXCEPTION WHEN check_violation THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Anonymous credit accepted';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(pg_temp.cmd('inventory',jsonb_build_object('enterprise_id',e,'store_id',s))) x WHERE x->>'id'=j::text AND x->>'status'='available') THEN RAISE EXCEPTION 'Credit failure changed stock';END IF;
 INSERT INTO cash_results VALUES('Anonymous partial payment rejected and stock rolled back');
 SELECT (x->>'id')::uuid INTO cid FROM jsonb_array_elements(pg_temp.cmd('customers',jsonb_build_object('enterprise_id',e,'store_id',s))) x WHERE x->>'name'='Vente comptant — sans client';
 denied:=false;BEGIN PERFORM pg_temp.cmd('reservation.create',jsonb_build_object('enterprise_id',e,'store_id',s,'id',j,'customer_id',cid,'expires_at',now()+interval '1 day','deposit_minor',0));EXCEPTION WHEN check_violation THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Anonymous reservation accepted';END IF;
 INSERT INTO cash_results VALUES('Technical cash bucket cannot be used for reservation');
 cid:=(pg_temp.cmd('customer.create',jsonb_build_object('enterprise_id',e,'store_id',s,'name','Named test customer'))->>'id')::uuid;
 r:=pg_temp.cmd('sale.create',d||jsonb_build_object('customer_id',cid));SET CONSTRAINTS ALL IMMEDIATE;SET CONSTRAINTS ALL DEFERRED;
 IF r->>'due_minor'<>'1000' THEN RAISE EXCEPTION 'Named credit broken';END IF;
 INSERT INTO cash_results VALUES('Named credit still allowed with correct remaining debt');
END $$;
RESET ROLE;
SELECT count(*) AS total,array_agg(name ORDER BY name) AS passed FROM cash_results;
ROLLBACK;
