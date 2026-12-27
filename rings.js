import {breakdown} from './breakdown.js';
import {metric} from './metrics.js';
import {fmt,esc,opt,dialog,icon,dateLabel,unitName,units,metricNames} from './ui.js';
import {openRingCard} from './ring-card.js';

const dimensions={audience:'視聴者',kind:'企画',slot:'時間帯',weekday:'曜日',app:'アプリ'};
const keys=['follows','hours','count','unique','fresh','comments','gifts','amount','received'];
const show=value=>value>0&&value<1e-6?String(value):fmt(value);
const pct=value=>value==null?'—':value>0&&value<.01?'0.01%未満':value<100&&value>99.99?'99.99%超':fmt(value)+'%';
const pctLabel=value=>{
 const text=pct(value);
 return text.endsWith('%')?`<b>${text.slice(0,-1)}<span>%</span></b>`:`<b class="mix-limit">${text}</b>`
};
const change=v=>v!=null&&Math.abs(v)<1e-10?'0 pt':v==null?'—':(v>0?'+':v<0?'−':'')+(v!==0&&Math.abs(v)<.01?'0.01未満':fmt(Math.abs(v)))+' pt';
const periodText=p=>p?.from?p.from.replaceAll('-','/')+' – '+p.to.replaceAll('-','/'):'全期間';

// Use exact arc lengths. A small optical gap on either side of a boundary
// shrinks with tiny slices. Selection is marked outside the equal-width arcs.
function sector(angle,fraction,i){
 if(!(fraction>0))return '';
 const start=angle*Math.PI*2,end=(angle+fraction)*Math.PI*2;
 const gap=fraction>=1?0:Math.min(.04,.0028/fraction);
 function arc(radius,attrs){
  const point=t=>(100+radius*Math.sin(t))+' '+(100-radius*Math.cos(t));
  if(fraction>=1)return `<circle ${attrs} cx="100" cy="100" r="${radius}"/>`;
  return `<path ${attrs} d="M${point(start)} A${radius} ${radius} 0 ${fraction>.5?1:0} 1 ${point(end)}" pathLength="1" stroke-dasharray="${1-2*gap} 1" stroke-dashoffset="-${gap}"/>`
 }
 const color=`<defs><linearGradient id="mix-tone-${i}" class="mix-s${i}" gradientUnits="userSpaceOnUse" x1="28" y1="10" x2="135" y2="184">
   <stop/><stop offset=".56"/><stop offset="1"/>
  </linearGradient></defs>`;
 return color + arc(80,`data-sector="${i}" class="mix-s${i}" stroke="url(#mix-tone-${i})"`)
   + arc(99,`class="mix-track mix-s${i}"`)
}

function drill(part,unit,openRow,audience,group){
 const content=dialog(part.label,`<p class="muted">${metricNames[part.metricKey]} · 有効 ${part.n}/${part.size}配信</p><div class="dlist"></div><div class="between mix-pager"></div>`);
 const host=content.querySelector('.dlist'),pager=content.querySelector('.mix-pager');
 const size=20,list=part.rows.slice().sort((a,b)=>b.start.localeCompare(a.start));
 function draw(page){
  const rows=list.slice(page*size,(page+1)*size);
  host.innerHTML=rows.map(row=>{
   const measured=!audience||metric(row,'newShare')!=null;
   const v=metric(row,part.metricKey);
   const what=group==='app'?row.app:row.kind;
   return `<button><span>${dateLabel(row.start)}<small>${esc(what||'未分類')} · ${esc(row.title||'タイトルなし')}</small></span><b>${!measured?'対象外':v==null?'未入力':show(v)+' '+esc(unit)}</b></button>`
  }).join('');
  host.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{content.closest('dialog').close();openRow(rows[i])});
  if(list.length>size){
   pager.innerHTML=`<button ${page===0?'disabled':''}>前へ</button>${page+1} / ${Math.ceil(list.length/size)}<button ${(page+1)*size>=list.length?'disabled':''}>次へ</button>`;
   const [prev,next]=pager.querySelectorAll('button');
   prev.onclick=()=>draw(page-1);next.onclick=()=>draw(page+1);
   content.closest('dialog').scrollTop=0
  }
 }
 draw(0)
}

export function mountRing(el,ctx,state,openRow,demo){
 const currencies=units(ctx.rows);
 el.innerHTML=`<div class="between mix-title"><h2>構成比</h2>${demo?'':`<button class="link-btn" data-ring-save-open hidden>${icon('share')}円グラフを共有</button>`}</div>
 <div class="mix-fields"><select aria-label="内訳の分類" data-mix-group>${Object.entries(dimensions).map(([id,name])=>opt(id,id==='audience'?'新規・リピーター':name+'別',state.group)).join('')}</select>
 <select aria-label="内訳の指標" data-mix-key>${keys.map(k=>opt(k,metricNames[k],state.key)).join('')}</select>
 <select aria-label="円グラフのギフト単位" data-mix-unit hidden></select></div>
 <div data-mix-body></div>`;
 const $=s=>el.querySelector(s),group=$('[data-mix-group]'),key=$('[data-mix-key]'),unit=$('[data-mix-unit]'),body=$('[data-mix-body]'),save=$('[data-ring-save-open]');
 const span=periodText(ctx.period)+(ctx.filtered?' ・ 絞り込みあり':'');
 function paint(){
  const audience=state.group==='audience',amount=!audience&&state.key==='amount';
  const mixed=amount&&currencies.length>1;
  key.hidden=audience;
  unit.hidden=!mixed;
  if(save){save.hidden=true;save.onclick=null}
  if(mixed){
   if(!currencies.includes(state.unit))state.unit='';
   unit.innerHTML=opt('','単位を選択',state.unit)+currencies.map(v=>opt(v,v,state.unit)).join('');
   if(!state.unit){
    body.innerHTML='<p class="no-value">ギフトの単位が混在しています。単位を選ぶと、その単位の配信だけを表示します。</p>';
    return
   }
  }
  const u=amount?(mixed?state.unit:currencies[0]||''):'';
  const label=audience?'視聴者の内訳':dimensions[state.group]+'別の'+metricNames[state.key];
  const suffix=audience?'人':unitName(state.key,u);
  const {total,n,size,segments}=breakdown(ctx.rows,{group:state.group,key:state.key,unit:u,previousRows:ctx.prior?ctx.oldRows:null});
  const valid=`有効 ${n}/${size}配信${mixed?'（'+esc(u)+'）':''}`;
  const chartable=total>0;
  let angle=0;
  const routes=segments.map(({percent},i)=>{
   const p=(percent||0)/100,shape=sector(angle,p,i);
   angle+=p;return shape
  }).join('');
  const full=show(total);
  const number=full.length>10 ? total.toLocaleString('ja-JP',{notation:'compact',maximumFractionDigits:2}) : full;
  const hint=audience?'両方に記録があり、合計が1人以上の配信を集計。配信をまたぐ個人の重複は不明です。':
   state.group==='slot'?'開始時刻で3時間ごとに分類（日本時間）。':state.group==='weekday'?'配信開始日の曜日で分類（日本時間）。':'';
  body.innerHTML=`<p class="mix-caption minor"><span>${esc(label)}</span><span>${valid}</span></p>
   ${chartable?`<div class="mix-plot"><div class="mix-wheel">
     <svg viewBox="-2 -2 204 204" role="img" aria-label="${esc(label)}の円グラフ。項目を選ぶと詳細を確認できます。">${routes}</svg>
     <div class="mix-total"><small>${audience?'延べ人数':'合計'}</small><strong data-ring-total title="${full}" style="--mix-size:${Math.min(21,110/number.length)}cqi">${number}</strong><span>${esc(suffix)}</span></div>
    </div>`:`<p class="no-value">${total===0?'合計 0 '+esc(suffix)+' のため構成比を計算できません。':'分析不可・未入力'+(audience?'。新規・リピーターの両方が必要です。':'')}</p>`}
    ${n?`<div class="mix-list">${segments.map((s,i)=>`<button data-slice="${i}" class="mix-s${i}" aria-pressed="false">
     <i></i><span>${esc(s.label)}<small>${s.value==null?'未入力':show(s.value)+' '+esc(suffix)}</small></span>
     ${pctLabel(s.percent)}</button>`).join('')}</div>`:''}
   ${chartable?'</div>':''}
   ${chartable&&full!==number?`<p class="minor">合計 ${full} ${esc(suffix)}</p>`:''}
   ${n?'<div data-mix-info></div>':''}
   ${hint?`<p class="minor mix-help">${hint}</p>`:''}`;
  if(!n)return;
  const parts=body.querySelectorAll('[data-slice]'),paths=body.querySelectorAll('[data-sector]'),info=$('[data-mix-info]');
  function select(index){
   const s=segments[index];
   parts.forEach((part,i)=>part.setAttribute('aria-pressed',String(i===index)));
   paths.forEach(path=>path.classList.toggle('active',+path.dataset.sector===index));
   const paired=chartable&&s.timeShare!=null&&!['hours','count'].includes(state.key)&&segments.length>1;
   const bar=(k,v)=>`<div class="mix-ratio"><span>${k}</span><i><i style="width:${v}%"></i></i><b>${pct(v)}</b></div>`;
   info.className='mix-s'+index+(!paired&&s.delta==null?' mix-compact':'');
   info.innerHTML=`<div class="between mix-which"><b>${esc(s.label)}</b>${audience?'':`<small>有効 ${s.n}/${s.size}配信</small>`}</div>
    ${paired?`${bar(metricNames[state.key],s.percent)}${bar('配信時間',s.timeShare)}
     <p class="mix-change"><span>配信時間の割合との差</span><b>${change(s.percent-s.timeShare)}</b></p>`:''}
    ${s.delta==null?'':`<p class="mix-change"><span>前期からの変化<small>${periodText(ctx.prior)}</small></span><b>${change(s.delta)}</b></p>`}
    <button class="link-btn" data-mix-open>対象の配信を見る ${icon('arrow')}</button>`;
   $('[data-mix-open]').onclick=()=>drill(s,suffix,openRow,audience,state.group);
  }
  parts.forEach((part,i)=>part.onclick=()=>select(i));
  paths.forEach(path=>path.onclick=()=>select(+path.dataset.sector));
  select(0);
  if(chartable&&save){
   save.hidden=false;
   save.onclick=()=>openRingCard({title:label,period:span,unit:suffix,total,n,size,segments:segments.map((s,i)=>({
    label:s.label,value:s.value,percent:s.percent,color:getComputedStyle(parts[i]).getPropertyValue('--slice').trim()
   }))})
  }
 }
 group.onchange=()=>{state.group=group.value;paint()};
 key.onchange=()=>{state.key=key.value;state.unit='';paint()};
 unit.onchange=()=>{state.unit=unit.value;paint()};
 paint()
}
