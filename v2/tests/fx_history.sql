BEGIN;
UPDATE stock_v2.platform_access_policy SET registration_mode='public';
CREATE FUNCTION pg_temp.login(who text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub','fx-history-test-'||who,'email',who||'@example.invalid','email_verified',true,'iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e')::text,true);END $$;
CREATE FUNCTION pg_temp.cmd(op text,d jsonb DEFAULT '{}',k uuid DEFAULT gen_random_uuid()) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.stock_phone_v2(op,d,k) $$;
CREATE TEMP TABLE fx_results(name text PRIMARY KEY);GRANT ALL ON fx_results TO authenticated;
SET LOCAL ROLE authenticated;
DO $$
DECLARE ca uuid;dz uuid;p uuid;code uuid;stca uuid;stdz uuid;stdz2 uuid;w uuid;wc uuid;id uuid;d jsonb;r jsonb;denied boolean; x jsonb;
BEGIN
 PERFORM pg_temp.login('supplier');
 ca:=(pg_temp.cmd('enterprise.create','{"name":"FX supplier fixture"}')->>'id')::uuid;
 PERFORM pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',ca,'name','Fixture inviting store','country','CA'));
 p:=(pg_temp.cmd('partnership.create',jsonb_build_object('enterprise_id',ca,'name','FX history fixture agreement','currency','CAD'))->>'id')::uuid;
 code:=(pg_temp.cmd('invite.create',jsonb_build_object('enterprise_id',ca,'partnership_id',p,'kind','partner','email','merchant@example.invalid'))->>'code')::uuid;
 PERFORM pg_temp.login('merchant');
 dz:=(pg_temp.cmd('enterprise.create','{"name":"FX merchant fixture"}')->>'id')::uuid;
 PERFORM pg_temp.cmd('invite.accept',jsonb_build_object('enterprise_id',dz,'code',code));
 stca:=(pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',dz,'name','Fixture Canada','country','CA'))->>'id')::uuid;
 stdz:=(pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',dz,'name','Fixture Algeria','country','DZ'))->>'id')::uuid;
 stdz2:=(pg_temp.cmd('store.create',jsonb_build_object('enterprise_id',dz,'name','Fixture Algeria 2','country','DZ'))->>'id')::uuid;
 PERFORM pg_temp.login('supplier');
 d:=jsonb_build_object('partnership_id',p,'shares',jsonb_build_array(jsonb_build_object('enterprise_id',ca,'profit_bps',5000,'loss_bps',5000),jsonb_build_object('enterprise_id',dz,'profit_bps',5000,'loss_bps',5000)),'terms',jsonb_build_object('approval_count',2,'stock_policy','keep'));
 PERFORM pg_temp.cmd('contract.propose',d);
 PERFORM pg_temp.cmd('contract.approve',jsonb_build_object('partnership_id',p,'enterprise_id',ca,'version',1));
 PERFORM pg_temp.login('merchant');
 PERFORM pg_temp.cmd('contract.approve',jsonb_build_object('partnership_id',p,'enterprise_id',dz,'version',1));

 w:=(pg_temp.cmd('wallet.create',jsonb_build_object('enterprise_id',dz,'partnership_id',p,'name','FX fixture DZD','currency','DZD'))->>'id')::uuid;
 PERFORM pg_temp.login('supplier');
 wc:=(pg_temp.cmd('wallet.create',jsonb_build_object('enterprise_id',ca,'partnership_id',p,'name','FX fixture CAD','currency','CAD'))->>'id')::uuid;
 FOR x IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
 jsonb_build_object('operation','capital','payload',jsonb_build_object('wallet_id',w,'party_id',dz,'amount_minor','300000000')),
 jsonb_build_object('operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','recover_cost','cad_minor','500000','dzd_minor','86500000')),
 jsonb_build_object('operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','recover_cost','cad_minor','300000','dzd_minor','52500000')),
 jsonb_build_object('operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','recover_cost','cad_minor','200000','dzd_minor','38000000')),
 jsonb_build_object('operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','profit','cad_minor','100000','dzd_minor','20000000')))) LOOP
  PERFORM pg_temp.login('supplier');
  id:=(pg_temp.cmd('approval.request',x||jsonb_build_object('partnership_id',p))->>'id')::uuid;
  PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',ca,'id',id,'approved',true));
  PERFORM pg_temp.login('merchant');
  r:=pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',dz,'id',id,'approved',true));
  IF r->>'status'<>'applied' THEN RAISE EXCEPTION 'Fixture approval did not apply';END IF;
 END LOOP;
 r:=pg_temp.cmd('fx.history',jsonb_build_object('partnership_id',p));
 IF (r->>'historical_recovery_rate')::numeric<>177 OR (r->>'current_recovery_rate')::numeric<>177 OR r->>'historical_cad_minor'<>'1000000' OR r->>'historical_dzd_minor'<>'177000000' THEN RAISE EXCEPTION 'Weighted example failed: %',r;END IF;
 INSERT INTO fx_results VALUES('Weighted example 5000@173 + 3000@175 + 2000@190 = 177 DA/CAD');
 IF jsonb_array_length(r->'rows')<>4 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'rows') z WHERE z->>'purpose'='profit' AND (z->>'rate')::numeric=200 AND z->>'applied_at' IS NOT NULL) THEN RAISE EXCEPTION 'Transfer detail duplicate or missing';END IF;
 INSERT INTO fx_results VALUES('History includes nonrecovery transfer once, excludes it from recovery average');
 PERFORM pg_temp.login('outsider');
 denied:=false;BEGIN PERFORM pg_temp.cmd('fx.history',jsonb_build_object('partnership_id',p));EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'FX history leaked';END IF;
 INSERT INTO fx_results VALUES('Foreign account denied FX history');
END $$;
RESET ROLE;
SELECT count(*) AS total,array_agg(name ORDER BY name) AS passed FROM fx_results;
ROLLBACK;
