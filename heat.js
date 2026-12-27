import {heatmap,summary,metric} from './metrics.js';
import {days,dialog,esc,fmt,icon,metricNames,opt,pad,unitName,units} from './ui.js';

function span(day,h,step) {
  return days[day]+'曜 '+pad(h)+':00〜'+pad(h+step-1)+':59';
}
function valueText(value,unit){
  if(value==null) return '分析不可・未入力';
  return (value>0 && value<0.000001?'<0.000001':fmt(value))+' '+unit;
}
function sample(item){
  return '有効 '+fmt(item.n)+' / '+fmt(item.rows.length)+'配信';
}
function table(rows,step){
  const groups=heatmap(rows), cells=[];
  for(const day of [1,2,3,4,5,6,0]){
    for(let h=0;h<24;h+=step){
      const slots=Array.from({length:step},(_,i)=>groups.get(day+':'+(h+i))||[]);
      const subset=step===1?slots[0]:slots.flat();
      cells.push({day,h,rows:subset,slots,metrics:subset.length?summary(subset):null});
    }
  }
  return cells;
}

function details(item,key,unit,openRow){
  const {day,h,rows,slots}=item;
  const all=[...rows].sort((a,b)=>b.start.localeCompare(a.start));
  const breakdown=slots.length>1?'<div class="hm-break">'+slots.map((set,i)=>{
    const m=summary(set)[key];
    const value=!set.length?'配信なし':m.value==null?'未入力':valueText(m.value,unit);
    return '<div><span>'+pad(h+i)+'時台</span><b>'+esc(value)+'</b><small>有効 '+m.n+' / '+set.length+'</small></div>';
  }).join('')+'</div>':'';
  const c=dialog(span(day,h,slots.length),`
    <div class="hm-detail">
      <div class="between"><span>${esc(metricNames[key])}・JST</span><span class="minor">${esc(sample(item))}</span></div>
      <strong>${esc(valueText(item.value,unit))}</strong>
      ${breakdown}
      <div class="between"><h3>対象の配信</h3><small>開始日時順</small></div>
      <div class="hm-sessions"></div><div class="hm-pages"></div>
    </div>`);
  const list=c.querySelector('.hm-sessions'), pages=c.querySelector('.hm-pages');
  const size=12;
  let at=0;
  function render(){
    list.innerHTML=all.slice(at,at+size).map((r,i)=>{
      const x=metric(r,key);
      const time=r.start.replace('T',' ').replaceAll('-','/');
      const label=r.title||r.kind||'タイトルなし';
      return `<button type="button" data-row="${i+at}"><span><small>${esc(time)}</small>${esc(label)}</span><b>${esc(x==null?'未入力':valueText(x,unit))}</b>${icon('arrow')}</button>`;
    }).join('');
    pages.innerHTML=all.length<=size?'':`
      <button type="button" data-step="-1" ${at===0?'disabled':''}>前へ</button>
      <small>${at+1}–${Math.min(at+size,all.length)} / ${all.length}</small>
      <button type="button" data-step="1" ${at+size>=all.length?'disabled':''}>次へ</button>`;
  }
  pages.onclick=e=>{
    const b=e.target.closest('[data-step]');
    if(!b)return;
    at+=Number(b.dataset.step)*size;
    render();list.scrollIntoView({block:'start'});
  };
  list.onclick=e=>{
    const b=e.target.closest('[data-row]');
    if(!b)return;
    const row=all[Number(b.dataset.row)];
    c.closest('dialog')?.close();
    openRow(row);
  };
  render();
}

// 選択条件は呼出側で統一。狭いパネルは3時間にまとめ、タップで各時刻の内訳を開く。
export function heat(el,{rows,openRow,state={}}){
  const keys=['count','unique','followRate','giftRate'];
  let key=keys.includes(state.heatKey)?state.heatKey:'count';
  el.innerHTML=`
    <div class="hm-wrap">
      <div class="between hm-head"><h2>曜日 × 開始時間</h2>
        <select aria-label="ヒートマップの指標">${keys.map(k=>opt(k,k==='unique'?'延べユニーク':metricNames[k],key)).join('')}</select>
      </div>
      <div class="hm-body"></div>
    </div>`;
  const root=el.querySelector('.hm-wrap'), graph=root.querySelector('.hm-body');
  const currencies=units(rows);
  let step=0, cells=[], active=[];
  function render(width){
    const next=width>=760?1:3;
    if(step!==next){
      step=next;
      cells=table(rows,step);
    }
    const unit=unitName(key,currencies[0]);
    if(!rows.length){
      graph.innerHTML='<p class="muted hm-note">選択した条件に配信がありません。</p>';
      return;
    }
    if(key==='giftRate' && currencies.length>1){
      graph.innerHTML=`<p class="muted hm-note">ギフトの単位が混在しています。絞り込みで単位を1つ選んでください。</p><div class="hm-units">${currencies.map(u=>'<span>'+esc(u)+'</span>').join('')}</div>`;
      return;
    }
    active=cells.map(g=>({...g,...(g.metrics?.[key]||{value:null,n:0})}));
    const max=Math.max(0,...active.map(i=>i.value??0));
    const n=active.reduce((a,i)=>a+i.n,0);
    const short=active.every(i=>i.value==null || String(i.value).length<=3);
    const cols=24/step;
    const heads=Array.from({length:cols},(_,i)=>'<span>'+pad(i*step)+'</span>').join('');
    const grid=active.map((c,i)=>{
      const first=c.h===0?'<span class="hm-day">'+days[c.day]+'</span>':'';
      if(!c.rows.length)return first+'<span class="hm-cell hm-blank" aria-hidden="true"></span>';
      const level=c.value==null?'missing':c.value===0?'zero':Math.max(1,Math.ceil(5*(c.value/max)));
      const text=c.value==null?'–':c.value===0?'0':short?String(c.value):'';
      const name=span(c.day,c.h,step)+'　'+valueText(c.value,unit)+'　'+sample(c);
      return first+`<button type="button" class="hm-cell hm-${level}" data-cell="${i}" aria-label="${esc(name)}" title="${esc(name)}">${esc(text)}</button>`;
    }).join('');
    const note=key==='unique'?'ユニーク視聴者の延べ人数':key==='followRate'?'新規フォロー数 ÷ 配信時間':key==='giftRate'?'ギフト額 ÷ 配信時間':'配信回数';
    const legend=max>0?`<div class="hm-key"><span>0</span><i class="hm-1"></i><i class="hm-2"></i><i class="hm-3"></i><i class="hm-4"></i><i class="hm-5"></i><span>${esc(valueText(max,unit))}</span></div>`:'';
    graph.innerHTML=`
      <div class="between hm-meta minor"><span>${esc(note)} · ${step}時間幅</span><span>有効 ${fmt(n)} / ${fmt(rows.length)}配信</span></div>
      <div class="hm-grid" style="--hm-columns:${cols}" role="group" aria-label="日本時間の開始時刻別・${esc(note)}"><span>時</span>${heads}${grid}</div>
      <div class="hm-bottom minor">
        <div class="hm-status"><span><i class="hm-blank"></i>配信なし</span>${n<rows.length?'<span><i class="hm-missing"></i>未入力</span>':''}</div>
        ${legend}
      </div>
      <p class="minor">${n?'セルをタップすると'+(step>1?'1時間ごとの内訳と':'')+'配信の詳細を確認できます。':'分析不可・未入力。必要な値を記録してください。'}</p>`;
  }
  root.querySelector('select').onchange=e=>{
    key=state.heatKey=e.target.value;
    render(root.clientWidth);
  };
  graph.onclick=e=>{
    const b=e.target.closest('button[data-cell]');
    if(b)details(active[Number(b.dataset.cell)],key,unitName(key,currencies[0]),openRow);
  };
  render(root.clientWidth);
  if(typeof ResizeObserver==='undefined')return ()=>{};
  const observer=new ResizeObserver(([entry])=>{
    if(!root.isConnected){observer.disconnect();return;}
    const w=entry.contentRect.width;
    if(w>0 && (w>=760?1:3)!==step)render(w);
  });
  observer.observe(root);
  return ()=>observer.disconnect();
}
