/* Only the public Retail shell is cached. Never cache API responses or Restaurant pages. */
importScripts('/offline-core.js');
const CACHE='pos-retail-shell-v1',SHELL=['/','/offline-core.js','/offline-billing.js','/retail-labels.js?v=1','/vendor/JsBarcode.code128.min.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL))));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pos-retail-shell-')&&k!==CACHE).map(k=>caches.delete(k))))])));
self.addEventListener('message',e=>{if(e.data?.type==='ACTIVATE')self.skipWaiting();});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||u.pathname.startsWith('/restaurant/'))return;
 if(e.request.mode==='navigate'&&u.pathname==='/'){e.respondWith(fetch(e.request).then(r=>{if(!r.ok)throw Error('Public shell unavailable');caches.open(CACHE).then(c=>c.put('/',r.clone()));return r;}).catch(()=>caches.match('/').then(r=>r||Response.error())));return;}
 if(SHELL.includes(u.pathname)||u.pathname==='/retail-labels.js'||u.pathname.startsWith('/vendor/'))e.respondWith(caches.match(e.request).then(cached=>fetch(e.request).then(r=>{if(r.ok)caches.open(CACHE).then(c=>c.put(e.request,r.clone()));return r;}).catch(()=>cached||Response.error())));
});
self.addEventListener('sync',e=>{if(e.tag==='pos-device-bills')e.waitUntil((async()=>{const id=await POSOfflineCore.get('active-owner');if(id)await POSOfflineCore.sync(id);const cs=await clients.matchAll();for(const c of cs)c.postMessage({type:'POS_SYNC_COMPLETE'});})());});
