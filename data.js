// 永続化・ファイル入出力。時刻は保存中もCSV・JSONでも日本標準時に固定。
import {summary} from './metrics.js';

const DB_NAME = 'live-analytics-local-v1';
const TZ = 'Asia/Tokyo';
const FORMAT = 'live-analytics';
const PRESETS = 'csv-column-maps-v1';
const integer = ['views','unique','peak','fresh','repeat','follows','comments','reactions','gifts','received',
  'chatters','gifters','impressions','clicks','retentionStart','retentionEnd'];
const decimal = ['amount','avg','watchMinutes','avgSeconds'];
const numbers = [...integer,...decimal];
const textLimits = {app:100,title:200,kind:100,source:100,unit:24,memo:5000};
const logLimits = {event:100,note:1000};
const logNumbers = ['sec','cc','follows','comments','gifts','amount'];
const rowKeys = new Set(['id','start','end','logs',...numbers,...Object.keys(textLimits)]);
const logKeys = new Set(['id',...logNumbers,...Object.keys(logLimits)]);
const extraFields = {
  watchMinutes:'総視聴時間（分）', avgSeconds:'平均視聴時間（秒）', chatters:'コメントした人数',
  gifters:'ギフトを贈った人数', impressions:'表示回数', clicks:'表示からの視聴開始数',
  retentionStart:'開始時点の対象人数', retentionEnd:'開始時点の対象のうち5分後も視聴中の人数'
};
export const fields = {
  id:'記録ID', start:'開始日時（JST）', end:'終了日時（JST）', app:'アプリ', title:'配信タイトル',
  kind:'企画', source:'出典', views:'総視聴回数', unique:'ユニーク視聴者数', peak:'最大同時視聴者数', avg:'平均同時視聴者数',
  fresh:'新規視聴者数', repeat:'リピーター数', follows:'新規フォロワー数', comments:'コメント数',
  reactions:'反応数', gifts:'ギフト件数', amount:'ギフト額', unit:'ギフト単位', received:'確定受取額（円）',
  ...extraFields, memo:'メモ', logs:'時系列（JSON）'
};
const logFields = {sec:'経過秒',cc:'同時視聴者数',follows:'フォロー増分',comments:'コメント増分',gifts:'ギフト増分',amount:'ギフト額増分',event:'場面',note:'メモ'};
const isRecord = o => !!o && typeof o==='object' && !Array.isArray(o);
const has = (o,k) => Object.hasOwn(o,k);
const padTime = t => t?.length===16 ? t + ':00' : t || '';
const ms = t => Date.parse(padTime(t) + '+09:00');
const idOK = id => typeof id==='string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(id);

export function uid() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}

function isDate(v) {
  if (typeof v!=='string' || !/^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(v)) return false;
  const dt = new Date(padTime(v)+'Z');
  return Number.isFinite(dt.valueOf()) && dt.toISOString().slice(0,19)===padTime(v);
}

function checkFields(o,limits,keys,nums,labels) {
  const err=[];
  if (Object.keys(o).some(k=>!keys.has(k))) err.push('未対応の項目が含まれています');
  for (const [k,max] of Object.entries(limits)) {
    if (has(o,k) && (typeof o[k]!=='string' || o[k].length>max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(o[k]))) {
      err.push(labels[k]+'は'+max+'文字以内のテキストを指定してください');
    }
  }
  for (const k of nums) {
    const v=o[k];
    if (v==null && k!=='sec') continue;
    if (!Number.isFinite(v) || v<0 || v>Number.MAX_SAFE_INTEGER || (!decimal.includes(k) && !Number.isInteger(v))) {
      err.push(labels[k]+'は0以上の'+(decimal.includes(k)?'数値':'整数')+'を指定してください');
    }
  }
  return err;
}

export function validate(row) {
  if (!isRecord(row)) return ['記録の形式が不正です'];
  const errors=checkFields(row,textLimits,rowKeys,numbers,fields);
  if (!idOK(row.id)) errors.push('記録IDは半角英数字と . _ : - のみ、128文字以内です');
  else if (row.id.startsWith('demo-')) errors.push('デモの記録は保存・取込できません');
  if (!isDate(row.start)) errors.push('開始日時を正しく入力してください');
  if (has(row,'end') && row.end!=='' && !isDate(row.end)) errors.push('終了日時を正しく入力してください');
  const duration = row.end && isDate(row.start) && isDate(row.end) ? (ms(row.end)-ms(row.start))/1000 : null;
  if (duration!==null && duration<=0) errors.push('終了日時は開始日時より後にしてください');
  if (row.avg!=null && row.peak!=null && row.avg>row.peak) errors.push('平均同時視聴者数が最大を超えています');
  if (row.clicks!=null && row.impressions!=null && row.clicks>row.impressions) errors.push('表示からの視聴開始数が表示回数を超えています');
  if (row.retentionEnd!=null && row.retentionStart!=null && row.retentionEnd>row.retentionStart) errors.push('5分後も視聴中の人数が開始時点の対象人数を超えています');
  if (row.retentionEnd!=null && duration!==null && duration<300) errors.push('配信時間が5分未満のため、5分後の視聴人数は記録できません');
  if (typeof row.unit==='string' && (row.unit.trim()!==row.unit || /[\r\n\t]/.test(row.unit))) errors.push('ギフト単位の前後の空白・改行を除いてください');
  let needsUnit=row.amount!=null;
  if (has(row,'logs') && !Array.isArray(row.logs)) errors.push('時系列は配列で指定してください');
  if (Array.isArray(row.logs)) {
    const used=new Set();
    for (const [i,log] of row.logs.entries()) {
      if (errors.length>=8) break;
      const head='時系列 '+(i+1)+'件目';
      if (!isRecord(log)) {errors.push(head+'の形式が不正です'); continue;}
      if (!idOK(log.id) || used.has(log.id)) errors.push(head+'のIDが不正または重複しています');
      used.add(log.id);
      if (duration!==null && log.sec>duration) errors.push(head+'が終了時刻を超えています');
      if (log.amount!=null) needsUnit=true;
      errors.push(...checkFields(log,logLimits,logKeys,logNumbers,logFields).map(s=>head+'・'+s));
    }
  }
  if (needsUnit && !row.unit) errors.push('ギフト額を記録する場合は単位も必要です');
  return errors;
}

function checkDataset(rows) {
  if (!Array.isArray(rows)) throw Error('配信データが配列ではありません');
  const ids=new Set();
  rows.forEach((r,i)=>{
    const errors=validate(r);
    if (errors.length) throw Error((i+1)+'件目・'+errors.join('／'));
    if (ids.has(r.id)) throw Error((i+1)+'件目の記録IDが重複しています');
    ids.add(r.id);
  });
}

// 同じ版からの同時書き込みは先着の1件のみ許可。差分と版を同じトランザクションで確定。
let connection;
let knownRevision=-1, knownRows=new Map();
function database() {
  if (connection) return Promise.resolve(connection);
  return new Promise((resolve,reject)=>{
    if (!globalThis.indexedDB) throw Error('このブラウザでは端末内ストレージを利用できません。サイトの保存設定を確認してください。');
    const req=indexedDB.open(DB_NAME,1);
    let blocked=false;
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('records',{keyPath:'id'});
      req.result.createObjectStore('meta');
    };
    req.onblocked=()=>{blocked=true;reject(Error('このツールの別タブを閉じ、再読み込みしてください'));};
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      if(blocked){req.result.close();return;}
      const db=req.result;
      connection=db;
      db.onversionchange=()=>{db.close();connection=null;};
      db.onclose=()=>{connection=null;};
      resolve(db);
    };
  });
}

export function storageMessage(e) {
  if (e?.name==='QuotaExceededError') return '端末の保存容量が不足しています。保存されていません。バックアップを取り、空き容量を確保してください。';
  if (['InvalidStateError','SecurityError','UnknownError','AbortError'].includes(e?.name)) return '端末内ストレージを利用できません。ブラウザの保存設定や空き容量を確認してください。';
  return e?.message || '端末内ストレージでエラーが発生しました';
}

export async function load() {
  try {
    const db=await database();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['records','meta'],'readonly');
      const records=tx.objectStore('records').getAll();
      const version=tx.objectStore('meta').get('revision');
      tx.onabort=()=>reject(tx.error);
      tx.oncomplete=()=>{
        try{
          const rows=records.result, revision=version.result ?? 0;
          checkDataset(rows);
          if (!Number.isSafeInteger(revision) || revision<0) throw Error('保存データの版情報が不正です');
          knownRows=new Map(rows.map(r=>[r.id,JSON.stringify(r)]));
          knownRevision=revision;
          resolve({rows,revision});
        }catch(e){reject(e);}
      };
    });
  } catch(e){throw Error(storageMessage(e));}
}

export async function save(rows,revision,{clearPresets=false}={}) {
  try {
    checkDataset(rows);
    if(clearPresets && rows.length) throw Error('全削除の対象を確認してください');
    if (!Number.isSafeInteger(revision) || revision<0 || revision===Number.MAX_SAFE_INTEGER) {
      throw Error('版情報を確認できないため保存を停止しました。再読み込みしてください。');
    }
    const encoded=new Map(rows.map(r=>[r.id,JSON.stringify(r)]));
    const db=await database();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['records','meta'],'readwrite');
      const store=tx.objectStore('records'), meta=tx.objectStore('meta');
      const current=meta.get('revision');
      let cause;
      tx.onabort=()=>reject(cause || tx.error);
      tx.oncomplete=()=>{
        knownRevision=revision+1;
        knownRows=encoded;
        resolve(knownRevision);
      };
      current.onsuccess=()=>{
        try {
          if (revision!==knownRevision || revision!==(current.result ?? 0)) {
            throw Error('別の画面でデータが変更されました。上書きせず停止しました。入力内容を控え、再読み込みしてください。');
          }
          for (const id of knownRows.keys()) if (!encoded.has(id)) store.delete(id);
          for (const [id,json] of encoded) if (knownRows.get(id)!==json) store.put(JSON.parse(json));
          if(clearPresets)meta.delete(PRESETS);
          meta.put(revision+1,'revision');
        }catch(e){cause=e;tx.abort();}
      };
    });
  }catch(e){throw Error(storageMessage(e));}
}

// ハッシュは転送・保管中の破損検出用。バックアップは平文、改ざん防止や暗号化ではない。
async function checksum(body) {
  if (!globalThis.crypto?.subtle) throw Error('整合性の検査にはHTTPSまたは対応ブラウザが必要です');
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}

export async function backupText(rows) {
  checkDataset(rows);
  const body={format:FORMAT,version:1,timezone:TZ,createdAt:new Date().toISOString(),count:rows.length,rows};
  return JSON.stringify({...body,sha256:await checksum(body)});
}

export async function readBackup(text) {
  let obj;
  try {obj=JSON.parse(text.replace(/^\uFEFF/,''));}
  catch {throw Error('JSONが壊れているか、途中で切れています。元データは変更していません。');}
  if (!isRecord(obj) || obj.format!==FORMAT || obj.version!==1 || obj.timezone!==TZ ||
      typeof obj.createdAt!=='string' || !Number.isFinite(Date.parse(obj.createdAt)) ||
      !Array.isArray(obj.rows) || obj.count!==obj.rows.length || typeof obj.sha256!=='string') {
    throw Error('このツールのバックアップ形式・版・件数と一致しません');
  }
  const {sha256,...body}=obj;
  if (sha256!==await checksum(body)) throw Error('整合性検査に失敗しました。別のバックアップを選択してください。');
  checkDataset(obj.rows);
  return obj;
}

const headerKeys=Object.keys(fields);
const legacyKeys=headerKeys.filter(k=>!has(extraFields,k));
function csvCell(x) {
  let str=String(x??'');
  // 数式として評価される先頭記号を無効化。自製CSV読込時は先頭の引用符を可逆復元。
  if (typeof x==='string' && /^(?:[\t\r\n']|\s*[=+@\-＝＋＠－])/.test(str)) str="'"+str;
  return '"'+str.replaceAll('"','""')+'"';
}

const encodeCSV = table => '\uFEFF'+table.map(cols=>cols.map(csvCell).join(',')).join('\r\n')+'\r\n';
export function detailText(rows) {
  return encodeCSV([Object.values(fields),...rows.map(r=>headerKeys.map(k=>k==='logs'?JSON.stringify(r.logs||[]):r[k]))]);
}

export function summaryText(rows) {
  const groups=new Map();
  rows.forEach(r=>{
    const unit=r.unit||'';
    if (!groups.has(unit)) groups.set(unit,[]);
    groups.get(unit).push(r);
  });
  const labels={hours:'総配信時間（時間）',views:'総視聴回数',unique:'延べユニーク視聴者数',peak:'最大同時視聴者数',avg:'平均同時視聴者数',
    fresh:'延べ新規視聴者数',repeat:'延べリピーター数',follows:'新規フォロワー数',comments:'コメント数',reactions:'反応数',
    gifts:'ギフト件数',amount:'ギフト額',received:'確定受取額（円）',conversion:'転換率（%）',followRate:'フォロー毎時',giftRate:'ギフト額毎時',incomeRate:'確定受取額毎時（円）',newShare:'新規比率（%）',repeatShare:'リピーター比率（%）',
    ...extraFields,avgSeconds:'平均視聴時間（秒・配信ごとの単純平均）',chatters:'延べコメント人数',gifters:'延べギフト送信人数',
    retentionStart:'開始時点の延べ対象人数',retentionEnd:'開始時点の対象のうち5分後も視聴中の延べ人数',
    ctr:'表示からの視聴開始率（%）',chatterRate:'コメント参加率（%）',gifterRate:'ギフト送信率（%）',retention:'5分後の残存率（%）'};
  const columns=['ギフト単位','配信数','最初の開始（JST）','最後の開始（JST）',...Object.values(labels).flatMap(s=>[s,s+' 有効件数'])];
  const values=Array.from(groups,([unit,group])=>{
    const s=summary(group),times=group.map(r=>padTime(r.start)).sort();
    return [unit,group.length,times[0],times.at(-1),...Object.keys(labels).flatMap(k=>[s[k].value,s[k].n])];
  });
  return encodeCSV([columns,...values]);
}

export function isAppleMobile() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 0 && /Mac/.test(navigator.platform));
}
export function download(content,filename,type) {
  const href=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}));
  const a=document.createElement('a');
  a.href=href;
  a.download='live-analytics-'+new Date(Date.now()+9*3600000).toISOString().slice(0,19).replace(/[-:T]/g,'')+'-'+filename;
  // WebKit can lose the original user activation during async JSON preparation.
  // Offer a real link the user can tap, and keep its object URL alive while visible.
  if(isAppleMobile()){
    const sheet=document.createElement('dialog');
    sheet.className='file-sheet';
    sheet.setAttribute('aria-label','ファイルの保存');
    sheet.innerHTML='<div class="dhead"><h2>ファイルの保存</h2><button aria-label="閉じる">✕</button></div><p class="minor"></p><div></div><p>ダウンロード後は「ファイル」アプリで確認できます。プレビューが開いたら、共有メニューの「ファイルに保存」を選びます。</p><p class="muted">ファイルは暗号化されていません。端末内だけに残す場合は「このiPhone内」または「このiPad内」を選んでください。</p>';
    sheet.querySelector('.minor').textContent=a.download;
    a.className='primary';a.textContent=filename.endsWith('json')?'JSONをダウンロード':'CSVをダウンロード';
    sheet.querySelector('div:not(.dhead)').append(a);
    sheet.querySelector('button').onclick=()=>sheet.close();
    sheet.addEventListener('close',()=>{sheet.remove();setTimeout(()=>URL.revokeObjectURL(href),30000)},{once:true});
    document.body.append(sheet);sheet.showModal();
    return 'ready';
  }
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
}
export const exportCSV = rows=>download(detailText(rows),'records.csv','text/csv');
export const exportSummaryCSV = rows=>download(summaryText(rows),'summary.csv','text/csv');
export const exportBackup = async rows=>download(await backupText(rows),'backup.json','application/json');

// 引用符内の改行・カンマ・二重引用符、CRLF、BOM対応。解釈不能な行境界は全体を中止。
export function parseCSV(text) {
  const input=text.replace(/^\uFEFF/,'');
  const table=[];
  let row=[], field='', quoted=false, closed=false, line=1, rowLine=1;
  function endCell(){row.push(field);field='';closed=false;}
  function endRow(){
    endCell();
    if (row.length>1 || row[0]!=='') table.push({line:rowLine,cells:row});
    row=[];
  }
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if (quoted) {
      if(c==='"'){
        if(input[i+1]==='"'){field+='"';i++;}
        else {quoted=false;closed=true;}
      } else {field+=c;if(c==='\n'||(c==='\r'&&input[i+1]!=='\n'))line++;}
    } else if(c===',')endCell();
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&input[i+1]==='\n') i++;
      endRow();line++;rowLine=line;
    } else if(closed) throw Error(line+'行目・閉じ引用符の後に不正な文字があります');
    else if(c==='"'){
      if(field)throw Error(line+'行目・引用符の位置が不正です');
      quoted=true;
    }else field+=c;
  }
  if(quoted)throw Error(rowLine+'行目・引用符が閉じていません');
  if(row.length||field||closed)endRow();
  if(table.length<2)throw Error('見出しと1件以上のデータ行が必要です');
  const headers=table.shift().cells;
  if(headers.length>256)throw Error('CSVは256列以内に絞ってください');
  const keys=[headerKeys,legacyKeys].find(set=>headers.length===set.length && headers.every((h,i)=>fields[set[i]]===h));
  const native=!!keys;
  const mapping=headers.map((h,i)=>native?keys[i]:'');
  return {headers,data:table,mapping,native};
}

function csvDate(raw) {
  const m=/^([1-9]\d{3})([-/])(\d{1,2})\2(\d{1,2})[T ](\d{1,2}):(\d\d)(:\d\d)?(?:\+09:00)?$/.exec(raw);
  if (!m) return raw;
  return m[1]+'-'+m[3].padStart(2,'0')+'-'+m[4].padStart(2,'0')+'T'+m[5].padStart(2,'0')+':'+m[6]+(m[7]||'');
}

function parseNumber(value,key) {
  if (!value) return null;
  if (!decimal.includes(key) && /[.Ee]/.test(value)) throw Error(fields[key]+'は半角の整数を指定してください');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)) {
    throw Error(fields[key]+'の形式が不正です。単位は別列にしてください');
  }
  const num=Number(value.replaceAll(',',''));
  if ((num===0 && /[1-9]/.test(value.split(/[eE]/)[0])) || !Number.isFinite(num)) throw Error(fields[key]+'が扱える範囲外です');
  return num;
}

function checkMapping(mapping,count) {
  if(!Array.isArray(mapping) || mapping.length!==count || count>256 ||
    mapping.some(k=>typeof k!=='string' || (k!=='' && !has(fields,k))))throw Error('列の割り当てが不正です');
  const mapped=mapping.filter(Boolean);
  if(!mapped.includes('start')) throw Error('開始日時に対応する列を選んでください');
  if(mapped.length!==new Set(mapped).size) throw Error('複数の列が同じ項目に割り当てられています');
  return mapped;
}

// 端末に残すのは手入力の設定名、見出し列全体の照合値、項目キーと版IDだけ。
// ファイル名・列名・実データ・手入力の共通単位は含めず、JSON復元とも分離する。
export async function headerSignature(headers) {
  if(!Array.isArray(headers)||headers.length<1||headers.length>256||headers.some(s=>typeof s!=='string'))
    throw Error('CSVの見出しが不正です');
  return checksum({format:PRESETS,headers});
}

function presetLabel(input) {
  const label=typeof input==='string'?input.trim():'';
  if(!label || label.length>64 || /[\u0000-\u001F]/.test(label)) throw Error('アプリ名などの設定名を64文字以内で入力してください');
  if(/[@＠]|https?:\/\/|(?:\d[- ()]?){10,}/i.test(label)) throw Error('個人情報・ID・URLを含めず、アプリ名などで区別してください');
  return label;
}

export async function makePreset(name,headers,mapping) {
  const label=presetLabel(name);
  checkMapping(mapping,headers.length);
  const choices=[...mapping];
  return {id:uid(),label,signature:await headerSignature(headers),mapping:choices};
}

function checkPreset(p) {
  if(!isRecord(p) || !/^[a-f0-9]{32}$/.test(p.id) || !/^[a-f0-9]{64}$/.test(p.signature) ||
    p.label!==presetLabel(p.label) || !Array.isArray(p.mapping) || Object.keys(p).length!==4)
    throw Error('保存した列設定の形式が不正です');
  checkMapping(p.mapping,p.mapping.length);
}

// 同名の設定が別タブで変更された場合も確認なしに置換・削除しない。
export async function presets(change=null) {
  try {
    const db=await database();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('meta',change?'readwrite':'readonly');
      const meta=tx.objectStore('meta'), req=meta.get(PRESETS);
      let list,cause;
      tx.onabort=()=>reject(cause||tx.error);
      tx.oncomplete=()=>resolve(list);
      req.onsuccess=()=>{
        try{
          list=req.result??[];
          if(!Array.isArray(list))throw Error('列設定を読み込めません');
          list.forEach(checkPreset);
          if(!change)return;
          const {id='',preset}=change;
          if(preset)checkPreset(preset);
          const index=list.findIndex(p=>p.id===id);
          if((id && index<0) || (!preset && !id) || (preset && list.some(p=>p.id!==id && p.label===preset.label)))
            throw Error('保存した列設定が変更されました。データ画面を開き直してください。');
          if(index>=0)list.splice(index,1);
          if(preset)list.push(preset);
          if(list.length)meta.put(list,PRESETS);
          else meta.delete(PRESETS);
        }catch(e){cause=e;tx.abort();}
      };
    });
  }catch(e){throw Error(storageMessage(e));}
}

export function mapCSV(table,mapping=table.mapping,defaultUnit='') {
  const mapped=checkMapping(mapping,table.headers.length);
  const native=table.native && mapping.every((k,i)=>fields[k]===table.headers[i]);
  return table.data.map(({line,cells})=>{
    if (cells.length!==mapping.length) return {line,error:'列数が見出しと一致しません'};
    const row={id:uid(),start:'',end:'',logs:[],...Object.fromEntries(numbers.map(k=>[k,null])),
      ...Object.fromEntries(Object.keys(textLimits).map(k=>[k,'']))};
    try{
      mapping.forEach((k,i)=>{
        if(!k) return;
        const cell=native?cells[i].replace(/^'/,''):cells[i];
        const v=cell.trim();
        if(k==='logs'){
          try{row.logs=v?JSON.parse(v):[];}catch{throw Error('時系列のJSONが不正です');}
        }
        else if(k==='id') {if(v)row.id=v;}
        else if(k==='start'||k==='end') row[k]=csvDate(v);
        else if(numbers.includes(k)) row[k]=parseNumber(v,k);
        else row[k]=native||k==='memo'?cell:v;
      });
      if(!mapped.includes('source'))row.source='CSV';
      if(!mapped.includes('unit') && defaultUnit)row.unit=defaultUnit.trim();
      const problems=validate(row);
      if(problems.length)throw Error(problems.join('／'));
      const missing=mapped.filter((k)=>k!=='logs'&&k!=='start'&&cells[mapping.indexOf(k)].trim()==='').map(k=>fields[k]);
      return {line,row,missing};
    }catch(e){return {line,error:e.message};}
  });
}

// ID・出典や時刻の秒表記だけが変わっても同じ内容は取り込まない。
function fingerprint(row,withSource) {
  const logs=(row.logs||[]).map(log=>[...logNumbers.map(k=>log[k]??null),log.event||'',log.note||'']);
  return JSON.stringify([padTime(row.start),padTime(row.end),row.title||'',row.app||'',row.kind||'',
    row.unit||'',row.memo||'',withSource?row.source||'':'',...numbers.map(k=>row[k]??null),logs]);
}
export function review(current,candidates,isBackup=false) {
  const byID=new Map(), byTime=new Set(), seen=new Set(), incoming=new Set();
  function remember(r){
    byID.set(r.id,r);
    byTime.add(padTime(r.start));
    seen.add(fingerprint(r,false));
  }
  current.forEach(remember);
  return candidates.map(item=>{
    if(item.error) return {...item,status:'error'};
    const {row:r}=item;
    const old=byID.get(r.id);
    const sameID=incoming.has(r.id);
    incoming.add(r.id);
    if(old && fingerprint(old,true)===fingerprint(r,true)) return {...item,status:'skip',error:'同じID・内容'};
    if(sameID)return {...item,status:'error',error:'ファイル内の記録IDが重複しています'};
    if(!isBackup && seen.has(fingerprint(r,false)))return {...item,status:'skip',error:'同じ内容の記録があります'};
    const status=old?'conflict':byTime.has(padTime(r.start))?'time':'new';
    remember(r);
    return {...item,status};
  });
}

export function mergeRows(current,items,{times=false,replace=false}={}) {
  const selected=items.filter(i=>i.status==='new'||(times&&i.status==='time')||(replace&&i.status==='conflict'));
  const result=new Map(current.map(r=>[r.id,r]));
  selected.forEach(i=>result.set(i.row.id,i.row));
  const rows=Array.from(result.values());
  checkDataset(rows);
  return rows;
}
