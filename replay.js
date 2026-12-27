import {hours} from './metrics.js';
import {esc,pad,metricNames,unitName} from './ui.js';

const precise = new Intl.NumberFormat('ja-JP',{maximumSignificantDigits:17});
const fmtReplay = v => v == null ? '—' : precise.format(v);
const elapsedReplay = sec => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(pad).join(':');
const dateReplay = t => t ? esc(t.replace('T',' ').replaceAll('-','/')) : '未入力';
const PAGE = 8;
const totalsReplay = ['views','unique','peak','avg','fresh','repeat','follows','comments','reactions','gifts','amount','received','watchMinutes','avgSeconds','impressions','clicks','chatters','gifters','retentionStart','retentionEnd'];
const lanes = [
  {name:'フォロー',test:l=>l.follows>0,paint:'var(--green)',shape:'M-4 0H4 M0 -4V4',stroke:true},
  {name:'ギフト',test:l=>l.gifts>0||l.amount>0,paint:'var(--rp-gold)',shape:'M0 -5.5L5.5 0 0 5.5 -5.5 0Z'},
  {name:'コメント',test:l=>l.comments>0,paint:'var(--blue)',shape:'M-4.5 -4H4.5V3H0L-3.5 5.5V3H-4.5Z'},
  {name:'場面',test:l=>!!(l.event||l.note),paint:'var(--text)',shape:'M-3 -5H5L2 -2 5 1H-2V5H-4V-5Z'}
];
const detailFields = {cc:'同時視聴',follows:'フォロー',comments:'コメント',gifts:'ギフト',amount:'ギフト額'};
const observed = l => l.cc != null;
const scaleText = v => v < 10000 ? fmtReplay(v) : v.toLocaleString('ja-JP',{notation:'compact',maximumSignificantDigits:3});
function displayValue(v,key,unit,increment=false) {
  if(v==null) return '—';
  return (increment && v>0 ? '+' : '') + fmtReplay(v) + '<small>' + esc(unitName(key,unit))+'</small>';
}
function cardsReplay(row) {
  const field=(k,v)=>`<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<section class="panel rp-summary">
    <h2>配信の集計値</h2>
    <p class="muted">途中の記録は加算しません。— は未入力です。</p>
    <dl class="rp-totals">${totalsReplay.map(k=>field(k==='unique'?'ユニーク視聴者':metricNames[k],displayValue(row[k],k,row.unit))).join('')}</dl>
    <dl class="rp-info">${field('開始（JST）',dateReplay(row.start))}${field('終了（JST）',dateReplay(row.end))}
      ${field('出典',esc(row.source)||'未入力')}${field('ギフト単位',esc(row.unit)||'未入力')}</dl>
    ${row.memo?`<p class="rp-note"><b>メモ</b>　${esc(row.memo)}</p>`:''}
  </section>`;
}
function shortLog(l,unit) {
  return Object.keys(detailFields).filter(k=>l[k]!=null).map(k=>
    `${detailFields[k]} ${displayValue(l[k],k,unit,k!=='cc')}`).join('　');
}
// Binary search includes simultaneous log lines without merging their identities.
function boundaryReplay(rows,t,after=false) {
  let lo=0,hi=rows.length;
  while(lo<hi){
    const m=(lo+hi)>>>1;
    if(rows[m].sec<t || (after&&rows[m].sec===t)) lo=m+1;
    else hi=m;
  }
  return lo;
}
// Bound the number of painted symbols. Keep measured min/max at their true times.
// Every log remains selectable from the list, including coincident observations.
function markersReplay(logs,lo,hi,from,span) {
  const cells = new Map();
  for(let i=lo;i<hi;i++){
    const l=logs[i], bin=Math.floor((l.sec-from)/span*180);
    let cell=cells.get(bin);
    if (!cell) {cell={marks:[],first:l};cells.set(bin,cell)}
    if(observed(l)){
      if(!cell.min || l.cc<cell.min.cc) cell.min=l;
      if(!cell.max || l.cc>cell.max.cc) cell.max=l;
    }
    for(let k=0;k<lanes.length;k++) if(!cell.marks[k] && lanes[k].test(l)) cell.marks[k]=l;
  }
  const points=new Set(),marks=lanes.map(()=>new Set());
  for(const cell of cells.values()){
    if(cell.min){points.add(cell.min);points.add(cell.max)}
    cell.marks.forEach((l,k)=>marks[k].add(l));
  }
  return {points,marks,notches:Array.from(cells.values(),c=>c.first),dense:hi-lo>cells.size};
}
const pointY = (l,ceiling) => 135-l.cc/ceiling*124;
const laneY = k => 159+k*22;
function iconReplay(x,k,active=false) {
  const lane=lanes[k], y=laneY(k);
  return `<svg overflow="visible" width="1" height="1" x="${x}" y="${y}">
    ${active?`<circle r="8" stroke="${lane.paint}" fill="var(--panel)"/>`:''}
    <path d="${lane.shape}" ${lane.stroke?`stroke-linecap="round" stroke-width="2.4" stroke="${lane.paint}" fill="none"`:`fill="${lane.paint}"`}/>
  </svg>`;
}
function detailReplay(logs,index,row) {
  const l=logs[index], lo=boundaryReplay(logs,l.sec),hi=boundaryReplay(logs,l.sec,true);
  const localMs = Date.parse(row.start+'Z')+l.sec*1000;
  const jst = Number.isFinite(new Date(localMs).valueOf()) ? new Date(localMs).toISOString().slice(0,19) : '';
  return `<div class="rp-detail-head">
    <strong>${elapsedReplay(l.sec)}</strong>
    <span>${jst?dateReplay(jst)+' JST':''}</span>
    ${hi-lo>1?`<em>同時刻 ${index-lo+1}/${hi-lo}</em>`:''}
    </div>
    ${l.event?`<b class="rp-event">${esc(l.event)}</b>`:''}
    <dl class="rp-stats">${Object.keys(detailFields).map(k=>
      `<div><dt>${detailFields[k]}</dt><dd>${displayValue(l[k],k,row.unit,k!=='cc')}</dd></div>`).join('')}</dl>
    ${l.note?`<p class="rp-note">${esc(l.note)}</p>`:''}`;
}

export function replay(el,{row,go,demo=false}) {
  const logs=[...(row.logs||[])].sort((a,b)=>a.sec-b.sec);
  const duration=hours(row);
  const end=duration==null?(logs.at(-1)?.sec||0):Math.round(duration*3600);
  const zooms=[[1800,'30分'],[300,'5分'],[60,'1分'],[10,'10秒']].filter(([s])=>s<end);
  const head=`<div class="rp-title">
    <div><h2>${esc(row.title)||'タイトル未入力'}</h2>
    <p class="muted">${esc(row.app)||'アプリ未入力'}　/　${esc(row.kind)||'企画未入力'}</p>
    <p class="muted rp-meta"><span>${dateReplay(row.start)} JST</span><span>${duration==null?'終了未入力':'配信時間 '+elapsedReplay(end)}</span></p></div>
    ${demo?'':`<button type="button" data-rp-edit>${logs.length?'記録を編集':'時系列を追加'}</button>`}
  </div>`;
  let peak=0,n=0;
  for(const l of logs) if(observed(l)){peak=Math.max(peak,l.cc);n++}
  const step=Math.pow(10,Math.max(0,Math.floor(Math.log10(peak||1))-1));
  const ceiling=Math.max(2,Math.ceil(peak/(step*2))*step*2);
  const ticks=ceiling%4===0 && ceiling>4 ? [0,.25,.5,.75,1] : [0,.5,1];
  const yLabels=n?ticks.map(f=>`<span style="top:${135-f*124}px">${scaleText(f*ceiling)}</span>`).join(''):'';
  el.innerHTML=`<div class="replay">
    <section class="panel rp-main">${head}
      ${logs.length?`<div class="rp-title">
        <h3>同時視聴者 <span class="minor">人 · ${fmtReplay(n)}/${fmtReplay(logs.length)}件で観測</span></h3>
        ${zooms.length?`<select aria-label="表示する時間幅" data-rp-zoom><option value="0">全体</option>${zooms.map(([s,t])=>`<option value="${s}">${t}幅</option>`).join('')}</select>`:''}
      </div>
      <div class="rp-chart">
        <div class="rp-axis" aria-hidden="true">${yLabels}
          ${lanes.map((lane,k)=>`<span style="top:${laneY(k)}px;color:${lane.paint}">${lane.name}</span>`).join('')}
        </div>
        <div class="rp-area">
          <svg data-rp-plot role="img" aria-label="経過時間と同時視聴者の実測点、増分と場面の記録。前後のボタンと記録一覧で数値を確認できます。" height="237" width="100%">
            <defs><radialGradient id="rp-pearl" cx=".32" cy=".27" r=".8">
              <stop stop-color="#fff"/><stop offset=".34" stop-color="var(--pink)"/>
              <stop offset=".77" stop-color="var(--pink)"/><stop offset="1" stop-color="var(--text)"/>
            </radialGradient></defs>
            <g data-rp-frame></g><g data-rp-focus></g>
          </svg>
          ${n?'':'<span class="rp-no-cc">同時視聴者は未入力</span>'}
          <div class="rp-times"></div>
        </div>
      </div>
      <p class="rp-caption">経過時間（時:分:秒） · 点は同時視聴の実測値、下段は増分と場面・メモ。タップで詳細を表示。${row.end?'':'終了未入力のため最終記録まで。'}<span data-rp-dense></span></p>
      <div class="rp-controls">
        <button data-rp-prev type="button" aria-label="前の記録">‹ 前へ</button>
        <span data-rp-count></span>
        <button data-rp-next type="button" aria-label="次の記録">次へ ›</button>
      </div>
      <section data-rp-detail aria-live="polite" aria-atomic="true"></section>`:
      '<div class="rp-empty"><h3>配信中の記録はありません</h3><p class="muted">経過時刻と同時視聴者数、フォローやギフトの増分、場面などを記録すると、ここで振り返れます。</p></div>'}
    </section>
    ${logs.length?`<section class="panel rp-ledger">
      <div class="rp-title"><h2>記録一覧</h2><span class="muted">${fmtReplay(logs.length)}件</span></div>
      <div data-rp-list></div>
      ${logs.length>PAGE?`<div class="rp-controls">
        <button type="button" data-rp-back>前の${PAGE}件</button><span data-rp-page></span>
        <button type="button" data-rp-more>次の${PAGE}件</button>
      </div>`:''}
    </section>`:''}
    ${cardsReplay(row)}
  </div>`;
  const root=el.firstElementChild;
  const q=s=>root.querySelector(`[data-rp-${s}]`);
  if(q('edit')) q('edit').onclick=()=>go('edit',row.id);
  if(!logs.length)return;
  let index=0,page=-1,zoom=0,from=-1,to=-1,span=1,hits=[];
  const x=l=>Math.max(0,Math.min(100,(l.sec-from)/span*100));
  const xPos=l=>x(l).toFixed(5)+'%';
  const selectLine=(p,style)=>`<line x1="${p}" x2="${p}" y1="6" y2="233" ${style}/>`;
  function paint(){
    const l=logs[index];
    if(from<0 || l.sec<from || l.sec>to){
      from=zoom ? Math.max(0,Math.min(end-zoom,l.sec-Math.floor(zoom/2))) : 0;
      to=zoom?from+zoom:end;
      span=Math.max(1,to-from);
      const lo=boundaryReplay(logs,from),hi=boundaryReplay(logs,to,true);
      const {points,marks,dense,notches}=markersReplay(logs,lo,hi,from,span);
      let svg=`<g stroke="var(--border)" stroke-width="1">
        ${(n?ticks:[0]).map(f=>`<line x1="0" x2="100%" y1="${135-f*124}" y2="${135-f*124}"/>`).join('')}
        ${lanes.map((_,k)=>`<line x1="0" x2="100%" y1="${laneY(k)}" y2="${laneY(k)}" stroke-dasharray="2 4"/>`).join('')}
        ${[0,25,50,75,100].map(p=>selectLine(p+'%','stroke-dasharray="3 5"')).join('')}
      </g>`;
      hits=[];
      for(const a of notches) svg+=`<line x1="${xPos(a)}" x2="${xPos(a)}" y1="139" y2="143" stroke="var(--muted)"/>`;
      for(const a of points){
        const py=pointY(a,ceiling);
        svg+=`<circle cx="${xPos(a)}" cy="${py}" r="${points.size>60?2.3:4.9}" fill="${points.size>60?'var(--pink)':'url(#rp-pearl)'}"/>`;
        hits.push([a,py]);
      }
      marks.forEach((set,k)=>{
        for(const a of set){ svg+=iconReplay(xPos(a),k); hits.push([a,laneY(k)]) }
      });
      q('frame').innerHTML=svg;
      root.querySelector('.rp-times').innerHTML=`<span>${elapsedReplay(from)}</span>${to>from?`<span>${elapsedReplay(to)}</span>`:''}`;
      q('dense').textContent=dense?' 近い時刻は最大・最小と各種の最初の印に絞ります。全件は一覧へ。':'';
    }
    const p=xPos(l);
    q('focus').innerHTML=selectLine(p,'stroke="var(--pink)" stroke-width="1.5" stroke-dasharray="4 3"')+
      (observed(l)?`<circle cx="${p}" cy="${pointY(l,ceiling)}" r="6" fill="var(--panel)" stroke="var(--pink)" stroke-width="3"/>`:'')+
      lanes.map((lane,k)=>lane.test(l)?iconReplay(p,k,true):'').join('');
  }
  function showPage(num){
    const last=Math.ceil(logs.length/PAGE)-1;
    const target=Math.max(0,Math.min(last,num));
    if(target!==page){
      page=target;
      q('list').innerHTML=logs.slice(page*PAGE,(page+1)*PAGE).map((l,j)=>{
        const values=shortLog(l,row.unit);
        return `<button data-rp-i="${page*PAGE+j}" type="button">
          <span><b>${elapsedReplay(l.sec)}</b>${esc(l.event)}</span>
          <span>${values||(!l.note?'数値未入力':'')}</span>${l.note?`<span class="rp-clip">${esc(l.note)}</span>`:''}
        </button>`;
      }).join('');
      if(last){
        q('back').disabled=!page;
        q('more').disabled=page===last;
        q('page').textContent=fmtReplay(page+1)+' / '+fmtReplay(last+1);
      }
    }
    const list=q('list');
    for(const b of list.children)b.setAttribute('aria-pressed',String(+b.dataset.rpI===index));
    if(list.scrollHeight>list.clientHeight){
      const selected=list.querySelector('[aria-pressed=true]');
      if(!selected){list.scrollTop=0;return}
      const box=list.getBoundingClientRect(),active=selected.getBoundingClientRect();
      if(active.top<box.top)list.scrollTop+=active.top-box.top;
      else if(active.bottom>box.bottom)list.scrollTop+=active.bottom-box.bottom;
    }
  }
  function seek(i){
    index=Math.max(0,Math.min(logs.length-1,i));
    paint();
    q('prev').disabled=index===0;
    q('next').disabled=index===logs.length-1;
    q('count').textContent=fmtReplay(index+1)+' / '+fmtReplay(logs.length);
    q('detail').innerHTML=detailReplay(logs,index,row);
    showPage(Math.floor(index/PAGE));
  }
  q('prev').onclick=()=>seek(index-1);
  q('next').onclick=()=>seek(index+1);
  if(q('zoom')) q('zoom').onchange=e=>{zoom=+e.target.value;from=-1;paint()};
  if(q('back')){
    q('back').onclick=()=>showPage(page-1);
    q('more').onclick=()=>showPage(page+1);
  }
  q('list').onclick=e=>{
    const b=e.target.closest('[data-rp-i]');
    if(!b)return;
    seek(+b.dataset.rpI);
    const pos=q('detail').getBoundingClientRect();
    if(pos.bottom<60 || pos.top>innerHeight-100)q('detail').scrollIntoView({block:'center'});
  };
  q('plot').onclick=e=>{
    const rect=q('plot').getBoundingClientRect(),px=e.clientX-rect.left,py=e.clientY-rect.top;
    let nearest=null,distance=16;
    for(const [a,y] of hits){
      const d=Math.hypot(x(a)/100*rect.width-px,y-py);
      if(d<distance){distance=d;nearest=a}
    }
    if(nearest){
      let i=boundaryReplay(logs,nearest.sec);
      while(i<logs.length && logs[i]!==nearest)i++;
      return seek(i);
    }
    const t=from+span*px/rect.width;
    let i=boundaryReplay(logs,t);
    if(i>0 && (i===logs.length || Math.abs(t-logs[i-1].sec)<=Math.abs(t-logs[i].sec)))i--;
    if(logs[i]?.sec>=from && logs[i].sec<=to)seek(i);
  };
  seek(0);
}
