import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {saleMargin,salesMarginOverview,inventorySummary} from './core.mjs?v=80';
const local={status:'sold',route:'CA_CA',purchasePrice:400,salePrice:500};
const dz={status:'sold',route:'DZ_DZ',purchasePrice:60000,salePrice:70000};
const exportSale={status:'sold',route:'CA_DZ',purchasePrice:500,salePrice:110000,shipping:3000};
test('14 sold exports with no remittances show no calculable CAD margin, not zero',()=>{
  const rows=Array.from({length:14},()=>({...exportSale}));
  const summary=inventorySummary(rows);
  assert.equal(summary.sold,14);assert.equal(summary.margins.calculated,0);
  assert.deepEqual(summary.margins.display,{CAD:null,DZD:null});
  assert.deepEqual(summary.margins.pendingSales,{CAD:0,DZD:1540000});
  assert.deepEqual(summary.margins.reasons,{remittance:14});
});
test('exact break-even, losses, confirmed export and local DZD remain distinguishable',()=>{
  assert.equal(salesMarginOverview([{...local,salePrice:400}]).display.CAD,0);
  assert.equal(salesMarginOverview([{...local,salePrice:350}]).display.CAD,-50);
  const settled={...exportSale,remittanceId:'transfer',receivedCAD:625,remittanceRate:176};
  const summary=salesMarginOverview([local,dz,settled,exportSale,{...local,status:'reserve'}]);
  assert.equal(summary.calculated,3);assert.equal(summary.pending,1);
  assert.ok(Math.abs(summary.display.CAD-(100+625-500-3000/176))<1e-8);
  assert.equal(summary.display.DZD,10000);assert.equal(summary.pendingSales.DZD,110000);
});
test('missing purchase or sale price and unconverted or unresolved fees are explained',()=>{
  assert.equal(saleMargin({...local,purchasePrice:0}).reason,'purchase-price');
  assert.equal(saleMargin({...local,salePrice:null}).reason,'sale-price');
  assert.equal(saleMargin({...local,legacyFeeReview:{shipping:'unknown'}}).reason,'fee-review');
  assert.equal(saleMargin({...local,priorCostDZD:3000}).reason,'conversion');
  const summary=salesMarginOverview([{...local,purchasePrice:0},{...dz,purchasePrice:0},{...local,salePrice:null}]);
  assert.deepEqual(summary.pendingSales,{CAD:500,DZD:70000});
  assert.equal(summary.calculated,0);
  assert.deepEqual(salesMarginOverview([]).display,{CAD:null,DZD:null});
});
test('dashboard, period report, details and CSV use the same margin classification',()=>{
  const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8'),html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.match(app,/renderCurrencyTotals\('stat-profit',summary\.margins\.display\)/);
  assert.match(app,/values\[code\]===null\?'—'/);
  assert.match(app,/salesMarginOverview\(reportPhones\)/);
  assert.match(app,/saleMargin\(p\)\.profit\.toFixed\(2\)/);
  assert.match(html,/id="stock-profit-note"/);
  assert.match(html,/id="stock-profit-pending"/);
});
