CREATE TABLE stock_v2.purchase_sessions (
 id uuid PRIMARY KEY, actor_id uuid NOT NULL REFERENCES stock_v2.accounts(id),
 enterprise_id uuid NOT NULL REFERENCES stock_v2.enterprises(id), partnership_id uuid REFERENCES stock_v2.partnerships(id),
 store_id uuid REFERENCES stock_v2.stores(id), observer_id uuid REFERENCES stock_v2.enterprises(id),
 access text NOT NULL DEFAULT 'private' CHECK(access IN ('private','view','suggest')),
 show_prices boolean NOT NULL DEFAULT false, state jsonb NOT NULL DEFAULT '{}',
 revision integer NOT NULL DEFAULT 1, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','completed','cancelled')),
 messages jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now(),
 commit_payload jsonb, commit_result jsonb
);
ALTER TABLE stock_v2.purchase_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stock_v2.purchase_sessions FROM PUBLIC,anon,authenticated;
CREATE INDEX purchase_sessions_scope_idx ON stock_v2.purchase_sessions(enterprise_id,partnership_id,updated_at DESC);
CREATE INDEX purchase_sessions_observer_idx ON stock_v2.purchase_sessions(observer_id,partnership_id,updated_at DESC);
CREATE FUNCTION stock_v2.purchase_session_api(op text,d jsonb,k uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $fn$
DECLARE a uuid:=stock_v2.actor(); e uuid:=nullif(d->>'enterprise_id','')::uuid; p uuid:=nullif(d->>'partnership_id','')::uuid; s uuid:=nullif(d->>'store_id','')::uuid;
 sid uuid:=nullif(d->>'session_id','')::uuid; row stock_v2.purchase_sessions%ROWTYPE; mode text; obs uuid; st jsonb; r jsonb; result jsonb:='[]'; g jsonb; n int:=0; own boolean; msg text;
BEGIN
 IF NOT coalesce(stock_v2.is_owner(a,e),false) OR (p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=e)) THEN RAISE EXCEPTION 'Forbidden purchase session' USING ERRCODE='42501'; END IF;
 IF op='purchase.session.list' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'owned',q.actor_id=a AND q.enterprise_id=e,'status',q.status,'revision',q.revision,'updated_at',q.updated_at,'access',q.access,'show_prices',q.show_prices,'observer_id',q.observer_id,'store_id',q.store_id,'supplier',CASE WHEN q.actor_id=a AND q.enterprise_id=e THEN q.state->>'supplier' ELSE NULL END,'source',en.name) ORDER BY q.updated_at DESC) FROM (SELECT * FROM stock_v2.purchase_sessions ps WHERE ps.partnership_id IS NOT DISTINCT FROM p AND (ps.actor_id=a AND ps.enterprise_id=e OR ps.observer_id=e AND ps.access<>'private') AND ps.status='draft' ORDER BY ps.updated_at DESC LIMIT 30) q JOIN stock_v2.enterprises en ON en.id=q.enterprise_id),'[]');
 END IF;
 IF sid IS NULL THEN RAISE EXCEPTION 'Session ID required'; END IF;
 SELECT * INTO row FROM stock_v2.purchase_sessions WHERE id=sid FOR UPDATE;
 IF NOT FOUND THEN
  IF op<>'purchase.session.save' OR (d->>'revision')::int IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_v2.stores WHERE id=s AND enterprise_id=e) THEN RAISE EXCEPTION 'Invalid store'; END IF;
  INSERT INTO stock_v2.purchase_sessions(id,actor_id,enterprise_id,partnership_id,store_id,revision) VALUES(sid,a,e,p,s,0) RETURNING * INTO row;
 END IF;
 own:=row.actor_id=a AND row.enterprise_id=e;
 IF row.partnership_id IS DISTINCT FROM p OR NOT (own OR coalesce(row.observer_id=e AND row.access<>'private',false)) THEN RAISE EXCEPTION 'Forbidden purchase session' USING ERRCODE='42501'; END IF;
 IF op='purchase.session.get' THEN
  RETURN jsonb_build_object('id',sid,'owned',own,'status',row.status,'revision',row.revision,'access',row.access,'observer_id',row.observer_id,'show_prices',row.show_prices,'store_id',row.store_id,'messages',row.messages,'result',CASE WHEN own THEN row.commit_result ELSE NULL END,'state',CASE WHEN own THEN row.state ELSE jsonb_build_object('preview',coalesce((SELECT jsonb_agg(CASE WHEN row.show_prices THEN jsonb_build_object('name',x->>'name','quantity',x->>'quantity','price',x->>'price','currency',x->>'currency') ELSE jsonb_build_object('name',x->>'name','quantity',x->>'quantity') END) FROM jsonb_array_elements(coalesce(row.state->'preview','[]')) x),'[]')) END);
 END IF;
 IF op='purchase.session.finalize' AND own AND row.status='completed' THEN
  IF row.commit_payload IS DISTINCT FROM d THEN RAISE EXCEPTION 'Session already finalized'; END IF; RETURN row.commit_result;
 END IF;
 IF row.status<>'draft' THEN RAISE EXCEPTION 'Session closed'; END IF;
 IF op='purchase.session.comment' THEN
  IF NOT own AND row.access<>'suggest' THEN RAISE EXCEPTION 'Comments not permitted'; END IF;
  msg:=trim(coalesce(d->>'message','')); IF length(msg) NOT BETWEEN 1 AND 500 OR jsonb_array_length(row.messages)>=100 THEN RAISE EXCEPTION 'Invalid message or session limit'; END IF;
  UPDATE stock_v2.purchase_sessions SET messages=messages||jsonb_build_array(jsonb_build_object('text',msg,'sender',CASE WHEN own THEN 'buyer' ELSE 'partner' END,'at',now())),updated_at=now() WHERE id=sid;
  RETURN jsonb_build_object('ok',true);
 END IF;
 IF NOT own THEN RAISE EXCEPTION 'Only the buyer can edit or finalize'; END IF;
 IF row.store_id IS DISTINCT FROM s OR row.revision IS DISTINCT FROM (d->>'revision')::int THEN RAISE EXCEPTION 'Session has changed; reload before continuing'; END IF;
 IF op='purchase.session.save' THEN
  mode:=d->>'access'; obs:=nullif(d->>'observer_id','')::uuid; st:=d->'state';
  IF mode NOT IN ('private','view','suggest') OR mode IS NULL OR jsonb_typeof(st) IS DISTINCT FROM 'object' OR octet_length(st::text)>60000 OR jsonb_typeof(st->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(st->'rows')>100 OR jsonb_typeof(st->'preview') IS DISTINCT FROM 'array' OR jsonb_array_length(st->'preview')>100 THEN RAISE EXCEPTION 'Invalid session data'; END IF;
  IF mode='private' THEN obs:=NULL; ELSIF p IS NULL OR obs IS NULL OR obs=e OR NOT EXISTS(SELECT 1 FROM stock_v2.partnership_parties pp WHERE pp.partnership_id=p AND pp.enterprise_id=obs) THEN RAISE EXCEPTION 'Invalid observer'; END IF;
  UPDATE stock_v2.purchase_sessions SET state=st,access=mode,observer_id=obs,show_prices=coalesce((d->>'show_prices')::boolean,false),revision=revision+1,updated_at=now() WHERE id=sid RETURNING revision INTO n;
  RETURN jsonb_build_object('id',sid,'revision',n);
 ELSIF op='purchase.session.cancel' THEN UPDATE stock_v2.purchase_sessions SET status='cancelled',updated_at=now() WHERE id=sid; RETURN jsonb_build_object('ok',true);
 ELSIF op='purchase.session.finalize' THEN
  IF jsonb_typeof(d->'groups') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'groups') NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Invalid purchase groups'; END IF;
  FOR g IN SELECT value FROM jsonb_array_elements(d->'groups') LOOP
   IF jsonb_typeof(g->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(g->'items')<1 THEN RAISE EXCEPTION 'Empty purchase group'; END IF;
   n:=n+jsonb_array_length(g->'items'); IF n>100 THEN RAISE EXCEPTION 'Maximum 100 items'; END IF;
   r:=stock_v2.api('purchase.import',jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'supplier',g->>'supplier','invoice_reference',coalesce(nullif(g->>'invoice_reference',''),'ACH-'||sid::text),'wallet_id',g->>'wallet_id','lot_id',NULL,'create_lot',p IS NOT NULL,'destination_enterprise_id',g->>'destination_enterprise_id','items',g->'items'),gen_random_uuid());
   result:=result||jsonb_build_array(r);
  END LOOP;
  r:=jsonb_build_object('imported',n,'groups',result);
  UPDATE stock_v2.purchase_sessions SET status='completed',commit_payload=d,commit_result=r,updated_at=now() WHERE id=sid; RETURN r;
 END IF;
 RAISE EXCEPTION 'Unknown purchase session operation';
END $fn$;
REVOKE ALL ON FUNCTION stock_v2.purchase_session_api(text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
DO $patch$ DECLARE def text; marker text:=' a:=stock_v2.actor();'; BEGIN
 SELECT pg_get_functiondef('stock_v2.api(text,jsonb,uuid)'::regprocedure) INTO def;
 IF strpos(def,marker)=0 THEN RAISE EXCEPTION 'Unexpected API'; END IF;
 EXECUTE replace(def,marker,marker||E'\n IF op IN (''purchase.session.list'',''purchase.session.get'',''purchase.session.save'',''purchase.session.comment'',''purchase.session.cancel'',''purchase.session.finalize'') THEN RETURN stock_v2.purchase_session_api(op,d,k); END IF;');
END $patch$;
DO $test$
DECLARE a uuid; e uuid:=gen_random_uuid(); dest uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); uid text:='test-lot-'||gen_random_uuid()::text; item jsonb; payload jsonb; r jsonb; replay jsonb; l uuid; failed boolean; sid uuid:=gen_random_uuid(); partner_actor uuid; partner_uid text:='test-lot-'||gen_random_uuid()::text; scope jsonb; save_data jsonb; commit_data jsonb;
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
  scope:=jsonb_build_object('enterprise_id',e,'partnership_id',p,'store_id',s,'session_id',sid);
  save_data:=scope||jsonb_build_object('revision',0,'access','suggest','observer_id',dest,'show_prices',false,'state',jsonb_build_object('rows',jsonb_build_array('private IMEI'),'preview',jsonb_build_array(jsonb_build_object('name','iPhone test','quantity','1','price','50000','currency','CAD'))));
  r:=stock_v2.api('purchase.session.save',save_data,null);
  IF (r->>'revision')::int<>1 THEN RAISE EXCEPTION 'Save failed'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',partner_uid,'email',partner_uid||'@example.invalid','email_verified','true','iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e')::text,true);
  partner_actor:=stock_v2.actor();
  INSERT INTO stock_v2.memberships(enterprise_id,account_id,role) VALUES(dest,partner_actor,'owner');
  r:=stock_v2.api('purchase.session.get',scope||jsonb_build_object('enterprise_id',dest),null);
  IF (r->'state' ? 'rows') OR (r->'state'->'preview'->0 ? 'price') OR (r->>'owned')::boolean THEN RAISE EXCEPTION 'Observer privacy failed'; END IF;
  PERFORM stock_v2.api('purchase.session.comment',scope||jsonb_build_object('enterprise_id',dest,'message','Test suggestion'),null);
  failed:=false; BEGIN PERFORM stock_v2.api('purchase.session.save',save_data||jsonb_build_object('enterprise_id',dest,'revision',1),null); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'Observer edit allowed'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',uid,'email',uid||'@example.invalid','email_verified','true','iss','https://securetoken.google.com/stock-phone-8179e','aud','stock-phone-8179e')::text,true);
  item:=jsonb_build_object('name','Rollback test phone','category','Téléphone','tracking','quantity','quantity','1','purchase_currency','CAD','purchase_cost_minor','50000','transport_currency','CAD','transport_cost_minor','0','attributes',jsonb_build_object('commercial_country','DZ'));
  commit_data:=scope||jsonb_build_object('revision',1,'groups',jsonb_build_array(jsonb_build_object('supplier','Test','destination_enterprise_id',dest,'items',jsonb_build_array(item))));
  r:=stock_v2.api('purchase.session.finalize',commit_data,gen_random_uuid());
  IF (r->>'imported')::int<>1 OR (SELECT count(*) FROM stock_v2.lots WHERE partnership_id=p)<>1 THEN RAISE EXCEPTION 'Finalize failed'; END IF;
  replay:=stock_v2.api('purchase.session.finalize',commit_data,gen_random_uuid());
  IF replay IS DISTINCT FROM r OR (SELECT count(*) FROM stock_v2.lots WHERE partnership_id=p)<>1 THEN RAISE EXCEPTION 'Duplicate finalization'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback synthetic fixture';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;