import {dialog,esc,fmt,icon} from './ui.js';
import {preferred} from './profile.js';
import {cardPhoto,drawCard} from './card.js';

// No identifiers, query parameters or app state in the link.
const publicURL='https://mumei-s.github.io/live-analytics/';
const kinds={link:'ツール',notice:'配信告知',recap:'振り返り'};
const line=s=>String(s??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim();

function overview(data){
 const stats=[['count','配信回数','回'],['unique','延べユニーク','人'],['follows','新規フォロー','人']].map(([k,label,unit])=>{
  const {n,value}=data[k];
  if(n&&n<data.count.value)label+='（'+n+'/'+data.count.value+'件）';
  return {label,value:n?fmt(value)+unit:'未入力'}
 });
 return {mode:'recap',app:line(data.app),headline:'配信の振り返り',
  subline:data.period+(data.filtered?' ・ 絞り込みあり':''),stats};
}

function when(value){
 const [d,t]=value.split('T');
 return t?d.replaceAll('-','/')+' '+t+' 〜（日本時間）':'';
}

export function shareDialog({mode='link',snapshot,demo,current}){
 const c=dialog('共有',`<div class="share-box">
  <div class="share-choices" role="group" aria-label="共有する内容">${Object.entries(kinds).map(([k,v])=>`<button data-share-mode="${k}">${v}</button>`).join('')}</div>
  <div class="share-body"></div></div>`);
 const $=s=>c.querySelector(s);
 const sheet=c.closest('dialog'),body=$('.share-body');
 const choices=c.querySelectorAll('[data-share-mode]');
 const draft={app:line(preferred()),headline:'',date:''};
 let withApp=true,asset='',generation=0,timer,frame;
 function discard(){
  generation++;clearTimeout(timer);cancelAnimationFrame(frame);
  if(asset){
   const href=asset;
   setTimeout(()=>URL.revokeObjectURL(href),30000);asset=''
  }
 }
 sheet.addEventListener('close',discard,{once:true});
 function render(k){
  discard();mode=k;
  choices.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shareMode===mode)));
  if(mode==='recap'&&!snapshot){
   const msg=demo?'デモの架空データは共有できません。':current!=='dash'?'「分析」で共有したい期間を選び、もう一度「共有」を開いてください。':'対象の配信がありません。記録を保存するか、分析の期間や条件を変更してください。';
   body.innerHTML=`<p class="muted">${msg}</p>`;
   return
  }
  const isLink=mode==='link',notice=mode==='notice';
  const share=typeof navigator.share==='function';
  body.innerHTML=`
   ${isLink?`<div class="share-link"><img src="./logo.svg" width="42" height="42" alt=""><div><b>LIVE ANALYTICS</b><p class="minor">配信分析ツール</p></div></div>`:
   notice?`<div class="notice-fields">
   <label>配信先<input name="platform" placeholder="空欄でもOK" maxlength="100" autocomplete="off" value="${esc(draft.app)}"></label>
   <label>開始予定（日本時間）<input type="datetime-local" name="scheduled" value="${esc(draft.date)}"></label>
   <label>ひとこと<input name="headline" placeholder="遊びに来てね！" maxlength="30" autocomplete="off" value="${esc(draft.headline)}"></label>
   </div>`:
   `<p class="minor">分析画面で選んだ期間と条件の集計です。金額やメモは含みません。</p>
   ${snapshot.app?`<label class="include-app"><input type="checkbox" ${withApp?'checked':''}>配信先を表示（${esc(snapshot.app)}）</label>`:''}`}
   ${isLink?'':'<canvas aria-label="共有カードのプレビュー" role="img"></canvas>'}
   <p class="share-text" tabindex="0"></p>
   ${isLink?'<p class="minor">このURLだけを共有します。配信先や記録は含みません。</p>':''}
   <div class="share-actions">
   ${share?`<button class="primary" data-send>${icon('share')}${isLink?'URLを共有':'文章を共有'}</button>`:''}
   <button class="${share?'':'primary'}" data-copy>${isLink?'URLをコピー':'文章をコピー'}</button>
   ${isLink?'':`<button hidden data-file>${icon('share')}画像を共有</button><a hidden data-save-image download="live-analytics-${mode}.png">画像を保存</a>`}
   </div>
   <p class="minor" role="status"></p>`;
  const status=$('[role=status]'),preview=$('.share-text');
  function say(message){status.textContent=message}
  async function send(payload){
   say('');
   try{await navigator.share(payload)}
   catch(e){say(e.name==='AbortError'?'共有をキャンセルしました。':'共有メニューを開けませんでした。コピーまたは保存をお試しください。')}
  }
  if(share)$('[data-send]').onclick=()=>send(isLink?{url:publicURL}:{text:preview.textContent});
  $('[data-copy]').onclick=async()=>{
   try{
    await navigator.clipboard.writeText(preview.textContent);
    say('コピーしました')
   }catch{
    const sel=window.getSelection(),rng=document.createRange();
    rng.selectNodeContents(preview);sel.removeAllRanges();sel.addRange(rng);
    say('選択された内容を長押し、または右クリックでコピーしてください。')
   }
  };
  if(isLink){preview.textContent=publicURL;return}
  const canvas=$('canvas'),save=$('[data-save-image]'),fileBtn=$('[data-file]');
  function update(){
   discard();
   const id=generation;
   fileBtn.hidden=save.hidden=true;save.removeAttribute('href');fileBtn.onclick=null;
   say('');
   let card;
   if(notice){
    draft.app=$('[name=platform]').value;
    draft.headline=$('[name=headline]').value;
    draft.date=$('[name=scheduled]').value;
    card={mode,app:line(draft.app),headline:line(draft.headline)||'遊びに来てね！',subline:when(draft.date),stats:[]}
   }else{
    card=overview(snapshot);
    if(!withApp)card.app=''
   }
   const first=notice?(card.app?card.app+'で配信します！':'配信のお知らせ'):card.headline;
   preview.textContent=[first,notice?'':card.app,card.subline,notice?card.headline:'',
    ...card.stats.map(({label,value})=>label+'　'+value)].filter(Boolean).join('\n');
   const fail=()=>{canvas.hidden=true;say('画像を作れませんでした。文章はそのまま使えます。')};
   frame=requestAnimationFrame(async()=>{
    if(generation!==id)return;
    const photo=await cardPhoto();
    if(generation!==id||!sheet.open)return;
    try{drawCard(canvas,card,photo);canvas.hidden=false}catch{return fail()}
    timer=setTimeout(()=>{
     try{canvas.toBlob(blob=>{
      if(id!==generation||!sheet.open)return;
      if(!blob)return fail();
      asset=URL.createObjectURL(blob);
      save.href=asset;save.hidden=false;
      if(share&&navigator.canShare&&typeof File!=='undefined'){
       try{
        const files=[new File([blob],save.download,{type:'image/png'})];
        if(navigator.canShare({files})){
         fileBtn.hidden=false;fileBtn.onclick=()=>send({files})
        }
       }catch{/* Download and copy still work. */}
      }
     },'image/png')}catch{fail()}
    },180)
   })
  }
  body.oninput=e=>{
   if(e.target.type==='checkbox')withApp=e.target.checked;
   update()
  };
  update()
 }
 choices.forEach(b=>b.onclick=()=>{if(b.dataset.shareMode!==mode)render(b.dataset.shareMode)});
 render(mode)
}
