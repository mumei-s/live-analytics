import {servicePanel} from './profile.js';
import {netaBar,netaBreakdown} from './neta.js';
import {metric,summary,stats,byUnit,groups,filter,previous,range,insights} from './metrics.js';
import {fmt,esc,opt,today,dateLabel,metricNames as names,unitName,metricOptions,unitMetric,units,days,dialog,icon,pad} from './ui.js';
import {exportSummaryCSV,exportCSV} from './data.js';
import {trend,scatter,metricColor} from './charts.js';
import {heat} from './heat.js';
import {mountRing} from './rings.js';
import {replay} from './replay.js';

const tabs=['概要','企画・時間','獲得','収益','配信内'];
const periods=[['7','7日'],['30','30日'],['90','90日'],['custom','指定'],['all','全期間']];
const emptyFilters=()=>({kind:'',app:'',weekday:'',hour:'',unit:''});
const dateRange=p=>({from:today(+p-1),to:today()});
const span=({from,to})=>from?from.replaceAll('-','/')+' – '+to.replaceAll('-','/'):'全期間';
const allKeys=['count','hours','views','unique','uniqueMean','peak','avg','fresh','repeat','newShare','repeatShare','follows','conversion','followRate','comments','reactions','gifts','amount','giftRate','received','incomeRate','watchMinutes','avgSeconds','chatters','gifters','impressions','clicks','retentionStart','retentionEnd','ctr','retention','chatterRate','gifterRate'];
function demos(){
 const sessions=[];
 for(let i=0;i<40;i++){
  const kind=['雑談','初見歓迎','お題・即興','参加型'][i%4];
  const hour=[19,21,18,22,20,22,19,21][i%8];
  const start=today(60-Math.floor(1.5*i))+'T'+hour+':00';
  const minutes=45+i%5*10;
  const end=new Date(Date.parse(start+'Z')+60000*minutes).toISOString().slice(0,16);
  const unique=108+i*5+(i*31%97)+(i%4)*30-(i%3)*20,peak=Math.round(unique*.31);
  const follows=Math.round((i%4===3?.092:.038)*unique)+i%5;
  const fresh=Math.round(unique*(i%4===1?.68:.41));
  const gifts=4+i*11%9;
  const logs=['オープニング','初見対応','企画開始','見せ場','企画終了','告知'].map((event,j)=>({
   id:'d'+j,sec:Math.round(j*minutes*60/6),cc:Math.round(peak*[.2,.43,.8,1,.68,.55][j]),
   follows:j===3?3:j===1?1:0,comments:(i+j)%8,gifts:j===3?3:j===1?1:0,amount:j===3?300:j===1?100:0,event,note:''
  }));
  sessions.push({id:'demo-'+i,app:'デモ配信',kind,title:['夜の雑談','初見さんと質問タイム','お題でひとこと','みんなで投票'][i%4],start,end,
   unit:'pt',source:'デモ（架空の記録）',views:Math.round(unique*1.46),peak,avg:Math.round(peak*.55),unique,follows,comments:36+i*7%143,
   reactions:50+i*19%270,watchMinutes:unique*7,avgSeconds:220+i*5,chatters:17+i%7,gifters:3+i%2,impressions:unique*4,clicks:Math.round(unique*.62),retentionStart:20,retentionEnd:8+i%10,fresh,repeat:unique-fresh,gifts,received:i%7?gifts*24:null,amount:gifts*100,logs})
 }
 return sessions
}
// The paths are decorative. They do not encode values or sit over the controls.
const lightTrail='M-15 130 C244 88 288 228 525 166 S758 70 831 96';
const lights=`<div class="illumination" aria-hidden="true">
  <svg viewBox="0 0 800 196" preserveAspectRatio="none" fill="none">
   <defs><linearGradient id="prism"><stop stop-color="#ff77b6"/><stop offset=".42" stop-color="#ffe4cb"/><stop offset=".64" stop-color="#fff"/><stop offset=".8" stop-color="#ff70c1"/><stop offset="1" stop-color="#9c81ff"/></linearGradient></defs>
   <path d="M-15 150 C225 100 391 227 614 146 Q731 106 814 132" stroke="#fff8e9" stroke-width="1.3" opacity=".7"/>
   <path d="M32 172 Q256 225 540 159 T825 55" stroke="url(#prism)" stroke-width="1.8"/>
   <path d="${lightTrail}" stroke="url(#prism)" stroke-width="9" opacity=".32"/>
   <path d="${lightTrail}" stroke="url(#prism)" stroke-width="2"/>
   <path d="${lightTrail}" pathLength="1" class="stream" stroke="#fff" stroke-width="3.5"/>
  </svg>
  <i class="flare"></i><i class="flare"></i><i class="flare"></i><i class="flare"></i><i class="flare"></i>
 </div>`;
function welcome(el,toggle,ready,onStart,go,source){
 const todayJST=today();
 const weekday=['SUN','MON','TUE','WED','THU','FRI','SAT'][new Date(todayJST+'T00:00:00Z').getUTCDay()];
 el.innerHTML=`<section class="cover journal-cover">${lights}
  <div class="cover-copy">
   <h1><time datetime="${todayJST}" aria-label="${todayJST} JST"><span>${todayJST.slice(0,4)}</span>${todayJST.slice(5).replace('-','.')}<b>${weekday}</b></time></h1>
   <button class="primary" data-go="new">${icon('plus')}配信を記録</button>
  </div>
 </section>
 <div data-neta-bar hidden></div>
 <div class="first-steps">
  <div id="firstapp"></div>
  <div class="preview-rail">
   <button id="demo">
    <span class="demo-photo" aria-hidden="true"></span>
    <span>デモで分析画面を見る<small>架空の記録でグラフを試せます。</small></span>${icon('arrow')}
   </button>
   <button data-go="manage">CSV取込・復元 ${icon('arrow')}</button>
  </div>
 </div>
 <p class="muted privacy">記録はこのブラウザに保存されます。端末を替える前に「データ」からJSONを保存してください。</p>`;
 servicePanel(el.querySelector('#firstapp'),{ready,recordCount:0,onStart});
 el.refreshNeta=()=>netaBar(el.querySelector('[data-neta-bar]'),source,go,ready);el.refreshNeta();
 el.querySelector('#demo').onclick=toggle;
}
function timeDialog(d,apply){
 const c=dialog('期間を指定',`<form class="filters"><label>開始日<input required type="date" name="from" value="${d.from||today(29)}" min="1000-01-01" max="9999-12-31"></label><label>終了日<input required type="date" name="to" value="${d.to||today()}" min="1000-01-01" max="9999-12-31"></label><p class="muted">開始日・終了日を含む日本時間の範囲です。</p><button class="primary">適用する</button></form>`);
 const form=c.querySelector('form');
 form.oninput=()=>form.to.setCustomValidity('');
 form.onsubmit=e=>{
  e.preventDefault();
  const from=form.from.value,to=form.to.value;
  if(to<from){form.to.setCustomValidity('開始日以降を指定してください');form.reportValidity();return}
  c.closest('dialog').close();apply({from,to})
 }
}
function filtersDialog(rows,q,apply){
 const selectors=[['app','配信アプリ'],['kind','企画'],['weekday','開始曜日'],['hour','開始時間帯'],['unit','ギフト単位']];
 const c=dialog('絞り込み',`<form class="filters">${selectors.map(([k,label])=>{
  const values=k==='weekday'?['1','2','3','4','5','6','0']:k==='hour'?Array.from({length:24},(_,i)=>String(i)):[...new Set(rows.map(r=>r[k]).filter(Boolean))].sort();
  return `<label>${label}<select name="${k}"><option value="">すべて</option>${values.map(v=>opt(v,k==='hour'?v+'時台':k==='weekday'?days[+v]+'曜日':v,q[k])).join('')}</select></label>`
 }).join('')}<div class="between"><button type="button">条件をクリア</button><button class="primary">適用する</button></div></form>`);
 const submit=obj=>{c.closest('dialog').close();apply(obj)};
 c.querySelector('form').onsubmit=e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.target)))};
 c.querySelector('button').onclick=()=>submit(emptyFilters())
}
function delta(now,old,k,unit){
 if(now==null||old==null)return '—';
 const d=now-old;
 const u=unitName(k)==='%'?'pt':unitName(k,unit);
 return `<span class="${d>0?'up':d<0?'down':''}">${d>0?'+':''}${fmt(d)}${d===0?'':' '+esc(u)}</span>`
}
function cards(keys,ctx){
 const {cur,prev,rows,unit,prior}=ctx;
 return `<div class="kpis">${keys.map(k=>{
  const v=cur[k],value=v.value;
  return `<div class="kpi"><div>${names[k]}</div><strong>${fmt(value)}<small>${value===null?'':esc(unitName(k,unit))}</small></strong>
  <div class="qual">${v.n<rows.length||value==null?'有効 '+v.n+'/'+rows.length+'配信':prior&&prev[k].n&&prev[k].n===prev.count.value?'前期比 '+delta(value,prev[k].value,k,unit):'有効 '+v.n+'配信'}</div></div>`
 }).join('')}</div>`
}
function compare(ctx){
 const {cur,prev,rows,prior,unit,oldUnit,period,oldRows}=ctx;
 const multi=unit!==oldUnit;
 const keys=allKeys.filter((k,i)=>(i<21||cur[k].n||prev[k].n)&&(!unitMetric(k)||units(rows.concat(oldRows)).length<=1));
 const cell=(obj,k,total,u)=>`<b>${fmt(obj[k].value)}</b>${obj[k].value!=null?' '+esc(unitName(k,u)):''}<small>${obj[k].n}/${total}件</small>`;
 return `<section class="panel comp"><h2>${prior?'前期間との比較':'指標一覧'}</h2>
 <p class="muted">${prior?'前期 '+span(prior)+' · '+oldRows.length+'配信'+(period.to===today()?'（最終日は現在と同じ時刻まで）':''):'全期間・未来を含む期間は比較対象外です。'}</p><p class="minor">各値の下は有効件数 / 対象件数。未入力・分母0は「—」。</p>
 <table><thead><tr><th>指標</th><th>今回</th>${prior?'<th>前期</th><th>差</th>':''}</tr></thead><tbody>${keys.map(k=>{
  const ok=cur[k].n===rows.length&&prev[k].n===oldRows.length&&oldRows.length&&(!unitMetric(k)||!multi);
  return `<tr><th>${names[k]}</th><td>${cell(cur,k,rows.length,unit)}</td>${prior?`<td>${cell(prev,k,oldRows.length,oldUnit)}</td><td>${ok?delta(cur[k].value,prev[k].value,k,unit):'—'}</td>`:''}</tr>`
 }).join('')}</tbody></table>
 <p class="minor">欠測がある指標は差を省略。混在するギフト額は単位を絞って比較してください。</p></section>`
}
function advice(ctx){
 const hints=insights(ctx.rows,{...ctx.period,previousRows:ctx.prior?ctx.oldRows:undefined});
 return `<section class="panel hints"><h2>次の配信に向けて</h2>${hints.map(h=>`<div><h3>${esc(h.title)}</h3><p class="muted">${esc(h.detail)}</p></div>`).join('')}
 <p class="minor">記録上の傾向です。企画や時間帯が成果の原因とは限りません。</p></section>`
}
function deeper(ctx){
 const totals=ctx.cur;
 const rates=['ctr','retention','chatterRate','gifterRate'];
 const show=rates.some(k=>totals[k].n)||totals.watchMinutes.n||totals.avgSeconds.n;
 return `<section class="panel deeper"><h2>視聴の開始・継続・参加</h2><p class="muted">配信後の「詳細分析の項目」で、公式の集計値を入力すると表示されます。</p>
 ${show?rates.map(k=>{
  const {value,n}=totals[k];
  return `<div class="rate" style="--metric:${metricColor(k)}"><div class="between"><b>${names[k]}</b><span>${value==null?'分析不可・未入力':fmt(value)+'%'}</span></div>
   ${value!=null?`<div class="bar"><i style="width:${Math.min(100,value)}%"></i></div>`:''}
   <small>有効 ${n}/${ctx.rows.length}配信</small></div>`
 }).join('')+'<div class="between">'+['watchMinutes','avgSeconds'].map(k=>`<div><small>${names[k]}</small><h3>${fmt(totals[k].value)} ${unitName(k)}</h3><small>有効 ${totals[k].n}件</small></div>`).join('')+'</div>':'<p class="no-value">分析不可・未入力</p>'}
 <p class="minor">継続率は開始時と同じ対象者で計算。途中参加者を含む同時視聴の増減からは算出しません。</p></section>`
}
function comparisonGroup(el,ctx,openRow,state){
 const keys=['followRate','follows','unique','conversion','fresh','repeat','views','comments','gifts','amount','giftRate','received','incomeRate','hours','watchMinutes','avgSeconds','chatters','gifters','impressions','clicks','retentionStart','retentionEnd','ctr','retention','chatterRate','gifterRate'];
 el.innerHTML=`<div class="between"><h2>グループ別の比較</h2><div class="line"><select aria-label="比較グループ">${opt('kind','企画',state.group)}${opt('slot','時間帯',state.group)}${opt('app','アプリ',state.group)}</select><select aria-label="比較指標">${metricOptions(keys,state.key)}</select></div></div><div class="rank"></div>`;
 const [group,selector]=el.querySelectorAll('select'),body=el.querySelector('.rank');
 let page=0;
 function show(){
  const k=selector.value,g=group.value;
  state.key=k;state.group=g;
  body.style.setProperty('--metric',metricColor(k));
  if(unitMetric(k)&&units(ctx.rows).length>1){body.innerHTML='<p class="no-value">ギフトの単位を1つに絞ってください。</p>';return}
  const sets=[...groups(ctx.rows,g)].map(([name,rows])=>({name:g==='slot'?name+'〜'+(+name+2)+'時台':name||'未入力',rows,s:stats(rows,k),m:summary(rows)[k]})).sort((a,b)=>(b.m.value??-1)-(a.m.value??-1));
  const max=sets.reduce((a,x)=>Math.max(a,x.m.value||0),1e-9);
  const maxPoint=sets.reduce((a,x)=>Math.max(a,x.s.max||0),1e-9);
  const u=esc(unitName(k,ctx.unit));
  const limit=12,sub=sets.slice(page*limit,(page+1)*limit);
  body.innerHTML=`<p class="muted">${names[k]}（${u}）· 棒はグループ集計、点は配信ごとの分布です。各行で配信を確認できます。</p>${sub.map(({name,rows,s,m},i)=>{
   const bins=new Map();
   for(const v of s.values){const t=Math.round(v/maxPoint*100);bins.set(t,(bins.get(t)||0)+1)}
   return `<button class="groupitem" data-group="${i}"><span class="between"><b>${esc(name)}</b><span><small>有効 ${s.n}/${rows.length}配信　</small>${fmt(m.value)} ${m.value==null?'':u}</span></span>
    <span class="bar"><i style="width:${(m.value||0)/max*100}%"></i></span>
    ${s.n?`<span class="dist">${[...bins].map(([x,n])=>`<i style="left:${x}%;opacity:${Math.min(1,.45+.15*n)}"></i>`).join('')}</span>
    <small>中央値 ${fmt(s.median)}　平均 ${fmt(s.mean)}　範囲 ${fmt(s.min)}〜${fmt(s.max)}</small>`:'<small>分析不可・未入力</small>'}</button>`
  }).join('')}${sets.length>limit?`<div class="between"><button class="backpage" ${page===0?'disabled':''}>前へ</button>${page+1} / ${Math.ceil(sets.length/limit)}<button class="forward" ${(page+1)*limit>=sets.length?'disabled':''}>次へ</button></div>`:''}
  <p class="minor">分布の共通目盛りは 0〜${fmt(maxPoint===1e-9?0:maxPoint)} ${u}。同じ位置の点は重なります。時間効率は合計値÷有効時間、平均は配信別の単純平均です。</p>`;
  body.querySelectorAll('[data-group]').forEach((b,i)=>b.onclick=()=>{
   const {name,rows}=sub[i];
   const c=dialog(name,`<p class="minor">${names[k]} · ${rows.length}配信</p><div class="dlist">${rows.map(r=>`<button><span>${dateLabel(r.start)}<small>${esc(r.title||'タイトルなし')}</small></span><b>${fmt(metric(r,k))} ${u}</b></button>`).join('')}</div>`);
   c.querySelectorAll('button').forEach((btn,j)=>btn.onclick=()=>{c.closest('dialog').close();openRow(rows[j])});
  });
  if(sets.length>limit){
   body.querySelector('.backpage').onclick=()=>{page--;show()};
   body.querySelector('.forward').onclick=()=>{page++;show()}
  }
 }
 group.onchange=selector.onchange=()=>{page=0;show()};show()
}
function money(ctx){
 const prices=byUnit(ctx.rows);
 return `<section class="panel money" style="--metric:${metricColor('amount')}"><h2>単位別ギフト</h2><p class="muted">確定受取額は円で集計。ギフト額は実際の利益を示しません。</p>
 ${prices.length?prices.map(b=>`<div class="unitrow"><h3>${esc(b.unit)}</h3><div class="between">${['gifts','amount','giftRate'].map(k=>`<span><small>${names[k]}</small><b>${fmt(b[k].value)} ${esc(unitName(k,b.unit))}</b><small>有効 ${b[k].n}件</small></span>`).join('')}</div></div>`).join(''):'<p class="no-value">ギフト単位が未入力です。</p>'}
 ${ctx.rows.some(r=>!r.unit&&r.gifts!=null)?'<p class="minor">単位未入力のギフト件数は上部の件数のみに含めています。</p>':''}</section>`
}
function selectSession(el,ctx,id,go,demo){
 const ordered=ctx.rows.slice().reverse(),chosen=ordered.find(r=>r.id===id)||ordered[0];
 el.innerHTML=`<section class="panel pick"><label>配信を選択<select>${ordered.map(r=>opt(r.id,dateLabel(r.start)+'　'+(r.title||r.kind||'タイトルなし')+'（'+(r.logs?.length||0)+'記録）',chosen.id)).join('')}</select></label></section><div id="session"></div>`;
 const select=el.querySelector('select'),host=el.querySelector('#session');
 function show(){
  const row=ordered.find(r=>r.id===select.value);
  replay(host,{row,go,demo})
 }
 select.onchange=show;show()
}
export function dashboard(el,{rows:source,demo,bars,toggle,go,ready,onSummary,onStart}){
 if(!demo&&!source.length){welcome(el,toggle,ready,onStart,go,source);if(!ready)el.querySelectorAll('[data-go]').forEach(b=>b.disabled=true);return}
 const all=(demo?demos():[...source]).sort((a,b)=>a.start.localeCompare(b.start));
 let p='30',period=dateRange('30'),q=emptyFilters(),tab=0,dispose=[],selected;
 const groupState={},heatState={},ringState={};
 function clear(){dispose.forEach(fn=>fn?.());dispose=[]}
 function openRow(r){
  selected=r.id;tab=4;render();window.scrollTo(0,0)
 }
 function render(){
  clear();
  const until=new Date(Date.now()+32400000).toISOString().slice(11,19);
  const prior=period.to<=today()?previous(period):null;
  const rows=filter(all,{...q,...period}).filter(r=>period.to!==today()||r.start.slice(0,10)!==today()||r.start.slice(11)<=until);
  const oldRows=prior?filter(all,{...q,...prior}).filter(r=>period.to!==today()||r.start.slice(0,10)!==prior.to||r.start.slice(11)<=until):[];
  const cur=summary(rows),prev=summary(oldRows);
  if(!demo)onSummary?.(rows.length?{
   period:span(period),filtered:Object.values(q).some(Boolean),
   app:rows[0].app&&rows.every(r=>r.app===rows[0].app)?rows[0].app:'',
   count:cur.count,unique:cur.unique,follows:cur.follows
  }:null);
  const ctx={rows,oldRows,cur,prev,period,prior,unit:units(rows)[0]||'',oldUnit:units(oldRows)[0]||''};
  const active=Object.entries(q).filter(([,v])=>v!=='');
  const dates=span(p==='all'?range(rows):period);
  const shortDates=dates.replace(/^(\d{4}\/)(.+ – )\1/, '$1$2');
  el.innerHTML=`<div class="cover report-cover">${lights}
    <h1>配信レポート</h1>
    <div class="rangebar"><span>${shortDates} · JST</span><b>${rows.length} 配信</b></div>
    ${demo?'<div class="demo-line"><p class="demoalert">デモ表示中・架空データ</p><button id="toggle">デモを終了</button></div>':`<button class="primary" data-go="new">${icon('plus')}配信を記録</button>`}
   </div>
   ${!demo?'<div data-neta-bar hidden></div>':''}
   ${!demo?'<details class="profile-report"><summary>配信先・プロフィール設定</summary><div id="report-profile"></div></details>':''}
   <div class="filterbar"><div class="periods">${periods.map(([k,v])=>`<button data-period="${k}" aria-pressed="${p===k}">${v}</button>`).join('')}</div>
    <button id="filter" aria-label="絞り込み" class="${active.length?'selected':''}">${icon('filter')}<span>絞り込み</span>${active.length||''}</button></div>
   <div class="rangebar applied">${active.map(([k,v])=>`<button data-remove="${k}">${esc(k==='weekday'?days[+v]+'曜日':k==='hour'?v+'時台':v)} ×</button>`).join('')}</div>
   <div class="tabs">${tabs.map((v,i)=>`<button aria-pressed="${tab===i}">${v}</button>`).join('')}</div>
   <div id="results"></div>
   <div class="under">${!demo&&rows.length?`<button data-share-results>${icon('share')}結果を共有</button><button id="export" aria-label="絞り込み結果をCSV保存">CSV保存</button>`:''}${!demo?'<button class="plain" id="toggle">デモを見る</button>':''}</div>`;
  el.querySelector('#toggle').onclick=toggle;
  if(!demo){servicePanel(el.querySelector('#report-profile'),{ready,recordCount:source.length,onStart});el.refreshNeta=()=>netaBar(el.querySelector('[data-neta-bar]'),source,go,ready);el.refreshNeta();}
  el.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{
   const k=b.dataset.period;
   if(k==='custom')timeDialog(period,d=>{p=k;period=d;render()});
   else if(k!==p){p=k;period=k==='all'?{}:dateRange(k);render()}
  });
  el.querySelector('#filter').onclick=()=>filtersDialog(all,q,v=>{q=v;render()});
  el.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{q[b.dataset.remove]='';render()});
  el.querySelectorAll('.tabs button').forEach((b,i)=>b.onclick=()=>{if(i!==tab){tab=i;render()}});
  const exp=el.querySelector('#export');
  if(exp)exp.onclick=()=>{
   const c=dialog('CSV保存',`<p class="muted">表示条件に一致した${rows.length}配信を保存します。</p><div class="line"><button>集計CSV</button><button>配信別CSV</button></div>`);
   c.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
    try{(i?exportCSV:exportSummaryCSV)(rows);c.closest('dialog').close()}catch(e){dialog('出力エラー',esc(e.message))}
   })
  };
  const out=el.querySelector('#results');
  if(!rows.length){
   out.innerHTML='<section class="panel none"><h2>該当する配信がありません</h2><p class="muted">期間や絞り込み条件を変更してください。</p><button>全期間・全条件に戻す</button></section>';
   out.querySelector('button').onclick=()=>{p='all';period={};q=emptyFilters();render()};return
  }
  if(tab===4){selectSession(out,ctx,selected,go,demo);return}
  const mix='<section class="panel" id="mix"></section>';
  const graph='<section class="panel" id="trend"></section>',rank='<section class="panel" id="rank"></section>';
  if(tab===0){
   out.innerHTML=cards(['count','hours','unique','follows'],ctx)+
    `<div class="cols overview">${graph}${mix}</div>${!demo?netaBreakdown(rows):''}${advice(ctx)}${compare(ctx)}`
  }else if(tab===1){
   out.innerHTML=`<section class="panel" id="heat"></section><div class="cols">${rank}<div class="stack">${mix}${advice(ctx)}</div></div>`;
   dispose.push(heat(out.querySelector('#heat'),{rows,openRow,state:heatState}))
  }else if(tab===2){
   out.innerHTML=cards(['fresh','repeat','conversion','followRate'],ctx)+
    `<div class="cols"><div class="stack">${graph}<section class="panel" id="scatter"></section></div><div class="stack">${mix}${deeper(ctx)}${rank}</div></div>`;
   dispose.push(scatter(out.querySelector('#scatter'),{rows,openRow}))
  }else{
   out.innerHTML=cards(['gifts','received','incomeRate','hours'],ctx)+`<div class="cols"><div class="stack">${graph}${mix}</div><div class="stack">${money(ctx)}${rank}</div></div>`
  }
  const defaultGroup=tab===2||tab===0&&cur.newShare.n?'audience':'kind';
  const defaultKey=tab===3?(cur.gifts.n?'gifts':cur.received.n?'received':'amount'):cur.follows.n?'follows':cur.hours.n?'hours':'count';
  dispose.push(mountRing(out.querySelector('#mix'),{...ctx,filtered:active.length>0},ringState[tab]??={group:defaultGroup,key:defaultKey},openRow,demo));
  if(out.querySelector('#trend'))dispose.push(trend(out.querySelector('#trend'),{rows,openRow,initial:[demo&&bars?'follows':'unique','','follows','received'][tab]}));
  if(out.querySelector('#rank'))comparisonGroup(out.querySelector('#rank'),ctx,openRow,groupState[tab]??={key:tab===3?'incomeRate':'followRate',group:'kind'})
 }
 render();return clear
}
