import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parseProviderDetails,normalizeImei,isValidImei} from './core.mjs';
class Node{
 constructor(tag,text=''){this.tagName=tag;this.textContent=text;this.children=[];this.value='';this.hidden=false;this.disabled=false;this.checked=false;}
 append(...items){this.children.push(...items);if(this.tagName==='select'&&this.children.length===1)this.value=String(items[0].value);}
 replaceChildren(){this.children=[];this.value='';}
 setAttribute(){}
 addEventListener(type,handler){this['on'+type]=handler;}
}
const host=new Node('div'),title=new Node('h1'),subtitle=new Node('p');
const all=()=>{const flatten=n=>[n,...n.children.flatMap(flatten)];return flatten(host)};
const selector=s=>s==='#checks-host'?host:s==='#check-page-title'?title:s==='#check-page-subtitle'?subtitle:all().find(n=>n.id===s.slice(1));
const calls=[];
const valid='490154203237518';
const context={ $:selector,boxMessage:(fr)=>fr,document:{createElement:t=>new Node(t)},state:{phones:[]},normalizeImei,isValidImei,parseProviderDetails,checkFields:[],checkOutcome:()=>'',checkOutcomeLabel:()=>'',refreshDeviceCheckHistory(){},lookupDeviceByImei:async()=>null,providerCheck:async p=>{calls.push(p);return p.action==='list'?{services:[{id:1,label:'Test',price:'0.05'}]}:{at:'test',report:'IMEI: '+p.imei+'\nModel: iPhone 15\nStorage: 128 GB'};},uuid:()=> '12345678-1234-1234-1234-123456789abc',confirm:()=>true,console};
const s=fs.readFileSync(new URL('./app.mjs',import.meta.url),'utf8');vm.runInNewContext(s.slice(s.indexOf('function renderDeviceChecks(){'),s.indexOf('\nfunction renderBusinessLists(){'))+'\nrenderDeviceChecks();',context);
await new Promise(r=>setImmediate(r));
const input=selector('#check-imei'),auto=all().find(n=>n.type==='checkbox');
assert.equal(calls.length,1);
input.value=valid;input.oninput();await new Promise(r=>setImmediate(r));assert.equal(calls.length,1,'no charge before consent');
auto.checked=true;auto.onchange();await new Promise(r=>setImmediate(r));assert.equal(calls.length,2);
assert.ok(all().some(n=>n.textContent==='iPhone 15'));assert.ok(all().some(n=>n.textContent==='128 GB'));
input.oninput();await new Promise(r=>setImmediate(r));assert.equal(calls.length,2,'no duplicate paid call');
input.value='123';input.oninput();await new Promise(r=>setImmediate(r));assert.equal(calls.length,2);
input.value=valid;input.oninput();await new Promise(r=>setImmediate(r));assert.equal(calls.length,2,'session cache');
console.log('OK — UI mocked: auto connection, explicit authorization, details, invalid input and no duplicate');
