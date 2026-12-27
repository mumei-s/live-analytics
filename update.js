// A one-shot recovery route outside the installed app's cache list.
// Older workers ignore the query string for index.html, so a ?v= link
// alone cannot leave their cached document. No storage is cleared.
const scope=new URL('./',location.href).href;
const script=new URL('sw.js',scope).href;
const sw=navigator.serviceWorker;
const openApp=()=>location.replace(scope+(['#demo','#bars'].includes(location.hash)?location.hash:''));
const $=id=>document.getElementById(id);
$('retry').onclick=()=>location.reload();

function waitForActivation(worker){
 return new Promise((resolve,reject)=>{
  function changed(){
   if(worker.state==='activated')resolve();
   else if(worker.state==='redundant')reject(new Error('Installation failed'));
   else return;
   worker.removeEventListener('statechange',changed)
  }
  worker.addEventListener('statechange',changed);
  changed()
 })
}

async function install(){
 if(!sw)return;
 let reg=await sw.getRegistration(scope);
 if(!reg||reg.scope!==scope||reg.active?.scriptURL!==script){
  reg=await sw.register(script,{scope,updateViaCache:'none'})
 }else if(!reg.installing){
  try{await reg.update()}
  catch(error){
   // A failed revalidation may still leave this exact release active.
   if(!reg.active||reg.active.state!=='activated'||
      await workerVersion(reg.active)!==document.documentElement.dataset.release)throw error
  }
 }
 const worker=reg.installing||reg.waiting||reg.active;
 if(!worker||worker.scriptURL!==script)throw new Error('Wrong scope');
 await waitForActivation(worker);
 // The newly activated worker has already claimed its scope. Confirm it is
 // running the new cache protocol before navigating away from this page.
 await workerVersion(worker)
}

function workerVersion(worker){
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel();
  const timeout=setTimeout(()=>{channel.port1.close();reject(new Error('No response'))},4500);
  channel.port1.onmessage=event=>{
   clearTimeout(timeout);channel.port1.close();
   if(typeof event.data==='string' && /^\d+\.\d+\.\d+$/.test(event.data))resolve(event.data);
   else reject(new Error('Invalid release'))
  };
  worker.postMessage('live-analytics:release',[channel.port2])
 })
}

let deadline;
const timeout=new Promise((_,reject)=>{
 deadline=setTimeout(()=>reject(new Error('Update timed out')),35000)
});
Promise.race([install(),timeout]).then(openApp,()=>{
 $('state').textContent='更新を確認できませんでした';
 $('detail').textContent='記録は消えていません。接続を確認してから再試行してください。';
 $('actions').hidden=false
}).finally(()=>clearTimeout(deadline))
