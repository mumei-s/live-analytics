import {esc,fmt,dateLabel,metricNames,unitName,units,unitMetric,metricOptions,icon,watchWidth} from './ui.js';
import {metric} from './metrics.js';

// Multiple metrics on the same page use a consistent family of quiet tones.
// A chart of a single series uses the reader's chosen accent throughout.
const audienceKeys = new Set(['views','unique','uniqueMean','peak','avg','fresh','repeat','newShare','repeatShare',
 'watchMinutes','avgSeconds','impressions','clicks','retentionStart','retentionEnd','ctr','retention']);
const followKeys = new Set(['follows','conversion','followRate']);
const supportKeys = new Set(['gifts','amount','received','giftRate','incomeRate','gifters','gifterRate']);
const metricTone = key => audienceKeys.has(key)?'blue':followKeys.has(key)?'green':supportKeys.has(key)?'warn':'pink';
export const metricColor = key => 'var(--'+metricTone(key)+')';

const amount=n=>n==null?'未入力':n>0&&n<1e-6?String(n):fmt(n);
const price=(n,k,u)=>n==null?'未入力・分析不可':amount(n)+' '+unitName(k,u);
const compact=n=>n>=1e16?n.toExponential(1):n>=1e12?fmt(n/1e12)+'兆':n>=1e8?fmt(n/1e8)+'億':n>=1e4?fmt(n/1e4)+'万':n>0&&n<.001?n.toExponential(1):fmt(n);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

// The step, not just the maximum, is a round number. Counts never acquire
// fractional tick labels; small decimal measurements keep their own scale.
function axis(max,bands,whole=false){
 if(!max)return {hi:1,ticks:[0,1]};
 const target=max/bands,mag=10**Math.floor(Math.log10(target));
 if(!mag)return {hi:max,ticks:[0,max]};
 const steps=[1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(n=>n*mag);
 const step=steps.find(n=>n>=target&&(!whole||Number.isInteger(n)))??1;
 const count=Math.ceil(max/step),hi=count*step;
 return {hi,ticks:Array.from({length:count+1},(_,i)=>i*step)}
}
const barKeys=new Set(['comments','reactions','gifts','amount','received','follows','fresh','repeat']);
const wholeKeys=new Set(['unique','views','peak','fresh','repeat','follows','comments','reactions','gifts','received',
 'chatters','gifters','impressions','clicks','retentionStart','retentionEnd']);

// The same controls work with keyboard or screen-reader gestures on either plot.
function cursor(plot,label,size,index,seek,open){
 plot.tabIndex=0;
 plot.setAttribute('role','slider');
 plot.setAttribute('aria-label',label);
 plot.setAttribute('aria-valuemin','1');
 plot.setAttribute('aria-valuemax',String(size));
 plot.onkeydown=e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const i=index();
  const pos={ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i-1,ArrowUp:i+1,Home:0,End:size-1};
  if(e.key==='Enter'){e.preventDefault();open()}
  else if(Object.hasOwn(pos,e.key)){e.preventDefault();seek(clamp(pos[e.key],0,size-1))}
 };
 return text=>{
  plot.setAttribute('aria-valuenow',String(index()+1));
  plot.setAttribute('aria-valuetext',text);
 }
}

let sequence=0;
function tag(x,y,text,anchor='middle',active=false){
 return `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="var(--${active?'pink':'muted'})" font-size="11" font-weight="${active?700:450}">${esc(text)}</text>`
}

// Date labels retain the current position and exclude neighbours that would
// overlap it. Sessions occupy equal slots, not a continuous time axis.
function timelineLabels(rows,x,slot,h,soloDay){
 const dates=rows.map(r=>soloDay?r.start.slice(11,16):r.start.slice(5,10).replace('-','/'));
 if(rows.length===1)return tag(x(0),h-4,dates[0],'middle',true);
 const n=rows.length,last=n-1,span=x(last)-x(0);
 const every=Math.min(last,Math.max(1,Math.floor(span/60)));
 const visible=[slot];
 for(let j=0;j<=every;j++){
  const i=Math.round(last*j/every);
  if(visible.every(k=>Math.abs(x(i)-x(k))>=46))visible.push(i)
 }
 return visible.sort((a,b)=>a-b).map(i=>tag(x(i),h-4,dates[i],'middle',i===slot)).join('')
}

// A single set of reflections per chart. Coordinates in user space keep the
// color and photograph continuous across segments and between columns.
function materials(id,left,right){
 const gradient=(name,stops,axis='')=>`<linearGradient id="${id}-${name}" ${axis}>${stops.map(([x,color,alpha=1])=>`<stop offset="${x}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')}</linearGradient>`;
 const screen=`gradientUnits="userSpaceOnUse" x1="${left}" x2="${right}"`;
 const hot='var(--gem-main)',bright='var(--gem-bright)',cool='var(--gem-cool)',blue='var(--gem-blue)',light='var(--gem-light)',shadow='var(--gem-dark)';
 return gradient('ridge',[[0,cool],[.29,hot],[.59,cool],[.8,bright],[1,hot]],screen)
  +gradient('glaze',[[0,cool,.51],[.18,blue,.19],[.43,hot,.28],[.68,cool,.43],[.94,bright,.21],[1,hot,.3]],screen)
  +gradient('face',[[0,cool],[.3,hot],[.6,cool],[.8,bright],[1,hot]],screen)
  +gradient('cap',[[0,blue],[.35,'white'],[.6,bright],[1,light]],'x1="0" x2=".85" y1=".1" y2="1"')
  +gradient('side',[[0,shadow,.5],[.4,shadow,.85],[1,cool,.78]])
  +gradient('glass',[[0,'#fff',.64],[.13,'#fff',.09],[.21,'#fff',.87],[.43,'#fff',.04],[.79,light,.36],[1,'#fff',.8]])
  +`<radialGradient id="${id}-jewel" cx=".32" cy=".24" r=".83">
    <stop stop-color="#fff"/><stop offset=".21" stop-color="${bright}"/>
    <stop offset=".6" stop-color="${hot}"/><stop offset=".82" stop-color="${cool}"/>
    <stop offset="1" stop-color="${blue}"/></radialGradient>`
}

function sparkle(x,y,size,phase=0){
 return `<g transform="translate(${x} ${y}) scale(${size/10})" pointer-events="none">
  <path class="gem-flare" style="--glint-delay:${phase-3}s"
   d="M0-10Q.7-.9 9 0Q.7.9 0 10Q-.7.9-9 0Q-.7-.9 0-10Z" fill="white" stroke="var(--gem-main)" stroke-width=".4"/>
 </g>`
}

// Every layer closes at the same observed point. No lines, glints or
// reflections cross an interval where the measurement is missing.
function trace(vals,x,y,bottom,shade){
 let path='',first=0,out='';
 for(let i=0;i<=vals.length;i++){
  if(vals[i]!=null){
   if(!path)first=i;
   path+=(path?'L':'M')+x(i)+' '+y(vals[i])
  }else if(path){
   if(i-first===1){
    out+=`<circle cx="${x(first)}" cy="${y(vals[first])}" r="3.9" fill="url(#${shade}-jewel)"/>`;
   }else{
    const area=path+'V'+bottom+'H'+x(first)+'Z';
    out+=`<path d="${area}" fill="url(#${shade})"/>
     <path d="${area}" fill="url(#${shade}-glaze)"/>
     <g stroke-linejoin="round" stroke-linecap="round" fill="none">
      <path d="${path}" stroke="url(#${shade}-ridge)" stroke-opacity=".22" stroke-width="7"/>
      <path d="${path}" stroke="url(#${shade}-ridge)" stroke-width="3.6"/>
      <path d="${path}" stroke="#fff" opacity=".62" transform="translate(0 -0.65)" stroke-width="1"/>
      ${i-first>=3?`<path class="gem-run" d="${path}" pathLength="1" stroke="white" stroke-width="2.4"/>`:''}
     </g>`;
    if(x(1)-x(0)>31)for(let k=first;k<i;k++){
     out+=`<circle cx="${x(k)}" cy="${y(vals[k])}" r="3.3" stroke="var(--panel)" stroke-width="1" fill="url(#${shade}-jewel)"/>`
    }
   }
   path=''
  }
 }
 // Anchor a few highlights directly to the highest measured crests.
 const peaks=vals.map((v,i)=>i).filter(i=>vals[i]>0&&vals[i-1]!=null&&vals[i+1]!=null&&vals[i-1]<vals[i]&&vals[i]>vals[i+1]).sort((a,b)=>vals[b]-vals[a]);
 const spots=[];
 for(const i of peaks){
  if(spots.every(k=>Math.abs(x(k)-x(i))>76))spots.push(i);
  if(spots.length===3)break
 }
 return out+spots.sort((a,b)=>a-b).map((i,j)=>sparkle(x(i),y(vals[i]),8.5,j*.63)).join('')
}

function columns(vals,x,y,bottom,width,shade){
 return vals.map((v,i)=>{
  if(v==null)return '';
  const top=y(v),height=bottom-top;
  if(!height)return `<rect x="${x(i)-width/2}" y="${bottom-.6}" width="${width}" height="1.2" data-bar="${i}" fill="var(--pink)"/>`;
  // Orthographic cut crystal. The back edge is exactly the data height.
  // Collapse both depth components for very small values.
  const dx=Math.min(width*.23,5,height*.36),dy=dx*.65;
  const l=x(i)-width/2,r=l+width,f=r-dx,t=top+dy;
  const cap=`M${l} ${t}L${l+dx} ${top}H${r}L${f} ${t}Z`;
  const side=`M${f} ${t}L${r} ${top}V${bottom-dy}L${f} ${bottom}Z`;
  const face=`M${l} ${t}H${f}V${bottom}H${l}Z`;
  return `<rect x="${l}" y="${t}" width="${f-l}" height="${height-dy}" data-bar="${i}" fill="url(#${shade})"/>
   <g class="gem-surface" ${vals.length<=40?`style="--glint-delay:${i/vals.length*2.4-3}s"`:''}>
    <path d="${face}" class="gem-face" fill="url(#${shade}-face)"/>
    <path d="${face}" class="gem-glass" fill="url(#${shade}-glass)"/>
    <path d="${side}" fill="url(#${shade}-face)"/>
    <path d="${side}" fill="url(#${shade}-side)"/>
    <path d="${cap}" class="gem-cap" fill="url(#${shade}-cap)" stroke="url(#${shade}-face)" stroke-width=".5"/>
    ${height>12&&i%Math.ceil(vals.length/4)===0?sparkle(f,t,7,i/vals.length*2.4):''}
   </g>`
 }).join('')
}

// Keep the selected value in a separate margin so it never covers the data.
function readout(px,py,value,w,left,base,bars,shade){
 const number=amount(value);
 if(value==null)return tag(clamp(px,21,w-21),18,number,'middle',true);
 const size=clamp(Math.floor((w-left-10)/(number.length*.65)),12,19);
 const half=Math.ceil(number.length*size*.32)+1;
 const mid=clamp(px,half+1,w-half-1);
 return `<text x="${mid}" y="19" text-anchor="middle" font-size="${size}" font-weight="650"
  letter-spacing="-.025em" fill="var(--pink)">${esc(number)}</text>
 <path d="M${mid} 25 L${px} 32 V${py}" stroke="var(--pink)" stroke-opacity=".55" fill="none" ${bars?'stroke-dasharray="2 3"':''}/>
 ${bars?value>0?sparkle(px,py,8.5):'':`
  <path d="M${px} ${py} V${base}" stroke="#fff" stroke-opacity=".86" stroke-width="1.3"/>
  <circle cx="${px}" cy="${py}" r="10" fill="var(--pink)" fill-opacity=".17"/>
  <circle cx="${px}" cy="${py}" r="7.2" fill="url(#${shade}-jewel)" stroke="var(--panel)" stroke-width="1.7"/>${sparkle(px-4,py-4,6.7)}`}`
}

// Large data sets are drawn in windows; calculations still use every session.
export function trend(el,{rows,initial='unique',openRow}){
 const kinds=['unique','views','peak','avg','fresh','repeat','follows','comments','reactions','gifts','amount','received','conversion','followRate','giftRate','incomeRate','watchMinutes','avgSeconds','chatters','gifters','impressions','clicks','retentionStart','retentionEnd','ctr','retention','chatterRate','gifterRate'];
 let key=initial,index=rows.length-1,start,last,geometry;
 const unitList=units(rows),u=unitList[0]||'';
 const shade='trend-tone-'+(++sequence);
 el.innerHTML=`<div class="between charttop"><h2>配信ごとの推移</h2><select aria-label="推移の指標">${metricOptions(kinds,key)}</select></div>
 <div class="muted chartlegend"></div><div class="plot" style="touch-action:pan-y pinch-zoom;user-select:none"></div>
 <div class="chartpoint"><button aria-label="一つ前の配信">‹</button><button class="pointinfo"></button><button aria-label="一つ後の配信">›</button></div>
 <div class="pagegraph"></div>`;
 const $=s=>el.querySelector(s);
 const plot=$('.plot'),legend=$('.chartlegend'),pager=$('.pagegraph'),info=$('.pointinfo');
 const [prev,,next]=el.querySelectorAll('.chartpoint button');
 const announce=cursor(plot,'配信ごとの推移',rows.length,()=>index,seek,()=>openRow(rows[index]));
 el.style.setProperty('--metric','var(--pink)');
 let data,windowId;
 function change(){
  key=$('select').value;
  windowId=null;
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
  const w=Math.max(200,plot.clientWidth),h=w<440?218:262;
  const size=Math.min(120,Math.max(12,Math.floor((w-56)/10)));
  last=rows.length-Math.floor((rows.length-1-index)/size)*size;
  start=Math.max(0,last-size);
  prev.disabled=index===0;next.disabled=index===rows.length-1;
  const r=rows[index],value=price(data[index],key,r.unit);
  info.innerHTML=`<span>${dateLabel(r.start)}<small>${esc(r.title||r.kind||'タイトルなし')}</small></span><b>${esc(value)}</b>${icon('arrow')}`;
  if(plot.hidden)return;
  announce(dateLabel(r.start)+'、'+metricNames[key]+' '+value);
  const vals=data.slice(start,last),n=last-start,selected=index-start;
  const bars=barKeys.has(key);
  // Sliding the cursor changes only the labels and selection. Keep the same
  // image, marks, grid and axes until the metric, window or width changes.
  const id=w+'-'+start+'-'+last;
  if(id!==windowId){
   const count=vals.filter(v=>v!=null).length;
   const {hi,ticks}=axis(Math.max(...vals.map(v=>v??0)),5,wholeKeys.has(key));
   const left=Math.max(30,Math.ceil(Math.max(...ticks.map(t=>compact(t).length))*7.6)+12);
   const right=w-19,top=37,bottom=h-25;
   const inset=bars?Math.min(16,(right-left)/(2*n)):0;
   const scale=(right-left-2*inset)/Math.max(n-1,1);
   const x=i=>n===1?(left+right)/2:left+inset+scale*i;
   const y=v=>bottom-(v/hi)*(bottom-top);
   const soloDay=rows[start].start.slice(0,10)===rows[last-1].start.slice(0,10);
   legend.innerHTML=`<span>単位 ${esc(unitName(key,u))}　有効 ${count}/${n}配信</span><span>開始${soloDay?'時刻':'日'}順</span>`;
   // Both area and columns clip a single continuous photograph to the
   // measured coordinates. Never use the image to infer shape or magnitude.
   const iw=right-left,ih=bottom-top;
   let svg=`<defs><pattern id="${shade}" x="${left}" y="${top}" width="${iw}" height="${ih}" patternUnits="userSpaceOnUse">
    <path d="M0 0h${iw}v${ih}H0Z" fill="var(--pink)"/>
    <image href="./stage.webp" width="${iw}" height="${ih}" preserveAspectRatio="xMidYMax slice" class="stage-photo"/>
    </pattern>${materials(shade,left,right)}</defs>`;
   // A single reading has no interval. Use a faint full-plot backdrop,
   // independent of the reading, and leave the only mark at its exact time.
   if(n===1&&!bars)svg+=`<path d="M${left} ${top}h${iw}v${ih}H${left}Z" fill="url(#${shade})" opacity=".12"/>`;
   for(const v of ticks){
    svg+=`<path d="M${left} ${y(v)}H${right}" stroke="var(--border)" stroke-opacity="${v ? .7 : 1}"/>`+tag(left-9,y(v)+4,compact(v),'end')
   }
   svg+=bars?columns(vals,x,y,bottom,n===1?28:Math.min(28,scale*.7),shade):trace(vals,x,y,bottom,shade);
   plot.innerHTML=`<svg width="100%" viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}<g class="reading"></g></svg>`;
   geometry={w,left:x(0),scale,x,y,axisLeft:left,bottom,soloDay,reading:plot.querySelector('.reading')};
   pager.innerHTML=rows.length<=size?'':`<button ${start===0?'disabled':''}>‹ 前の区間</button><span>${start+1}–${last} / ${rows.length}</span><button ${last===rows.length?'disabled':''}>次の区間 ›</button>`;
   pager.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>seek(i?last:start-1));
   windowId=id
  }
  const {x,y,axisLeft,bottom,soloDay,reading}=geometry;
  reading.innerHTML=timelineLabels(rows.slice(start,last),x,selected,h,soloDay)
    +readout(x(selected),y(vals[selected]??0),vals[selected],w,axisLeft,bottom,bars,shade);
  if(bars){
   plot.querySelector('.picked')?.classList.remove('picked');
   plot.querySelector(`[data-bar="${selected}"]`)?.classList.add('picked')
  }
 }
 function seek(i){
  i=clamp(i,0,rows.length-1);
  if(i!==index){index=i;paint()}
 }
 function point(e){
  const rect=plot.getBoundingClientRect();
  if(!geometry||!rect.width||last-start===1)return;
  const i=Math.round(((e.clientX-rect.left)/rect.width*geometry.w-geometry.left)/geometry.scale);
  seek(clamp(start+i,start,last-1))
 }
 plot.onclick=point;
 let drag;
 plot.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  drag={x:e.clientX,y:e.clientY};
  plot.setPointerCapture(e.pointerId)
 };
 plot.onpointermove=e=>{
  if(!drag||!e.isPrimary||!plot.hasPointerCapture(e.pointerId))return;
  if(!drag.sliding){
   const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y);
   if(Math.max(dx,dy)<5)return;
   if(dx<dy){drag=null;return}
   drag.sliding=true
  }
  point(e)
 };
 plot.onlostpointercapture=()=>{drag=null};
 prev.onclick=()=>seek(index-1);next.onclick=()=>seek(index+1);
 info.onclick=()=>openRow(rows[index]);$('select').onchange=change;
 change();
 return watchWidth(el,paint)
}

// Plot only measured pairs, retaining every point in the list and selection.
export function scatter(el,{rows,openRow}){
 const pairs=rows.map(row=>({row,x:metric(row,'hours'),y:metric(row,'follows')})).filter(p=>p.x!=null&&p.y!=null);
 el.innerHTML=`<h2>配信時間と新規フォロー</h2><p class="muted">1点が1配信　有効 ${pairs.length}/${rows.length}配信</p>`;
 if(!pairs.length){el.insertAdjacentHTML('beforeend','<p class="no-value">分析不可・未入力</p>');return}
 el.insertAdjacentHTML('beforeend','<div class="between muted chartlegend"></div><div class="scatter-frame"><canvas class="scatter"></canvas><i class="scatter-spark" aria-hidden="true"></i></div><div class="between"><select aria-label="散布図の配信"></select><button>詳細 →</button></div>');
 const plot=el.querySelector('canvas'),select=el.querySelector('select'),legend=el.querySelector('.chartlegend');
 const hours=axis(pairs.reduce((v,p)=>Math.max(v,p.x),0),4),people=axis(pairs.reduce((v,p)=>Math.max(v,p.y),0),4,true);
 let index=pairs.length-1,g;
 const open=()=>openRow(pairs[index].row);
 const announce=cursor(plot,'配信時間とフォロー人数の散布図',pairs.length,()=>index,seek,open);
 const caption=p=>dateLabel(p.row.start)+' · '+fmt(p.x)+'時間 / '+fmt(p.y)+'人';
 function paint(){
  const w=plot.clientWidth,h=plot.clientHeight,d=Math.min(2,devicePixelRatio||1);
  if(!plot.isConnected||!w||!h)return;
  plot.width=w*d;plot.height=h*d;
  const c=plot.getContext('2d'),style=getComputedStyle(plot),color=v=>style.getPropertyValue('--'+v).trim();
  c.scale(d,d);
  c.font='11px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif';
  c.textAlign='right';c.textBaseline='middle';
  const labels=people.ticks.map(compact);
  const left=Math.max(...labels.map(t=>c.measureText(t).width),19)+11,right=w-25,top=14,bottom=h-27;
  const x=v=>left+(right-left)*(v/hours.hi),y=v=>bottom-(bottom-top)*(v/people.hi);
  g={x,y};
  const border=color('border'),accent=color('gem-main'),muted=color('muted');
  for(const t of people.ticks){
   c.globalAlpha=t ? .58 : 1;c.fillStyle=border;c.fillRect(left,y(t),right-left,1);
   c.globalAlpha=1;c.fillStyle=muted;c.fillText(compact(t),left-9,y(t))
  }
  c.textAlign='center';
  for(const t of hours.ticks)c.fillText(compact(t),x(t),h-8,Math.min(46,(right-left)/(hours.ticks.length-1)-6));
  const selected=pairs[index],px=x(selected.x),py=y(selected.y);
  c.fillStyle=accent;c.globalAlpha=.35;
  c.fillRect(left,py,px-left,1);c.fillRect(px,py,1,bottom-py);
  function point(p,r){c.beginPath();c.arc(x(p.x),y(p.y),r,0,2*Math.PI);c.fill()}
  const radius=pairs.length>200?2.5:5.3;
  const cool=color('gem-cool'),bright=color('gem-bright'),blue=color('gem-blue');
  const sparkleAt=el.querySelector('.scatter-spark');
  sparkleAt.style.left=px+'px';sparkleAt.style.top=py+'px';
  function pearl(p,r){
   const px=x(p.x),py=y(p.y);
   const light=c.createRadialGradient(px-.32*r,py-.4*r,0,px,py,r);
   light.addColorStop(0,'#fff');light.addColorStop(.21,bright);
   light.addColorStop(.53,accent);light.addColorStop(.84,cool);
   light.addColorStop(1,blue);
   c.fillStyle=light;point(p,r)
  }
  c.globalAlpha=pairs.length>200 ? .25 : .88;
  for(const p of pairs)pairs.length>200?point(p,radius):pearl(p,radius);
  c.fillStyle=accent;c.globalAlpha=.17;point(selected,13);
  c.globalAlpha=1;c.fillStyle=color('panel');point(selected,9.8);
  pearl(selected,8);
  // Readings remain visible when the native select truncates on a phone.
  legend.innerHTML=`<span>横軸　<b style="color:var(--pink)">${fmt(selected.x)} 時間</b></span>
   <span>縦軸　<b style="color:var(--pink)">${fmt(selected.y)} 人</b></span>`;
  select.value=String(index);announce(caption(selected))
 }
 function seek(i){if(index!==i){index=i;paint()}}
 select.innerHTML=pairs.map((p,i)=>`<option value="${i}">${esc(caption(p))}</option>`).join('');
 select.onchange=()=>seek(Number(select.value));
 el.querySelector('button').onclick=open;
 plot.onclick=e=>{
  if(!g)return;
  let min=Infinity,nearest=index;
  pairs.forEach((p,i)=>{const v=(g.x(p.x)-e.offsetX)**2+(g.y(p.y)-e.offsetY)**2;if(v<min){nearest=i;min=v}});
  seek(nearest)
 };
 const stop=watchWidth(plot,paint);
 const theme=new MutationObserver(paint);theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 paint();return ()=>{stop();theme.disconnect()}
}
