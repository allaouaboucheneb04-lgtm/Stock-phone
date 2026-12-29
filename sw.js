const CACHE_NAME = 'stock-imei-app-v83-synchronisation-econome';
const PRE_CACHE = ['./','./index.html','./styles.css','./styles.css?v=83','./app.mjs','./app.mjs?v=83','./accounts.mjs?v=80','./partnerships.mjs','./partnerships.mjs?v=80','./customers.mjs?v=80','./customers-ui.mjs?v=80','./partnerships-ui.mjs','./partnerships-ui.mjs?v=82','./partnership-reports.mjs?v=80','./language.mjs','./labels.mjs','./vendor/code128.js','./box-code128.mjs?v=69','./vendor/qrcode.mjs','./tac.mjs','./tac.mjs?v=69','./db.mjs','./store.mjs','./store.mjs?v=83','./portal.mjs','./portal.mjs?v=83','./config.mjs','./sync.mjs?v=83','./core.mjs','./core.mjs?v=80','./manifest.webmanifest','./icons/icon-180.png','./icons/icon.svg'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(PRE_CACHE.map(url=>new Request(url,{cache:'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(names => Promise.all(names.filter(name => name.startsWith('stock-imei-app-') && name !== CACHE_NAME).map(name => caches.delete(name))))]));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // GitHub Pages' main entry is V2; leave Firebase-hosted V1 untouched.
  if (self.location.origin === 'https://allaouaboucheneb04-lgtm.github.io' && url.origin === self.location.origin) {
    if (event.request.mode === 'navigate' && ['/Stock-phone/','/Stock-phone/index.html','/Stock-phone'].includes(url.pathname)) {
      event.respondWith(Response.redirect(self.location.origin + '/Stock-phone/v2/app/',302));
      return;
    }
    if (url.pathname.startsWith('/Stock-phone/v2/')) return;
  }
  if (url.origin === location.origin && url.pathname.endsWith('/config.mjs')) {
    event.respondWith(fetch(event.request, {cache:'no-store'}).then(async response => {
      if (response.ok) await (await caches.open(CACHE_NAME)).put(event.request,response.clone());
      return response;
    }).catch(() => caches.match(event.request)));
    return;
  }
  if (url.origin === location.origin && event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request,{cache:'no-store'}).then(async response=>{
      if(response.ok) await (await caches.open(CACHE_NAME)).put('./index.html',response.clone());
      return response;
    }).catch(async()=>await caches.match('./index.html') || await caches.match('./')));
    return;
  }
  if (url.origin === location.origin && /\.(mjs|js|css)$/.test(url.pathname)) {
    event.respondWith(fetch(event.request,{cache:'no-store'}).then(async response=>{
      if(response.ok){await (await caches.open(CACHE_NAME)).put(event.request,response.clone());return response;}
      return await caches.match(event.request)||response;
    }).catch(()=>caches.match(event.request)));
    return;
  }
  if (url.origin === location.origin) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {}); }
      return response;
    })));
  } else if (/html5-qrcode\.min\.js$/.test(url.pathname) || /\/@zxing\/library@0\.21\.3\/umd\/index\.min\.js$/.test(url.pathname) || /\/MoazEb\/tac-database@[^/]+\/tac_full\.csv$/.test(url.pathname)) {
    // Keep scanner usable on later launches after it has loaded successfully once.
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
      const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
      return response;
    })));
  }
});
