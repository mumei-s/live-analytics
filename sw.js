// Restrict every cache operation and fetch to this application.
const root = self.registration.scope;
const family = 'live-analytics::'+root+'::';
const version = family+'1.1.0';
const assets = ['./','app.js','themes.js','themes.css','sharing.js','sharing.css','card.js','profile.js','style.css','entry.js','entry.css','metrics.js','data.js',
  'manage.js','manage.css','heat.js','heat.css','replay.js','replay.css','charts.js','dashboard.js','ui.js','manifest.webmanifest',
  'apple-touch-icon.png','icon-192.png','icon-512.png','logo.svg'].map(v=>new URL(v,root).href);
self.addEventListener('install', e=>e.waitUntil((async()=>{
  const c=await caches.open(version);
  const policy=self.registration.active?'no-cache':'force-cache';
  await c.addAll(assets.map(u=>new Request(u,{cache:policy})));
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
