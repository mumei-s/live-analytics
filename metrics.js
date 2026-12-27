// All timestamps are wall-clock times in Japan, including on a device set to another zone.
// Only session totals enter summary(). A blank official metric never falls back to logs.
const DAY = 86_400_000;
const DATE = /^\d{4}-\d\d-\d\d$/;
const TIME = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const numeric = v => Number.isFinite(v) && v >= 0;
const unitOf = r => typeof r.unit === 'string' ? r.unit.trim() : '';
const day = r => r.start.slice(0, 10);
const hour = r => String(Number(r.start.slice(11, 13)));

function serial(s) {
  if (!DATE.test(s)) return NaN;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(t) && ymd(t) === s ? t : NaN;
}
const ymd = t => new Date(t).toISOString().slice(0, 10);
export const dayOf = r => String(new Date(day(r) + 'T00:00:00Z').getUTCDay());
function seconds(r) {
  if (!TIME.test(r.start) || !TIME.test(r.end)) return null;
  const t = (Date.parse(r.end + '+09:00') - Date.parse(r.start + '+09:00')) / 1000;
  return t > 0 ? t : null;
}
export function hours(r) {
  const sec = seconds(r);
  return sec === null ? null : sec / 3600;
}
export function previous({from, to} = {}) {
  const start = serial(from), end = serial(to);
  if (!(end >= start)) return null;
  const a = ymd(2 * start - end - DAY);
  return DATE.test(a) ? {from: a, to: ymd(start - DAY)} : null;
}
export function range(rows) {
  let from = '', to = '';
  for (const r of rows) {
    const d = day(r);
    if (!from || d < from) from = d;
    if (d > to) to = d;
  }
  return {from, to};
}
function field(r, key) {
  if (key === 'weekday') return dayOf(r);
  if (key === 'hour') return hour(r);
  if (key === 'slot') return String(Math.floor(Number(hour(r)) / 3) * 3);
  if (key === 'cell') return dayOf(r) + ':' + hour(r);
  if (key === 'unit') return unitOf(r);
  return r[key] ?? '';
}
export function filter(rows, query = {}) {
  const {from, to} = query;
  const keys = ['app','kind','unit','weekday','hour','slot']
    .filter(k => query[k] != null && query[k] !== '');
  return rows.filter(r =>
    (!from || day(r) >= from) && (!to || day(r) <= to) &&
    keys.every(k => field(r,k) === String(query[k]))
  );
}
export function groups(rows, key) {
  const out = new Map();
  for (const r of rows) {
    const label = field(r,key);
    if (!out.has(label)) out.set(label, []);
    out.get(label).push(r);
  }
  return out;
}
export const heatmap = rows => groups(rows,'cell');

const sums = ['views','unique','fresh','repeat','follows','comments','reactions','gifts','received',
  'chatters','gifters','impressions','clicks','retentionStart','retentionEnd'];
// Each paired count must belong to the same measured population in the same session.
const pairs = {
  ctr:['clicks','impressions'], chatterRate:['chatters','unique'],
  gifterRate:['gifters','unique'], retention:['retentionEnd','retentionStart']
};
const pairEntries = Object.entries(pairs);
const paired = (key,part,base,sec) => Number.isSafeInteger(part) && Number.isSafeInteger(base) &&
  base > 0 && part >= 0 && part <= base &&
  (key !== 'retention' || sec == null || sec >= 300);
const unitKey = k => k === 'amount' || k === 'giftRate';
const watchKey = k => k === 'watchMinutes' || k === 'avgSeconds';
const raw = (r, k) => numeric(r[k]) ? r[k] : null;
const item = (value, n) => ({value, n});
const ratio = (n,d,k=1) => numeric(n) && numeric(d) && d > 0 ? n * k / d : null;
export function metric(r, key) {
  if (Object.hasOwn(pairs,key)) {
    const [part,base] = pairs[key];
    const sec = key === 'retention' ? seconds(r) : null;
    return paired(key,r[part],r[base],sec) ? r[part]*100/r[base] : null;
  }
  switch (key) {
    case 'count': return 1;
    case 'hours': return hours(r);
    case 'uniqueMean': return raw(r,'unique');
    case 'amount': return unitOf(r) ? raw(r,'amount') : null;
    case 'giftRate': return ratio(metric(r,'amount'), seconds(r), 3600);
    case 'incomeRate': return ratio(r.received, seconds(r), 3600);
    case 'followRate': return ratio(r.follows, seconds(r), 3600);
    case 'conversion': return ratio(r.follows, r.unique, 100);
    case 'newShare':
    case 'repeatShare':
      if (!numeric(r.fresh) || !numeric(r.repeat)) return null;
      return ratio(key === 'newShare' ? r.fresh : r.repeat, r.fresh + r.repeat, 100);
    default: return raw(r,key);
  }
}

// Accumulate decimal gift and viewing-time values as scaled integers. Keep the integer
// path allocation-free and convert to Number once, at the ratio/display boundary.
function sumDecimal(t,value) {
  if (typeof t.num === 'number' && Number.isSafeInteger(value) && Number.isSafeInteger(t.num+value)) {
    t.num += value;
    return;
  }
  const [coefficient, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  const decimals = fraction.length - Number(exponent);
  const scale = Math.max(t.scale, decimals);
  t.num = BigInt(t.num) * 10n ** BigInt(scale - t.scale) +
    BigInt(whole + fraction) * 10n ** BigInt(scale - decimals);
  t.scale = scale;
}
const decimal = t => t.scale ? Number(t.num+'e-'+t.scale) : Number(t.num);
const accumulator = () => ({num:0,den:0,n:0,scale:0});

// Ratios are weighted by each metric's own valid denominator.
// Each sum keeps its own sample count, including explicitly recorded zeroes.
export function summary(rows) {
  const out = {count:item(rows.length,rows.length)};
  for (const k of sums) out[k] = item(null,0);
  out.peak = item(null,0);
  const totals = {
    hours:accumulator(), avg:accumulator(), conversion:accumulator(),
    newShare:accumulator(), repeatShare:accumulator(), amount:accumulator(),
    giftRate:accumulator(), incomeRate:accumulator(), followRate:accumulator(),
    watchMinutes:accumulator(), avgSeconds:accumulator()
  };
  for (const [name] of pairEntries) totals[name] = accumulator();
  const units = new Set();
  function add(key, num, den=0) {
    const t = totals[key];
    if (watchKey(key)) sumDecimal(t,num);
    else if (unitKey(key)) {
      if (units.size === 1) sumDecimal(t,num);
    } else t.num += num;
    t.den += den;
    t.n++;
  }
  for (const r of rows) {
    for (const k of sums) {
      if (!numeric(r[k])) continue;
      out[k].value = (out[k].value ?? 0) + r[k];
      out[k].n++;
    }
    if (numeric(r.peak)) {
      out.peak.value = Math.max(out.peak.value ?? 0,r.peak);
      out.peak.n++;
    }
    if (numeric(r.follows) && numeric(r.unique) && r.unique > 0)
      add('conversion', r.follows * 100, r.unique);
    if (numeric(r.watchMinutes)) add('watchMinutes',r.watchMinutes);
    if (numeric(r.avgSeconds)) add('avgSeconds',r.avgSeconds,1);
    const sec = seconds(r);
    for (const [name,[part,base]] of pairEntries) {
      if (paired(name,r[part],r[base],sec)) add(name,r[part]*100,r[base]);
    }
    if (numeric(r.fresh) && numeric(r.repeat) && r.fresh + r.repeat > 0) {
      add('newShare', r.fresh * 100, r.fresh + r.repeat);
      add('repeatShare', r.repeat * 100, r.fresh + r.repeat);
    }
    if (sec) {
      add('hours',sec);
      if (numeric(r.avg)) add('avg',r.avg * sec,sec);
      if (numeric(r.follows)) add('followRate',r.follows * 3600,sec);
      if (numeric(r.received)) add('incomeRate',r.received * 3600,sec);
    }
    if (numeric(r.amount) && unitOf(r)) {
      units.add(unitOf(r));
      add('amount',r.amount);
      if (sec) add('giftRate',r.amount,sec);
    }
  }
  for (const [key,t] of Object.entries(totals)) {
    const {den,n} = t;
    const num = unitKey(key) || watchKey(key) ? decimal(t) : t.num;
    let value = den ? num/den : num;
    if (key === 'hours') value = num / 3600;
    if (key === 'giftRate' && den) value = num * 3600 / den;
    out[key] = item(!n || (unitKey(key) && units.size !== 1) ? null : value,n);
  }
  out.uniqueMean = item(ratio(out.unique.value, out.unique.n),out.unique.n);
  return out;
}
export function byUnit(rows) {
  const out = [];
  for (const [unit, set] of groups(rows, 'unit')) {
    if (!unit) continue;
    const {amount,giftRate,gifts} = summary(set);
    out.push({unit,amount,giftRate,gifts});
  }
  return out;
}
const emptyStats = () => ({n:0,mean:null,median:null,min:null,max:null,values:[]});
function medianSorted(values) {
  const n = values.length, i = n >> 1;
  return n%2 ? values[i] : (values[i-1]+values[i])/2;
}
export function stats(rows,key) {
  const values = [];
  const precise = watchKey(key) || key === 'amount' ? accumulator() : null;
  let total = 0, unit = '';
  for (const r of rows) {
    if (unitKey(key) && numeric(r.amount) && unitOf(r)) {
      if (unit && unit !== unitOf(r)) return emptyStats();
      unit = unitOf(r);
    }
    const v = metric(r,key);
    if (v === null) continue;
    if (precise) sumDecimal(precise,v);
    else total += v;
    values.push(v);
  }
  const n = values.length;
  if (!n) return emptyStats();
  if (precise) total=decimal(precise);
  values.sort((a,b)=>a-b);
  return {
    n, mean:total/n, median:medianSorted(values),
    min:values[0], max:values[n-1], values
  };
}

// Conservative descriptive comparisons. Independent sessions/days, never log lines,
// count toward the minimum sample size. These cutoffs are operating rules, not tests
// of significance. Do not reward a single outlier with a recommendation.
const MIN = 4, DATES = 3, COVERAGE = .8;
const enough = (valid, total) => valid.length >= MIN &&
  new Set(valid.map(day)).size >= DATES && valid.length >= total * COVERAGE;
const fmt = n => n.toLocaleString('ja-JP',{maximumSignificantDigits:3});
const span = ({from,to}) => from === to ? from : from + '〜' + to;
const insufficient = (topic,reason) => ({title:topic+'｜判断保留',detail:reason});
function candidates(rows,key) {
  const sets = [];
  for (const [label,set] of groups(rows,key)) {
    if (!label) continue;
    const valid = set.filter(r=>metric(r,'followRate') !== null);
    if (!enough(valid,set.length)) continue;
    const s = summary(valid);
    if (s.hours.value < 2) continue;
    sets.push({label,rate:s.followRate.value,median:stats(valid,'followRate').median,
      follows:s.follows.value,n:valid.length,total:set.length});
  }
  return sets.sort((a,b)=>b.rate-a.rate);
}
function stronger(a,b) {
  return !!b && a.follows >= 5 && a.rate > b.rate * 1.1 &&
    a.median > b.median && fmt(a.rate) !== fmt(b.rate);
}
const showRate = a => fmt(a.rate)+'人/時（有効'+a.n+'/'+a.total+'配信）';
function contrast(rows,key,period,prior) {
  const isSlot = key === 'slot', topic = isSlot ? '開始時間' : '企画';
  const choices = candidates(rows,key);
  if (prior && !isSlot) {
    const before = new Map(candidates(prior.rows,key).map(a=>[a.label,a]));
    const a = choices.find(c=>stronger(c,before.get(c.label)));
    if (a) return {
      title:'フォロー効率が上昇した企画｜'+a.label,
      detail:prior.period+' の '+showRate(before.get(a.label))+' から '+period+' の '+showRate(a)+' へ。次回は同じ時間帯で再現するか確かめましょう。'
    };
  }
  const [a,b] = choices;
  if (!b) return insufficient(topic, '新規フォロー数と配信時間がそろった配信が各群に4回以上、3日以上、合計2時間以上、入力率80%以上の比較対象が必要です。');
  if (!stronger(a,b)) return insufficient(topic,'上位2群の差が小さいか、中央値の傾向やフォロー件数が十分ではありません。');
  const name = c => isSlot ? c.label+'〜'+(+c.label+2)+'時台' : c.label;
  return {
    title:'フォロー効率が高い'+topic+'｜'+name(a),
    detail:period+' の新規フォローは '+name(a)+' が '+showRate(a)+'、'+name(b)+' が '+showRate(b)+'。'+
      (isSlot ? '同じ企画で開始時刻を変えて比較しましょう。' : '同じ時間帯にこの2企画を交互に試してみましょう。')
  };
}

// Only a gift increment recorded directly on the named event is attributable here.
// A simultaneous entry in a different log does not imply a connection.
function scenes(rows,period) {
  const all = new Map();
  for (const r of rows) {
    const recorded = new Map();
    for (const l of r.logs || []) {
      if (!l.event) continue;
      if (!recorded.has(l.event)) recorded.set(l.event,{gifts:0,lines:0,valid:0});
      const x = recorded.get(l.event);
      x.lines++;
      if (!numeric(l.gifts)) continue;
      x.gifts += l.gifts;
      x.valid++;
    }
    for (const [event,x] of recorded) {
      if (!all.has(event)) all.set(event,[]);
      all.get(event).push({r,...x});
    }
  }
  const eligible = [];
  for (const [event,set] of all) {
    const valid = set.filter(x=>x.valid === x.lines);
    if (!enough(valid.map(x=>x.r),set.length)) continue;
    const gifts = valid.reduce((n,x)=>n+x.gifts,0);
    const lines = valid.reduce((n,x)=>n+x.lines,0);
    const positiveDays = new Set(valid.filter(x=>x.gifts>0).map(x=>day(x.r))).size;
    const median = medianSorted(valid.map(x=>x.gifts/x.lines).sort((a,b)=>a-b));
    eligible.push({event,gifts,lines,rate:gifts/lines,median,positiveDays,n:valid.length,total:set.length});
  }
  eligible.sort((a,b)=>b.rate-a.rate);
  const [a,b] = eligible;
  if (!b) return insufficient('応援の場面','2種類以上の場面で、各4配信・3日以上のギフト増分が必要です。記録した場面の8割以上の配信で、0件も含めて入力してください。');
  if (a.gifts < 5 || a.positiveDays < DATES || a.median <= b.median ||
      a.rate <= 1.1*b.rate || fmt(a.rate) === fmt(b.rate))
    return insufficient('応援の場面','場面ごとの差が小さいか、ギフトの記録が少数の配信に偏っています。');
  const show = c => c.event+' '+fmt(c.rate)+'件（'+c.gifts+'件/'+c.lines+'記録、有効'+c.n+'/'+c.total+'配信）';
  return {
    title:'記録あたりのギフトが多い場面｜'+a.event,
    detail:period+' の場面と同じ行の増分を比較。'+show(a)+'、'+show(b)+'。次は0件の場面も同じ間隔で記録し、偏りを確かめましょう。'
  };
}

export function insights(rows,{from,to,previousRows} = {}) {
  if (!rows.length) return [insufficient('改善のヒント','対象の配信がありません。')];
  const apps = groups(rows,'app');
  if (apps.size > 1) return [insufficient('改善のヒント','集計方法の違いを避けるため、アプリを1つに絞ってください。')];
  const prior = previous({from,to});
  const period = span(prior ? {from,to} : range(rows));
  const before = prior && Array.isArray(previousRows) ? {
    period:span(prior),
    rows:filter(previousRows,prior).filter(r=>(r.app || '') === (rows[0].app || ''))
  } : null;
  return [
    contrast(rows,'slot',period),
    contrast(rows,'kind',period,before),
    scenes(rows,period)
  ];
}
