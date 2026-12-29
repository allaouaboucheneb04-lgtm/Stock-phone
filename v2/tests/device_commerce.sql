-- Synthetic integration fixtures only. Force deferred constraints inside each
-- subtransaction to test the same guard PostgreSQL runs at COMMIT.
BEGIN;
UPDATE stock_v2.platform_access_policy SET registration_mode='public';
CREATE FUNCTION pg_temp.login() RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"device-test-owner","email":"device@example.invalid","email_verified":true,"iss":"https://securetoken.google.com/stock-phone-8179e","aud":"stock-phone-8179e"}',true);END $$;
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
 i:=(pg_temp.cmd('inventory.add',d||'{"imei":"200000000000051"}')->>'id')::uuid;
 d:=jsonb_build_object('enterprise_id',e,'store_id',s,'inventory_id',i);
 r:=d||'{"previous":{"name":"Fixture device","color":"","storage":""},"name":"Test 2","color":"Bleu","storage":"128 Go","reason":"Correction"}';
 PERFORM pg_temp.cmd('device.specs',r,k);
 PERFORM pg_temp.cmd('device.specs',r,k);
 k:=gen_random_uuid();
 IF pg_temp.cmd('inventory',d)#>>'{0,attributes,color}' IS DISTINCT FROM 'Bleu' THEN RAISE EXCEPTION 'Missing correction';END IF;
 denied:=false;BEGIN PERFORM pg_temp.cmd('device.specs',r);EXCEPTION WHEN raise_exception THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Stale specs accepted';END IF;
 INSERT INTO cash_results VALUES('Descriptive correction, replay and conflict');
 r:=pg_temp.cmd('device.price.set',d||'{"currency":"DZD","amount_minor":"15500000"}',k);
 IF pg_temp.cmd('device.price.set',d||'{"currency":"DZD","amount_minor":"15500000"}',k) IS DISTINCT FROM r OR
 pg_temp.cmd('device.commerce',d)#>>'{price,amount_minor}' IS DISTINCT FROM '15500000' THEN RAISE EXCEPTION 'Bad price replay';END IF;
 k:=gen_random_uuid();
 INSERT INTO cash_results VALUES('Suggested price and replay');
 denied:=false;BEGIN PERFORM pg_temp.cmd('device.price.set',d||'{"currency":"DZD","amount_minor":"1"}');EXCEPTION WHEN raise_exception THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Stale price edit accepted';END IF;
 PERFORM pg_temp.cmd('device.price.set',d||jsonb_build_object('revision',r->>'revision','currency','DZD','amount_minor','15200000'));
 INSERT INTO cash_results VALUES('Concurrent edit refused, new revision accepted');
 IF pg_temp.cmd('inventory',d)#>>'{0,suggested_minor}' IS DISTINCT FROM '15200000' THEN RAISE EXCEPTION 'Missing price'; END IF;
 INSERT INTO cash_results VALUES('Inventory price');
 denied:=false;BEGIN PERFORM pg_temp.cmd('device.price.set',d||'{"currency":"CAD","amount_minor":"1"}');EXCEPTION WHEN raise_exception THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Wrong currency accepted';END IF;
 INSERT INTO cash_results VALUES('Currency mismatch denied');
 cid:=(pg_temp.cmd('customer.create',d||'{"name":"Test"}')->>'id')::uuid;
 PERFORM pg_temp.cmd('reservation.create',d||jsonb_build_object('id',i,'wallet_id',w,'customer_id',cid,'deposit_minor','2000000','expires_at',now()+interval '1 day'));
 r:=pg_temp.cmd('device.commerce',d);
 IF (r#>>'{reservation,deposit_minor}') IS DISTINCT FROM '2000000' OR (r#>>'{reservation,customer_id}')::uuid IS DISTINCT FROM cid THEN RAISE EXCEPTION 'Wrong deposit';END IF;
 INSERT INTO cash_results VALUES('Device reservation');
 r:=pg_temp.cmd('sale.create',d||jsonb_build_object('customer_id',cid,'wallet_id',w,'quantity',1,'amount_minor','15000000','paid_minor','5000000'));
 sa:=(r->>'id')::uuid;
 IF r->>'due_minor' IS DISTINCT FROM '8000000' THEN RAISE EXCEPTION 'Wrong balance';END IF;
 INSERT INTO cash_results VALUES('Deposit applied once');
 d:=d||jsonb_build_object('sale_id',sa,'amount_minor','4000000');
 PERFORM pg_temp.cmd('payment.add',d,k); PERFORM pg_temp.cmd('payment.add',d,k); PERFORM pg_temp.cmd('payment.add',d);
 r:=pg_temp.cmd('device.commerce',d);
 IF r->>'status' IS DISTINCT FROM 'sold' OR (r#>>'{sale,id}')::uuid IS DISTINCT FROM sa OR
 (SELECT sum((x->>'minor')::bigint) FROM jsonb_array_elements(r#>'{sale,payments}') x) IS DISTINCT FROM 15000000 THEN RAISE EXCEPTION 'Wrong payment history %',r;END IF;
 IF (pg_temp.cmd('wallets',jsonb_build_object('enterprise_id',e))#>>'{0,balance}')::bigint IS DISTINCT FROM 15099000 THEN RAISE EXCEPTION 'Cash not reconciled';END IF;
 INSERT INTO cash_results VALUES('Two instalments with retry');
 IF pg_temp.cmd('sales',d)#>>'{0,devices,0,id}' IS DISTINCT FROM i::text THEN RAISE EXCEPTION 'Wrong sale link'; END IF;
 INSERT INTO cash_results VALUES('Sale linked to exact inventory id');
 denied:=false;BEGIN PERFORM pg_temp.cmd('device.commerce',d||jsonb_build_object('store_id',pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',e,'name','Second','country','DZ'))->>'id'));EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Wrong store accepted'; END IF;
 INSERT INTO cash_results VALUES('Other store denied');
END $$;
RESET ROLE;
SELECT count(*) AS total,array_agg(name ORDER BY name) AS passed FROM cash_results;
ROLLBACK;
