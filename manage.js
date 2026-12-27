import {
  fields, exportBackup, exportCSV, exportSummaryCSV, readBackup, parseCSV,
  mapCSV, review, mergeRows, storageMessage, presets, makePreset, headerSignature
} from './data.js';

function element(tag,cls='',text=''){
  const el=document.createElement(tag);
  if(cls) el.className=cls;
  if(text) el.textContent=text;
  return el;
}
function button(text,handler,cls=''){
  const b=element('button',cls,text);
  b.type='button';
  b.addEventListener('click',handler);
  return b;
}
function tick(text){
  const label=element('label','mg-tick');
  const checkbox=element('input');
  checkbox.type='checkbox';
  label.append(checkbox,element('span','',text));
  return {label,checkbox};
}
const statusNames={new:'新規',time:'同時刻',skip:'重複',conflict:'ID競合',error:'エラー'};
const formatTime=s=>s?.replace('T',' ') || '未入力';
const count=n=>n.toLocaleString('ja-JP');
const size=n=>n>1024**3?(n/1024**3).toFixed(1)+' GB':n>1024**2?(n/1024**2).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';

function displayRecord(row,caption){
  const p=element('div','mg-record');
  p.append(element('strong','',caption));
  const dl=element('dl');
  for(const [k,label] of Object.entries(fields)){
    const v=k==='logs'?(row.logs?.length||0)+'件':row[k];
    if(v==null || v==='')continue;
    dl.append(element('dt','',label),element('dd','',String(v)));
  }
  p.append(dl);
  return p;
}

function listPreview(el,items,rows,isBackup){
  const byID=new Map(rows.map(r=>[r.id,r]));
  const pages=element('div','mg-pages');
  const choice=element('select');
  choice.setAttribute('aria-label','検証結果の表示対象');
  choice.add(new Option('すべて',''));
  for(const [k,v] of Object.entries(statusNames)){
    if(items.some(i=>i.status===k))choice.add(new Option(v,k));
  }
  if(items.some(i=>i.missing?.length))choice.add(new Option('空欄あり','missing'));
  const entries=element('div','mg-list');
  const label=element('span','muted');
  const prev=button('前へ',()=>{page--;show();});
  const next=button('次へ',()=>{page++;show();});
  pages.append(choice,label,prev,next);
  el.append(pages,entries);
  let page=0, visible=items;
  const limit=10;
  choice.onchange=()=>{
    page=0;
    const v=choice.value;
    visible=v?items.filter(i=>v==='missing'?i.missing?.length:i.status===v):items;
    show();
  };
  function show(){
    const start=page*limit;
    label.textContent=(start+1)+'–'+Math.min(start+limit,visible.length)+' / '+visible.length;
    prev.disabled=page===0;
    next.disabled=start+limit>=visible.length;
    entries.replaceChildren();
    visible.slice(start,start+limit).forEach(i=>{
      const wrap=element(i.row?'details':'div','mg-item');
      const head=element(i.row?'summary':'div','mg-result');
      const tag=element('span','mg-flag mg-'+i.status,statusNames[i.status]);
      const text=(isBackup?'#'+i.line:i.line+'行目')+'　'+(i.row?[formatTime(i.row.start),i.row.title,i.row.unit].filter(Boolean).join(' · '):'');
      head.append(tag,element('span','',text));
      if(i.error)head.append(element('small','',i.error));
      if(i.missing?.length)head.append(element('small','muted','空欄 '+i.missing.length+'項目（未取得のまま）'));
      wrap.append(head);
      if(i.row){
        wrap.ontoggle=()=>{
          if(!wrap.open || wrap.childElementCount>1) return;
          if(i.missing?.length)wrap.append(element('p','muted','空欄　'+i.missing.join('・')));
          if(i.status==='conflict')wrap.append(displayRecord(byID.get(i.row.id),'端末の記録'));
          wrap.append(displayRecord(i.row,'ファイルの記録'));
        };
      }
      entries.append(wrap);
    });
  }
  show();
}

function mappingPanel(el,table,check,resetPreview,store){
  const native=table.native;
  const msg=native?'このツールの配信別CSVと見出しが完全一致しました。割り当てを確認してください。':'使う列だけ割り当ててください。未選択の列は取り込みません。';
  el.append(element('h4','','列の割り当て'),element('p','muted',msg));
  const grid=element('div','mg-map');
  const selectors=[];
  table.headers.forEach((h,i)=>{
    const line=element('label');
    const title=element('span','',String(i+1)+'. '+(h||'見出しなし'));
    const sample=table.data[0].cells[i];
    title.append(element('small','muted',sample?sample.slice(0,70):'（先頭行は空欄）'));
    const select=element('select');
    select.add(new Option('取り込まない',''));
    Object.entries(fields).forEach(([k,v])=>select.add(new Option(v+(k==='start'?' *':''),k)));
    select.value=table.mapping[i];
    selectors.push(select);
    line.append(title,select);
    grid.append(line);
  });
  const unitLabel=element('label','mg-unit','全行共通のギフト単位（任意）');
  const unit=element('input');
  unit.type='text';
  unit.placeholder='例　円、pt、コインのいずれか1つ';
  unit.maxLength=24;
  unitLabel.append(unit);
  function updateMapping(){
    resetPreview();
    unitLabel.hidden=selectors.some(s=>s.value==='unit');
  }
  selectors.forEach(s=>s.onchange=updateMapping);
  unit.oninput=resetPreview;
  updateMapping();

  const reuse=element('div','mg-actions');
  const remember=element('details','mg-guide');
  const name=element('input');
  name.type='text';name.maxLength=64;name.autocomplete='off';
  name.placeholder='設定名（例　配信アプリ A）';
  name.setAttribute('aria-label','列設定の名前');
  const result=element('p','muted');
  result.setAttribute('role','status');
  const applySelect=element('select');
  applySelect.setAttribute('aria-label','見出しが一致する保存済み設定');
  let signature;
  const apply=button('この設定を適用',()=>{
    const preset=store.list.find(p=>p.id===applySelect.value && p.signature===signature);
    if(!preset || preset.mapping.length!==selectors.length)return;
    selectors.forEach((s,i)=>s.value=preset.mapping[i]);
    unit.value='';
    updateMapping();
    result.textContent='設定「'+preset.label+'」を適用しました。列と単位を確認してから検証してください。';
  });
  apply.dataset.act='apply-preset';
  applySelect.onchange=()=>apply.disabled=!applySelect.value;
  function refresh(){
    if(!signature)return;
    const matches=store.list.filter(p=>p.signature===signature && p.mapping.length===selectors.length);
    reuse.hidden=!store.list.length;
    applySelect.replaceChildren(new Option('保存した列設定を選択',''));
    matches.forEach(p=>applySelect.add(new Option(p.label,p.id)));
    apply.disabled=true;
    reuse.replaceChildren(...(matches.length?[applySelect,apply]:[element('p','muted','見出しと列の順序が一致する設定はありません。')]));
  }
  store.refresh=refresh;
  headerSignature(table.headers).then(value=>{signature=value;refresh();}).catch(e=>{
    result.textContent='列設定は利用できません。'+storageMessage(e);
    remember.hidden=true;
  });
  const saveButton=button('この列設定を端末に保存',async()=>{
    try{
      saveButton.disabled=true;
      const preset=await makePreset(name.value,table.headers,selectors.map(s=>s.value));
      if(!el.contains(remember))return;
      const old=store.list.find(p=>p.label===preset.label);
      if(old && !confirm('「'+old.label+'」の列設定を置き換えますか？'))return;
      await store.change({preset,id:old?.id});
      result.textContent='列設定「'+preset.label+'」を保存しました。配信記録はまだ変更していません。';
      name.value='';
      remember.open=false;
    }catch(e){result.textContent=storageMessage(e);}
    finally{saveButton.disabled=false;}
  });
  saveButton.dataset.act='save-preset';
  const options=element('div','mg-actions');
  options.append(name,saveButton);
  remember.append(element('summary','','列設定を保存する（任意）'),
    element('p','muted','見出しと順序がすべて一致したときに選べます。個人名やアカウントは設定名に含めないでください。CSVの中身や共通単位は保存しません。'),options);
  el.append(reuse,result);
  el.append(grid,unitLabel,element('p','muted','* 開始日時が必須です。日時は日本時間の年/月/日 時:分:秒（秒は任意）。単位が混在する場合は必ず単位列を指定してください。'));
  const validateButton=button('検証してプレビュー',()=>check(selectors.map(s=>s.value),unit.value),'primary');
  validateButton.dataset.test='csv-preview';
  el.append(remember,validateButton);
}

export function manage(el,{rows,commit}){
  const box=element('div','manage');
  const logs=rows.reduce((n,r)=>n+(r.logs||[]).length,0);
  box.innerHTML=`
    <section class="panel mg-block">
      <h3>バックアップと復元</h3>
      <div class="mg-totals"><span>配信 <strong>${count(rows.length)}</strong> 件</span><span>時系列 <strong>${count(logs)}</strong> 件</span></div>
      <p class="muted">このブラウザ内だけに保存しています。端末の変更やサイトデータの消去に備え、時系列を含む全履歴をJSONで保管してください。</p>
      <div class="mg-actions"><button type="button" class="primary" data-act="backup">JSONを保存</button><button type="button" data-act="restore">JSONから復元</button></div>
      <p class="mg-cap muted">容量の上限はブラウザ・端末の空き容量により変わります。</p>
    </section>
    <section class="panel mg-block">
      <h3>CSV入出力</h3>
      <p class="muted">汎用CSVは列と内容を確認してから追加します。配信別CSVには時系列も含みます。集計CSVは全期間をギフト単位ごとに集計します。</p>
      <div class="mg-actions"><button type="button" data-act="csv">CSVを取り込む</button><button type="button" data-act="detail">配信別CSV</button><button type="button" data-act="summary">集計CSV</button></div>
      <details class="mg-guide"><summary>CSVの書き方</summary>
        <p>UTF-8、カンマ区切り、先頭行は列名です。日付と時刻は同じ列で、日本時間を使います。開始日時は必須、他は任意。下の例は入力書式です。</p>
        <code>開始日時,終了日時,企画,ギフト額,単位<br>2026/01/01 20:00,2026/01/01 21:00,雑談,0,円</code>
        <p>空欄は未取得、0は実測ゼロです。数値は半角で、ギフト額、平均同時視聴者数、総視聴時間（分）、平均視聴時間（秒）は小数も使えます。確定受取額は円で指定してください。集計CSVは復元に使えません。</p>
        <p>表示からの視聴開始数は表示回数と同じ対象に限ります。5分後の人数は、開始時点の対象者のうち5分後も視聴中の人数だけを入力してください。対象が不明な場合は空欄にします。</p>
      </details>
      <details class="mg-guide" data-presets hidden><summary></summary>
        <p>列設定はこのブラウザだけに保存され、JSONには含まれません。ファイルを選ぶと一致する設定を適用できます。</p>
        <div class="mg-actions"><select aria-label="削除する列設定"></select><button type="button" class="danger" data-act="delete-preset">列設定を削除</button></div>
      </details>
      <p class="muted">実名・アカウント・ログイン情報は含めないでください。書き出すファイルは暗号化されません。</p>
    </section>
    <input type="file" hidden data-kind="json" accept=".json,application/json" aria-label="復元用JSONファイル">
    <input type="file" hidden data-kind="csv" accept=".csv,text/csv" aria-label="取込用CSVファイル">
    <section class="panel mg-block mg-import" hidden tabindex="-1">
      <div class="mg-head"><h3>取込の確認</h3><button type="button" data-act="cancel">キャンセル</button></div>
      <p class="mg-file muted"></p><div class="mg-mapping"></div><div class="mg-preview"></div>
    </section>
    <div class="mg-feedback" role="status" aria-live="polite" hidden></div>
    <section class="panel mg-block mg-erase">
      <h3>端末内データの削除</h3>
      <p class="muted">この分析ツールの配信記録、時系列、既定の配信アプリ、保存した列設定をすべて削除します。配信記録と時系列の復元には事前のJSON保存が必要です。列設定は復元できません。</p>
      <button type="button" class="danger" data-act="erase">全データを削除</button>
    </section>`;
  el.replaceChildren(box);
  const find=q=>box.querySelector(q), act=key=>find('[data-act="'+key+'"]');
  const feedback=find('.mg-feedback'), panel=find('.mg-import'), mapping=find('.mg-mapping'), preview=find('.mg-preview');
  let token=0,busy=false;
  function tell(msg,error=false){
    feedback.textContent=msg;
    feedback.hidden=!msg;
    feedback.classList.toggle('mg-failed',error);
    if(msg)feedback.scrollIntoView({block:'nearest'});
  }
  function cancel(){
    token++;
    store.refresh=null;
    panel.hidden=true;
    mapping.replaceChildren();
    preview.replaceChildren();
    tell('');
  }
  function lock(flag){
    busy=flag;
    for(const b of box.querySelectorAll('button,select,input')) {
      if(flag){if(!b.disabled){b.dataset.locked='';b.disabled=true;}}
      else if(b.hasAttribute('data-locked')){b.disabled=false;delete b.dataset.locked;}
    }
  }
  async function persist(result,options){
    if(busy)return;
    lock(true);
    try{
      await commit(result,options);
      if(box.isConnected){cancel();tell('端末に保存しました。');}
    } catch(e) {tell('保存できませんでした。'+storageMessage(e),true);}
    finally{lock(false);}
  }
  async function exportFile(fn){
    if(busy)return;
    lock(true);
    try{const stage=await fn(rows);if(stage!=='ready')tell('ファイルの保存を開始しました。ダウンロード先を確認してください。');}
    catch(e){tell(storageMessage(e),true);}
    finally{lock(false);}
  }
  const disableEmpty=rows.length===0;
  for(const k of ['backup','summary','detail','erase'])act(k).disabled=disableEmpty;
  const panelSettings=find('[data-presets]'), savedSelect=panelSettings.querySelector('select');
  const store={
    list:[],refresh:null,
    async change(action){
      if(busy)throw Error('保存中です。完了後にもう一度お試しください。');
      lock(true);
      let updated;
      try{updated=await presets(action);}
      finally{lock(false);}
      updatePresets(updated);
    }
  };
  function updatePresets(saved){
    store.list=saved;
    panelSettings.hidden=!saved.length;
    panelSettings.querySelector('summary').textContent='保存した列設定　'+saved.length+'件';
    savedSelect.replaceChildren(new Option('削除する設定を選択',''));
    saved.forEach(p=>savedSelect.add(new Option(p.label,p.id)));
    act('delete-preset').disabled=true;
    act('erase').disabled=disableEmpty && saved.length===0;
    store.refresh?.();
  }
  savedSelect.onchange=()=>act('delete-preset').disabled=!savedSelect.value;
  act('delete-preset').onclick=async()=>{
    const item=store.list.find(p=>p.id===savedSelect.value);
    if(!item || !confirm('列設定「'+item.label+'」を削除しますか？ 配信記録は変更しません。'))return;
    try{await store.change({id:item.id});tell('列設定を削除しました。');}
    catch(e){tell(storageMessage(e),true);}
  };
  presets().then(updatePresets).catch(e=>{
    act('erase').disabled=false;
    tell('列設定の読み込みに失敗しました。'+storageMessage(e),true);
  });
  act('backup').onclick=()=>exportFile(exportBackup);
  act('detail').onclick=()=>exportFile(exportCSV);
  act('summary').onclick=()=>exportFile(exportSummaryCSV);
  act('erase').onclick=()=>{
    if(!confirm('全配信 '+rows.length+'件、時系列 '+logs+'件、既定の配信アプリ、保存した列設定をすべて削除しますか？（確認 1/2）'))return;
    if(!confirm('配信記録の復元にはバックアップが必要です。列設定は元に戻せません。すべて削除しますか？（確認 2/2）'))return;
    persist([],{clearPresets:true});
  };
  act('cancel').onclick=cancel;

  function showReview(items,isBackup){
    preview.replaceChildren();
    tell('');
    if(!items.length){tell('ファイルに配信記録がありません。',true);return;}
    const counts={new:0,time:0,skip:0,error:0,conflict:0};
    const units=new Set();
    let missing=0;
    items.forEach(i=>{
      counts[i.status]++;
      if(i.row?.unit)units.add(i.row.unit);
      if(i.missing?.length)missing++;
    });
    const details=Object.entries(counts).filter(([,n])=>n>0).map(([k,n])=>statusNames[k]+' '+count(n)+'件');
    if(missing) details.push('空欄あり '+count(missing)+'件');
    const total=element('h4','','検証結果　'+count(items.length)+'件');
    preview.append(total,element('p','',details.join(' ／ ')));
    if(units.size){
      const currentUnits=new Set(rows.map(r=>r.unit).filter(Boolean));
      const newUnits=currentUnits.size?Array.from(units).filter(u=>!currentUnits.has(u)):[];
      preview.append(element('p',units.size>1?'mg-warn':'muted','ギフト単位　'+Array.from(units).join('・')+(units.size>1?'（別々に集計します）':'')));
      if(newUnits.length)preview.append(element('p','mg-warn','端末にない単位　'+newUnits.join('・')+'。表記が違う単位は換算・合算しません。'));
    }
    preview.append(element('p','muted','重複は除外します。行を開くと記録の詳細を確認できます。'));
    listPreview(preview,items,rows,isBackup);
    const time=tick('同じ開始時刻の '+counts.time+'件も別の記録として追加する');
    const replace=tick('IDが同じで内容が違う '+counts.conflict+'件をファイルの記録に置き換える');
    const errors=tick('エラーの '+counts.error+'件を除き、有効な記録だけ追加する');
    if(counts.time)preview.append(time.label);
    if(counts.conflict){
      if(isBackup)preview.append(element('p','mg-warn','置き換えを選ぶと、競合する端末の記録は失われます。先にJSONを保存してください。'),replace.label);
      else preview.append(element('p','mg-warn','CSVのID競合は除外します。既存の記録は上書きしません。'));
    }
    if(counts.error)preview.append(errors.label);
    const submit=button('',()=>{
      if(busy||submit.disabled)return;
      const times=time.checkbox.checked, replacing=replace.checkbox.checked;
      if(replacing && !confirm('競合する '+counts.conflict+'件の内容をバックアップで上書きします。続行しますか？'))return;
      try{persist(mergeRows(rows,items,{times,replace:replacing}));}
      catch(e){tell(e.message,true);}
    },'primary');
    submit.dataset.test='import-commit';
    function update(){
      const n=counts.new+(time.checkbox.checked?counts.time:0);
      const changed=replace.checkbox.checked?counts.conflict:0;
      submit.textContent=count(n)+'件を追加'+(changed?'・'+changed+'件を置換':'');
      submit.disabled=(!n&&!changed)||(counts.error>0&&!errors.checkbox.checked);
    }
    [time,replace,errors].forEach(o=>o.checkbox.onchange=update);
    update();
    const actions=element('div','mg-actions');
    actions.append(submit,button('取り込まず閉じる',cancel));
    preview.append(actions);
    total.scrollIntoView({block:'nearest'});
  }

  async function openFile(file,isBackup){
    if(!file || busy)return;
    cancel();
    const stamp=token;
    panel.hidden=false;
    const msg=find('.mg-file');
    msg.textContent='読み込み中…';
    panel.focus({preventScroll:true});
    panel.scrollIntoView({block:'nearest'});
    try{
      const bytes=await file.arrayBuffer();
      if(stamp!==token)return;
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
      catch{throw Error('UTF-8形式で保存したファイルを選択してください');}
      msg.textContent=file.name+'　'+size(file.size);
      if(isBackup){
        const backup=await readBackup(text);
        if(stamp!==token)return;
        msg.textContent+='　整合性確認済み・'+new Date(backup.createdAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})+' 作成（JST）';
        showReview(review(rows,backup.rows.map((row,i)=>({row,line:i+1})),true),true);
      }else{
        const table=parseCSV(text);
        const reset=()=>{preview.replaceChildren();tell('');};
        mappingPanel(mapping,table,(map,unit)=>{
          reset();
          try{showReview(review(rows,mapCSV(table,map,unit)),false);}
          catch(e){tell(e.message,true);}
        },reset,store);
      }
    }catch(e){
      if(stamp===token){msg.textContent=file.name;tell(e.message||'ファイルを開けませんでした',true);}
    }
  }
  for(const k of ['csv','json']){
    const input=find('[data-kind="'+k+'"]');
    if(document.documentElement.classList.contains('apple'))input.removeAttribute('accept');
    act(k==='csv'?k:'restore').onclick=()=>input.click();
    input.onchange=()=>{const f=input.files[0];input.value='';openFile(f,k==='json');};
  }
  if(navigator.storage?.estimate){
    navigator.storage.estimate().then(({usage,quota})=>{
      if(!quota||usage==null)return;
      const p=find('.mg-cap');
      p.textContent='このサイト全体の使用量 約'+size(usage)+' ／ 上限 約'+size(quota)+'（端末の状況で変動）';
      if(usage>quota*0.9){p.classList.add('mg-warn');p.textContent+='　残り容量が少ないため、先にJSONを保存してください。';}
    }).catch(()=>{});
  }
}
