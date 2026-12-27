import {esc,fmt,dateLabel,metricNames,unitName,units,unitMetric,metricOptions,icon,watchWidth} from './ui.js';
import {metric} from './metrics.js';

// Keep metric colors consistent across cards, SVG, distributions and canvas.
const audienceKeys = new Set(['views','unique','uniqueMean','peak','avg','fresh','repeat','newShare','repeatShare',
 'watchMinutes','avgSeconds','impressions','clicks','retentionStart','retentionEnd','ctr','retention']);
const followKeys = new Set(['follows','conversion','followRate']);
const supportKeys = new Set(['gifts','amount','received','giftRate','incomeRate','gifters','gifterRate']);
const metricTone = key => audienceKeys.has(key)?'blue':followKeys.has(key)?'green':supportKeys.has(key)?'warn':'pink';
export const metricColor = key => 'var(--'+metricTone(key)+')';

const price=(n,k,u)=>n==null?'未入力・分析不可':fmt(n)+' '+esc(unitName(k,u));
const short=n=>n>=1e8?fmt(n/1e8)+'億':n>=1e4?fmt(n/1e4)+'万':fmt(n);
const nice=n=>{
 const p=Math.pow(10,Math.floor(Math.log10(n||1)));
 return [1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(m=>m*p>=n)*p||n||1
};
function ticks(max,step=4){
 let a=[0];
 for(let i=1;i<=step;i++)a.push(max*i/step);
 return a
}
function xyText(x,y,t,align='middle'){
 return `<text x="${x}" y="${y}" text-anchor="${align}" fill="var(--muted)" font-size="11">${esc(t)}</text>`
}
// One point per session. No line is drawn across a missing measurement.
// Large data sets are drawn in windows, never resampled for calculations.
export function trend(el,{rows,initial='unique',openRow}){
 const kinds=['unique','views','peak','avg','fresh','repeat','follows','comments','reactions','gifts','amount','received','conversion','followRate','giftRate','incomeRate','watchMinutes','avgSeconds','chatters','gifters','impressions','clicks','retentionStart','retentionEnd','ctr','retention','chatterRate','gifterRate'];
 let key=initial,index=rows.length-1,start,last,geometry;
 const unitList=units(rows),u=unitList[0]||'';
 el.innerHTML=`<div class="between charttop"><h2>配信ごとの推移</h2><select aria-label="推移の指標">${metricOptions(kinds,key)}</select></div>
 <div class="muted chartlegend"></div><div class="plot"></div>
 <div class="chartpoint"><button aria-label="一つ前の配信">‹</button><button class="pointinfo"></button><button aria-label="一つ後の配信">›</button></div>
 <div class="pagegraph"></div>`;
 const $=s=>el.querySelector(s);
 const plot=$('.plot'),legend=$('.chartlegend'),pager=$('.pagegraph'),info=$('.pointinfo');
 const [prev,,next]=el.querySelectorAll('.chartpoint button');
 let data;
 function change(){
  key=$('select').value;
  el.style.setProperty('--metric',metricColor(key));
  data=rows.map(r=>metric(r,key));
  const disabled=unitMetric(key)&&unitList.length>1;
  plot.hidden=disabled||!data.some(n=>n!=null);
  legend.textContent=disabled?'ギフトの単位を1つに絞ってください。':plot.hidden?'分析不可・未入力。対象の指標や配信時間を確認してください。':'';
  $('.chartpoint').hidden=disabled;
  pager.hidden=plot.hidden;
  paint()
 }
 function paint(){
  if(!el.isConnected)return;
  const width=el.clientWidth-parseFloat(getComputedStyle(el).paddingLeft)*2;
  const w=Math.max(200,Math.floor(width)),h=w<440?180:222;
  const size=Math.min(120,Math.max(12,Math.floor((w-56)/9)));
  start=Math.max(0,rows.length-size)-Math.floor((rows.length-1-index)/size)*size;
  last=Math.min(rows.length,start+size);
  start=Math.max(0,start);
  prev.disabled=index===0;next.disabled=index===rows.length-1;
  const r=rows[index];
  info.innerHTML=`<span>${dateLabel(r.start)}<small>${esc(r.title||r.kind||'タイトルなし')}</small></span><b>${price(data[index],key,r.unit)}</b>${icon('arrow')}`;
  if(plot.hidden)return;
  const vals=data.slice(start,last),n=last-start;
  const count=vals.filter(v=>v!=null).length;
  const bars=['comments','reactions','gifts','amount','received','follows','fresh','repeat'].includes(key);
  const hi=nice(Math.max(...vals.map(v=>v??0))||1),left=w<350?43:52,right=w-18,top=14,bottom=h-25;
  const scale=(right-left)/Math.max(n-1,1);
  const x=i=>n===1?(left+right)/2:left+scale*i;
  const y=v=>bottom-(v/hi)*(bottom-top);
  const soloDay=rows[start].start.slice(0,10)===rows[last-1].start.slice(0,10);
  legend.innerHTML=`<span><i class="dot"></i>${esc(unitName(key,u))} · 有効 ${count}/${n}配信</span><span>開始${soloDay?'時刻':'日'}順</span>`;
  const labels=Math.min(n,Math.max(2,Math.floor(w/85)));
  let svg=`<defs><linearGradient id="fade" x2="0" y2="1"><stop offset="0%" stop-color="var(--metric)" stop-opacity=".27"/><stop offset="100%" stop-color="var(--metric)" stop-opacity=".015"/></linearGradient></defs>`;
  for(const v of ticks(hi,hi<4&&Number.isInteger(hi)?hi:4)){
   svg+=`<path d="M${left} ${y(v)}H${right}" stroke="var(--border)" stroke-dasharray="3 4"/>`+xyText(left-7,y(v)+4,short(v),'end')
  }
  for(let j=0;j<labels;j++){
   const k=Math.round((n-1)*j/Math.max(1,labels-1)),t=rows[start+k].start;
   svg+=xyText(x(k),h-4,soloDay?t.slice(11,16):t.slice(5,10).replace('-','/'))
  }
  if(!bars){
   let path='',a=0;
   for(let i=0;i<=n;i++){
    if(vals[i]!=null){
     if(!path)a=i;
     path+=(path?' L':'M')+x(i)+' '+y(vals[i]);
    }else if(path){
     svg+=`<path d="${path} V${bottom} H${x(a)} Z" fill="url(#fade)"/><path d="${path}" fill="none" stroke="var(--metric)" stroke-width="2.5" stroke-linejoin="round"/>`;
     path='';
    }
   }
  }
  vals.forEach((v,i)=>{
   if(v==null)return;
   const bw=Math.max(3,Math.min(25,scale*.58));
   svg+=bars?`<rect x="${x(i)-bw/2}" y="${y(v)-.5}" width="${bw}" height="${Math.max(1,bottom-y(v))}" rx="${Math.min(3,bw/4)}" fill="var(--metric)" opacity="${i+start===index?1:.8}"/>`:
    `<circle cx="${x(i)}" cy="${y(v)}" r="${scale<12?2.6:3.8}" fill="var(--metric)" stroke="var(--panel)" stroke-width="1.3"/>`
  });
  const s=index-start;
  svg+=`<path d="M${x(s)} ${top}V${bottom}" stroke="var(--muted)" stroke-dasharray="3 3"/>`;
  if(vals[s]!=null)svg+=`<circle cx="${x(s)}" cy="${y(vals[s])}" r="5" fill="var(--panel)" stroke="var(--metric)" stroke-width="3"/>`;
  plot.innerHTML=`<svg width="100%" viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}</svg>`;
  geometry={w,left,scale};
  pager.innerHTML=rows.length<=size?'':`<button ${start===0?'disabled':''}>‹ 前の区間</button><span>${start+1}–${last} / ${rows.length}</span><button ${last===rows.length?'disabled':''}>次の区間 ›</button>`;
  pager.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>seek(i?last:start-1))
 }
 function seek(i){
  i=Math.max(0,Math.min(rows.length-1,i));
  if(i!==index){index=i;paint()}
 }
 plot.onclick=e=>{
  const rect=plot.getBoundingClientRect();
  const i=Math.round(((e.clientX-rect.left)/rect.width*geometry.w-geometry.left)/geometry.scale);
  seek(Math.min(last-1,Math.max(start,start+i)))
 };
 prev.onclick=()=>seek(index-1);next.onclick=()=>seek(index+1);
 info.onclick=()=>openRow(rows[index]);$('select').onchange=change;
 change();
 return watchWidth(el,paint)
}

// Plot only measured pairs, retain every point in the underlying list and selection.
export function scatter(el,{rows,openRow}){
 const pairs=rows.map(row=>({row,x:metric(row,'hours'),y:metric(row,'follows')})).filter(p=>p.x!=null&&p.y!=null);
 el.innerHTML=`<h2>配信時間と新規フォロー</h2><p class="muted">横軸は時間、縦軸は人数。1点が1配信 · 有効 ${pairs.length}/${rows.length}配信</p>`;
 if(!pairs.length){el.insertAdjacentHTML('beforeend','<p class="no-value">分析不可・未入力</p>');return}
 el.insertAdjacentHTML('beforeend','<canvas class="scatter" aria-label="配信時間とフォロー人数の散布図"></canvas><div class="between"><select aria-label="散布図の配信"></select><button>詳細 →</button></div>');
 const plot=el.querySelector('canvas'),select=el.querySelector('select');
 const hiX=nice(pairs.reduce((v,p)=>Math.max(v,p.x),0)),hiY=nice(pairs.reduce((v,p)=>Math.max(v,p.y),1));
 let index=pairs.length-1,g;
 function paint(){
  const w=plot.clientWidth,h=plot.clientHeight,d=Math.min(2,devicePixelRatio||1);
  plot.width=w*d;plot.height=h*d;
  const c=plot.getContext('2d'),style=getComputedStyle(plot),color=v=>style.getPropertyValue('--'+v).trim();
  c.scale(d,d);
  c.font='11px Arial';c.textAlign='right';c.textBaseline='middle';
  const x=v=>46+(w-66)*v/hiX,y=v=>h-26-(h-40)*v/hiY;
  g={x,y};
  for(const t of ticks(hiY,3)){
   c.fillStyle=color('border');c.fillRect(46,y(t),w-66,1);
   c.fillStyle=color('muted');c.fillText(short(t),40,y(t))
  }
  c.textAlign='center';
  for(const t of ticks(hiX,3))c.fillText(short(t),x(t),h-10);
  function point(p,r){c.beginPath();c.arc(x(p.x),y(p.y),r,0,2*Math.PI);c.fill()}
  c.fillStyle=color(metricTone('follows'));c.globalAlpha=.62;
  for(const p of pairs)point(p,4);
  c.globalAlpha=1;
  c.fillStyle=color('text');point(pairs[index],7);
  c.fillStyle=color('panel');point(pairs[index],5.5);
  c.fillStyle=color(metricTone('follows'));point(pairs[index],4);
  select.value=String(index)
 }
 select.innerHTML=pairs.map(({row,x,y},i)=>`<option value="${i}">${dateLabel(row.start).slice(5)} · ${fmt(x)}時間 / ${fmt(y)}人</option>`).join('');
 select.onchange=()=>{index=Number(select.value);paint()};
 el.querySelector('button').onclick=()=>openRow(pairs[index].row);
 plot.onclick=e=>{
  let min=Infinity;
  pairs.forEach((p,i)=>{const v=(g.x(p.x)-e.offsetX)**2+(g.y(p.y)-e.offsetY)**2;if(v<min){index=i;min=v}});
  paint()
 };
 const stop=watchWidth(plot,paint);
 const theme=new MutationObserver(paint);theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 paint();return ()=>{stop();theme.disconnect()}
}
