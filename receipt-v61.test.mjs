import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {normalizeImei,isValidImei,resolveReceipt,planLocalScanBatch} from './core.mjs';
const source=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const A='490154203237518',A2='356938035643809',B='352099001761481';
assert.ok([A,A2,B].every(isValidImei));
const actor={role:'admin',workCountry:'DZ',uid:'fixture'};
const at='2026-12-01T12:00:00.000Z';
const phones=[{id:'a',imei:A,imei2:A2,shipmentId:'a-lot',status:'transit',updatedAt:at},{id:'b',imei:B,shipmentId:'b-lot',status:'transit',updatedAt:at}];
assert.equal(resolveReceipt(phones,'a-lot',[A2]).phone.id,'a');
assert.equal(resolveReceipt(phones,'a-lot',[B]).error,'other');
const one={ids:[A2],kind:'ok',status:'matched',identity:'a',updatedAt:at,at};
const wrong={ids:[B],kind:'error',status:'other',identity:'',at};
const plan=planLocalScanBatch('shipment-receipt','a-lot',[one,wrong],{phones,events:[]},actor,at,'batch');
assert.equal(plan.changes.length,1);assert.equal(plan.changes[0].phone.status,'stock');
assert.equal(plan.changes[0].event.receiptScannedImei,A2);assert.equal(plan.events.length,1);
assert.equal(phones[0].status,'transit','preview must not mutate source');
assert.throws(()=>planLocalScanBatch('shipment-receipt','a-lot',[one,{...one,ids:[A]}],{phones,events:[]},actor,at,'batch'),/duplicate/);
assert.throws(()=>planLocalScanBatch('shipment-receipt','a-lot',[{...one,updatedAt:'changed'}],{phones,events:[]},actor,at,'batch'),/scan-changed/);
assert.throws(()=>planLocalScanBatch('shipment-receipt','a-lot',[one],{phones,events:[]},{...actor,workCountry:'CA'},at,'batch'),/access/);

// Execute the real manual-form listener with an isolated DOM and verify it uses
// the same local rapid batch, never invoking camera or a save on entry.
const formHandlers={},inputHandlers={};
const input={value:'',attrs:{},addEventListener:(e,f)=>inputHandlers[e]=f,setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},focus(){}};
const feedback={textContent:''},submit={disabled:false};
const form={addEventListener:(e,f)=>formHandlers[e]=f,querySelector:()=>submit};
const dialog={open:true};const items={'#manual-imei':input,'#scan-manual-feedback':feedback,'#scan-manual-form':form,'#scan-dialog':dialog};
const collected=[];let detailed=[],beeps=0,stops=0,closed=0;
const session={queue:[],snapshot:{phones},loading:false};
const env={$:k=>items[k],normalizeImei,isValidImei,boxMessage:(fr)=>fr,rapidSession:session,rapidEnabled:()=>env.enabled,enabled:true,unlockScanAudio:()=>Promise.resolve(),processRapid:async ids=>{collected.push(ids[0]);session.queue.push(ids);},scanBeep:()=>beeps++,stopScanner:async()=>stops++,dialogClose:()=>closed++,resolveScan:id=>detailed.push(id)};
const listener=source.slice(source.indexOf("  const manualInput=$('#manual-imei')"),source.indexOf("  $('#scan-dialog').addEventListener('cancel'"));
vm.runInNewContext(listener,env);
const enter=async value=>{input.value=value;await formHandlers.submit({preventDefault(){},currentTarget:form});};
await enter('123');assert.match(feedback.textContent,/invalide/);assert.equal(collected.length,0);
session.loading=true;await enter(A2);assert.match(feedback.textContent,/pas prêt/);assert.equal(input.value,A2);assert.equal(collected.length,0);
session.loading=false;await enter(A2);assert.deepEqual(collected,[A2]);assert.equal(input.value,'');assert.equal(stops,0);assert.equal(closed,0);
env.enabled=false;await enter(A);assert.deepEqual(detailed,[A]);assert.equal(stops,1);assert.equal(closed,1);
// Integration and accessibility hooks remain present in production markup.
assert.ok(source.includes("openScanner('shipment-receipt',{manualOnly})"));
assert.ok(source.includes('if(manualScanOnly)return;'));
assert.ok(source.includes('receiptLot!==scopeId'));
assert.match(html,/for="manual-imei"/);assert.match(html,/inputmode="numeric"/);assert.match(html,/aria-describedby="scan-manual-feedback"/);
console.log('OK — réception manuelle : IMEI2, lot incorrect, validation, attente du chargement, confirmation groupée, doublon, contrôle détaillé et permissions.');
