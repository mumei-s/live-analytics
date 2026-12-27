import {preferred,services} from './profile.js';
import {uid, validate} from './data.js';
import {netaInbox,netaLog,netaTime,discardNeta} from './neta.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const jst = ms => new Date(ms + 32400000).toISOString().slice(0,19);
const stamp = s => s ? Date.parse(s + '+09:00') : NaN;
const showDate = s => s ? s.replace('T',' ').replaceAll('-','/') : '未入力';
const elapsed = sec => [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(pad).join(':');
const duration = (start,end) => Math.round((stamp(end)-stamp(start))/1000);
const newest = rows => [...rows].sort((a,b) => stamp(b.start)-stamp(a.start));
const fmt = n => n == null ? '—' : n.toLocaleString('ja-JP',{maximumSignificantDigits:17});
// Small decimal amounts may otherwise reopen in exponent notation.
const formValue = v => typeof v==='number' ? v.toLocaleString('en-US',{maximumSignificantDigits:17,useGrouping:false}) : v;
const normalize = s => s.trim().normalize('NFKC');
const group = {
  audience: {views:'総視聴回数',unique:'ユニーク視聴者',peak:'最大同時視聴',avg:'平均同時視聴',fresh:'新規視聴者',repeat:'リピーター'},
  engagement: {follows:'新規フォロー',comments:'コメント数',reactions:'反応数',gifts:'ギフト件数'},
  advanced:{watchMinutes:'総視聴時間（分）',avgSeconds:'平均視聴時間（秒）',impressions:'表示回数',clicks:'表示からの視聴開始数',chatters:'コメントした人数',gifters:'ギフトを贈った人数',retentionStart:'開始時の対象人数',retentionEnd:'そのうち5分後も視聴中'},
  money: {amount:'ギフト額',received:'確定受取額（円）'}
};
const totals = {...group.audience,...group.engagement,...group.money,...group.advanced};
const logNumbers = {cc:'同時視聴者数',follows:'フォロー増分',comments:'コメント増分',gifts:'ギフト件数増分',amount:'ギフト額増分'};
const logName = k => k==='cc' ? 'logCC' : 'log'+k[0].toUpperCase()+k.slice(1);
function serviceTip(name){
  const value=name.toLowerCase();
  if(value.includes('youtube'))return 'YouTube Live ｜ 配信後のライブ集計を使用。アーカイブを含めず、総再生時間が時間表示なら60倍して分へ、平均視聴時間が分表示なら60倍して秒へ換算してください。';
  if(value.includes('twitch'))return 'Twitch ｜ 配信1回分の数値を使用。日別・月別レポートは複数配信を含むことがあります。延べチャット数と発言した人数は別の欄です。';
  if(value.includes('tiktok'))return 'TikTok LIVE ｜ 1回のLIVEの集計を使用。ギフト数と贈った人数を分け、ダイヤモンドの残高を受取額に入力しないでください。';
  if(value.includes('pococha'))return 'Pococha ｜ 1回の配信分を記録します。月間レポートの合計、応援ポイント、時間ダイヤはギフト額に含めません。';
  return 'アプリ名は自由入力です。各サービスの配信1回分の集計を使用します。ログインや自動連携はありません。';
}
const kinds = ['一発ギャグ','お題・即興','参加型','イベント','初見歓迎','雑談'];
const events = ['企画開始','企画終了','企画切替','初見対応','見せ場','コメント返し','ギフトのお礼','告知'];
const icons = {
  clock:'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  chart:'M4 4v16h16 M9 15v-4 M14 15V5 M19 15V8',
  copy:'M9 9h11v12H9z M15 6V3H4v11h2',
  search:'M17 17l4 4 M18 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  entry:'M5 4h10l4 4v12H5z M9 11h6 M9 15h6'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const options = items => [...new Set(items.filter(Boolean))].map(item => `<option value="${esc(item)}"></option>`).join('');
const numeric = (name, label, decimal=false) => `<label>${label}<input name="${name}" type="text" inputmode="${decimal ? 'decimal' : 'numeric'}" placeholder="—"></label>`;
const numericFields = (labels, log=false) => Object.entries(labels).map(([k,v])=>
  numeric(log ? logName(k):k,k==='amount'?v+'<span data-log-unit></span>':v,['avg','amount','watchMinutes','avgSeconds'].includes(k))).join('');
const parseElapsed = raw => {
  const s = normalize(raw);
  if (/^\d+$/.test(s)) return Number(s);
  if (/^\d+:[0-5]\d(?::[0-5]\d)?$/.test(s))
    return s.split(':').reduce((a,n)=>a*60+Number(n),0);
  return NaN;
};
function showError(box,msg,field) {
  box.hidden = false;
  box.textContent = msg;
  if (field) field.setAttribute('aria-invalid','true');
  (field || box).focus({preventScroll:true});
  box.scrollIntoView({block:'center'});
}
function clearError(box,scope) {
  box.hidden = true;
  box.textContent = '';
  scope.querySelectorAll('[aria-invalid]').forEach(f=>f.removeAttribute('aria-invalid'));
}
function parseInputs(form,labels,log=false) {
  const result = {};
  for (const [k,label] of Object.entries(labels)) {
    const field = form.elements.namedItem(log ? logName(k):k);
    const raw = normalize(field.value);
    if (!raw) {result[k] = null; continue}
    const decimal = ['avg','amount','watchMinutes','avgSeconds'].includes(k);
    const valid = decimal ? /^(?:\d+(?:\.\d+)?|\.\d+)$/ : /^\d+$/;
    const n = Number(raw);
    if (!valid.test(raw) || !Number.isFinite(n) || n>Number.MAX_SAFE_INTEGER ||
      (n===0 && /[1-9]/.test(raw))) {
      throw Object.assign(new Error(`${label}は0以上の${decimal?'数値':'整数'}で入力してください。桁区切りや単位は不要です。`),{field});
    }
    result[k]=n;
  }
  return result;
}
function errorBox(area) {
  return `<div data-${area}-error role="alert" tabindex="-1" class="en-error" hidden></div>`;
}
function timeField(name,label) {
  return `<div class="en-time"><div><label for="en-${name}">${label}</label><button type="button" aria-label="今の時刻を${name==='start'?'開始':'終了'}日時に設定" data-now="${name}">今の時刻</button></div>
    <input id="en-${name}" name="${name}" type="datetime-local" step="1" ${name==='start'?'required':''}></div>`;
}
function section(name,title,extra='') {
  return `<div class="en-line"><h2>${icon(name)}${title}</h2>${extra}</div>`;
}

export function editor(el,{rows,row,commit,go}) {
  const templates = newest(rows).slice(0,100);
  const logs = (row?.logs||[]).map(l=>({...l})).sort((a,b)=>a.sec-b.sec);
  const id = row?.id || uid();
  let dirty=false, writing=false, editing=null, pending=false, logPage=0;
  el.isDirty = () => dirty || pending || writing;
  const saveButton='<button type="button" class="primary" data-save>配信を保存</button>';
  el.innerHTML = `<form class="entry" autocomplete="off" spellcheck="false" novalidate>
    <div class="en-line en-intro"><p class="muted">開始日時だけで保存できます。<br>不明な数値は空欄、実測ゼロは 0。</p>${saveButton}</div>
    ${errorBox('row')}
    <section class="panel">
      ${section('clock','基本情報','<span class="muted">日本時間（JST）</span>')}
      ${!row && templates.length ? `<div class="en-reuse">
        <button type="button" data-reuse>${icon('copy')}前回の設定を使う</button>
        <select name="template" aria-label="再利用する配信">${templates.map((r,i)=>`<option value="${i}">${esc(showDate(r.start).slice(0,16))} · ${esc(r.title||r.kind||r.app||'タイトルなし')}</option>`).join('')}</select>
        <span class="muted" data-reused role="status">${rows.length>100?'直近100件から':''}アプリ・企画・出典・単位を再利用</span>
      </div>`:''}
      <div class="en-grid en-dates">${timeField('start','開始日時（必須）')}${timeField('end','終了日時')}</div>
      <div class="en-duration"><span>配信時間</span><output data-duration>終了日時から自動計算</output></div>
      <div class="en-grid en-basic">
        <label class="en-wide">配信タイトル<input name="title" maxlength="200" placeholder="タイトルを入力"></label>
        <label>配信アプリ<input name="app" list="en-apps" maxlength="100" placeholder="自由入力"></label>
        <label>企画・ネタの種類<input name="kind" list="en-kinds" maxlength="100" placeholder="例　雑談"></label>
        <label>集計の出典<input name="source" list="en-sources" maxlength="100" placeholder="例　公式集計"></label>
        <label>ギフト単位<input name="unit" list="en-units" maxlength="24" placeholder="例　円、pt"></label>
      </div>
      <p class="muted" data-service-tip></p>
      <p class="muted">単位はこの配信のログと集計に共通です。ギフト額を入力する場合は必ず指定してください。</p>
      <datalist id="en-apps">${options([...templates.map(r=>r.app),...services])}</datalist>
      <datalist id="en-kinds">${options([...kinds,...templates.map(r=>r.kind)])}</datalist>
      <datalist id="en-sources">${options(['公式集計','手元の記録',...templates.map(r=>r.source)])}</datalist>
      <datalist id="en-units">${options([...templates.map(r=>r.unit),'円','pt','コイン'])}</datalist>
    </section>
    <section class="panel" data-log-section>
      ${section('pulse','配信中のログ','<button type="button" data-open-log>＋ ログを追加</button>')}
      <p class="muted">同時視聴者はその時点の人数、ほかは増えた分を記録。終了後も追加・編集できます。</p>
      <div class="en-log-form" data-log-form hidden>
        <div class="en-line"><h3 data-log-title>ログを追加</h3><button type="button" data-cancel-log>キャンセル</button></div>
        ${errorBox('log')}
        <div class="en-grid">
          <div class="en-time en-wide"><div><label for="en-elapsed">開始からの経過</label><button type="button" data-log-now>今の時刻</button></div>
            <input id="en-elapsed" name="logSec" placeholder="秒数、分:秒、時:分:秒" aria-describedby="en-measured">
            <span id="en-measured" class="muted" data-measured></span></div>
          <label class="en-wide">場面・演出<input name="logEvent" list="en-events" maxlength="100" placeholder="例　企画開始、見せ場、初見対応"></label>
          <datalist id="en-events">${options([...events,...logs.map(l=>l.event)])}</datalist>
          ${numericFields(logNumbers,true)}
          <label class="en-wide">場面メモ<textarea name="logNote" rows="2" maxlength="1000" placeholder="このときに行ったこと"></textarea></label>
        </div>
        <button type="button" data-apply-log class="primary">ログを反映</button>
        <p class="muted">反映後に「配信を保存」を押すと端末に残ります。</p>
      </div>
      <section class="neta-editor" data-neta-inbox hidden></section>
      <div data-logs></div>
      <div class="en-line en-stay"><span data-log-status class="muted" role="status"></span><button type="button" data-stay>配信を保存して続ける</button></div>
    </section>
    <section class="panel">
      ${section('chart','配信終了後の集計')}
      <p class="muted">配信全体の結果を入力します。途中のログは合算しません。</p>
      <h3>視聴者</h3>
      <div class="en-grid en-numbers">${numericFields(group.audience)}</div>
      <h3>フォロー・反応</h3>
      <div class="en-grid en-actions">${numericFields(group.engagement)}</div>
      <h3>ギフト・受取</h3>
      <div class="en-grid">
        <label>ギフト額<span data-amount-unit></span><input name="amount" inputmode="decimal" placeholder="—"></label>
        ${numeric('received',group.money.received)}
      </div>
      <p class="muted">ギフト額と実際の受取額は別々に集計します。</p>
      <details class="advanced">
        <summary>詳細分析の項目（任意）</summary>
        <p class="muted">公式レポートなどで確認できた項目だけを記録します。人数は1配信内で重複を除いた人数です。</p>
        <div class="en-grid en-actions">${numericFields(group.advanced)}</div>
        <p class="muted">5分後の人数は、開始時と同じ人を対象にした集計がある場合のみ入力します。途中参加を含む同時視聴者数は使えません。</p>
      </details>
      <label>配信メモ<textarea name="memo" rows="3" maxlength="5000" placeholder="気づいたこと、次回試したいこと"></textarea></label>
    </section>
    <p class="muted">実名・視聴者のアカウント・ログイン情報は入力しないでください。</p>
    <div class="en-end"><button type="button" data-back>履歴へ戻る</button>${saveButton}</div>
  </form>`;
  const form = el.querySelector('form.entry');
  const $ = sel => form.querySelector(sel);
  const field = key => form.elements.namedItem(key);
  const val = key => field(key).value.trim();
  const logForm = $('[data-log-form]');
  const rowError = $('[data-row-error]');
  const logError = $('[data-log-error]');
  const textKeys = ['app','title','kind','source','unit','memo','start','end'];
  for (const k of [...textKeys,...Object.keys(totals)]) field(k).value = formValue(row?.[k]) ?? (k==='start' ? jst(Date.now()) : '');
  if(!row)field('app').value=preferred();
  const updateTip=()=>$('[data-service-tip]').textContent=serviceTip(val('app'));
  updateTip();
  if(Object.keys(group.advanced).some(k=>row?.[k]!=null))$('.advanced').open=true;
  function updateTime() {
    const sec=duration(val('start'),val('end'));
    $('[data-duration]').textContent = !val('end') ? '終了日時から自動計算' :
      sec>0 ? elapsed(sec) : '日時を確認してください';
    if (!logForm.hidden) {
      const t = parseElapsed(val('logSec'));
      const recorded = stamp(val('start'))+t*1000;
      $('[data-measured]').textContent = Number.isFinite(recorded) && recorded<=253402268399000 ?
        `＋${elapsed(t)}　${showDate(jst(recorded))} JST` : '例　90 または 1:30 で1分30秒';
    }
  }
  function updateUnit() {
    const unit=val('unit') ? `（${val('unit')}）` : '';
    $('[data-amount-unit]').textContent=unit;
    $('[data-log-unit]').textContent=unit;
  }
  function renderLogs() {
    const pages = Math.max(1,Math.ceil(logs.length/20));
    logPage = Math.min(logPage,pages-1);
    $('[data-logs]').innerHTML = logs.slice(logPage*20,logPage*20+20).map((log,i)=>{
      const parts = [
        log.cc!=null ? '同接 '+fmt(log.cc)+'人' : '',
        log.follows!=null ? 'フォロー +'+fmt(log.follows) : '',
        log.comments!=null ? 'コメント +'+fmt(log.comments) : '',
        log.gifts!=null ? 'ギフト +'+fmt(log.gifts)+'件' : '',
        log.amount!=null ? '+'+fmt(log.amount)+(val('unit')||'（単位未入力）') : ''
      ].filter(Boolean).join(' ・ ');
      return `<div class="en-log-item">
        <div><b>＋${elapsed(log.sec)}</b> ${esc(log.event)}
          ${parts ? `<p>${esc(parts)}</p>` : ''}
          ${log.note ? `<p class="muted">${esc(log.note)}</p>`:''}
        </div><div><button type="button" data-edit-log="${logPage*20+i}">編集</button>
          <button type="button" class="danger" data-delete-log="${logPage*20+i}">削除</button></div>
      </div>`;
    }).join('') + (pages>1 ? `<div class="en-line">
      <button type="button" data-page="-1" ${logPage===0?'disabled':''}>前へ</button>
      ${logPage+1} / ${pages}
      <button type="button" data-page="1" ${logPage+1>=pages?'disabled':''}>次へ</button></div>` : '');
    $('[data-log-status]').textContent = `${logs.length} 件${dirty?'・未保存':''}`;
  }
  function renderNetaInbox(){
    const host=$('[data-neta-inbox]'),p=netaInbox(rows,logs);
    if(p.unavailable){host.hidden=false;host.textContent='ネタ使用履歴を開けませんでした。';return}
    host.hidden=!p.items.length&&!p.invalid;
    if(host.hidden){host.innerHTML='';return}
    const eligible=p.items.filter(r=>!!netaLog(r,val('start'),val('end')));
    const visible=p.items.slice(0,100);
    host.innerHTML=`<div class="en-line"><h3>ネタメーカーからの使用履歴</h3><span class="muted">${p.items.length}件</span></div>
    <p class="muted">この配信で使ったネタを選び、実際の時刻でログに追加。対象外の時刻は開始・終了日時を確認してください。${p.invalid?' 読込エラー '+p.invalid+'件。':''}</p>
    ${visible.map(r=>{const log=netaLog(r,val('start'),val('end'));return `<div class="neta-inbox-row"><label><input type="checkbox" value="${esc(r.id)}" data-neta-check ${log?'checked':'disabled'}><span><b>${esc(r.kind)} · ${esc(r.type)}</b><small>${esc(netaTime(r.at))} JST${log?' · ＋'+elapsed(log.sec):' · 対象時間外'}</small><small>${esc(r.topic)}</small></span></label><button type="button" data-neta-discard="${esc(r.id)}" class="danger">削除</button></div>`}).join('')}
    ${p.items.length>visible.length?'<p class="muted">最初の100件を表示。反映・整理すると次が表示されます。</p>':''}
    <button type="button" class="primary" data-neta-apply ${eligible.some(r=>visible.includes(r))?'':'disabled'}>選んだネタをログに反映</button><p class="minor" role="status" data-neta-result></p>`;
    const apply=host.querySelector('[data-neta-apply]');
    apply.onclick=()=>{
      const ids=new Set([...host.querySelectorAll('[data-neta-check]:checked')].map(b=>b.value));
      const now=netaInbox(rows,logs);let added=0;
      for(const r of now.items){if(!ids.has(r.id))continue;const log=netaLog(r,val('start'),val('end'));if(!log)continue;
        const errors=validate({id,start:val('start'),end:val('end'),unit:val('unit'),logs:[log]});
        if(errors.length)continue;
        logs.push(log);added++
      }
      if(added){dirty=true;logs.sort((a,b)=>a.sec-b.sec);logPage=Math.max(0,Math.floor((logs.length-1)/20));renderLogs();renderNetaInbox();}
      const msg=host.querySelector('[data-neta-result]');
      if(msg)msg.textContent=added?added+'件を反映。配信を保存すると確定します。':'反映できるネタを選択してください。';
      if(added&&!msg)$('[data-log-status]').textContent=logs.length+'件・ネタ'+added+'件反映・未保存';
    };
    host.querySelectorAll('[data-neta-discard]').forEach(b=>b.onclick=()=>{
      if(!confirm('この未反映のネタ使用履歴を削除しますか？'))return;
      try{discardNeta(b.dataset.netaDiscard);renderNetaInbox()}catch{const m=host.querySelector('[data-neta-result]');if(m)m.textContent='削除できませんでした。'}
    });
  }
  el.refreshNeta=renderNetaInbox;
  updateTime(); updateUnit(); renderLogs(); renderNetaInbox();
  if ($('[data-reuse]')) {
    field('template').onchange = () => {
      $('[data-reuse]').innerHTML = icon('copy')+(val('template')==='0'?'前回':'選択した配信')+'の設定を使う';
    };
    $('[data-reuse]').onclick = () => {
      const template=templates[Number(val('template'))];
      const keys=['app','kind','source','unit'];
      if (keys.some(k=>val(k) && val(k)!==(template[k]||'')) &&
          !confirm('現在のアプリ・企画・出典・単位を置き換えますか？')) return;
      for(const k of keys) field(k).value=template[k]||'';
      dirty=true;
      updateUnit(); updateTip(); renderLogs();
      $('[data-reused]').textContent='設定を反映しました。タイトルや実績は変更していません。';
    };
  }
  form.onsubmit = e => e.preventDefault();
  form.oninput = e => {
    if (e.target===field('template') || e.target.hasAttribute('data-neta-check')) return;
    if (logForm.contains(e.target)) pending=true;
    else dirty=true;
    e.target.removeAttribute('aria-invalid');
    if (['start','end','logSec'].includes(e.target.name)) updateTime();
    if(['start','end'].includes(e.target.name))renderNetaInbox();
    if (e.target.name==='app') updateTip();
    if (e.target.name==='unit') updateUnit();
  };
  field('unit').onchange=renderLogs;
  form.querySelectorAll('[data-now]').forEach(b=> b.onclick=()=>{
    field(b.dataset.now).value=jst(Date.now());
    dirty=true; updateTime();renderNetaInbox();
  });
  function closeDraft() {
    editing=null; pending=false; logForm.hidden=true;
    $('[data-open-log]').hidden=false;
    clearError(logError,logForm);
  }
  function draftNow() {
    const sec = Math.floor((Date.now()-stamp(val('start')))/1000);
    if (!Number.isSafeInteger(sec) || sec<0 || (val('end') && sec>duration(val('start'),val('end')))) return false;
    field('logSec').value=sec; updateTime(); return true;
  }
  function openDraft(log) {
    if (pending && !confirm('入力中のログを破棄しますか？')) return;
    clearError(logError,logForm);
    editing=log||null; pending=false;
    logForm.hidden=false; $('[data-open-log]').hidden=true;
    $('[data-log-title]').textContent = log?'ログを編集':'ログを追加';
    field('logSec').value = log?.sec ?? '';
    if (!log) draftNow();
    for (const k of Object.keys(logNumbers)) field(logName(k)).value = formValue(log?.[k]) ?? '';
    field('logEvent').value = log?.event||'';
    field('logNote').value = log?.note||'';
    updateTime();
    logForm.scrollIntoView({block:'start'});
  }
  $('[data-open-log]').onclick=()=>openDraft();
  $('[data-log-now]').onclick=()=>{
    clearError(logError,logForm);
    if (draftNow()) pending=true;
    else showError(logError,'現在は配信の時間外です。開始からの経過を手入力してください。',field('logSec'));
  };
  $('[data-cancel-log]').onclick=()=>{
    if (!pending || confirm('入力中のログを破棄しますか？')) closeDraft();
  };
  $('[data-apply-log]').onclick=()=>{
    clearError(logError,logForm);
    try {
      const sec = parseElapsed(val('logSec'));
      if (!Number.isSafeInteger(sec) || sec<0) return showError(logError,'経過は秒数、分:秒、時:分:秒で入力してください。',field('logSec'));
      const log = {id:editing?.id || uid(),sec,event:val('logEvent'),note:val('logNote'),...parseInputs(form,logNumbers,true)};
      if (!log.event && !log.note && Object.keys(logNumbers).every(k=>log[k]===null))
        return showError(logError,'場面・数値・メモのいずれかを入力してください。',field('logEvent'));
      if (log.amount!=null && !val('unit'))
        return showError(rowError,'基本情報でギフト単位を入力してから、ログを反映してください。',field('unit'));
      const errors=validate({id,start:val('start'),end:val('end'),unit:val('unit'),logs:[log]});
      if (errors.length) return showError(logError,errors.join(' '));
      if (editing) logs[logs.indexOf(editing)]=log;
      else logs.push(log);
      logs.sort((a,b)=>a.sec-b.sec);
      logPage=Math.floor(logs.indexOf(log)/20);
      dirty=true; closeDraft(); renderLogs();
      clearError(rowError,form);
      $('[data-log-section]').scrollIntoView({block:'start'});
    } catch(e) {showError(logError,e.message,e.field)}
  };
  $('[data-logs]').onclick=e=>{
    const b=e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-edit-log')) openDraft(logs[+b.dataset.editLog]);
    if (b.hasAttribute('data-delete-log')) {
      const log=logs[+b.dataset.deleteLog];
      if (!confirm(`＋${elapsed(log.sec)} のログを削除しますか？`)) return;
      if (log===editing) closeDraft();
      logs.splice(+b.dataset.deleteLog,1);
      dirty=true; renderLogs();renderNetaInbox();
    }
    if (b.hasAttribute('data-page')) {
      logPage+=+b.dataset.page;
      renderLogs(); $('[data-logs]').scrollIntoView({block:'start'});
    }
  };
  async function saveEntry(stay) {
    if (writing) return;
    clearError(rowError,form);
    if (pending) return showError(logError,'入力中のログを「ログを反映」で追加するか、キャンセルしてください。');
    try {
      for (const k of ['start','end']) if (field(k).validity.badInput || (k==='start' && !val(k)))
        return showError(rowError,'開始・終了日時の入力を確認してください。',field(k));
      const r={id,logs:[...logs],...parseInputs(form,totals)};
      for (const k of textKeys) r[k]=val(k);
      if ((r.amount!=null||logs.some(l=>l.amount!=null)) && !r.unit)
        return showError(rowError,'ギフト額に対応する単位を指定してください。',field('unit'));
      const errors=validate(r);
      if (errors.length) return showError(rowError,errors.join(' '));
      if ((!row || stamp(row.start)!==stamp(r.start)) && rows.some(x=>x.id!==id && stamp(x.start)===stamp(r.start)) &&
          !confirm('開始日時が同じ配信があります。別の配信として保存しますか？')) return;
      if (row?.logs?.length && logs.length && stamp(row.start)!==stamp(r.start) &&
          !confirm('開始日時を変更すると、各ログの経過秒はそのままで、実際の日時が移動します。続けますか？')) return;
      if (row?.unit && row.unit!==r.unit && (row.amount!=null || row.logs?.some(l=>l.amount!=null)) &&
          !confirm('ギフトの単位を変更します。記録済みの額とログの数値は自動換算されません。続けますか？')) return;
      writing=true;
      form.inert=true;
      await commit(row ? rows.map(x=>x.id===id?r:x):[...rows,r]);
      dirty=false; writing=false;
      go(stay?'edit':'history',stay?id:undefined);
    } catch(e) {
      writing=false; form.inert=false;
      showError(rowError,e.message||'保存できませんでした。入力内容と空き容量を確認してください。',e.field);
    }
  }
  form.querySelectorAll('[data-save]').forEach(b=>b.onclick=()=>saveEntry(false));
  $('[data-stay]').onclick=()=>saveEntry(true);
  $('[data-back]').onclick=()=>go('history');
}

function historyCard(r,index) {
  const durationText=r.end ? elapsed(duration(r.start,r.end)) : '終了未入力';
  const metricKeys=['unique','follows','gifts','received'];
  const extraKeys=Object.keys(totals).filter(k=>!metricKeys.includes(k));
  const cells=keys=>keys.map(k=>`<div><dt>${esc(totals[k])}</dt><dd>${fmt(r[k])}${k==='amount'&&r.amount!=null?' '+esc(r.unit):''}</dd></div>`).join('');
  return `<article class="panel" data-index="${index}">
    <div class="en-line"><span class="en-stamp">${esc(showDate(r.start))}</span><span class="muted">${durationText}</span></div>
    <h2>${esc(r.title||'タイトルなし')}</h2>
    ${r.app||r.kind ? `<div class="en-tags">${[r.app,r.kind].filter(Boolean).map(tag=>`<span>${esc(tag)}</span>`).join('')}</div>`:''}
    <dl>${cells(metricKeys)}</dl>
    <details><summary>集計の詳細・メモ</summary>
      <dl>${cells(extraKeys)}</dl>
      <p class="muted">終了　${esc(showDate(r.end))}<br>集計の出典　${esc(r.source||'未入力')}<br>ギフト単位　${esc(r.unit||'未入力')}<br>記録ID　${esc(r.id)}</p>
      ${r.memo?`<p class="en-memo">${esc(r.memo)}</p>`:''}
    </details>
    <div class="en-controls"><button data-edit>編集</button><button data-replay ${r.logs?.length?'':'disabled'}>ログ ${r.logs?.length||0}件</button><button data-delete class="danger">削除</button></div>
  </article>`;
}
export function historyList(el,{rows,commit,go}) {
  const ordered=newest(rows);
  el.innerHTML=`<div class="history">
    <div class="en-line en-tools"><label>${icon('search')}<input type="search" autocomplete="off" spellcheck="false" aria-label="履歴を検索" placeholder="タイトル・アプリ・企画・メモ"></label>
      <button class="primary" data-create>＋ 配信を記録</button></div>
    <div class="en-line en-list-meta"><span data-count role="status"></span><span class="muted">開始日時順 ・ 日本時間（JST）</span></div>
    ${errorBox('history')}<div data-items></div>
    <button data-more hidden>さらに20件を表示</button>
  </div>`;
  const history=el.querySelector('.history');
  const $=sel=>history.querySelector(sel);
  const items=$('[data-items]'), query=$('input');
  let found=ordered, shown=0, removing=false;
  el.isDirty=()=>removing;
  function more() {
    items.insertAdjacentHTML('beforeend',found.slice(shown,shown+20).map((r,i)=>historyCard(r,shown+i)).join(''));
    shown+=20; $('[data-more]').hidden=shown>=found.length;
  }
  function search() {
    const s=normalize(query.value).toLowerCase();
    found=!s ? ordered : ordered.filter(r=>normalize([r.title,r.app,r.kind,r.memo].join(' ')).toLowerCase().includes(s));
    $('[data-count]').textContent=s ? `${found.length} 件 / 全${ordered.length}件` : `全 ${ordered.length} 件`;
    shown=0;
    items.innerHTML=found.length ? '' : `<section class="panel en-empty">${icon('entry')}<h2>${rows.length?'一致する配信がありません':'まだ配信の記録はありません'}</h2><p class="muted">${rows.length?'検索語を変えてお試しください。':'「配信を記録」から、開始日時だけでも保存できます。'}</p></section>`;
    more();
  }
  query.oninput=search;
  $('[data-more]').onclick=more;
  $('[data-create]').onclick=()=>go('new');
  items.onclick=async e=>{
    const b=e.target.closest('button');
    if (!b || removing) return;
    const r=found[+b.closest('article').dataset.index];
    if (b.hasAttribute('data-edit')) go('edit',r.id);
    if (b.hasAttribute('data-replay')) go('replay',r.id);
    if (b.hasAttribute('data-delete') && confirm(`${showDate(r.start)}「${r.title||'タイトルなし'}」とログ${r.logs?.length||0}件を削除しますか？ この操作は元に戻せません。`)) {
      removing=true; history.inert=true;
      try {
        const nextRows=rows.filter(x=>x.id!==r.id);
        await commit(nextRows);
        if (el.contains(history)) {
          historyList(el,{rows:nextRows,commit,go});
          const nextQuery=el.querySelector('.history input');
          nextQuery.value=query.value; nextQuery.oninput();
        }
      } catch(err) {
        removing=false; history.inert=false;
        showError($('[data-history-error]'),err.message||'削除に失敗しました。');
      }
    }
  };
  search();
}
