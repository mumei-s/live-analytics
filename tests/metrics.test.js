import test from 'node:test';
import assert from 'node:assert/strict';
import {
  byUnit, dayOf, filter, groups, heatmap, hours, insights, metric,
  previous, range, stats, summary
} from '../metrics.js';

const a = {
  id:'a',start:'2026-12-26T23:30',end:'2026-12-27T00:30',
  app:'A',kind:'参加型',unique:100,follows:10,views:190,fresh:70,repeat:30,
  peak:45,avg:22,gifts:2,amount:1200,unit:'円',received:490
};
const b = {
  id:'b',start:'2026-12-27T00:00:01',end:'2026-12-27T00:30:01',
  app:'B',kind:'雑談',unique:50,follows:5,views:70,fresh:5,repeat:45,
  peak:30,avg:10,gifts:3,amount:600,unit:'pt',received:230
};
const empty = {id:'e',start:'2026-12-28T00:00:00'};

test('60分と30分の検収例。延べユニーク、転換率、時間効率、確定円',()=>{
  const s = summary([a,b]);
  assert.deepEqual(s.hours,{value:1.5,n:2});
  assert.equal(s.unique.value,150);
  assert.equal(s.uniqueMean.value,75);
  assert.equal(s.follows.value,15);
  assert.equal(s.conversion.value,10);
  assert.equal(s.followRate.value,10);
  assert.equal(s.peak.value,45);
  assert.equal(s.avg.value,18); // (22 × 60 + 10 × 30)/90
  assert.equal(s.newShare.value,50);
  assert.equal(s.repeatShare.value,50);
  assert.equal(s.views.value,260);
  assert.equal(s.gifts.value,5);
  assert.equal(s.received.value,720);
  assert.equal(s.incomeRate.value,480);
});

test('異単位を合算しない。0額にも単位が必要。配信ごとの率も単位ごとに集計',()=>{
  const s = summary([a,b]);
  assert.equal(s.amount.value,null);
  assert.equal(s.giftRate.value,null);
  assert.deepEqual(stats([a,b],'amount').values,[]);
  assert.equal(stats([a,b],'giftRate').mean,null);
  assert.deepEqual(byUnit([a,b,empty]),[
    {unit:'円',amount:{value:1200,n:1},giftRate:{value:1200,n:1},gifts:{value:2,n:1}},
    {unit:'pt',amount:{value:600,n:1},giftRate:{value:1200,n:1},gifts:{value:3,n:1}}
  ]);
  assert.equal(summary([a,{...b,amount:0}]).amount.value,null);
  assert.equal(summary([a,{...b,amount:null}]).amount.value,1200);
  assert.equal(metric({...a,unit:''},'giftRate'),null);
  assert.equal(metric({...a,unit:''},'amount'),null);
});

test('小数のギフト額と非常に小さい数を途中で丸めない',()=>{
  const totals = xs => summary(xs.map(amount=>({...a,amount})));
  assert.equal(totals([0.1,0.2]).amount.value,0.3);
  assert.equal(totals([0.1,0.2]).giftRate.value,0.15);
  assert.equal(totals([1e-7,0.1,0,0.2,1]).amount.value,1.3000001);
  assert.equal(totals(Array(1000).fill(0.01)).amount.value,10);
  assert.equal(totals([Number.MAX_SAFE_INTEGER,1,2]).amount.value,9007199254740994);
});

test('未入力、明示0、分母0を区別。分母ゼロは割合の対象にしない',()=>{
  const zero={...empty,follows:0,unique:0,avg:0,fresh:0,repeat:0,comments:0,peak:0,gifts:0,unit:'円',amount:0,received:0};
  const s=summary([empty,zero]);
  assert.equal(summary([]).count.value,0);
  assert.deepEqual(s.comments,{value:0,n:1});
  assert.deepEqual(s.peak,{value:0,n:1});
  assert.deepEqual(s.views,{value:null,n:0});
  assert.deepEqual(s.amount,{value:0,n:1});
  for(const k of ['conversion','newShare','repeatShare','incomeRate','giftRate','followRate']) {
    assert.deepEqual(s[k],{value:null,n:0});
    assert.equal(metric(zero,k),null);
  }
  assert.equal(summary([a,zero]).conversion.n,1);
  assert.deepEqual(summary([a,{...b,follows:0}]).followRate,{value:10/1.5,n:2});
  assert.equal(metric({...a,repeat:0},'newShare'),100);
  assert.equal(metric({...a,fresh:0},'newShare'),0);
});

test('有効配信の分母だけで比率を計算し、未終了配信の時間を推測しない',()=>{
  const missing={...b,unique:null,repeat:null,amount:null,received:null,unit:'円',follows:50};
  const noEnd={...empty,unique:10000,avg:100,received:300,amount:100,unit:'円'};
  const s=summary([a,missing,noEnd]);
  assert.deepEqual(s.conversion,{value:10,n:1});
  assert.deepEqual(s.newShare,{value:70,n:1});
  assert.deepEqual(s.repeatShare,{value:30,n:1});
  assert.deepEqual(s.followRate,{value:40,n:2});
  assert.deepEqual(s.received,{value:790,n:2});
  assert.deepEqual(s.incomeRate,{value:490,n:1});
  assert.deepEqual(s.giftRate,{value:1200,n:1});
  assert.deepEqual(s.avg,{value:18,n:2});
  assert.equal(metric(missing,'newShare'),null);
  assert.equal(hours(noEnd),null);
  assert.equal(hours({...a,end:a.start}),null);
  // For every subset of optional fields, an eligible single-session metric
  // must agree with the same aggregate. A weighted average requires duration.
  const fields = ['end','amount','received','unique','follows','fresh','repeat','avg'];
  for (let mask=0;mask<256;mask++) {
    const r = {...a,amount:0.3,follows:0};
    fields.forEach((name,index)=>{if(mask & (1<<index)) delete r[name]});
    for (const [key,result] of Object.entries(summary([r]))) {
      const v = key==='avg' && !r.end ? null : metric(r,key);
      assert.deepEqual(result,{value:v,n:v===null ? 0 : 1},key+' fields '+mask);
    }
  }
});

test('配信中の同秒ログは別々に保持し、終了集計に足さない。公式値の欠損も補完しない',()=>{
  const logs = [
    {id:'1',sec:20,cc:190,follows:2,gifts:3,amount:100,comments:6},
    {id:'2',sec:20,cc:90,follows:4,gifts:1,amount:100,comments:2}
  ];
  assert.deepEqual(summary([{...a,logs}]),summary([a]));
  assert.deepEqual(summary([{...empty,logs}]),summary([empty]));
  assert.equal(logs.length,2);
});

test('開始日で日跨ぎと期間両端を判定。タイムゾーン・曜日・0時・複数条件',()=>{
  const rows=[empty,b,a];
  assert.equal(hours(a),1);
  assert.equal(hours(b),0.5);
  assert.equal(dayOf(a),'6');
  assert.equal(dayOf(b),'0');
  assert.deepEqual(range(rows),{from:'2026-12-26',to:'2026-12-28'});
  assert.deepEqual(filter(rows,{from:'2026-12-26',to:'2026-12-27'}),[b,a]);
  assert.deepEqual(filter(rows,{from:'2026-12-27',to:'2026-12-27',weekday:'0',hour:'0',unit:'pt',kind:'雑談',app:'B'}),[b]);
  assert.deepEqual(filter(rows,{weekday:0,hour:0,app:'A'}),[]);
  assert.deepEqual(heatmap(rows).get('6:23'),[a]);
  assert.deepEqual(heatmap(rows).get('0:0'),[b]);
  assert.deepEqual(groups(rows,'slot').get('0'),[empty,b]);
  assert.deepEqual(groups(rows,'kind').get(''),[empty]);
  assert.deepEqual(filter(rows,{weekday:'',hour:'',app:'',unit:'',from:'',to:''}),rows);
});

test('前期間は同じ日数で重複なし。年末・うるう年・逆転・全期間',()=>{
  assert.deepEqual(previous({from:'2026-01-01',to:'2026-01-07'}),{from:'2025-12-25',to:'2025-12-31'});
  assert.deepEqual(previous({from:'2024-03-01',to:'2024-03-01'}),{from:'2024-02-29',to:'2024-02-29'});
  assert.deepEqual(previous({from:'2024-02-27',to:'2024-03-01'}),{from:'2024-02-23',to:'2024-02-26'});
  assert.equal(previous({from:'2026-02-29',to:'2026-03-01'}),null);
  assert.equal(previous({from:'2026-03-02',to:'2026-03-01'}),null);
  assert.equal(previous({}),null);
});

test('配信ごとの分布と合算比は区別する。偶数・奇数・未入力・0',()=>{
  const rows=[{...a,follows:4},b,empty];
  assert.deepEqual(stats(rows,'followRate'),{min:4,max:10,n:2,mean:7,median:7,values:[4,10]});
  assert.equal(summary(rows).followRate.value,6);
  assert.equal(stats([...rows,{...a,follows:0}],'followRate').median,4);
  assert.equal(stats([],'fresh').median,null);
  assert.equal(summary(rows).conversion.value,6);
  assert.equal(stats(rows,'conversion').mean,7);
});

function series(start,kind,time,follows) {
  return Array.from({length:4},(_,i)=>{
    const date='2026-12-'+String(i+start).padStart(2,'0')+'T';
    return {...a,id:kind+start+i,kind,start:date+time+':00',end:date+(time+1)+':00',follows,logs:[
      {id:'1',sec:10,event:'見せ場',gifts:3},
      {id:'2',sec:10,event:'初見対応',gifts:0},
      {id:'3',sec:10,event:'',gifts:100}
    ]};
  });
}
const first=series(10,'参加型',18,12),second=series(10,'雑談',12,3);
test('提案には実測期間、母数、差と次回の試行を載せる。ギフトの紐付けは同じ行だけ',()=>{
  const result=insights([...first,...second]);
  assert.match(result[0].title,/18〜20時台/);
  assert.match(result[1].title,/参加型/);
  assert.match(result[0].detail,/2026-12-10〜2026-12-13/);
  assert.match(result[1].detail,/12人\/時（有効4\/4配信）/);
  assert.match(result[2].title,/見せ場/);
  assert.match(result[2].detail,/24件\/8記録/);
  assert.doesNotMatch(result[2].detail,/824件/);
});

test('根拠不足、異なるアプリ、外れ値、欠測は判断保留',()=>{
  const held = rows=>insights(rows).every(i=>i.title.includes('保留'));
  assert.ok(held([]));
  assert.ok(held([a,b]));
  assert.ok(held(first.slice(0,3)));
  assert.ok(held(first.map(r=>({...r,start:first[0].start,end:first[0].end}))));
  const outliers=[...first.map((r,i)=>({...r,follows:i?0:200})),...second];
  assert.ok(held(outliers.map(r=>({...r,logs:[]}))));
  const missing=[...first,...second].map((r,i)=>({...r,follows:i%2?null:10,logs:r.logs.map(l=>({...l,gifts:null}))}));
  assert.ok(held(missing));
  const irregular = first.map((r,i)=>({...r,logs:[
    {sec:0,event:'初見対応',gifts:i ? 1 : 200},
    {sec:0,event:'見せ場',gifts:3}
  ]}));
  assert.ok(held(irregular));
});

test('企画の伸びは同アプリの直前同日数と対比し、別アプリや対象外期間は使用しない',()=>{
  const options={from:'2026-12-10',to:'2026-12-13',previousRows:series(6,'参加型',18,3)};
  const item=insights(first,options)[1];
  assert.match(item.title,/上昇/);
  assert.match(item.detail,/2026-12-06〜2026-12-09/);
  assert.match(item.detail,/3人\/時/);
  assert.match(item.detail,/12人\/時/);
  assert.match(insights(first,{...options,previousRows:options.previousRows.map(r=>({...r,app:'B'}))})[1].title,/保留/);
  assert.match(insights(first,{...options,previousRows:series(1,'参加型',18,3)})[1].title,/保留/);
});

test('総視聴時間は分の合計、平均視聴時間は各配信に等しい重みを与える。欠測を合成しない',()=>{
  const rows=[
    {...a,watchMinutes:0.1,avgSeconds:24.5,chatters:8,gifters:1},
    {...b,watchMinutes:0.2,avgSeconds:90.5,chatters:12,gifters:0},
    {...empty,avgSeconds:0}
  ];
  const s=summary(rows);
  assert.deepEqual(s.watchMinutes,{value:0.3,n:2});
  assert.deepEqual(s.avgSeconds,{value:115/3,n:3});
  assert.deepEqual(s.chatters,{value:20,n:2});
  assert.deepEqual(s.gifters,{value:1,n:2});
  assert.equal(stats(rows,'watchMinutes').mean,0.15);
  assert.equal(stats(rows,'avgSeconds').median,24.5);
  assert.equal(metric(rows[0],'avgSeconds'),24.5);
  assert.equal(metric(rows[2],'watchMinutes'),null);
  const noAvg={...a,watchMinutes:300,comments:25,gifts:4};
  for(const key of ['avgSeconds','chatters','gifters','ctr','retention']){
    assert.equal(metric(noAvg,key),null);
    assert.deepEqual(summary([noAvg])[key],{value:null,n:0});
  }
});

test('視聴開始率・コメント参加率・ギフト参加率・残存率は同じ配信の有効な組で加重',()=>{
  const rows=[
    {...a,impressions:900,clicks:90,chatters:20,gifters:5,retentionStart:90,retentionEnd:18},
    {...b,impressions:100,clicks:40,chatters:25,gifters:10,retentionStart:10,retentionEnd:9},
    {...empty,unique:600,impressions:5000,retentionStart:100}
  ];
  const s=summary(rows);
  assert.deepEqual(s.impressions,{value:6000,n:3});
  assert.deepEqual(s.clicks,{value:130,n:2});
  assert.deepEqual(s.retentionStart,{value:200,n:3});
  assert.deepEqual(s.retentionEnd,{value:27,n:2});
  assert.deepEqual(s.ctr,{value:13,n:2});
  assert.deepEqual(s.chatterRate,{value:30,n:2});
  assert.deepEqual(s.gifterRate,{value:10,n:2});
  assert.deepEqual(s.retention,{value:27,n:2});
  assert.equal(metric(rows[0],'ctr'),10);
  assert.equal(metric(rows[1],'chatterRate'),50);
  assert.equal(metric(rows[1],'gifterRate'),20);
  assert.equal(metric(rows[0],'retention'),20);
  assert.equal(stats(rows,'ctr').mean,25);
  assert.equal(stats(rows,'retention').median,55);
});

test('同じ母集団の率は0%と100%を含み、欠損・分母0・範囲外を除外',()=>{
  for(const [key,part,base] of [
    ['ctr','clicks','impressions'], ['chatterRate','chatters','unique'],
    ['gifterRate','gifters','unique'], ['retention','retentionEnd','retentionStart']
  ]){
    const pairs=[[null,100],[8,null],[0,0],[1,0],[-1,5],[3,2],[1.2,2],[1,'2']];
    const bad=pairs.map(([p,d])=>({...a,[part]:p,[base]:d}));
    for(const row of bad)assert.equal(metric(row,key),null);
    assert.deepEqual(summary(bad)[key],{value:null,n:0});
    assert.equal(stats(bad,key).n,0);
    const mixed=[...bad,{...a,[part]:0,[base]:20},{...b,[part]:5,[base]:5}];
    assert.deepEqual(summary(mixed)[key],{value:20,n:2});
    assert.deepEqual(stats(mixed,key).values,[0,100]);
  }
});

test('5分残存率は開始時と同じ対象に限定。5分未満の配信と同接だけの記録は使わない',()=>{
  const r={...empty,retentionStart:20,retentionEnd:8};
  const short={...r,end:'2026-12-28T00:04:59'};
  const full={...r,end:'2026-12-28T00:05:00'};
  const snapshot={...full,retentionEnd:null,logs:[{sec:300,cc:18}]};
  assert.equal(metric(r,'retention'),40);
  assert.equal(metric(short,'retention'),null);
  assert.equal(metric(full,'retention'),40);
  assert.equal(metric(snapshot,'retention'),null);
  assert.deepEqual(summary([r,short,full,snapshot]).retention,{value:40,n:2});
  assert.deepEqual(stats([short,full,snapshot],'retention').values,[40]);
});
