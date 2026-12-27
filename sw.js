// Restrict every cache operation and fetch to this application.
const root = self.registration.scope;
const family = 'live-analytics::'+root+'::';
const release='1.7.0';
const version=family+release;
const assets = ['./','studio.webp','console.webp','stage.webp','lights.js','lights.css','trend.css','disc.js','journal.css','app.js','themes.js','themes.css','sharing.js','sharing.css','card.js','breakdown.js','rings.js','rings.css','ring-card.js','profile.js','neta.js','style.css','entry.js','entry.css','metrics.js','data.js',
  'manage.js','manage.css','heat.js','heat.css','replay.js','replay.css','charts.js','dashboard.js','ui.js','manifest.webmanifest',
  'apple-touch-icon.png','icon-192.png','icon-512.png','logo.svg'].map(v=>new URL(v,root).href);
self.addEventListener('install', e=>e.waitUntil((async()=>{
  const c=await caches.open(version);
  const policy=self.registration.active?'no-cache':'force-cache';
  await c.addAll(assets.map(u=>new Request(u,{cache:policy})));
  // All modules are loaded at startup. The next navigation can use the complete
  // release even with an older editor open. Never navigate existing clients.
  await self.skipWaiting();
})()));
self.addEventListener('activate', e=>e.waitUntil((async()=>{
  for(const k of await caches.keys()) if(k.startsWith(family)&&k!==version) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(root))return;
  const u=new URL(e.request.url); u.search=''; u.hash='';
  const target=u.href===root+'index.html'?assets[0]:u.href;
  if(!assets.includes(target))return;
  e.respondWith(caches.open(version).then(async c=>(await c.match(target))||fetch(e.request)));
});
self.addEventListener('message',event=>{
  if(event.data==='live-analytics:release' && event.ports[0])event.ports[0].postMessage(release);
});
