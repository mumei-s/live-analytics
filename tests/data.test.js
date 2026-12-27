import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  uid,validate,backupText,readBackup,parseCSV,mapCSV,review,mergeRows,detailText,makePreset,headerSignature,
  summaryText,storageMessage
} from '../data.js';

const a={id:'a',start:'2026-12-27T23:30',end:'2026-12-28T00:30',unit:'円',unique:100,follows:10,amount:1200,
  logs:[{id:'l1',sec:30,event:'見せ場',cc:10,follows:2},{id:'l2',sec:30,gifts:2,amount:100}]};
const b={id:'b',start:'2026-12-28T09:00:00',end:'2026-12-28T09:30:00',unit:'pt',unique:50,follows:5,amount:600};
const item=row=>({line:1,row});

test('最小記録・空欄・0・日跨ぎ・同じ時刻の複数ログを区別',()=>{
  assert.deepEqual(validate({id:uid(),start:a.start}),[]);
  assert.deepEqual(validate({...a,views:0,avg:null}),[]);
  assert.deepEqual(validate({...a,logs:[...a.logs,{id:'last',sec:3600}]}),[]);
  assert.deepEqual(validate({...b,received:0,avg:0.5,amount:0.2}),[]);
});

test('日時、ログ、出典、型、単位の不備・デモ混入を拒否',()=>{
  for(const bad of [{id:'demo-1'},{id:''},{id:'a b'},{start:'2026-02-29T23:30'},{start:'2026-02-28T24:00'},
    {start:'2026-02-28T22:00Z'},{end:a.start},{end:'2026-12-26T23:30'},{unit:''},{unit:' 円 '},
    {source:42},{unexpected:true},{follows:-1},{fresh:1.2},{received:1.2},{avg:2.1,peak:2},
    {views:'0'},{views:NaN},{views:Number.MAX_SAFE_INTEGER+1},{logs:null},{logs:[{id:'x'}]},
    {logs:[{id:'y',sec:-1}]},{logs:[{id:'z',sec:3601}]},{logs:[a.logs[0],a.logs[0]]}]){
    assert.ok(validate({...a,...bad}).length>0,JSON.stringify(bad));
  }
  assert.match(validate({...a,unit:'',amount:null}).join(''),/単位/);
  assert.match(validate({...b,unit:'',amount:0}).join(''),/単位/);
});

test('JSONの時系列保存・復元、破損・重複・不明な形式を拒否',async()=>{
  const data=[a,b], text=await backupText(data);
  const restored=await readBackup(text);
  assert.deepEqual(restored.rows,data);
  assert.equal(restored.timezone,'Asia/Tokyo');
  await assert.rejects(readBackup(text.replace('"follows":10','"follows":11')),/整合性/);
  await assert.rejects(readBackup(text.slice(0,-2)),/JSON/);
  await assert.rejects(readBackup(JSON.stringify({...restored,version:999})),/形式/);
  await assert.rejects(backupText([a,a]),/重複/);
  await assert.rejects(backupText([a,{...b,logs:[{id:'x',sec:-1}]}]),/経過秒/);
});

test('JSON復元時のID競合は保留。選択した場合のみ置換・同時刻追加',()=>{
  const changed={...a,amount:0}, simultaneous={...a,id:'other'};
  const items=review([a],[changed,simultaneous,b].map(item),true);
  assert.deepEqual(items.map(i=>i.status),['conflict','time','new']);
  assert.deepEqual(mergeRows([a],items),[a,b]);
  assert.deepEqual(mergeRows([a],items,{replace:true,times:true}),[changed,simultaneous,b]);
  assert.equal(a.amount,1200);
});

test('CSVは列を推測せず、空欄をnullに保ち、カンマ引用符・改行・BOMを処理',()=>{
  const table=parseCSV('\uFEFF配信,開始,視聴者,フォロー,ギフト額,単位\r\n"クイズ,""答え""\n後半",2026/1/2 9:03,,0,"1,200",円\r\n雑談,2026-01-02T10:00:01+09:00,100,3,600,pt\r\n');
  assert.deepEqual(table.mapping,['','','','','','']);
  assert.throws(()=>mapCSV(table),/開始日時/);
  assert.throws(()=>mapCSV(table,['start','start','','','','']),/同じ項目/);
  const results=mapCSV(table,['title','start','unique','follows','amount','unit']);
  assert.equal(results[0].row.title,'クイズ,"答え"\n後半');
  assert.equal(results[0].row.start,'2026-01-02T09:03');
  assert.equal(results[0].row.unique,null);
  assert.deepEqual(results[0].missing,['ユニーク視聴者数']);
  assert.equal(results[0].row.follows,0);
  assert.equal(results[0].row.amount,1200);
  assert.equal(results[1].line,4);
  assert.equal(results[1].row.unit,'pt');
  assert.equal(results[1].row.start,'2026-01-02T10:00:01');
});

test('CSV破損、欠損、文字入り数値、金額の単位不足、単位指定',()=>{
  for(const text of ['a,b\n"oops,b','a,b\n"a"b,c','a,b\na"b,c','a,b\n'])assert.throws(()=>parseCSV(text));
  const table=parseCSV('開始,額\n,3\n2026-01-01T10:00,2,30\n2026-01-02T00:00,3円\n2026-01-03T00:00,20\n2026-01-04T00:00,-1\n2026-01-05T00:00,1e-9999');
  const results=mapCSV(table,['start','amount']);
  assert.ok(results.every(x=>x.error));
  assert.match(results[3].error,/単位/);
  const fixed=mapCSV(table,['start','amount'],'円');
  assert.equal(fixed[3].row.unit,'円');
  assert.equal(fixed.filter(i=>i.row).length,1);
});

test('CSVでID・内容・開始の重複と不備のある行を検出し、既存を温存',()=>{
  const sameTime={...a,id:'alt',unique:0};
  const batch=[item(a),item({...a,id:'copy',start:a.start+':00',source:'CSV'}),item(sameTime),item({...a,unique:5}),
    item(b),item({...b,unique:6}),{line:8,error:'invalid'}];
  const items=review([a],batch);
  assert.deepEqual(items.map(i=>i.status),['skip','skip','time','error','new','error','error']);
  assert.deepEqual(mergeRows([a],items),[a,b]);
  assert.deepEqual(mergeRows([a],items,{times:true}),[a,sameTime,b]);
  const conflicts=review([a],[item({...a,unique:2})]);
  assert.equal(conflicts[0].status,'conflict');
  assert.deepEqual(mergeRows([a],conflicts),[a]);
});

test('配信別CSVは数式の先頭を無効化。自製CSVを再読込しても文字・時系列が変わらない',()=>{
  for(const title of ['=A1','@A1','+1','-1','＠A1','\t=1',"'quoted",' =1']){
    const raw=detailText([{...a,title,memo:'前半\n後半'}]);
    assert.ok(raw.includes('"\''+title+'"'));
    const restored=mapCSV(parseCSV(raw))[0].row;
    assert.equal(restored.title,title);
    assert.equal(restored.memo,'前半\n後半');
    assert.deepEqual(restored.logs,a.logs);
  }
});

test('集計CSVは有効数を記載し、単位別に集計、途中の増分を二重加算しない',()=>{
  const table=parseCSV(summaryText([a,b]));
  assert.equal(table.data.length,2);
  const get=key=>table.data.map(r=>r.cells[table.headers.indexOf(key)]);
  assert.deepEqual(get('ギフト単位'),['円','pt']);
  assert.deepEqual(get('ギフト額'),['1200','600']);
  assert.deepEqual(get('転換率（%）'),['10','10']);
  assert.deepEqual(get('フォロー毎時'),['10','10']);
  assert.deepEqual(get('新規フォロワー数 有効件数'),['1','1']);
  assert.deepEqual(get('コメント数 有効件数'),['0','0']);
});

test('端末容量不足とストレージ拒否を明示',()=>{
  assert.match(storageMessage({name:'QuotaExceededError'}),/容量が不足/);
  assert.match(storageMessage({name:'SecurityError'}),/ストレージ/);
});

test('追加8項目をCSV・JSONで維持。対になる片側の欠測は推定しない',async()=>{
  const extra={watchMinutes:151.25,avgSeconds:12.375,chatters:10,gifters:8,impressions:100,clicks:20,retentionStart:10,retentionEnd:8};
  const record={...a,...extra};
  assert.deepEqual(validate(record),[]);
  const restored=(await readBackup(await backupText([record,b]))).rows;
  assert.deepEqual(restored,[record,b]);
  const [first,second]=mapCSV(parseCSV(detailText(restored)));
  for(const [k,v] of Object.entries(extra)){
    assert.equal(first.row[k],v);
    assert.equal(second.row[k],null);
  }
  const table=mapCSV(parseCSV('日,開始数,残存\n2026/1/1 10:30,0,1'),['start','clicks','retentionEnd']);
  assert.equal(table[0].row.clicks,0);
  assert.equal(table[0].row.impressions,null);
  assert.equal(table[0].row.retentionEnd,1);
  assert.equal(table[0].row.retentionStart,null);
  const same=review([a],[item(record)]);
  assert.equal(same[0].status,'conflict');
});

test('追加項目の整数・非負・分母の超過と5分未満を検証',()=>{
  for(const bad of [{watchMinutes:-1},{avgSeconds:-0.1},{chatters:1.2},{gifters:1.2},{clicks:2.3},
    {impressions:3.5},{retentionStart:1.5},{retentionEnd:1.1},{impressions:0,clicks:1},
    {retentionStart:10,retentionEnd:11},{end:'2026-12-27T23:34:59',retentionEnd:0},
    {logs:[{id:'l',sec:0,watchMinutes:1}]}]){
    assert.ok(validate({...a,...bad}).length>0,JSON.stringify(bad));
  }
  assert.deepEqual(validate({...a,end:'2026-12-27T23:35:00',impressions:0,clicks:0,retentionStart:0,retentionEnd:0}),[]);
  assert.deepEqual(validate({...a,end:'',retentionEnd:2}),[]);
  assert.match(mapCSV(parseCSV('日時,表示,開始\n2026/1/1 8:00,1,2'),['start','impressions','clicks'])[0].error,/表示回数/);
});

test('集計CSVは視聴時間と視聴開始率・参加率・送信率・5分後の残存率の有効件数を区別',()=>{
  const extra={watchMinutes:100.25,avgSeconds:30.5,chatters:20,gifters:5,impressions:1000,clicks:10,retentionStart:20,retentionEnd:10};
  const table=parseCSV(summaryText([{...a,...extra},{...b,unit:'円',avgSeconds:20.5,clicks:90,retentionStart:10}]));
  const value=label=>table.data[0].cells[table.headers.indexOf(label)];
  assert.equal(value('総視聴時間（分）'),'100.25');
  assert.equal(value('平均視聴時間（秒・配信ごとの単純平均）'),'25.5');
  assert.equal(value('表示からの視聴開始率（%）'),'1');
  assert.equal(value('コメント参加率（%）'),'20');
  assert.equal(value('ギフト送信率（%）'),'5');
  assert.equal(value('5分後の残存率（%）'),'50');
  assert.equal(value('5分後の残存率（%） 有効件数'),'1');
});

test('従来の配信別CSVを自製ファイルとして読み込み、新項目は空欄に保つ',()=>{
  const table=parseCSV(detailText([a]));
  const keep=table.mapping.flatMap((k,i)=>['watchMinutes','avgSeconds','chatters','gifters','impressions','clicks','retentionStart','retentionEnd'].includes(k)?[]:[i]);
  const quote=v=>'"'+v.replaceAll('"','""')+'"';
  const text=[table.headers,table.data[0].cells].map(row=>keep.map(i=>quote(row[i])).join(',')).join('\n');
  const legacy=parseCSV(text);
  assert.equal(legacy.native,true);
  const [{row}]=mapCSV(legacy);
  assert.equal(row.watchMinutes,null);
  assert.equal(row.unit,a.unit);
  assert.deepEqual(row.logs,a.logs);
});

test('列設定は完全一致の見出し列だけで照合し、元の見出しや実データを持たない',async()=>{
  const headers=['開始_非公開','任意の列','視聴回数'];
  const mapping=['start','','views'];
  const preset=await makePreset('  アプリA  ',headers,mapping);
  assert.equal(preset.label,'アプリA');
  assert.deepEqual(Object.keys(preset).sort(),['id','label','mapping','signature']);
  assert.ok(headers.every(h=>!JSON.stringify(preset).includes(h)));
  assert.equal(preset.signature,await headerSignature([...headers]));
  assert.notEqual(preset.signature,await headerSignature([...headers].reverse()));
  assert.notEqual(preset.signature,await headerSignature([...headers,'']));
  assert.notEqual(preset.signature,await headerSignature(headers.map(s=>' '+s)));
  mapping[1]='follows';
  assert.equal(preset.mapping[1],'');
  await assert.rejects(makePreset(' ',headers,mapping),/設定名/);
  await assert.rejects(makePreset('@example',headers,mapping),/個人情報/);
  await assert.rejects(makePreset('test',headers,['start']),/割り当て/);
  await assert.rejects(makePreset('test',headers,['start','start','']),/同じ項目/);
  await assert.rejects(makePreset('test',headers,['start','raw','']),/割り当て/);
});
