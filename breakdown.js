import {groups,metric,summary} from './metrics.js';

const keys = new Set(['count','hours','unique','fresh','follows','comments','gifts','amount','received']);
const dimensions = new Set(['kind','app','slot','weekday','audience']);
const share = (value,total) => value == null || !(total > 0) ? null : Math.min(100,value / total * 100);

function labelOf(group,id) {
  if(group==='audience') return id==='fresh' ? '新規視聴者' : 'リピーター';
  if(group==='slot') return id+'〜'+(+id+2)+'時台';
  if(group==='weekday') return '日月火水木金土'[+id]+'曜日';
  return id || '未分類';
}

// Keep the full drill-down population. Only complete pairs contribute to either
// audience slice, and a session with no classified viewers contributes to neither.
function audience(rows) {
  const paired = rows.filter(r=>metric(r,'newShare')!==null);
  const s = summary(paired), n = paired.length;
  const sets = new Map(['fresh','repeat'].map(id=>[
    id, {rows,n,metricKey:id,value:s[id].value}
  ]));
  return {sets,n,size:rows.length,total:n ? s.fresh.value+s.repeat.value : null};
}

function slice(rows,key) {
  const s = summary(rows);
  return {rows,metricKey:key,...s[key],duration:s.hours.value};
}

function period(rows,group,key,unit) {
  if(group==='audience') return audience(rows);
  let currency = '';
  if(key==='amount') {
    if(unit) rows=rows.filter(r=>r.unit===unit);
    const measured = new Set(rows.filter(r=>r.amount!=null && r.unit).map(r=>r.unit));
    if(measured.size>1) return {sets:new Map(),n:0,size:rows.length,total:null};
    currency=unit || measured.values().next().value || '';
  }
  const s=summary(rows), {value:total,n}=s[key], size=rows.length;
  const duration=n===size && s.hours.n===size ? s.hours.value : null;
  const sets=new Map();
  for(const [id,bucket] of groups(rows,group)) sets.set(id,slice(bucket,key));
  return {sets,n,size,total,duration,currency};
}

// Callers provide matching periods after applying the same dashboard filters.
// Compare raw group keys before sorting or bundling categories in either period.
export function breakdown(rows,{group='kind',key='follows',unit='',previousRows=null}={}) {
  if(!dimensions.has(group) || (group!=='audience' && !keys.has(key)))
    throw new RangeError('対応していない分類または指標です');
  const {sets,total,n,size,duration,currency}=period(rows,group,key,unit);
  const prior=previousRows && total>0 && n===size ? period(previousRows,group,key,unit) : null;
  const compare=prior && prior.total>0 && prior.n===prior.size && prior.currency===currency;
  const ordered=[...sets.entries()];
  if(group!=='audience') ordered.sort((a,b)=>(b[1].value??-1)-(a[1].value??-1));

  function segment(id,label,part) {
    const percent=share(part.value,total);
    const before=compare && id!==null ? prior.sets.get(id) : null;
    const priorPercent=before ? share(before.value,prior.total) : null;
    return {
      label,value:part.value,percent,n:part.n,size:part.rows.length,
      rows:part.rows,metricKey:part.metricKey,
      delta:percent!=null && priorPercent!=null ? percent-priorPercent : null,
      timeShare:share(part.duration,duration)
    };
  }
  const limit=ordered.length>6 ? 5 : ordered.length;
  const segments=ordered.slice(0,limit).map(([id,part])=>{
    const label=!id && sets.has('未分類') ? '未分類（空欄）' : labelOf(group,id);
    return segment(id,label,part);
  });
  if(ordered.length>limit){
    const tail=ordered.slice(limit), rest=tail.flatMap(([,part])=>part.rows);
    segments.push(segment(null,'他'+tail.length+'分類',slice(rest,key)));
  }
  return {total,n,size,segments};
}
