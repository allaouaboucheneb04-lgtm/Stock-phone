import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.disabled=false;this.hidden=false;}
 append(...items){this.children.push(...items);}
 prepend(node){this.children.unshift(node);}
 setAttribute(){}
}
const grid=new Node('div');
const all=()=>{const walk=n=>[n,...n.children.flatMap(walk)];return walk(grid)};
const select=s=>s==='#view-settings .settings-grid'?grid:all().find(n=>n.id===s.slice(1));
const calls=[];let configured=false;
const context={$:select,state:{},access:{role:'admin'},boxMessage:fr=>fr,document:{createElement:t=>new Node(t)},confirm:()=>true,providerCheck:async req=>{calls.push(req);if(req.action==='configure')configured=true;if(req.action==='disconnect')configured=false;return {configured,serviceCount:configured?5:0};}};
const source=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const code=source.slice(source.indexOf('function renderImeiSettings(){'),source.indexOf('function renderDeviceChecks(){'));
vm.runInNewContext(code+'\nrenderImeiSettings();',context);
await new Promise(r=>setImmediate(r));
const input=all().find(n=>n.type==='password'),form=all().find(n=>n.tagName==='form');
assert.ok(input);assert.equal(calls[0].action,'status');
input.value='test-key-not-real';await form.onsubmit({preventDefault(){}});
assert.equal(calls[1].action,'configure');assert.equal(input.value,'');
assert.ok(all().some(n=>n.textContent==='Clé enregistrée · services détectés : 5'));
assert.equal(context.state.imeiConfigurationChanged,true);
const disconnect=all().find(n=>n.textContent==='Déconnecter iFreeiCloud');
await disconnect.onclick();assert.equal(calls[2].action,'disconnect');assert.equal(disconnect.hidden,true);
console.log('OK — réglages : clé masquée, enregistrement, statut, déconnexion et actualisation de la vérification.');
