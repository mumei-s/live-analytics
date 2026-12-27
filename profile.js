import {esc,dialog,icon} from './ui.js';

// Preferences and optional public profile remain in this browser; never transmitted automatically.
export const services=['TikTok LIVE','Pococha','17LIVE','YouTube Live','Twitch','ツイキャス','IRIAM','SHOWROOM','Instagram Live','ふわっち','ミクチャ','REALITY','Spoon','ミラティブ','BIGO LIVE','ニコニコ生放送','Palmu','ColorSing','トピア','ピカピカ','サイカラ'];
const storageKey='live-analytics:preferred-service';
let preference='';
const profileKey='live-analytics:local-profile-v1';
let savedProfile=null;
const cleanProfile=(value,max)=>String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max);
try{
 const item=JSON.parse(localStorage.getItem(profileKey)||'null');
 if(item&&typeof item.app==='string'&&typeof item.name==='string'&&typeof item.account==='string')savedProfile={app:cleanProfile(item.app,100),name:cleanProfile(item.name,60),account:cleanProfile(item.account,80)};
}catch{}
const readProfile=app=>savedProfile?.app===app?savedProfile:null;
function writeProfile(value){
 savedProfile=value;
 try{if(value)localStorage.setItem(profileKey,JSON.stringify(value));else localStorage.removeItem(profileKey);return true}catch{return false}
}
try{preference=localStorage.getItem(storageKey)||''}catch{}
export const preferred=()=>preference;
function storeDefault(name){
 if(preference!==name)writeProfile(null);
 preference=name;
 try{
  if(name)localStorage.setItem(storageKey,name);
  else localStorage.removeItem(storageKey);
  return true
 }catch{return false}
}
export function forgetService(){storeDefault('');writeProfile(null)}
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
export function servicePanel(el,{onSelect=()=>{},compact=false,recordCount=0,ready=true,onStart=async()=>recordCount}={}){
 let editing=false,notice='',persisted=true;
 function choose(name){
  persisted=storeDefault(name);
  editing=true;notice='';render();onSelect(name)
 }
 function render(){
  const name=preferred(),initial=readProfile(name),complete=!!initial;
  const form=name&&!compact&&(!complete||editing)?`<form class="profile-setup">
   <div class="profile-fields"><label>配信者名 <small>任意</small><input name="profileName" placeholder="公開している表示名" maxlength="60" autocomplete="off" value="${esc(initial?.name||'')}"></label>
   <label>アカウント名 <small>任意</small><input name="profileAccount" placeholder="@アカウント名" maxlength="80" autocomplete="off" autocapitalize="off" value="${esc(initial?.account||'')}"></label></div>
   <p class="minor">設定はこの端末内のみ。パスワードは入力不要です。</p>
   <button class="primary profile-start" type="submit" ${ready?'':'disabled'}>記録を読み込んで分析開始 ${icon('arrow')}</button>
   <p class="minor">端末内の配信記録を読み込みます。配信実績はCSV取込または手入力に対応し、アプリからの自動取得は行いません。</p>
   <p class="minor" role="status">${esc(notice)}</p>
   </form>`:'';
  el.innerHTML=`<section class="panel profile">
   ${name?`<div class="between"><div><p class="minor">いつもの配信先</p><h2>${esc(name)}</h2>${!compact&&complete&&!editing&&(initial.name||initial.account)?`<p class="profile-identity">${[initial.name,initial.account].filter(Boolean).map(esc).join(' · ')}</p>`:''}</div><button data-pick>変更</button></div>
   ${form}
   ${!compact&&complete&&!editing?`<div class="profile-ready"><p class="minor" role="status">${notice||`端末内の配信記録 ${recordCount}件`}</p>
    ${recordCount===0?'<div class="profile-next"><button type="button" data-go="new">配信を記録</button><button type="button" data-go="manage">CSV取込</button></div>':''}
    <div class="profile-links"><button type="button" class="link-btn" data-edit-profile>プロフィールを編集</button><button type="button" class="link-btn" data-clear-profile>名前を消去</button></div>
    <button type="button" class="creator-launch" data-creator aria-haspopup="dialog">${icon('share')}ツール作成元と共有する${icon('arrow')}</button>
   </div>`:''}
   <div class="between notice-line"><small>${persisted?'端末内に保存':'一時設定'}</small><button data-notice class="link-btn">配信告知を作る ${icon('arrow')}</button></div>`:
   compact?`<div class="between"><h3>いつもの配信先</h3><button data-pick>選択する</button></div>`:
   `<h2>いつもの配信先</h2><p class="muted">配信に使うアプリを選択してください。</p>
   <div class="servicegrid">${services.slice(0,5).map((n,i)=>`<button data-app="${i}">${n}</button>`).join('')}<button data-pick>その他・一覧</button></div>
   <p class="minor">ログイン不要。配信ごとに変更できます。</p>`}</section>`;
  const creator=el.querySelector('[data-creator]');
  if(creator)creator.onclick=()=>creatorDialog(name,readProfile(name)||{});
  const formEl=el.querySelector('.profile-setup');
  if(formEl)formEl.onsubmit=async e=>{
   e.preventDefault();if(!ready||formEl.querySelector('button').disabled)return;
   const button=formEl.querySelector('button'),status=formEl.querySelector('[role=status]');
   button.disabled=true;status.textContent='端末内の記録を確認しています…';
   const ok=writeProfile({app:name,name:cleanProfile(formEl.elements.profileName.value,60),account:cleanProfile(formEl.elements.profileAccount.value,80)});
   try{
    recordCount=await onStart();
    editing=false;notice=ok?(recordCount?('端末内の配信記録 '+recordCount+'件を読み込みました。'):'配信記録はまだありません。記録またはCSV取込から開始してください。'):'保存できなかったため一時設定です。';
    if(el.isConnected)render();
   }catch(error){if(el.isConnected){status.textContent='記録を読み込めませんでした。もう一度お試しください。';button.disabled=false;}}
  };
  const edit=el.querySelector('[data-edit-profile]');if(edit)edit.onclick=()=>{editing=true;render();el.querySelector('[name=profileName]')?.focus()};
  const clear=el.querySelector('[data-clear-profile]');if(clear)clear.onclick=()=>{writeProfile({app:name,name:'',account:''});notice='名前・アカウント名を消去しました。';render()};
  el.querySelector('[data-pick]').onclick=()=>pickService(choose,name);
  el.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>choose(services[+b.dataset.app]));
 }
 render()
}

// This action prepares text only. The sender chooses the chat in their own app.
// No automatic handoff, delivery tracking, or access to recorded sessions.
function creatorDialog(app,identity={}){
 const canShare=typeof navigator.share==='function';
 const content=dialog('プロフィールの共有',`<section class="creator-panel">
  <p>配信先だけでも共有できます。入力する場合は、ご自身の公開プロフィールを使ってください。</p>
  <label>配信者名 <small>任意</small>
   <input name="displayName" placeholder="公開している表示名" maxlength="60" autocomplete="off" spellcheck="false" value="${esc(identity.name||'')}">
  </label>
  <label>アカウント名 <small>任意</small>
   <input name="handle" placeholder="公開しているアカウント名" maxlength="80" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(identity.account||'')}">
  </label>
  <div><h3>共有する内容</h3><p class="share-text" data-profile-preview tabindex="0"></p></div>
  <p class="muted">配信実績や収益は含みません。共有画面で変更した内容は保存しません。プロフィールは端末内に保存されます。</p>
  <div class="creator-steps">
   <p class="minor" data-profile-hint>${canShare?'次の画面で、ツール作成元のチャットを選んで送信してください。':'上の文章をコピーして、ツール作成元のチャットに貼り付けてください。'}</p>
   ${canShare?`<button type="button" class="primary" data-profile-send>${icon('share')}ツール作成元と共有する</button>`:''}
   <button type="button" class="${canShare?'plain':'primary'}" data-profile-copy>文章をコピー</button>
   <p role="status" class="minor"></p>
  </div>
 </section>`);
 const root=content.querySelector('.creator-panel');
 const find=selector=>root.querySelector(selector);
 const send=find('[data-profile-send]'),copy=find('[data-profile-copy]');
 const preview=find('[data-profile-preview]'),status=find('[role=status]');
 const fields=Array.from(root.querySelectorAll('input'));
 const clean=s=>s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim();
 function update(){
  const [name,account]=fields.map(el=>clean(el.value));
  preview.textContent=['配信先　'+clean(app),name&&'配信者名　'+name,account&&'アカウント名　'+account].filter(Boolean).join('\n');
  status.textContent=''
 }
 root.oninput=update;
 update();
 function busy(value){
  for(const el of [...fields,copy,send])if(el)el.disabled=value
 }
 if(send)send.onclick=async()=>{
  if(send.disabled)return;
  status.textContent='';busy(true);
  try{
   await navigator.share({text:preview.textContent});
   status.textContent='共有メニューに渡しました。送信状況は選んだアプリで確認してください。';
  }catch(e){
   status.textContent=e.name==='AbortError'?'共有をキャンセルしました。':'共有メニューを開けませんでした。文章をコピーしてお使いください。'
  }finally{busy(false)}
 };
 copy.onclick=async()=>{
  if(copy.disabled)return;
  busy(true);
  try{
   await navigator.clipboard.writeText(preview.textContent);
   status.textContent='コピーしました。ツール作成元のチャットに貼り付けてください。'
  }catch{
   if(!root.isConnected)return;
   const selection=window.getSelection(),range=document.createRange();
   range.selectNodeContents(preview);selection.removeAllRanges();selection.addRange(range);
   status.textContent='選択した文章を長押し、または右クリックでコピーしてください。'
  }finally{busy(false)}
 };
 content.closest('dialog').addEventListener('close',()=>{
  for(const field of fields)field.value='';
  preview.textContent='';
  root.remove()
 },{once:true})
}
