import assert from 'node:assert/strict';
import {parseProviderDetails,isValidImei} from './core.mjs';
const imei='490154203237518';
assert.ok(isValidImei(imei));
assert.deepEqual(parseProviderDetails(null,`Model Description: IPHONE 14 PRO MAX DEEP PURPLE 256GB<br>IMEI: ${imei}<br>Find My iPhone Status: OFF<br>SIM Lock Status: Unlocked<br>Blacklist Status: Clean`),{
 model:'IPHONE 14 PRO MAX DEEP PURPLE 256GB',imei,icloud:'OFF',sim:'Unlocked',blacklist:'Clean',brand:'Apple',capacity:'256 GB',color:'DEEP PURPLE'
});
assert.deepEqual(parseProviderDetails({device:{model:'iPhone 15',storage:'128 GB',color:'Black',imei,findMyIphone:false,mdmStatus:'Unknown'}}),{model:'iPhone 15',capacity:'128 GB',color:'Black',imei,icloud:'false',brand:'Apple'});
assert.deepEqual(parseProviderDetails(null,'IMEI: 123456789012345\nColor: N/A\nModel: Unknown'),{});
assert.deepEqual(parseProviderDetails(null,'Model: Galaxy S24'),{model:'Galaxy S24'});
console.log('OK — parsing des rapports IMEI, détails explicites, valeurs inconnues et identité.');
