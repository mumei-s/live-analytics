const paths={
 dash:'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
 new:'M12 5v14M5 12h14 M4 4q8-6 16 0t0 16Q12 26 4 20T4 4',
 history:'M3 12a9 9 0 1 1 3 6.7M3 4v8h6M12 7v5l3 2',
 manage:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
 install:'M3 11 12 3l9 8M5 9v11h14V9M12 10v7M8.5 13.5h7',
 share:'M8 9H4v12h16V9h-4M12 15V2M8 6l4-4 4 4',
 filter:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
 plus:'M5 12h14m-7-7v14',
 trend:'M3 17l6-6 4 4 8-10m-6 0h6v6',
 users:'M9 4a3.5 3.5 0 1 0 .01 7A3.5 3.5 0 0 0 9 4M2 20v-1a7 5 0 0 1 14 0v1M16 4a3.5 3.5 0 0 1 0 7m2 4q4 1 4 5',
 clock:'M12 3a9 9 0 1 0 .01 18A9 9 0 0 0 12 3v9l4 2',
 spark:'M11 3 8.5 9 2 12l6.5 2.5L11 21l2.5-6.5L20 12l-6.5-3z M19 2v5m-2.5-2.5h5',
 arrow:'M5 12h14m-6-6 6 6-6 6',
 eye:'M2 12q10-15 20 0-10 15-20 0M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 yen:'M6 4l6 9 6-9M6 12h12M6 16h12M12 13v8',
 gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C-3 8 8-6 12 8c15 0 4-14 0 0',
 play:'M5 3v18l15-9z',
 info:'M12 3a9 9 0 1 0 .01 18A9 9 0 0 0 12 3M12 11v5m0-9v.2'
};
export const icon = name=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=n=>n==null?'—':n.toLocaleString('ja-JP',{maximumFractionDigits:n!==0&&Math.abs(n)<0.01?6:2});
export const pad=n=>String(n).padStart(2,'0');
export const today=(back=0)=>new Date(Date.now()+32400000-86400000*back).toISOString().slice(0,10);
export const dateLabel=s=>s.slice(0,16).replace('T',' ').replaceAll('-','/');
export const metricNames={watchMinutes:'総視聴時間',avgSeconds:'平均視聴時間',chatters:'コメント人数',gifters:'ギフト送信人数',impressions:'表示回数',clicks:'表示からの視聴開始',retentionStart:'開始時の対象',retentionEnd:'5分後も視聴中',ctr:'視聴開始率',chatterRate:'コメント参加率',gifterRate:'ギフト送信者率',retention:'5分後の継続率',count:'配信回数',hours:'総配信時間',views:'総視聴回数',unique:'延べユニーク',uniqueMean:'平均ユニーク',peak:'最大同時視聴',avg:'平均同時視聴',fresh:'新規視聴者',repeat:'リピーター',follows:'新規フォロー',comments:'コメント',reactions:'反応',gifts:'ギフト件数',amount:'ギフト額',received:'確定受取額',conversion:'フォロー転換率',followRate:'フォロー効率',giftRate:'ギフト効率',incomeRate:'受取効率',newShare:'新規比率',repeatShare:'リピーター比率'};
export const unitName=(key,unit='')=>({watchMinutes:'分',avgSeconds:'秒',impressions:'回',clicks:'回',ctr:'%',chatterRate:'%',gifterRate:'%',retention:'%',count:'回',hours:'時間',views:'回',comments:'件',reactions:'件',gifts:'件',amount:unit,received:'円',conversion:'%',followRate:'人/時',giftRate:unit?unit+'/時':'',incomeRate:'円/時',newShare:'%',repeatShare:'%'})[key]??'人';
export const unitMetric=k=>k==='amount'||k==='giftRate';
export const units=rows=>[...new Set(rows.filter(r=>r.amount!=null&&r.unit).map(r=>r.unit))];
export const opt=(key,label,selected)=>`<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(label)}</option>`;
export const metricOptions=(keys,key)=>keys.map(k=>opt(k,k==='unique'?'ユニーク視聴者':metricNames[k],key)).join('');
export const days='日月火水木金土';
export const dialog=(title,html)=>{
  const d=document.getElementById('dialog');
  document.getElementById('dlgtitle').textContent=title;
  const c=document.getElementById('content'); c.innerHTML=html;
  if(!d.open)d.showModal();
  d.scrollTop=0;
  return c;
};
export function definitions(){
 dialog('指標の読み方',`<dl class="glossary">
 <dt>期間と前期間</dt><dd>すべて日本時間。開始日時で配信を分類し、日をまたぐ場合も開始日にまとめます。7・30・90日は当日を含む暦日です。当日までの範囲は前期間の最終日も同じ時刻までの開始分に限定。全期間や未来を含む範囲では比較しません。</dd>
 <dt>集計と途中経過</dt><dd>配信単位の集計欄だけで計算します。途中の同時視聴は観測値、フォロー・コメント・ギフトはその場の増分で、最終値へ加算しません。0は実数、空欄は未取得。分母が0の場合も分析不可です。</dd>
 <dt>視聴者</dt><dd>延べユニークは各配信のユニークの合計、平均は有効配信数で割った値です。配信をまたぐ同一人物の重複は不明です。平均同時視聴は各配信の平均値を配信時間で加重し、最大は全配信の最大値です。</dd>
 <dt>円グラフの構成比</dt><dd>選んだ分類の合計 ÷ 対象全体の合計 × 100。配信時間の割合との差は、指標の構成比から時間の構成比を引いた値です。前期差は同じ分類の構成比の差です。どちらもポイント（pt）で示し、比較に必要な値が欠けている場合は表示しません。</dd>
 <dt>フォロー転換率</dt><dd>新規フォロー数の合計 ÷ ユニーク数の合計 × 100。両方が揃い、ユニークが正の配信のみ。初見の人だけの転換率ではありません。</dd>
 <dt>新規とリピーター</dt><dd>両方ある配信で、新規とリピーターの合計を分母とします。新規・再訪が重ならない定義のときに活用してください。個人の追跡や次回の再訪率測定は行いません。</dd>
 <dt>時間あたりの効率</dt><dd>指標と配信時間が揃う配信の合計値 ÷ その配信時間の合計。企画別の分布・平均・中央値は、配信ごとの値から求めます。ギフトは単位ごとに集計し、確定受取額（円）や利益と区別します。</dd>
 <dt>視聴の開始・継続・参加</dt><dd>視聴開始率は表示経由の視聴開始数÷表示回数。5分後の継続率は、開始時の対象者のうち5分後も視聴中の人数÷開始時の対象人数。コメント参加率・ギフト送信者率は、各行動をした人数÷ユニーク視聴者数。分子と分母の両方がある配信の合計比を使います。平均視聴時間は各配信の平均秒数の単純平均です。</dd>
 <dt>データの比較</dt><dd>アプリにより集計定義が異なります。出典と単位を揃えて絞り込んでください。記録ごとに入力数が異なる場合は、有効件数も確認してください。</dd></dl>`);
}

// Defer chart writes until after layout. Painting inside ResizeObserver can cause
// a notification loop in WebKit when the viewport rotates.
export function watchWidth(el,update){
 if(typeof ResizeObserver==='undefined')return ()=>{};
 let previous=el.clientWidth,frame=0;
 const observer=new ResizeObserver(()=>{
  if(!el.isConnected||frame||previous===el.clientWidth)return;
  frame=requestAnimationFrame(()=>{
   frame=0;
   if(!el.isConnected||previous===el.clientWidth)return;
   previous=el.clientWidth;
   if(previous>0)update(previous)
  })
 });
 observer.observe(el);
 return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
}
