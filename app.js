import {initLights} from './lights.js';
import {NETA_PREFIX,consumeNeta} from './neta.js';
import {initThemes} from './themes.js';
import {shareDialog} from './sharing.js';
import {servicePanel,forgetService} from './profile.js';
import {load,save,isAppleMobile} from './data.js';
import {editor,historyList} from './entry.js';
import {manage} from './manage.js';
import {dashboard} from './dashboard.js';
import {replay} from './replay.js';
import {icon,esc,dialog,definitions} from './ui.js';

const $=id=>document.getElementById(id);
const nav=[['dash','分析'],['new','記録'],['history','履歴'],['manage','データ']];
$('nav').innerHTML=nav.map(([k,t])=>`<button data-go="${k}">${icon(k)}${t}</button>`).join('');
$('theme').innerHTML='<svg class="ico" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 13C3 5 10 1 17 4c6 2 6 10 1 10h-3c-2 0-2 2-1 3.3 1.3 2-.2 4-2.6 3.7C6.5 21 3 17.7 3 13Z" stroke="currentColor" stroke-width="1.6"/><circle cx="7.8" cy="14.5" r="1.65" fill="var(--warn)"/><circle cx="8.6" cy="9.8" r="1.65" fill="var(--green)"/><circle cx="13" cy="7.6" r="1.65" fill="var(--blue)"/><circle cx="17.2" cy="9.45" r="1.65" fill="var(--pink)"/></svg>';
let snapshot=null;
$('share').innerHTML=icon('share')+'<span>共有</span>';
$('share').onclick=()=>shareDialog({snapshot,demo,current});
document.addEventListener('click',e=>{
 if(e.target.closest('[data-notice]'))shareDialog({mode:'notice',snapshot,demo,current});
 if(e.target.closest('[data-share-results]')&&snapshot&&!demo)shareDialog({mode:'recap',snapshot,demo,current})
});
const apple=isAppleMobile();
if(apple)document.documentElement.classList.add('apple');
$('home').innerHTML=icon('install')+'<span>ホームに追加</span>';
function displayMode(){
 const standalone=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
 $('home').hidden=standalone;
}
displayMode();window.addEventListener('pageshow',displayMode);
$('close').onclick=()=>$('dialog').close();
$('help').onclick=definitions;
let install;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e});
window.addEventListener('appinstalled',()=>{install=null;toast('ホーム画面に追加しました')});
$('home').onclick=async()=>{
 if(apple){
  dialog('ホーム画面に追加',`<div class="apple-guide"><p>iPhone・iPad の Safari でこのページを開きます。</p>
   <ol><li>ページメニュー、または ${icon('share')} <b>共有</b> をタップ。</li>
   <li>一覧から <b>ホーム画面に追加</b> を選択。見つからない場合は、下の「アクションを編集」から追加できます。</li>
   <li>「ウェブアプリとして開く」がある場合はオンにして、<b>追加</b> をタップ。</li></ol>
   <p class="muted">最初にホーム画面から開いたときも、画面下の「オフライン対応」が表示されるまでオンラインでお待ちください。</p>
   <p class="muted">Safariとホーム画面で記録が分かれる場合があります。移行前に「データ」でJSONを保存し、ホーム画面から開いた後に復元してください。</p>
  </div>`);return
 }
 if(install){const e=install;install=null;await e.prompt();return}
 dialog('ホーム画面に追加',`<dl class="glossary">${location.protocol==='file:'?'<dd>保存版はファイルから開いています。ホーム画面への追加にはWeb公開版を使ってください。</dd>':''}
 <dt>iPhone・iPad</dt><dd>Safariの共有メニューから「ホーム画面に追加」を選びます。</dd>
 <dt>Android</dt><dd>ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選びます。</dd>
 <dt>パソコン</dt><dd>アドレスバーのインストールアイコン、またはブラウザのメニューを確認してください。</dd>
 <dt>端末内の記録</dt><dd>ブラウザや起動方法を変えると、保存場所が変わることがあります。先に「データ」でJSONを保存してください。</dd></dl>`)
};
initLights();
initThemes();
let timer;
export function toast(msg){
 clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;
 timer=setTimeout(()=>$('toast').hidden=true,2700)
}
let rows=[],revision,ready=false,saving=false,demo=false,view,cleanup,current='dash';
async function commit(next,options){
 if(!ready||saving||demo)throw Error('この状態では保存できません。');
 saving=true;
 try{
  revision=await save(next,revision,options);rows=next;consumeNeta(rows);
  toast('端末に保存しました');
  if(options?.clearPresets)forgetService();
  if(current==='manage')showManage();
 }finally{saving=false}
}
async function readAnalysisRecords(){
 if(saving)throw Error('保存中です。');
 const loaded=await load();
 const changed=revision!==loaded.revision;
 rows=loaded.rows;revision=loaded.revision;
 if(changed)setTimeout(()=>{if(current==='dash'&&!demo)go('dash')},0);
 return rows.length
}
const labels={new:'配信を記録',edit:'記録を編集',history:'配信履歴',manage:'データ管理',replay:'配信内の動き'};
function showManage(){
 view.innerHTML='<div id="servicepref"></div><div id="manager"></div>';
 servicePanel($('servicepref'),{compact:true});manage($('manager'),{rows,commit})
}
function go(name='dash',id,bars=false){
 if(!ready&&name!=='dash')return;
 if(saving)return;
 if(view?.isDirty?.()&&!confirm('未保存の入力があります。変更を破棄して移動しますか？'))return;
 cleanup?.();cleanup=null;
 $('dialog').close();
 if(name!=='dash')demo=false;
 current=name;snapshot=null;
 $('main').dataset.page=name;
 const row=rows.find(r=>r.id===id);
 const active=name==='edit'?'new':name==='replay'?'history':name;
 document.querySelectorAll('#nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.go===active?'page':'false'));
 $('main').innerHTML=(name==='dash'?'':`<div class="titlebar section-title"><h1>${labels[name]}</h1>${name==='replay'?'<button data-go="history">履歴に戻る</button>':'<span class="minor">日本時間 · JST</span>'}</div>`)+'<div id="view"></div>';
 view=$('view');
 const ctx={rows,row,go,commit,demo};
 if(name==='new'||name==='edit')editor(view,ctx);
 else if(name==='history')historyList(view,ctx);
 else if(name==='manage')showManage();
 else if(name==='replay'&&row)replay(view,ctx);
 else cleanup=dashboard(view,{...ctx,bars,toggle:()=>{demo=!demo;go()},ready,onStart:readAnalysisRecords,onSummary:value=>{snapshot=value}});
 window.scrollTo(0,0)
}
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-go]');
 if(!btn)return;
 const target=btn.dataset.go;
 if(current===target&&target==='new')return;
 if(target==='dash')demo=false;
 go(target)
});
window.addEventListener('storage',e=>{if(e.key===null||e.key.startsWith(NETA_PREFIX))view?.refreshNeta?.()});
window.addEventListener('beforeunload',e=>{
 if(saving||view?.isDirty?.()){e.preventDefault();e.returnValue=true}
});
async function start(){
 try{({rows,revision}=await load());ready=true}
 catch(e){
  $('status').hidden=false;$('status').innerHTML='端末内のデータを開けないため書き込みを停止しました。'+esc(e.message)+' <button id="retry">再読み込み</button>';
  $('retry').onclick=()=>location.reload();
 }
 // The demo link is a one-time view. A reload must return to real data.
 const bars=location.hash==='#bars';
 if(bars||location.hash==='#demo'){
  demo=true;
  history.replaceState(history.state,'',location.pathname+location.search)
 }
 go('dash',null,bars)
}
start();
$('offline').textContent='端末内保存';
if(location.protocol==='file:')$('offline').textContent='オフライン保存版';
else if('serviceWorker' in navigator){
 // An old tab may still contain an unsaved draft. Offer the new version
 // without reloading that tab or making periodic checks.
 if(navigator.serviceWorker.controller)navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(navigator.serviceWorker.controller)$('revised').hidden=false
 });
 navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(async reg=>{
  if(reg.installing)reg.installing.addEventListener('statechange',e=>{
   if(e.target.state==='redundant')$('offline').textContent='オフライン準備失敗'
  });
  await navigator.serviceWorker.ready;
  $('offline').textContent='オフライン対応';
 }).catch(()=>{$('offline').textContent='オフライン準備失敗'})
}

function canLeaveForUpdate(){
 if(saving || view?.isDirty?.()){
  toast('更新の前に、入力中の配信を保存してください。');return false
 }
 if(current==='manage'&&view.querySelector('.mg-import:not([hidden])')){
  toast('取り込みを完了するか、キャンセルしてから更新してください。');return false
 }
 return true
}
$('open-new').onclick=()=>{if(canLeaveForUpdate())location.reload()};
$('check-version').onclick=()=>{
 if(!canLeaveForUpdate())return;
 if(!navigator.onLine){toast('オンラインで更新を確認してください。');return}
 location.assign('./update.html')
};
