import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const portal=readFileSync(new URL('./portal.mjs',import.meta.url),'utf8');
const tags=s=>[...s.matchAll(/<input\b[^>]*>/g)].map(m=>m[0]);
const inputs=[...tags(html),...tags(app)];
const numeric=inputs.filter(tag=>/\btype="number"/.test(tag));
assert.ok(numeric.length>=13);
for(const tag of numeric){assert.match(tag,/\binputmode="decimal"/,tag);assert.match(tag,/autocomplete="off"/,tag);}
for(const id of ['form-cost','form-price','sale-price','quick-price-amount','bp-amount','cash-amount','closing-counted','form-shipping','form-shipment-cad','form-shipment-dzd','form-transfer','form-prior-cad','form-prior-dzd','form-prior-dzd-rate']){
 const tag=inputs.find(tag=>tag.includes('id="'+id+'"'));assert.ok(tag,id);assert.match(tag,/inputmode="decimal"/,id);
}
function element(){return {append(){},type:'',inputMode:'',autocomplete:''};}
const context=vm.createContext({text:element,el:element,element,document:{createElement:element},parent:element()});
const dynamicFactories=app.match(/const field=\(parent,label,type(?:='text')?\)=>\{[^\n]+?return (?:n|el|input);\};/g);
assert.equal(dynamicFactories.length,3);
for(const factory of dynamicFactories){
 const numericField=vm.runInContext('(()=>{'+factory+'return field(parent,"prix","number");})()',context);
 assert.equal(numericField.type,'number');assert.equal(numericField.inputMode,'decimal');assert.equal(numericField.autocomplete,'off');
 const textField=vm.runInContext('(()=>{'+factory+'return field(parent,"nom","text");})()',context);
 assert.equal(textField.inputMode,'');
}
const portalFactory=portal.slice(portal.indexOf('function field(parent,label,type='),portal.indexOf('const countryName'));
vm.runInContext(portalFactory,context);
const employee=vm.runInContext('field(parent,"Montant encaissé","number")',context);
assert.equal(employee.inputMode,'decimal');assert.equal(employee.required,true);
for(const id of ['manual-imei','form-imei','form-imei2','label-imei'])assert.match(inputs.find(tag=>tag.includes('id="'+id+'"')),/inputmode="numeric"/);
assert.match(inputs.find(tag=>tag.includes('id="search-input"')),/type="search"/);
assert.match(readFileSync(new URL('./sw.js',import.meta.url),'utf8'),/v(?:69-clavier-numerique|70-partenaires|71-partenaires-google|72-rapports-partenaires|73-clients-paiements|74-fiabilite-clients|75-marges-explicites|76-taux-moyen|77-stock-partenaires|78-valorisation-devises|79-comptes-invitations|80-invitations-partenaires|81-connexion-partenaire|82-courriel-verifie|83-synchronisation-econome|84-cache-incremental)/);
console.log('OK — clavier numérique décimal pour tous les montants statiques et dynamiques, ventes administrateur et employé, prix, frais, transferts et caisse. Clavier des IMEI et champs texte inchangés.');


