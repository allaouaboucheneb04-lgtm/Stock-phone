-- Stock Phone V2.86: create a partnership purchase lot in the existing atomic import.
-- Keep original request payload untouched for command_results replay.
DO $patch$
DECLARE def text; old_block text; new_block text; updated text;
BEGIN
 SELECT pg_get_functiondef('stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure) INTO def;
 old_block := $old$  INSERT INTO stock_v2.purchase_imports(id,enterprise_id,partnership_id,supplier,invoice_reference,actor_id,item_count) VALUES(k,e,p,d->>'supplier',d->>'invoice_reference',a,jsonb_array_length(d->'items'));$old$;
 new_block := $new$  l:=nullif(d->>'lot_id','')::uuid;
  IF coalesce((d->>'create_lot')::boolean,false) THEN
   IF p IS NULL OR l IS NOT NULL OR nullif(d->>'destination_enterprise_id','') IS NULL THEN RAISE EXCEPTION 'New partnership lot and destination required'; END IF;
   other:=(d->>'destination_enterprise_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=other) THEN RAISE EXCEPTION 'Invalid lot destination'; END IF;
   IF other=e AND (s IS NULL OR NOT EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.enterprise_id=e)) THEN RAISE EXCEPTION 'Choose a receiving store'; END IF;
   result:=stock_v2.api('lot.create',jsonb_build_object('enterprise_id',e,'partnership_id',p,'destination_enterprise_id',other,'reference','LOT-'||k::text),gen_random_uuid());
   l:=(result->>'id')::uuid;
  END IF;
  INSERT INTO stock_v2.purchase_imports(id,enterprise_id,partnership_id,supplier,invoice_reference,actor_id,item_count) VALUES(k,e,p,d->>'supplier',CASE WHEN coalesce((d->>'create_lot')::boolean,false) THEN coalesce(nullif(trim(d->>'invoice_reference'),''),'ACH-'||k::text) ELSE d->>'invoice_reference' END,a,jsonb_array_length(d->'items'));$new$;
 IF strpos(def,old_block)=0 THEN RAISE EXCEPTION 'Unexpected purchase import function; migration aborted'; END IF;
 updated:=replace(def,old_block,new_block);
 old_block:=$old$'store_id',s,'lot_id',d->>'lot_id','wallet_id',d->>'wallet_id','name',rowdata->>'name'$old$;
 new_block:=$new$'store_id',s,'lot_id',l,'wallet_id',d->>'wallet_id','name',rowdata->>'name'$new$;
 IF strpos(updated,old_block)=0 THEN RAISE EXCEPTION 'Unexpected inventory import path'; END IF;
 updated:=replace(updated,old_block,new_block);
 old_block:=$old$  result:=jsonb_build_object('id',k,'imported',jsonb_array_length(d->'items'));$old$;
 new_block:=$new$  result:=jsonb_build_object('id',k,'imported',jsonb_array_length(d->'items'));
  IF coalesce((d->>'create_lot')::boolean,false) THEN result:=result||jsonb_build_object('lot_id',l); END IF;$new$;
 IF strpos(updated,old_block)=0 THEN RAISE EXCEPTION 'Unexpected purchase import result'; END IF;
 updated:=replace(updated,old_block,new_block);
 EXECUTE updated;
END $patch$;

DO $test$
DECLARE a uuid; e uuid:=gen_random_uuid(); dest uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); uid text:='test-lot-'||gen_random_uuid()::text; item jsonb; payload jsonb; r jsonb; replay jsonb; l uuid; failed boolean;
BEGIN
 BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',uid,'email',uid||'@example.invalid','email_verified','true','iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e')::text,true);
  a:=stock_v2.actor();
  INSERT INTO stock_v2.enterprises(id,name) VALUES(e,'Rollback test source'),(dest,'Rollback test destination');
  INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(e,a,'owner');
  INSERT INTO stock_v2.stores(id,enterprise_id,name,country) VALUES(s,e,'Rollback test store','CA');
  INSERT INTO stock_v2.partnerships(id,name,currency,status) VALUES(p,'Rollback test partnership','CAD','draft');
  INSERT INTO stock_v2.partnership_parties VALUES(p,e),(p,dest);
  INSERT INTO stock_v2.contracts(partnership_id,version,terms) VALUES(p,1,'{}');
  UPDATE stock_v2.partnerships SET status='active',active_version=1 WHERE id=p;
  item:=jsonb_build_object('name','Rollback test phone','category','Téléphone','tracking','quantity','quantity','1','purchase_currency','CAD','purchase_cost_minor','50000','transport_currency','CAD','transport_cost_minor','0','attributes',jsonb_build_object('commercial_country','DZ'));
  payload:=jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'create_lot',true,'destination_enterprise_id',dest,'supplier','Rollback test supplier','invoice_reference','','items',jsonb_build_array(item));
  r:=stock_v2.api('purchase.import',payload,k); l:=(r->>'lot_id')::uuid;
  IF l IS NULL OR NOT EXISTS(SELECT 1 FROM stock_v2.lots WHERE id=l AND partnership_id=p AND status='draft' AND destination_enterprise_id=dest) OR (SELECT count(*) FROM stock_v2.inventory WHERE lot_id=l AND purchase_cost_minor=50000 AND status='transit')<>1 THEN RAISE EXCEPTION 'Atomic purchase assertion failed'; END IF;
  replay:=stock_v2.api('purchase.import',payload,k);
  IF replay IS DISTINCT FROM r OR (SELECT count(*) FROM stock_v2.lots WHERE partnership_id=p)<>1 THEN RAISE EXCEPTION 'Replay assertion failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM stock_v2.purchase_imports WHERE id=k AND invoice_reference='ACH-'||k::text) THEN RAISE EXCEPTION 'Internal purchase reference assertion failed'; END IF;
  failed:=false;
  BEGIN
   PERFORM stock_v2.api('purchase.import',jsonb_set(payload,'{items}',jsonb_build_array(item,item||jsonb_build_object('quantity','0'))),gen_random_uuid());
  EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed OR (SELECT count(*) FROM stock_v2.lots WHERE partnership_id=p)<>1 OR (SELECT count(*) FROM stock_v2.inventory WHERE partnership_id=p)<>1 THEN RAISE EXCEPTION 'Rollback assertion failed'; END IF;
  failed:=false;
  BEGIN
   PERFORM stock_v2.api('purchase.import',payload||jsonb_build_object('destination_enterprise_id',gen_random_uuid()),gen_random_uuid());
  EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed OR (SELECT count(*) FROM stock_v2.lots WHERE partnership_id=p)<>1 THEN RAISE EXCEPTION 'Destination assertion failed'; END IF;
  r:=stock_v2.api('purchase.import',payload||jsonb_build_object('destination_enterprise_id',e,'items',jsonb_build_array(item||jsonb_build_object('attributes',jsonb_build_object('commercial_country','CA')))),gen_random_uuid());
  IF NOT EXISTS(SELECT 1 FROM stock_v2.inventory WHERE lot_id=(r->>'lot_id')::uuid AND store_id=s AND status='available') THEN RAISE EXCEPTION 'Local purchase assertion failed'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback synthetic fixture';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;