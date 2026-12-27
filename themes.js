import {lightPicker} from './lights.js';
import {dialog} from './ui.js';

const key = 'live-analytics:theme';
// 黒背景・白背景それぞれのアクセント。配色設定はこのアプリ内だけで保存する。
const accents = [
  ['pink',   'ピンク',   '#ff83b2', '#be155c'],
  ['rose',   'ローズ',   '#f497ab', '#a13b50'],
  ['gold',   'ゴールド', '#ffd27d', '#8c5b00'],
  ['silver', 'シルバー', '#bfc9db', '#53647a'],
  ['blue',   'ブルー',   '#81bdff', '#175da5'],
  ['mint',   'ミント',   '#79e1c5', '#0d7764'],
  ['purple', 'パープル', '#c3a2ff', '#7242b5'],
  ['red',    'レッド',   '#ff8789', '#aa2d37']
];
const bases = [['black','ブラック'], ['white','ホワイト']];
const themes = new Map();
for(const [index,[surface,base]] of bases.entries()){
  for(const [accent,name,dark,light] of accents){
    themes.set(surface+'-'+accent, {surface, base, name, color:index===0 ? dark : light});
  }
}
const legacy = new Map(Object.entries({
  night:'black-pink',soft:'black-rose',coral:'black-red',amber:'black-gold',
  lemon:'black-gold',leaf:'black-mint',emerald:'black-mint',teal:'black-mint',
  ocean:'black-blue',indigo:'black-blue',lavender:'black-purple',silver:'black-silver',
  berry:'black-pink',sky:'black-blue',violet:'white-purple',white:'white-blue',
  sakura:'white-pink',ice:'white-mint'
}));

export function initThemes(){
  const root = document.documentElement;
  const trigger = document.getElementById('theme');
  const meta = document.querySelector('meta[name="theme-color"]');

  function apply(id, persist){
    const theme = themes.get(id);
    if(!theme) return;
    root.dataset.surface = theme.surface;
    root.style.setProperty('--pink', theme.color);
    root.dataset.theme = id;
    if(meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    trigger.title = 'テーマを変更（' + theme.base + ' × ' + theme.name + '）';
    if(persist){
      try { localStorage.setItem(key, id); } catch {}
    }
  }

  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  apply(themes.has(saved) ? saved : legacy.get(saved) || 'white-pink', legacy.has(saved));
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.onclick = () => {
    const choices = bases.map(([surface,base])=>{
      const buttons = accents.map(([accent])=>{
        const id = surface+'-'+accent;
        const {name,color} = themes.get(id);
        return `<button type="button" data-theme="${id}" aria-label="${base} × ${name}"
            aria-pressed="${id===root.dataset.theme}" style="--swatch:${color}">
          <span class="palette-dot" aria-hidden="true"></span>${name}
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m2.5 8.2 3.5 3.5 7.5-8" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          </svg>
        </button>`;
      }).join('');
      return `<div class="palette-column" data-surface="${surface}" role="group" aria-label="${base}背景">
        <h3>${base}</h3>${buttons}</div>`;
    }).join('');
    const content = dialog('表示テーマ', `<label class="light-choice">光の演出
      <select data-motion-select aria-label="光の演出">
       <option value="auto">端末に合わせる</option><option value="on">オン</option><option value="off">オフ</option>
      </select></label>
      <div class="palette-grid">${choices}</div>`);
    lightPicker(content);
    content.querySelector('.palette-grid').onclick = e => {
      const choice = e.target.closest('button[data-theme]');
      if(!choice) return;
      apply(choice.dataset.theme, true);
      content.closest('dialog').close();
    };
  };
}
