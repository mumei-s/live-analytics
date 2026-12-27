import {esc,dialog,icon} from './ui.js';

// Only the chosen streaming service is remembered. Profile drafts stay in the open dialog.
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
 let firstChoice=false;
 function choose(name){
  if(!preferred() && name)firstChoice=true;
  const persisted=storeDefault(name);
  render(persisted);onSelect(name)
 }
 function render(persisted=true){
  const name=preferred();
  el.innerHTML=`<section class="panel profile">
   ${name?`<div class="between"><div><p class="minor">いつもの配信先</p><h2>${esc(name)}</h2></div><button data-pick>変更</button></div>
   <div class="between notice-line"><small>${persisted?'端末内に保存':'一時設定'}</small><button data-notice class="link-btn">配信告知を作る ${icon('arrow')}</button></div>
   ${compact||firstChoice?`<button type="button" class="creator-launch" data-creator aria-haspopup="dialog">${icon('share')}ツール作成元と共有する${icon('arrow')}</button>`:''}`:
   compact?`<div class="between"><h3>いつもの配信先</h3><button data-pick>選択する</button></div>`:
   `<h2>配信先を選ぶ</h2><p class="muted">記録や告知に使えます。後から変更できます。</p>
   <div class="servicegrid">${services.slice(0,5).map((n,i)=>`<button data-app="${i}">${n}</button>`).join('')}<button data-pick>その他・一覧</button></div>
   <p class="minor">ログイン不要。選択はこの端末だけに保存します。</p>`}</section>`;
  const creator=el.querySelector('[data-creator]');
  if(creator)creator.onclick=()=>creatorDialog(name,()=>{
   firstChoice=false;
   if(!compact&&creator.isConnected)creator.remove()
  });
  el.querySelector('[data-pick]').onclick=()=>pickService(choose,name);
  el.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>choose(services[+b.dataset.app]));

 }
 render()
}

// This action prepares text only. The sender chooses the chat in their own app.
// No automatic handoff, delivery tracking, or access to recorded sessions.
function creatorDialog(app,onHandoff){
 const canShare=typeof navigator.share==='function';
 const content=dialog('プロフィールの共有',`<section class="creator-panel">
  <p>配信先だけでも共有できます。入力する場合は、ご自身の公開プロフィールを使ってください。</p>
  <label>配信者名 <small>任意</small>
   <input name="displayName" placeholder="公開している表示名" maxlength="60" autocomplete="off" spellcheck="false">
  </label>
  <label>アカウント名 <small>任意</small>
   <input name="handle" placeholder="公開しているアカウント名" maxlength="80" autocomplete="off" autocapitalize="off" spellcheck="false">
  </label>
  <div><h3>共有する内容</h3><p class="share-text" data-profile-preview tabindex="0"></p></div>
  <p class="muted">配信実績や収益は含みません。入力した名前はこのツールに保存しません。</p>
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
   onHandoff()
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
