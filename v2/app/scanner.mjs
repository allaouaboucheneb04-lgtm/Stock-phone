let loading;
export async function loadZXing(){
 if(globalThis.ZXing)return globalThis.ZXing;
 if(!loading)loading=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=new URL('./vendor/zxing.min.js',import.meta.url).href;s.onload=()=>globalThis.ZXing?resolve(globalThis.ZXing):reject(Error('Décodeur absent'));s.onerror=()=>reject(Error('Décodeur indisponible'));document.head.append(s);}).catch(e=>{loading=null;throw e;});
 return loading;
}
export async function decodeCanvas(canvas){
 const z=await loadZXing(),reader=new z.MultiFormatReader();
 return reader.decode(new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas)))).getText();
}
