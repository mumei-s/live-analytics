import {esc,fmt} from './ui.js';
export const NETA_PREFIX='live-analytics:neta-inbox:v1:';
const idOK=id=>typeof id==='string'&&/^neta-[0-9a-f]{32}$/.test(id);
const keys={kind:40,type:55,topic:150,style:60,ending:60,duration:30};
export const scopeIds=rows=>new Set(rows.flatMap(r=>(r.logs||[]).map(l=>l.id)));
function valid(r,k){
 return !!r&&idOK(r.id)&&k===NETA_PREFIX+r.id&&typeof r.at==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.at)&&Number.isFinite(Date.parse(r.at))&&Date.parse(r.at)<253402214400000&&
 Object.entries(keys).every(([n,max])=>typeof r[n]==='string'&&r[n].length<=max&&!/[\u0000-\u001f\u007f]/.test(r[n]))&&r.kind&&r.type
}
export function netaInbox(rows=[],draft=[],storage){
 const used=scopeIds(rows);for(const l of draft)used.add(l.id);
 const items=[];let invalid=0;
 try{
  storage=storage??localStorage;
  for(let i=0;i<storage.length;i++){
   const k=storage.key(i);if(!k?.startsWith(NETA_PREFIX))continue;
   try{const r=JSON.parse(storage.getItem(k));if(!valid(r,k)){invalid++;continue}if(!used.has(r.id))items.push(r)}catch{invalid++}
  }
  return {items:items.sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id)),invalid,unavailable:false}
 }catch{return {items,invalid,unavailable:true}}
}
export const netaTime=at=>new Date(Date.parse(at)+32400000).toISOString().slice(0,19).replace('T',' ');
export function netaLog(r,start,end){
 const t=Date.parse(r.at),s=Date.parse(start+'+09:00'),e=end?Date.parse(end+'+09:00'):Infinity;
 if(!Number.isFinite(t)||!Number.isFinite(s)||!(t>=s&&t<=e))return null;
 return {id:r.id,sec:Math.floor((t-s)/1000),cc:null,follows:null,comments:null,gifts:null,amount:null,
  event:('ネタ使用｜'+r.kind+'｜'+r.type).slice(0,100),
  note:'お題：'+r.topic+'\n演じ方：'+r.style+'　オチ：'+r.ending+'　長さ：'+r.duration+'\n使用時刻：'+netaTime(r.at)+' JST'}
}
export function consumeNeta(rows,storage){
 try{storage=storage??localStorage;for(const id of scopeIds(rows))if(idOK(id)&&storage.getItem(NETA_PREFIX+id)!==null)storage.removeItem(NETA_PREFIX+id)}catch{/* duplicate guard still excludes saved IDs */}
}
export function discardNeta(id,storage){
 if(!idOK(id))throw Error('記録IDが不正です');
 const dest=storage??localStorage;dest.removeItem(NETA_PREFIX+id)
}
export function netaBar(host,rows,go,ready=true){
 if(!host)return;
 const p=netaInbox(rows);
 if(!p.items.length&&!p.invalid&&!p.unavailable){host.hidden=true;host.innerHTML='';return}
 host.hidden=false;
 if(p.unavailable){host.textContent='ネタ使用履歴を開けませんでした。';return}
 const matches=rows.filter(r=>p.items.some(n=>netaLog(n,r.start,r.end))).sort((a,b)=>b.start.localeCompare(a.start));
 host.innerHTML=`<section class="panel neta-bar"><div class="between"><div><h2>ネタ使用履歴</h2><p class="minor">未反映 ${p.items.length}件${p.invalid?'・読込エラー '+p.invalid+'件':''}</p></div></div>
 ${p.items.length?`<p class="minor">最初の使用：${esc(netaTime(p.items[0].at))} JST</p>
 ${matches.length?`<label>関連する配信<select data-neta-session>${matches.map(r=>`<option value="${esc(r.id)}">${esc(r.start.replace('T',' '))} · ${esc(r.title||r.app||'配信')}</option>`).join('')}</select></label><button type="button" class="primary" data-neta-edit ${ready?'':'disabled'}>配信記録へ反映</button>`:''}
 <button type="button" data-neta-new ${ready?'':'disabled'}>${matches.length?'別の配信記録を作る':'配信記録を作る'}</button>`:''}</section>`;
 const edit=host.querySelector('[data-neta-edit]'),fresh=host.querySelector('[data-neta-new]');
 if(edit)edit.onclick=()=>go('edit',host.querySelector('[data-neta-session]').value);
 if(fresh)fresh.onclick=()=>go('new')
}
export function netaBreakdown(rows){
 const by=new Map(),seen=new Set();
 for(const row of rows)for(const l of row.logs||[]){
  if(!idOK(l.id)||!l.event?.startsWith('ネタ使用｜')||seen.has(l.id))continue;
  seen.add(l.id);
  const g=by.get(l.event)||{uses:0,cc:0,cn:0,follows:0,fn:0,gifts:0,gn:0};
  g.uses++;
  if(Number.isFinite(l.cc)){g.cc+=l.cc;g.cn++}
  if(Number.isFinite(l.follows)){g.follows+=l.follows;g.fn++}
  if(Number.isFinite(l.gifts)){g.gifts+=l.gifts;g.gn++}
  by.set(l.event,g)
 }
 if(!by.size)return '';
 return `<section class="panel neta-analysis"><h2>使用したネタの分析</h2><p class="muted">記録に反映されたネタだけを集計。反応はそのログへ実測値を入力した分のみ。成果との因果関係は示しません。</p>
 ${[...by].sort((a,b)=>b[1].uses-a[1].uses).map(([event,x])=>`<div class="neta-stat"><b>${esc(event.replace('ネタ使用｜','').replace('｜',' · '))}</b><span>${x.uses}回</span><div><small>同接平均 ${x.cn?fmt(x.cc/x.cn)+'人':'—'} (${x.cn}/${x.uses})</small><small>フォロー増 ${x.fn?fmt(x.follows)+'人':'—'} (${x.fn}/${x.uses})</small><small>ギフト増 ${x.gn?fmt(x.gifts)+'件':'—'} (${x.gn}/${x.uses})</small></div></div>`).join('')}</section>`
}
