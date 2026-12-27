import {dialog} from './ui.js';

const key = 'live-analytics:theme';
const palettes = new Map([
  ['night', 'ブラック × ピンク'],
  ['soft', '低輝度ローズ'],
  ['coral', 'コーラルレッド'],
  ['amber', 'アンバー'],
  ['lemon', 'レモンイエロー'],
  ['leaf', '若葉グリーン'],
  ['emerald', 'エメラルド'],
  ['teal', 'ターコイズ'],
  ['ocean', 'ミッドナイトブルー'],
  ['indigo', 'インディゴ'],
  ['lavender', 'ラベンダー'],
  ['silver', 'スモークシルバー']
]);

export function initThemes(){
  const root = document.documentElement;
  const trigger = document.getElementById('theme');
  const meta = document.querySelector('meta[name="theme-color"]');

  function apply(id){
    const selected = palettes.has(id) ? id : 'night';
    root.dataset.theme = selected;
    if(meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    trigger.title = 'テーマを変更（現在は' + palettes.get(selected) + '）';
  }

  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  apply(saved);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.onclick = () => {
    const choices = Array.from(palettes, ([id,name]) =>
      `<button type="button" data-theme="${id}" aria-pressed="${id===root.dataset.theme}">
        <span class="palette-strip" aria-hidden="true">
          <span></span><span></span><span></span><span></span>
          <svg width="16" height="16" viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="8" fill="var(--pink)"/>
            <path d="m4.5 8.2 2.3 2.3 4.7-5" stroke="var(--accentink)" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          </svg>
        </span>
        <span>${name}</span>
      </button>`
    ).join('');
    const content = dialog('表示テーマ',
      `<div class="palette-grid" role="group" aria-label="配色を選択">${choices}</div>`);
    content.querySelector('.palette-grid').onclick = e => {
      const choice = e.target.closest('button[data-theme]');
      if(!choice) return;
      const id = choice.dataset.theme;
      apply(id);
      try { localStorage.setItem(key, id); } catch {}
      content.closest('dialog').close();
    };
  };
}
