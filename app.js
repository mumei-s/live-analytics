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
$('theme').innerHTML=icon('theme');
const apple=isAppleMobile();
if(apple)document.documentElement.classList.add('apple');
$('home').innerHTML=apple?icon('share')+'<span>ホームに追加</span>':icon('home');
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
const themes={night:'ブラック × ピンク',soft:'低輝度ローズ',ocean:'ミッドナイトブルー'};
function setTheme(k){
 document.documentElement.dataset.theme=k;
 document.querySelector('meta[name=theme-color]').content=getComputedStyle(document.body).getPropertyValue('--bg').trim();
 try{localStorage.setItem('live-analytics:theme',k)}catch{}
}
try{setTheme(localStorage.getItem('live-analytics:theme')||'night')}catch{}
$('theme').onclick=()=>{
 let c=dialog('表示テーマ',`<div class="theme-options">${Object.entries(themes).map(([k,v])=>`<button data-theme="${k}"><i></i>${v}${document.documentElement.dataset.theme===k?'　✓':''}</button>`).join('')}</div>`);
 c.querySelectorAll('button').forEach(b=>b.onclick=()=>{setTheme(b.dataset.theme);$('dialog').close()})
};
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
  revision=await save(next,revision,options);rows=next;
  toast('端末に保存しました');
  if(options?.clearPresets)forgetService();
  if(current==='manage')showManage();
 }finally{saving=false}
}
const labels={new:'配信を記録',edit:'記録を編集',history:'配信履歴',manage:'データ管理',replay:'配信内の動き'};
function showManage(){
 view.innerHTML='<div id="servicepref"></div><div id="manager"></div>';
 servicePanel($('servicepref'),{compact:true});manage($('manager'),{rows,commit})
}
function go(name='dash',id){
 if(!ready&&name!=='dash')return;
 if(saving)return;
 if(view?.isDirty?.()&&!confirm('未保存の入力があります。変更を破棄して移動しますか？'))return;
 cleanup?.();cleanup=null;
 $('dialog').close();
 if(name!=='dash')demo=false;
 current=name;
 const row=rows.find(r=>r.id===id);
 const active=name==='edit'?'new':name==='replay'?'history':name;
 document.querySelectorAll('#nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.go===active?'page':'false'));
 $('main').innerHTML=(name==='dash'?'':`<div class="titlebar"><h1>${labels[name]}</h1>${name==='replay'?'<button data-go="history">履歴に戻る</button>':'<span class="minor">日本時間 · JST</span>'}</div>`)+'<div id="view"></div>';
 view=$('view');
 const ctx={rows,row,go,commit,demo};
 if(name==='new'||name==='edit')editor(view,ctx);
 else if(name==='history')historyList(view,ctx);
 else if(name==='manage')showManage();
 else if(name==='replay'&&row)replay(view,ctx);
 else cleanup=dashboard(view,{...ctx,toggle:()=>{demo=!demo;go()},ready});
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
window.addEventListener('beforeunload',e=>{
 if(saving||view?.isDirty?.()){e.preventDefault();e.returnValue=true}
});
async function start(){
 try{({rows,revision}=await load());ready=true}
 catch(e){
  $('status').hidden=false;$('status').innerHTML='端末内のデータを開けないため書き込みを停止しました。'+esc(e.message)+' <button id="retry">再読み込み</button>';
  $('retry').onclick=()=>location.reload();
 }
 go()
}
start();
$('offline').textContent='端末内保存';
if(location.protocol==='file:')$('offline').textContent='オフライン保存版';
else if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(async reg=>{
  if(reg.installing)reg.installing.addEventListener('statechange',e=>{
   if(e.target.state==='redundant')$('offline').textContent='オフライン準備失敗'
  });
  await navigator.serviceWorker.ready;
  $('offline').textContent='オフライン対応';
 }).catch(()=>{$('offline').textContent='オフライン準備失敗'})
}
