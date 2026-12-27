import {esc,dialog,icon} from './ui.js';

// An explicitly chosen default for the next manual entry. No network or account identity.
export const services=['TikTok LIVE','Pococha','17LIVE','YouTube Live','Twitch','ツイキャス','IRIAM','SHOWROOM','Instagram Live','ふわっち','ミクチャ','REALITY','Spoon','ミラティブ','BIGO LIVE','ニコニコ生放送','Palmu','ColorSing','トピア','ピカピカ','サイカラ'];
const storageKey='live-analytics:preferred-service';
let preference='';
try{preference=localStorage.getItem(storageKey)||''}catch{}
export const preferred=()=>preference;
function storeDefault(name){
 preference=name;
 try{
  if(name)localStorage.setItem(storageKey,name);
  else localStorage.removeItem(storageKey);
  return true
 }catch{return false}
}
export function forgetService(){storeDefault('')}
export function pickService(onChoose,current=''){
 const c=dialog('配信アプリを選択',`<p class="muted">記録と告知に使う配信先です。配信ごとに変更できます。</p>
 <div class="servicegrid all">${services.map((name,i)=>`<button data-app="${i}" aria-pressed="${name===current}">${name}</button>`).join('')}</div>
 <form class="customservice"><label>その他の配信アプリ<input type="text" maxlength="100" required placeholder="アプリ名だけを入力" autocomplete="off"></label><button>設定</button></form>
 <div class="between"><button class="plain" data-skip>未定・設定しない</button><button class="plain" data-cancel>キャンセル</button></div>
 <p class="minor">この端末にだけ保存します。ログインは不要です。</p>`);
 function choose(s){c.closest('dialog').close();onChoose(s)}
 c.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>choose(services[+b.dataset.app]));
 c.querySelector('[data-skip]').onclick=()=>choose('');
 c.querySelector('[data-cancel]').onclick=()=>c.closest('dialog').close();
 c.querySelector('form').onsubmit=e=>{
  e.preventDefault();const v=c.querySelector('input').value.trim();if(!v)return;
  if(/[@＠]|https?:\/\/|(?:\d[- ()]?){10,}/i.test(v)){
   const input=c.querySelector('input');
   input.setCustomValidity('アカウント名・URL・連絡先は含めず、アプリ名だけを入力してください。');
   input.oninput=()=>input.setCustomValidity('');input.reportValidity();return
  }
  choose(v)
 }
}
export function servicePanel(el,{onSelect=()=>{},compact=false}={}){
 function choose(name){
  const persisted=storeDefault(name);
  render(persisted);onSelect(name)
 }
 function render(persisted=true){
  const name=preferred();
  el.innerHTML=`<section class="panel profile">
   ${name?`<div class="between"><div><p class="minor">いつもの配信先</p><h2>${esc(name)}</h2></div><button data-pick>変更</button></div>
   <div class="between notice-line"><small>${persisted?'この端末だけに設定':'この画面を閉じるまで有効'}</small><button data-notice class="link-btn">配信告知を作る ${icon('arrow')}</button></div>`:
   compact?`<div class="between"><h3>いつもの配信先</h3><button data-pick>選択する</button></div>`:
   `<h2>配信先を選ぶ</h2><p class="muted">記録や告知に使えます。後から変更できます。</p>
   <div class="servicegrid">${services.slice(0,5).map((n,i)=>`<button data-app="${i}">${n}</button>`).join('')}<button data-pick>その他・一覧</button></div>
   <p class="minor">ログイン不要。選択はこの端末だけに保存します。</p>`}</section>`;
  el.querySelector('[data-pick]').onclick=()=>pickService(choose,name);
  el.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>choose(services[+b.dataset.app]));

 }
 render()
}
