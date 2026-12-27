// Intersection-based animation control. No polling or animation loop in JS.
const targets='.cover,#trend,#mix,#rank,#scatter,#heat,.rp-main,.deeper,.section-title,.preview-rail';
const key='live-analytics:motion';
const system=matchMedia('(prefers-reduced-motion: reduce)');
let preference='auto';
try{
 const saved=localStorage.getItem(key);
 if(['on','off'].includes(saved))preference=saved
}catch{}
let sync;
export function lightPicker(container){
 const select=container.querySelector('[data-motion-select]');
 select.value=preference;
 select.onchange=()=>{
  preference=select.value;
  try{localStorage.setItem(key,preference)}catch{}
  sync()
 }
}
export function initLights(){
 const root=document.documentElement;
 const main=document.getElementById('main');
 const watched=new Set();
 const observer='IntersectionObserver' in window?new IntersectionObserver(entries=>{
  for(const e of entries)if(watched.has(e.target))e.target.classList.toggle('in-light',e.isIntersecting)
 }):null;
 function watch(){
  for(const n of watched)if(!n.isConnected){
   observer?.unobserve(n);watched.delete(n)
  }
  main.querySelectorAll(targets).forEach(n=>{
   if(watched.has(n))return;
   watched.add(n);
   if(observer)observer.observe(n);else n.classList.add('in-light')
  })
 }
 const changes=new MutationObserver(records=>{
  // Never rescan when a pointer action replaces a chart reading or tooltip.
  if(records.some(({target})=>target===main||['view','results','session'].includes(target.id)))watch()
 });
 sync=()=>{
  const on=preference==='on'||(preference==='auto'&&!system.matches);
  const running=on&&!document.hidden;
  root.dataset.motion=running?'on':'off';
  if(running){
   watch();
   changes.observe(main,{childList:true,subtree:true})
  }else{
   changes.disconnect();
   observer?.disconnect();
   watched.forEach(n=>n.classList.remove('in-light'));
   watched.clear()
  }
 };
 document.addEventListener('visibilitychange',sync);
 if(system.addEventListener)system.addEventListener('change',sync);else system.addListener(sync);
 sync()
}
