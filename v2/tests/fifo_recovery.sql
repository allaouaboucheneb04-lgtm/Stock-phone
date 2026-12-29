BEGIN;
UPDATE stock_v2.platform_access_policy SET registration_mode='public';
CREATE FUNCTION pg_temp.login(who text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub','fifo-test-'||who,'email',who||'@example.invalid','email_verified',true,'iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e')::text,true);END $$;
CREATE FUNCTION pg_temp.cmd(op text,d jsonb DEFAULT '{}',k uuid DEFAULT gen_random_uuid()) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.stock_phone_v2(op,d,k) $$;
CREATE TEMP TABLE fifo_results(name text PRIMARY KEY);GRANT ALL ON fifo_results TO authenticated;
SET LOCAL ROLE authenticated;
DO $$
<<fixture>>
DECLARE ca uuid;dz uuid;p uuid;code uuid;stca uuid;stdz uuid;stdz2 uuid;w uuid;wc uuid;id uuid;d jsonb;r jsonb;denied boolean; x jsonb; la uuid;lb uuid;item uuid; j int; n int; first_id uuid; second_id uuid;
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


 r:=pg_temp.cmd('recovery.status',jsonb_build_object('partnership_id',p));
 IF r->>'mode'<>'legacy' OR r->>'reconciliation_required'<>'true' THEN RAISE EXCEPTION 'Legacy mode incorrectly activated'; END IF;
 INSERT INTO fifo_results VALUES('Legacy mode stays private and requires reconciliation');
 RESET ROLE;
 INSERT INTO stock_v2.fifo_recovery_modes(partnership_id) VALUES(p);
 SET LOCAL ROLE authenticated;
 w:=(pg_temp.cmd('wallet.create',jsonb_build_object('enterprise_id',dz,'partnership_id',p,'name','FIFO DZD','currency','DZD'))->>'id')::uuid;
 PERFORM pg_temp.login('supplier');
 wc:=(pg_temp.cmd('wallet.create',jsonb_build_object('enterprise_id',ca,'partnership_id',p,'name','FIFO CAD','currency','CAD'))->>'id')::uuid;
 FOR j IN 1..2 LOOP
  PERFORM pg_temp.login('supplier');
  id:=(pg_temp.cmd('lot.create',jsonb_build_object('enterprise_id',ca,'partnership_id',p,'destination_enterprise_id',dz))->>'id')::uuid;
  IF j=1 THEN la:=id; ELSE lb:=id; END IF;
  FOR n IN 1..2 LOOP
   item:=(pg_temp.cmd('inventory.add',jsonb_build_object('enterprise_id',ca,'partnership_id',p,'lot_id',id,'name','FIFO phone','category','Phone','tracking','serial','imei',(300000000000000+j*10+n)::text,'quantity',1,'purchase_currency','CAD','purchase_cost_minor','1000','attributes',jsonb_build_object('commercial_country','DZ')))->>'id')::uuid;
  END LOOP;
  PERFORM pg_temp.cmd('lot.ship',jsonb_build_object('partnership_id',p,'lot_id',id));
  PERFORM pg_temp.login('merchant');
  PERFORM pg_temp.cmd('lot.receive',jsonb_build_object('partnership_id',p,'lot_id',id,'store_id',stdz,'all',true));
  PERFORM pg_temp.cmd('sale.create',jsonb_build_object('enterprise_id',dz,'partnership_id',p,'store_id',stdz,'wallet_id',w,'inventory_id',item,'quantity',1,'amount_minor',CASE WHEN j=1 THEN 900000 ELSE 200000 END,'paid_minor',CASE WHEN j=1 THEN 600000 ELSE 200000 END));
 END LOOP;
 RESET ROLE;
 UPDATE stock_v2.lots SET created_at=created_at-interval '1 day' WHERE stock_v2.lots.id=la;
 SET LOCAL ROLE authenticated;
 r:=pg_temp.cmd('recovery.preview',jsonb_build_object('partnership_id',p,'cad_minor','4001','dzd_minor','800000'));
 IF r->>'fits'<>'true' OR jsonb_array_length(r->'rows')<>2 THEN RAISE EXCEPTION 'Preview failed %',r; END IF;
 INSERT INTO fifo_results VALUES('Preview uses collected amounts across both lots, not unpaid balance');
 FOR j IN 1..2 LOOP
  PERFORM pg_temp.login('supplier');
  id:=(pg_temp.cmd('approval.request',jsonb_build_object('partnership_id',p,'operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','recover_cost','cad_minor',CASE WHEN j=1 THEN '3000' ELSE '2501' END,'dzd_minor',CASE WHEN j=1 THEN '300000' ELSE '500000' END)))->>'id')::uuid;
  IF j=1 THEN first_id:=id; ELSE second_id:=id; END IF;
  PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',ca,'id',id,'approved',true));
  PERFORM pg_temp.login('merchant');
  r:=pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',dz,'id',id,'approved',true));
  IF r->>'status'<>'applied' THEN RAISE EXCEPTION 'FIFO approval failed %',r; END IF;
 END LOOP;
 RESET ROLE;
 IF NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_allocations WHERE request_id=first_id AND lot_id=la AND dzd_minor=300000 AND cad_minor=3000)
 OR NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_allocations WHERE request_id=second_id AND lot_id=la AND dzd_minor=300000 AND cad_minor=1500)
 OR NOT EXISTS(SELECT 1 FROM stock_v2.fifo_recovery_allocations WHERE request_id=second_id AND lot_id=lb AND dzd_minor=200000 AND cad_minor=1001)
 OR (SELECT count(*) FROM stock_v2.fifo_recovery_allocations WHERE partnership_id=p)<>3 THEN RAISE EXCEPTION 'FIFO journal or rounding mismatch'; END IF;
 INSERT INTO fifo_results VALUES('Partial allocation then oldest lot remains first beyond recorded CAD costs; exact rounding and spillover');
 denied:=false;BEGIN UPDATE stock_v2.fifo_recovery_allocations SET cad_minor=0 WHERE request_id=first_id;EXCEPTION WHEN OTHERS THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Allocation journal mutable'; END IF;
 INSERT INTO fifo_results VALUES('Allocation journal immutable');
 SET LOCAL ROLE authenticated;
 r:=pg_temp.cmd('recovery.status',jsonb_build_object('partnership_id',p));
 IF r->>'settlement_available'<>'false' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'rows') z WHERE z->>'lot_id'=la::text AND z->>'cad_cost_covered'='true' AND (z->>'remaining_quantity')::numeric=1) THEN RAISE EXCEPTION 'CAD coverage vs unsold stock failed %',r; END IF;
 INSERT INTO fifo_results VALUES('Recorded CAD cost covered while merchandise remains, without granting profit');
 r:=pg_temp.cmd('recovery.preview',jsonb_build_object('partnership_id',p,'cad_minor','1','dzd_minor','1'));
 IF r->>'fits'<>'false' OR r->>'allocated_dzd_minor'<>'0' THEN RAISE EXCEPTION 'Allocated receipt reused %',r;END IF;
 -- Add independent cash to prove that available cash alone cannot authorize FIFO.
 PERFORM pg_temp.login('supplier');
 id:=(pg_temp.cmd('approval.request',jsonb_build_object('partnership_id',p,'operation','capital','payload',jsonb_build_object('wallet_id',w,'party_id',dz,'amount_minor','10000')))->>'id')::uuid;
 PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',ca,'id',id,'approved',true));
 PERFORM pg_temp.login('merchant');
 PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',dz,'id',id,'approved',true));
 PERFORM pg_temp.login('supplier');
 id:=(pg_temp.cmd('approval.request',jsonb_build_object('partnership_id',p,'operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','recover_cost','cad_minor','1','dzd_minor','1')))->>'id')::uuid;
 PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',ca,'id',id,'approved',true));
 PERFORM pg_temp.login('merchant');
 denied:=false;BEGIN PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',dz,'id',id,'approved',true));EXCEPTION WHEN check_violation THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Unallocated receipts insufficient but transfer accepted'; END IF;
 RESET ROLE;
 IF EXISTS(SELECT 1 FROM stock_v2.fx_transfers WHERE request_id=fixture.id) OR EXISTS(SELECT 1 FROM stock_v2.cash_entries WHERE reference_id=fixture.id) THEN RAISE EXCEPTION 'Rejected transfer left financial traces'; END IF;
 INSERT INTO fifo_results VALUES('Insufficient receipts rejects approved transfer atomically even with available cash');
 SET LOCAL ROLE authenticated;
 PERFORM pg_temp.login('supplier');
 id:=(pg_temp.cmd('approval.request',jsonb_build_object('partnership_id',p,'operation','fx','payload',jsonb_build_object('wallet_id',w,'destination_wallet_id',wc,'party_id',dz,'purpose','profit','cad_minor','1','dzd_minor','1')))->>'id')::uuid;
 PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',ca,'id',id,'approved',true));
 PERFORM pg_temp.login('merchant');
 denied:=false;BEGIN PERFORM pg_temp.cmd('approval.vote',jsonb_build_object('partnership_id',p,'enterprise_id',dz,'id',id,'approved',true));EXCEPTION WHEN check_violation THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Legacy profit settlement was permitted'; END IF;
 RESET ROLE;
 IF EXISTS(SELECT 1 FROM stock_v2.fx_destinations WHERE request_id=fixture.id) OR EXISTS(SELECT 1 FROM stock_v2.cash_entries WHERE reference_id=fixture.id) THEN RAISE EXCEPTION 'Blocked legacy profit left financial traces'; END IF;
 INSERT INTO fifo_results VALUES('Legacy profit transfer blocked atomically in isolated FIFO mode');
 SET LOCAL ROLE authenticated;
 denied:=false;BEGIN PERFORM 1 FROM stock_v2.fifo_recovery_allocations;EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Direct table read allowed'; END IF;
 PERFORM pg_temp.login('outsider');
 denied:=false;BEGIN PERFORM pg_temp.cmd('recovery.status',jsonb_build_object('partnership_id',p));EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Foreign partnership data leaked'; END IF;
 INSERT INTO fifo_results VALUES('Private ledger and foreign partnership report denied');
END $$;
RESET ROLE;
SELECT count(*) AS total,array_agg(name ORDER BY name) AS passed FROM fifo_results;
ROLLBACK;
