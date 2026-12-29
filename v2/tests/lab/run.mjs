// No network connection to Supabase. Disposable PostgreSQL with synthetic auth.
import EmbeddedPostgres from 'embedded-postgres';
import {mkdtemp,readFile,readdir,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=new URL('../../',import.meta.url);
const dir=await mkdtemp(join(tmpdir(),'stock-phone-test-'));
const config={user:'postgres',password:crypto.randomUUID(),port:55439,persistent:true,postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories='],onLog:x=>{if(/FATAL|ERROR|could not/i.test(x))console.error(x)},onError:console.error};
const pg=new EmbeddedPostgres({...config,databaseDir:join(dir,'db')});
let active=pg,client,completed=false;
process.on('exit',()=>{if(!completed)process.exitCode=1;});
const sql=async text=>client.query(text);
const connect=async server=>{client=server.getPgClient();await client.connect();};
try{
 await pg.initialise();await pg.start();await connect(pg);
 await sql(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz);
 CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),not_after timestamptz);
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.jwt() TO authenticated;`);
 for(const n of (await readdir(new URL('db/',root))).filter(n=>/^\d+.*\.sql$/.test(n)).sort()){
  if(n.startsWith('016_')){console.log('SKIP cron extension (hosted-only); job function tested by regression');continue;}
  if(n.startsWith('020_')){await sql(await readFile(new URL('tests/lab/legacy_imei_fixture.sql',root),'utf8'));console.log('FIXTURE legacy IMEI before migration');}
  await sql(await readFile(new URL('db/'+n,root),'utf8'));console.log('MIGRATION',n);
 }
 const suites=['business_phase2_regression.sql','access_workflow.sql','cash_sales.sql','commercial_destination.sql','dual_imei.sql','fx_history.sql','fifo_recovery.sql'];
 const expected={'business_phase2_regression.sql':37,'access_workflow.sql':3,'cash_sales.sql':4,'commercial_destination.sql':4,'dual_imei.sql':6,'fx_history.sql':3,'fifo_recovery.sql':8};
 async function tests(persistCash=false){for(const name of suites){
  let script=await readFile(new URL('tests/'+name,root),'utf8');
  // Only this isolated local lab commits synthetic fixtures for the restore proof.
  if(persistCash&&name==='cash_sales.sql')script=script.replace(/ROLLBACK;\s*$/,'COMMIT;');
  const results=await sql(script);
  const rows=(Array.isArray(results)?results:[results]).flatMap(r=>r.rows||[]);
  if(!rows.some(r=>Number(r.total)===expected[name]))throw Error('Missing expected scenario count: '+name);
  console.log('PASS',name,JSON.stringify(rows));
  await client.end();client=null;await connect(active);
 }}
 await tests(true);
 const receiptQuery=`SELECT count(*)::text AS sales,coalesce(sum(p.amount_minor),0)::text AS paid FROM stock_v2.sales s JOIN stock_v2.payments p ON p.sale_id=s.id`;
 const saved=(await sql(receiptQuery)).rows[0];
 if(saved.sales!=='2'||saved.paid!=='2000')throw Error('Expected two committed synthetic receipts');
 // Cold physical backup of SYNTHETIC cluster only, restore into a separate path.
 await client.end();client=null;await pg.stop();active=null;
 await cp(join(dir,'db'),join(dir,'restored'),{recursive:true,dereference:false,preserveTimestamps:true});
 const restored=new EmbeddedPostgres({...config,databaseDir:join(dir,'restored')});
 active=restored;await restored.start();await connect(restored);
 const recovered=(await sql(receiptQuery)).rows[0];if(JSON.stringify(saved)!==JSON.stringify(recovered))throw Error('Restored receipts differ');
 await tests();console.log('PASS cold backup/restore of disposable database with persisted receipts',JSON.stringify(recovered));completed=true;
}finally{if(client)await client.end().catch(()=>{});if(active)await active.stop().catch(()=>{});await rm(dir,{recursive:true,force:true});}
