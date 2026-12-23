// Code 128 patterns from bundled JsBarcode (MIT, Johan Lindell).
const BARS=["11011001100","11001101100","11001100110","10010011000","10010001100","10001001100","10011001000","10011000100","10001100100","11001001000","11001000100","11000100100","10110011100","10011011100","10011001110","10111001100","10011101100","10011100110","11001110010","11001011100","11001001110","11011100100","11001110100","11101101110","11101001100","11100101100","11100100110","11101100100","11100110100","11100110010","11011011000","11011000110","11000110110","10100011000","10001011000","10001000110","10110001000","10001101000","10001100010","11010001000","11000101000","11000100010","10110111000","10110001110","10001101110","10111011000","10111000110","10001110110","11101110110","11010001110","11000101110","11011101000","11011100010","11011101110","11101011000","11101000110","11100010110","11101101000","11101100010","11100011010","11101111010","11001000010","11110001010","10100110000","10100001100","10010110000","10010000110","10000101100","10000100110","10110010000","10110000100","10011010000","10011000010","10000110100","10000110010","11000010010","11001010000","11110111010","11000010100","10001111010","10100111100","10010111100","10010011110","10111100100","10011110100","10011110010","11110100100","11110010100","11110010010","11011011110","11011110110","11110110110","10101111000","10100011110","10001011110","10111101000","10111100010","11110101000","11110100010","10111011110","10111101110","11101011110","11110101110","11010000100","11010010000","11010011100","1100011101011"];
const P=BARS.map(b=>b.match(/1+|0+/g).map(s=>s.length));
const EXACT=new Map(P.slice(0,103).map((p,i)=>[p.join(''),i]));
function bestSymbol(r,j){let sum=0;for(let k=0;k<6;k++)sum+=r[j+k];if(sum<8)return -1;const unit=sum/11;let key='';for(let k=0;k<6;k++)key+=Math.round(r[j+k]/unit);const exact=EXACT.get(key);if(exact!==undefined&&score(r,j,P[exact])<.12)return exact;let best=-1,e=.24;for(let k=0;k<103;k++){const d=score(r,j,P[k]);if(d<e){e=d;best=k;}}return best;}
function score(r,i,p){if(i+p.length>r.length)return Infinity;let n=0,m=0;for(let k=0;k<p.length;k++){n+=r[i+k];m+=p[k];}const u=n/m;if(u<.75)return Infinity;let e=0;for(let k=0;k<p.length;k++){const d=Math.abs(r[i+k]/u-p[k]);if(d>1.1)return Infinity;e+=d;}return e/m;}
function payload(start,values){let mode=start-103,shift=false,text='';for(const v of values){if(mode===2){if(v<100){text+=String(v).padStart(2,'0');continue;}if(v===100){mode=1;continue;}if(v===101){mode=0;continue;}if(v===102){text+=' ';continue;}return '';}if(v===99){mode=2;continue;}if(v===100&&mode===0){mode=1;continue;}if(v===101&&mode===1){mode=0;continue;}if(v===98){shift=true;continue;}if(v===102){text+=' ';continue;}if(v>95)return '';const m=shift?1-mode:mode;shift=false;text+=String.fromCharCode(m===0&&v>=64?v-64:v+32);}return text;}
function decode(r){const out=new Set();for(let i=1;i+19<r.length;i++){let start=-1,b=.22;for(let k=103;k<=105;k++){const d=score(r,i,P[k]);if(d<b){b=d;start=k;}}if(start<0)continue;const unit=r.slice(i,i+6).reduce((a,b)=>a+b,0)/11;if(r[i-1]<unit*3)continue;const a=[];for(let j=i+6;j+7<r.length&&a.length<45;j+=6){if(a.length>=2&&score(r,j,P[106])<.22&&r[j+7]>=unit*4){const v=a.slice(0,-1);if((start+v.reduce((s,x,k)=>s+x*(k+1),0))%103===a[a.length-1]){const t=payload(start,v);if(t)out.add(t);break;}}const best=bestSymbol(r,j);if(best<0)break;a.push(best);}}return [...out];}
export function readCode128Line(line){let lo=255,hi=0;for(const v of line){lo=Math.min(lo,v);hi=Math.max(hi,v);}if(hi-lo<25)return [];const out=new Set();for(const ratio of [.35,.5,.65]){const t=lo+(hi-lo)*ratio,r=[];let last=line[0]>t,n=1;for(let i=1;i<line.length;i++){const b=line[i]>t;if(b===last)n++;else{r.push(n);n=1;last=b;}}r.push(n);if(r.length>20&&r.length<1600){for(const s of decode(r))out.add(s);for(const s of decode(r.slice().reverse()))out.add(s);}}return [...out];}
export function readCode128Gray(gray,w,h,rows=20){const out=new Set();if(w<80||h<8||gray.length!==w*h)return [];for(let n=0;n<rows;n++){const y=Math.round((n+1)*(h-1)/(rows+1));for(const s of readCode128Line(gray.subarray(y*w,(y+1)*w)))out.add(s);}return [...out];}

// Sample parallel lines in the original frame, not in a resized preview. Each
// direction includes the whole intersection with the image, preserving the
// quiet zones on both sides of a complete barcode.
function pixelLine(pixels,w,h,stride,angle,offset){
  const rad=angle*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad);
  const cx=(w-1)/2,cy=(h-1)/2,nx=-dy,ny=dx;
  const span=Math.abs(nx)*cx+Math.abs(ny)*cy;
  const ox=cx+nx*span*offset,oy=cy+ny*span*offset;
  let start=-Infinity,end=Infinity;
  for(const [o,d,max] of [[ox,dx,w-1],[oy,dy,h-1]]){
    if(Math.abs(d)<1e-8){if(o<0||o>max)return null;continue;}
    const a=(0-o)/d,b=(max-o)/d;
    start=Math.max(start,Math.min(a,b));end=Math.min(end,Math.max(a,b));
  }
  const length=Math.floor(end-start)+1;
  if(length<80||!Number.isFinite(length))return null;
  const line=new Uint8ClampedArray(length);
  for(let i=0;i<length;i++){
    const along=start+i,x=Math.max(0,Math.min(w-1,Math.round(ox+along*dx))),y=Math.max(0,Math.min(h-1,Math.round(oy+along*dy))),j=(y*w+x)*stride;
    line[i]=stride===1?pixels[j]:(pixels[j]*77+pixels[j+1]*150+pixels[j+2]*29)>>8;
  }
  return line;
}

export const BOX_SCAN_ANGLES=[0,90,-12,12,78,102,-24,24,66,114,-45,45];
const CENTER_OFFSETS=[0,-.12,.12,-.28,.28,-.44,.44,-.60,.60,-.76,.76,-.90,.90];
export function boxScanPlan(turn){
  // Fast directions recur frequently, while the other frames cover tilted labels.
  const phases=[[0,90,-12,12],[90,0,78,102],[-24,24,66,114],[0,90,-45,45]];
  const angles=phases[turn%phases.length];
  const band=Math.floor(turn/phases.length)%3;
  // Interleave center and outer bands so labels near the edge get scanned even
  // if a slower phone reaches its time budget before processing every line.
  const offsets=band===0?CENTER_OFFSETS:band===1?[0,-.52,.52,-.82,.82,-.2,.2,-.68,.68,-.36,.36,-.94,.94]:[0,-.07,.07,-.35,.35,-.65,.65,-.87,.87,-.19,.19,-.49,.49];
  return {angles,offsets};
}

/** Accept gray (1 byte/pixel) or RGBA (4 bytes/pixel), without copying the frame.
 * Interleave directions at each offset. Limit live work and allow the caller
 * to reject a decoded serial/UPC without preventing more directions being tried.
 */
export function readCode128Image(pixels,w,h,{angles=BOX_SCAN_ANGLES,offsets=CENTER_OFFSETS,maxMs=Infinity,maxResults=Infinity,accept=()=>true}={}){
  const stride=pixels?.length===w*h?1:pixels?.length===w*h*4?4:0;
  if(!stride||!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8)return [];
  const now=()=>globalThis.performance?.now?.()??Date.now(),started=now(),out=new Set();
  for(const offset of offsets)for(const angle of angles){
    if(now()-started>=maxMs)return [...out];
    const line=pixelLine(pixels,w,h,stride,angle,offset);
    if(!line)continue;
    for(const value of readCode128Line(line)){
      if(accept(value))out.add(value);
      if(out.size>=maxResults)return [...out];
    }
  }
  return [...out];
}
