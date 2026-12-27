import {drawDisc} from './disc.js';
import {gleam} from './card.js';
// 配信明細や端末設定の記録は参照せず、選択された集計だけを画像化する。
import {dialog,icon,fmt} from './ui.js';

const clean=s=>String(s??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim();
const number=x=>x>0 && x<1e-6?String(x):fmt(x);
function percent(x){
  if(!Number.isFinite(x))return '—';
  if(x>0 && x<0.01)return '<0.01%';
  if(x>99.99 && x<100)return '>99.99%';
  return x.toLocaleString('ja-JP',{maximumFractionDigits:2})+'%';
}

function draw(canvas,{title,period,unit,total,n,size,segments}){
  canvas.width=1200;
  canvas.height=630;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('canvas');
  const css=getComputedStyle(document.documentElement);
  const theme=(key,fallback)=>css.getPropertyValue('--'+key).trim()||fallback;
  const ink=theme('text','#251b21'),bg=theme('panel','#fff'),muted=theme('muted','#685b62');
  const accent=theme('pink','#b52e62'),divider=theme('border','#ded6d9');
  const family='-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,"Hiragino Sans","Yu Gothic","Noto Sans CJK JP",sans-serif';
  const serif=theme('serif','Georgia,"Times New Roman","Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif');
  const font=(px,weight,face=family)=>{ctx.font=weight+' '+px+'px '+face;};
  const width=text=>ctx.measureText(text).width;
  function label(text,x,y,space,px,fill=ink,align='left',weight=700,face=family){
    font(px,weight,face);
    const len=width(text);
    if(len>space)font(Math.max(20,Math.floor(px*space/len)),weight,face);
    ctx.fillStyle=fill;ctx.textAlign=align;
    ctx.fillText(text,x,y,space);
  }
  function line(x,y,dx,dy,paint,weight){
    ctx.strokeStyle=paint;ctx.lineWidth=weight;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.stroke();
  }
  ctx.textBaseline='middle';
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,1200,630);
  // Keep the glow on the chart side, leaving the numerical columns clear.
  for(const [x,y,hue] of [[109,457,'#ff5b9e'],[311,333,'#9872ff']]){
    const glow=ctx.createRadialGradient(x,y,0,x,y,240);
    glow.addColorStop(0,hue+'49');glow.addColorStop(1,hue+'00');
    ctx.fillStyle=glow;ctx.fillRect(x-240,y-240,480,480);
  }
  label('LIVE ANALYTICS',52,54,380,38,accent,'left',600,serif);
  label(clean(period),1148,52,686,27,muted,'right',500);
  const trail=ctx.createLinearGradient(52,0,1148,0);
  trail.addColorStop(0,accent);trail.addColorStop(.34,'#fa579d');
  trail.addColorStop(.58,'#b596fb');trail.addColorStop(1,divider);
  line(52,91,1096,0,trail,2);
  gleam(ctx,429,91,18,'#ff5494');
  gleam(ctx,466,91,7,'#b596fb');
  label(clean(title),52,151,745,52,ink,'left',700,serif);
  label('有効 '+fmt(n)+' / '+fmt(size)+'配信',1148,153,312,26,muted,'right',500);

  const cx=256,cy=391,tau=2*Math.PI;
  drawDisc(ctx,cx,371,207,segments);
  gleam(ctx,86,263,21,'#b596fb');
  gleam(ctx,59,291,8,'#ff5494');
  gleam(ctx,427,475,15,'#ff5494');
  const count=title==='視聴者の内訳'?'延べ':'合計';
  label(count+'  '+number(total)+' '+clean(unit),cx,589,415,32,ink,'center',600);
  const step=Math.min(109,390/segments.length);
  const first=cy-(segments.length-1)*step/2;
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'grapheme'}):null;
  let shortened=false;
  function legend(text,y){
    font(23,650);
    if(width(text)<=245){label(text,542,y,245,30,ink,'left',600);return;}
    const letters=segmenter?[...segmenter.segment(text)].map(part=>part.segment):Array.from(text);
    const lines=['',''];
    let i=0;
    for(const glyph of letters){
      if(width(lines[i]+glyph)>245){
        if(i===1){
          const end=segmenter?[...segmenter.segment(lines[1])].map(p=>p.segment):Array.from(lines[1]);
          while(end.length && width(end.join('')+'…')>245)end.pop();
          lines[1]=end.join('')+'…';shortened=true;break;
        }
        i=1;
      }
      lines[i]+=glyph;
    }
    lines.forEach((s,j)=>label(s,542,y-13+j*26,245,23,ink,'left',600));
  }
  segments.forEach((s,i)=>{
    const y=first+step*i;
    if(i)line(505,y-step/2,643,0,divider,1.5);
    const dot=ctx.createRadialGradient(511,y-4,0,515,y,11);
    dot.addColorStop(0,'#fff');dot.addColorStop(.48,s.color);
    dot.addColorStop(.87,s.color);dot.addColorStop(1,muted);
    ctx.beginPath();ctx.arc(515,y,11,0,tau);ctx.fillStyle=dot;ctx.fill();
    legend(clean(s.label),y);
    const text=s.value==null?'未入力':number(s.value)+clean(unit);
    label(text,975,y,166,27,muted,'right',500);
    label(s.value==null?'—':percent(s.percent),1148,y+2,149,segments.length>4?38:45,ink,'right',400,serif);
  });
  return shortened;
}

export function openRingCard({title,period,unit,total,n,size,segments}){
  const c=dialog('円グラフを共有',`<div class="share-body" data-ring-card>
    <p>画像には項目名・期間・実数・割合が含まれます。金額や公開したくない名前がないか、プレビューで確認してください。</p>
    <canvas role="img" aria-label="円グラフのプレビュー"></canvas>
    <p class="minor" data-ring-short hidden>長い項目名は末尾を省略しています。</p>
    <div class="share-actions">
      <button class="primary" type="button" data-file data-ring-send hidden>${icon('share')}画像を共有</button>
      <a data-save-image data-ring-save download="live-analytics-composition.png" hidden>画像を保存</a>
    </div>
    <p class="minor" role="status" aria-live="polite">画像を準備しています…</p>
  </div>`);
  const canvas=c.querySelector('canvas'),save=c.querySelector('[data-ring-save]');
  const button=c.querySelector('[data-ring-send]'),sheet=c.closest('dialog');
  const msg=c.querySelector('[role=status]');
  let url='',disposed=false;
  function fail(){msg.textContent='画像を作成できませんでした。画面を閉じてもう一度お試しください。';}
  function release(){
    // 直前の画面を閉じたイベントが、新しいプレビューの表示後に届く場合がある。
    if(sheet.open && canvas.isConnected)return;
    sheet.removeEventListener('close',release);
    disposed=true;
    button.onclick=null;
    save.removeAttribute('href');
    canvas.width=0;
    if(url)setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  sheet.addEventListener('close',release);
  try{
    c.querySelector('[data-ring-short]').hidden=!draw(canvas,{title,period,unit,total,n,size,segments});
    canvas.setAttribute('aria-label',[clean(title),clean(period),'合計 '+number(total)+clean(unit),
      '有効 '+n+' / '+size+'配信',...segments.map(s=>clean(s.label)+' '+(s.value==null?'未入力':number(s.value)+clean(unit)+' '+percent(s.percent)))].join('、'));
    canvas.toBlob(blob=>{
      if(disposed || !canvas.isConnected || !sheet.open)return;
      if(!blob)return fail();
      try{url=URL.createObjectURL(blob);}catch{return fail();}
      save.href=url;save.hidden=false;
      save.style.gridColumn='1/-1';
      msg.textContent='画像を保存してから、端末の共有機能を使えます。';
      if(typeof navigator.share!=='function'||typeof File==='undefined')return;
      let files;
      try{
        files=[new File([blob],save.download,{type:'image/png'})];
        if(navigator.canShare && !navigator.canShare({files}))return;
      }catch{return;}
      button.hidden=false;save.style.gridColumn='';msg.textContent='';
      button.onclick=async()=>{
        button.disabled=true;msg.textContent='';
        try{
          await navigator.share({files});
          msg.textContent='端末の共有機能に画像を渡しました。送信の完了は共有先で確認してください。';
        }catch(error){
          msg.textContent=error?.name==='AbortError'?'共有をキャンセルしました。':'共有メニューを開けませんでした。画像を保存してお使いください。';
        }finally{button.disabled=false;}
      };
    },'image/png');
  }catch{fail();}
}
