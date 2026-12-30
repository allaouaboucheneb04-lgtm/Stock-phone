const CACHE='stock-phone-v2-shell-120';
const SHELL=['./','./index.html','./style.css','./app.js','./cart.mjs','./preferences.mjs','./invoice.mjs','./drafts.mjs','./oauth.mjs','./scanner.mjs','./tac.mjs','./manifest.webmanifest','./icon.png','./vendor/qrcode.mjs','./vendor/code128.js'];
const LAZY=['./assets/stock/13-pro-max.jpg','./assets/stock/14-pro-max.jpg','./assets/stock/15.jpg','./assets/stock/15-pro.jpg','./assets/stock/16-pro.jpg','./vendor/zxing.min.js','./vendor/pdf.min.mjs','./vendor/pdf.worker.min.mjs.gz'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('stock-phone-v2-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 // No account data, credentials or API responses are persisted by the worker.
 if(u.searchParams.has('code')||u.searchParams.has('error')||u.searchParams.has('error_code'))return;
 if(e.request.method!=='GET'||u.origin!==self.location.origin||![...SHELL,...LAZY].some(p=>new URL(p,self.location.href).pathname===u.pathname))return;
 e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request).then(r=>r||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error()))));
});

self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')e.waitUntil(self.skipWaiting());});
