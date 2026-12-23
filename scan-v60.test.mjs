import assert from 'node:assert/strict';
import { readCode128Gray, readCode128Image, boxScanPlan } from './box-code128.mjs';
import { extractImeis } from './core.mjs';

// Code 128 fixtures independently encoded by ReportLab (start, data, checksum,
// stop). Pixels are generated here, so tests need no network or dependencies.
const imei='490154203237518';
const good='BaAbCbBaAcCaBbBaBbCaAaBcBbAbCaBcBaBaAcBaAcBaCaAcAaDaCaCaAbBbAaAcDaBcCaAaB';
const invalid='BaAbCbBaAcCaBbBaBbCaAaBcBbAbCaBcBaBaAcBaAcBaCaAcAaDaCaCbAaBbDaAaCaBcCaAaB';
const upc='BaAbCbAaBbCbAcAaBcCcAaBaBdAaAbBaDaBaAaBbCbAaDaCaBbAaCbAbAbDaBcCaAaB';
function barcode(pattern,scale=4,barHeight=90){
  const bits=[...Array(10).fill(255)];
  for(const c of pattern)bits.push(...Array(c.toLowerCase().charCodeAt(0)-96).fill(c===c.toUpperCase()?0:255));
  bits.push(...Array(10).fill(255));
  const w=bits.length*scale,h=barHeight+36,pixels=new Uint8ClampedArray(w*h).fill(255);
  for(let y=18;y<h-18;y++)for(let x=0;x<w;x++)pixels[y*w+x]=bits[Math.floor(x/scale)];
  return {pixels,w,h};
}
function rotate(src,degrees){
  const rad=degrees*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  const w=Math.ceil(Math.abs(src.w*c)+Math.abs(src.h*s)),h=Math.ceil(Math.abs(src.w*s)+Math.abs(src.h*c));
  const pixels=new Uint8ClampedArray(w*h).fill(255);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const dx=x-(w-1)/2,dy=y-(h-1)/2;
    const sx=Math.round(dx*c+dy*s+(src.w-1)/2),sy=Math.round(-dx*s+dy*c+(src.h-1)/2);
    if(sx>=0&&sy>=0&&sx<src.w&&sy<src.h)pixels[y*w+x]=src.pixels[sy*src.w+sx];
  }
  return {pixels,w,h};
}
function frame(src,w,h,x,y){
  const pixels=new Uint8ClampedArray(w*h).fill(255);
  for(let j=0;j<src.h;j++)pixels.set(src.pixels.subarray(j*src.w,(j+1)*src.w),(y+j)*w+x);
  return {pixels,w,h};
}
function live(src){
  const found=new Set();
  // Cover the live angle and offset schedule with the production time budget.
  for(let i=0;i<12&&!found.size;i++){
    const raw=readCode128Image(src.pixels,src.w,src.h,{...boxScanPlan(i),maxMs:40,maxResults:1,accept:v=>extractImeis(v).length>0});
    raw.flatMap(extractImeis).forEach(v=>found.add(v));
  }
  return [...found];
}
function photo(src){
  return readCode128Image(src.pixels,src.w,src.h,{accept:v=>extractImeis(v).length>0}).flatMap(extractImeis);
}
const label=barcode(good);
assert.deepEqual(readCode128Gray(label.pixels,label.w,label.h),[imei]);
for(const angle of [0,10,-10,24,45,90,180,270]){
  const src=rotate(label,angle);
  assert.deepEqual(live(src),[imei],`live angle ${angle}`);
  assert.deepEqual(photo(src),[imei],`photo angle ${angle}`);
}
const tiny=barcode(good,1,42);
assert.deepEqual(live(tiny),[imei],'small 1-pixel modules');
const edge=frame(barcode(good,2,55),1280,720,25,596);
assert.deepEqual(live(edge),[imei],'label near the bottom edge');
const vertical=rotate(barcode(good,2,55),90);
assert.deepEqual(live(frame(vertical,1280,720,1120,210)),[imei],'vertical near the right edge');
const rgba=new Uint8ClampedArray(label.pixels.length*4);
for(let i=0;i<label.pixels.length;i++){rgba.fill(label.pixels[i],i*4,i*4+3);rgba[i*4+3]=255;}
assert.deepEqual(live({...label,pixels:rgba}),[imei],'actual RGBA frame');
assert.deepEqual(live({...label,pixels:label.pixels.map(p=>255-p)}),[imei],'inverted label');
assert.deepEqual(live(barcode(invalid)),[],'reject invalid IMEI despite valid barcode checksum');
assert.deepEqual(live(barcode(upc)),[],'ignore product barcode');
const blank=new Uint8ClampedArray(1920*1080).fill(255);
assert.deepEqual(readCode128Image(blank,1920,1080,{...boxScanPlan(0),maxMs:40}),[]);
console.log('OK — horizontal, vertical, angles, low resolution, frame edges, RGBA, inversion et rejet des faux IMEI.');
