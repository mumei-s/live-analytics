import test from 'node:test';
import assert from 'node:assert/strict';
import {breakdown} from '../breakdown.js';

const a={id:'a',start:'2026-12-26T23:30',end:'2026-12-27T00:30',app:'A',kind:'雑談',
  unique:100,follows:10,comments:1,gifts:2,amount:1200,unit:'円',received:500,fresh:60,repeat:40};
const b={id:'b',start:'2026-12-27T00:00',end:'2026-12-27T00:30',app:'B',kind:'参加型',
  unique:50,follows:5,comments:3,gifts:8,amount:600,unit:'pt',received:300,fresh:0,repeat:50};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);

test('日跨ぎは開始時刻で分類。配信時間、件数、延べ人数、指標別の構成比',()=>{
  for(const [key,total] of Object.entries({count:2,hours:1.5,unique:150,fresh:60,follows:15,comments:4,gifts:10,received:800})){
    const out=breakdown([a,b],{key});
    assert.equal(out.total,total);
    assert.equal(out.n,2);
    assert.equal(out.segments[0].metricKey,key);
    near(out.segments.reduce((t,s)=>t+s.percent,0),100);
  }
  const time=breakdown([a,b],{key:'hours',group:'slot'});
  assert.deepEqual(time.segments.map(s=>s.label),['21〜23時台','0〜2時台']);
  near(time.segments[0].percent,100/1.5);
  const days=breakdown([a,b],{group:'weekday'});
  assert.deepEqual(days.segments.map(s=>s.label),['土曜日','日曜日']);
  const apps=breakdown([a,b],{group:'app',key:'comments'});
  assert.equal(apps.segments[0].label,'B');
  assert.equal(apps.segments[0].percent,75);
  near(apps.segments[0].timeShare,100/3);
  assert.deepEqual(apps.segments[0].rows,[b]);
});

test('0、未入力、空白の企画は区別。全件に必要な値がない場合、時間シェアを省略',()=>{
  const zero={...b,kind:'',follows:0},missing={...a,kind:'別企画',follows:null};
  const s=breakdown([zero,missing,a]);
  assert.deepEqual([s.n,s.size,s.total],[2,3,10]);
  assert.deepEqual(s.segments.map(x=>[x.label,x.value,x.percent,x.n,x.timeShare]),[
    ['雑談',10,100,1,null],['未分類',0,0,1,null],['別企画',null,null,0,null]]);
  const empty=breakdown([missing]);
  assert.equal(empty.total,null);
  assert.equal(empty.segments[0].percent,null);
  assert.deepEqual(breakdown([]),{total:null,n:0,size:0,segments:[]});
  const none=breakdown([zero]);
  assert.equal(none.total,0);
  assert.equal(none.segments[0].percent,null);
  assert.equal(none.segments[0].timeShare,100);
  assert.ok(breakdown([a,{...b,end:''}]).segments.every(s=>s.timeShare===null));
});

test('前期と同じ分類を照合。順位の変動、欠損、分母0、前期に無い分類を扱う',()=>{
  const old=[{...b,follows:15},{...a,follows:5}];
  const s=breakdown([a,b],{previousRows:old});
  near(s.segments[0].delta,100*10/15-25);
  near(s.segments[1].delta,100*5/15-75);
  const missing={...a,follows:null};
  for(const [cur,prior] of [[[missing,b],old],[[a,b],[missing,b]],[[a,b],[{...a,follows:0}]],[[a,b],[]]]){
    assert.ok(breakdown(cur,{previousRows:prior}).segments.every(s=>s.delta===null));
  }
  assert.equal(breakdown([a,b],{previousRows:[a]}).segments[1].delta,null);
});

test('新規・リピーターは同じ有効配信のペアだけを利用。ログや片側欠測、両方ゼロは不使用',()=>{
  const missing={...a,repeat:null,fresh:300},zero={...a,repeat:0,fresh:0};
  const all=[a,b,missing,zero];
  const c=breakdown(all,{group:'audience',previousRows:[a]});
  assert.deepEqual([c.n,c.size,c.total],[2,4,150]);
  assert.deepEqual(c.segments.map(s=>[s.metricKey,s.value,s.percent,s.n,s.size,s.delta,s.timeShare]),[
    ['fresh',60,40,2,4,null,null],['repeat',90,60,2,4,null,null]]);
  assert.deepEqual(c.segments[0].rows,all);
  assert.deepEqual(breakdown([a,b],{group:'audience',previousRows:[a]}).segments.map(s=>s.delta),[-20,20]);
  assert.equal(breakdown([missing,zero],{group:'audience'}).total,null);
});

test('金額は単位別。前期の異単位との比較も禁止、0は有効。ギフト件数は単位に依存しない',()=>{
  assert.deepEqual(breakdown([a,b],{key:'amount'}),{total:null,n:0,size:2,segments:[]});
  assert.equal(breakdown([a,b],{key:'gifts'}).total,10);
  const pts={...a,unit:'pt',amount:0};
  const s=breakdown([a,b,pts],{key:'amount',unit:'pt',previousRows:[b]});
  assert.deepEqual([s.n,s.size,s.total],[2,2,600]);
  assert.deepEqual(s.segments.map(s=>s.percent),[100,0]);
  assert.equal(s.segments[0].delta,0);
  assert.equal(breakdown([a],{key:'amount',previousRows:[{...a,unit:'コイン'}]}).segments[0].delta,null);
  assert.equal(breakdown([{...a,amount:0.1},{...a,amount:0.2}],{key:'amount'}).total,0.3);
});

test('上位5＋他分類の元記録を保持。前期はまとめる前の同名分類と比較し、まとめた群には差を表示しない',()=>{
  const rows=Array.from({length:9},(_,i)=>Object.freeze({...a,id:String(i),kind:'企画'+i,follows:i+1}));
  const old=rows.map(r=>({...r,follows:10-r.follows}));
  const s=breakdown(Object.freeze(rows),{previousRows:old});
  assert.equal(s.segments.length,6);
  assert.equal(s.total,45);
  assert.deepEqual(s.segments.map(v=>v.value),[9,8,7,6,5,10]);
  near(s.segments[0].delta,(9-1)/45*100);
  const rest=s.segments[5];
  assert.equal(rest.label,'他4分類');
  assert.equal(rest.delta,null);
  assert.equal(rest.rows.length,4);
  near(rest.timeShare,4/9*100);
  assert.deepEqual(s.segments.flatMap(v=>v.rows).map(v=>v.id).sort(),rows.map(v=>v.id));
  assert.equal(breakdown(rows.slice(0,6)).segments[5].label,'企画0');
});
