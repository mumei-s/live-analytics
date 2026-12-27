// Only local, bundled photography is used. Reuse the current photo as the
// author types. If the image cannot load, the text and figures still export.
let current;
export function cardPhoto(){
  const file=document.documentElement.dataset.surface==='black'?'console.webp':'studio.webp';
  if(current?.file!==file){
    const loaded=new Promise(resolve=>{
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>resolve(null);
      image.src=new URL(file,import.meta.url).href;
    });
    current={file,loaded};
  }
  return current.loaded;
}

// Freeze the stage lights on a single frame so that every exported card
// matches its preview. The shapes never depend on the user's text or values.
export function gleam(g,x,y,r,hue){
  g.save();g.translate(x,y);
  const light=g.createRadialGradient(0,0,0,0,0,r*1.6);
  light.addColorStop(0,'#fffffaff');
  light.addColorStop(.13,'#fff8efe3');
  light.addColorStop(.35,hue+'7a');
  light.addColorStop(1,hue+'00');
  g.fillStyle=light;g.fillRect(-2*r,-2*r,r*4,r*4);
  g.fillStyle='#fff';g.beginPath();
  g.rotate(.13);g.scale(.74*r,r);
  g.moveTo(0,-1);
  for(let i=0;i<4;i++){
    g.bezierCurveTo(.07,-.14,.09,-.09,1,0);
    g.rotate(Math.PI/2);
  }
  g.fill();g.restore();
}

function stageLight(g,h,dark,accent){
  g.save();
  g.beginPath();g.rect(0,0,1200,h);g.clip();
  const rose='#fa378a',lavender='#af81ff';
  const sweep=g.createLinearGradient(690,0,1200,0);
  for(const [x,color] of [[0,'#fff0'],[.19,rose+'bb'],[.41,'#fff5da'],[.6,'#ffffff'],[.78,lavender+'bb'],[1,accent+'44']]){
    sweep.addColorStop(x,color);
  }
  // A light trail crosses only the photographic side of the card.
  g.globalCompositeOperation=dark?'screen':'source-over';
  for(const [dy,width,alpha] of [[0,31,.09],[0,12,.16],[0,2.8,.94],[13,1.2,.74]]){
    g.globalAlpha=alpha;g.strokeStyle=sweep;g.lineWidth=width;
    g.beginPath();g.moveTo(680,h+dy);
    g.bezierCurveTo(896,h*.94-dy,1090,h*.76+dy,1230,h*.47+dy*2);
    g.stroke();
  }
  g.globalAlpha=1;
  for(const [x,y,r] of [[767,.96,8],[839,.93,19],[931,.85,7],[1028,.76,27],[1064,.8,8],[1102,.67,11],[1157,.58,20],
                        [748,.29,15],[779,.2,6],[1090,.18,17],[1150,.22,7]]){
    gleam(g,x,h*y,r,x<990?rose:lavender);
  }
  g.restore();
}

// Use only the fields provided for public display, never the saved records.
export function drawCard(canvas,{mode,app='',headline='',subline='',stats=[]},photo){
  const W=1200,H=630,recap=mode==='recap',cover=recap?406:H;
  canvas.width=W;
  canvas.height=H;
  const g=canvas.getContext('2d');
  if(!g)throw Error('このブラウザでカードの画像を生成できません。');
  const root=document.documentElement,css=getComputedStyle(root);
  const dark=root.dataset.surface==='black';
  const color=(key,fallback)=>css.getPropertyValue('--'+key).trim()||fallback;
  const bg=color('bg','#faf9fb'),accent=color('pink','#ae285b'),ink=color('text','#2a2127');
  const muted=color('muted','#716369'),border=color('border','#e9e2e5');
  const serif='Georgia,"Times New Roman","Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';
  const sans='-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,"Hiragino Sans","Yu Gothic","Noto Sans CJK JP",sans-serif';
  const font=(size,weight=700,family=sans)=>{g.font=weight+' '+size+'px '+family;};
  const width=s=>g.measureText(String(s)).width;
  function label(text,x,y,max,size,paint,face=sans,weight=700){
    font(size,weight,face);
    const w=width(text);
    if(w>max)font(Math.max(24,Math.floor(size*max/w)),weight,face);
    g.fillStyle=paint;g.fillText(text,x,y,max);
  }
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'grapheme'}):null;
  const chars=s=>segmenter?[...segmenter.segment(s)].map(x=>x.segment):Array.from(s);
  function ellipsis(text,max){
    if(width(text)<=max)return text;
    const parts=chars(text);
    while(parts.length&&width(parts.join('')+'…')>max)parts.pop();
    return parts.join('')+'…';
  }
  // Balance two lines without breaking emoji or stranding punctuation.
  function lines(text,max){
    const parts=chars(text);
    if(width(text)<=max||parts.length<2)return [text];
    let best=Infinity,cut=1;
    for(let i=1;i<parts.length;i++){
      const left=parts.slice(0,i).join(''),right=parts.slice(i).join('');
      const penalty=/^[、。！？，．!?）」』】〜…ーっゃゅょぁぃぅぇぉ]/u.test(right)||/[（「『【]$/u.test(left)?800:
        /[a-z0-9]$/i.test(left)&&/^[a-z0-9]/i.test(right)?130:0;
      const score=Math.abs(width(left)-width(right))+penalty;
      if(score<best){best=score;cut=i;}
    }
    return [parts.slice(0,cut).join(''),parts.slice(cut).join('')];
  }

  g.textBaseline='middle';
  g.fillStyle=bg;g.fillRect(0,0,W,H);
  if(photo){
    const scale=Math.max(W/photo.naturalWidth,cover/photo.naturalHeight);
    const w=photo.naturalWidth*scale,h=photo.naturalHeight*scale;
    g.save();
    g.beginPath();g.rect(0,0,W,cover);g.clip();
    g.drawImage(photo,(W-w)*.54,(cover-h)*.5,w,h);
    const backdrop=g.createLinearGradient(0,0,825,0);
    const base=dark?'#100d14':'#fffaf8';
    backdrop.addColorStop(0,base+'c0');
    backdrop.addColorStop(.7,base+(dark?'d0':'86'));
    backdrop.addColorStop(1,base+'00');
    g.fillStyle=backdrop;g.fillRect(0,0,825,cover);
    g.restore();
  }
  stageLight(g,cover,dark,accent);
  const x=65,y=recap?66:79;
  label('Live',x,y,200,48,accent,serif,'italic 700');
  label('Analytics',x+width('Live')+11,y,325,48,ink,serif,500);
  const titleY=recap?(app?224:196):(app?340:293);
  if(app){
    const appY=recap?144:180;
    g.fillStyle=accent;g.fillRect(x,appY-1,53,3);
    font(33,650);label(ellipsis(app,562),x+74,appY,567,33,ink,sans,650);
  }

  const requested=recap?72:82;
  font(requested,700,serif);
  const text=lines(headline,664);
  const size=Math.min(requested,Math.floor(requested*664/Math.max(1,...text.map(width))));
  text.forEach((t,i)=>label(t,x-2,titleY+(i-(text.length-1)/2)*size*1.28,664,size,ink,serif));
  if(subline)label(subline,x,recap?333:514,661,recap?35:42,accent,sans,650);
  if(!recap)return;
  const samples=stats.some(s=>s.label.includes('（'));
  stats.slice(0,3).forEach(({label:key,value},i)=>{
    const left=65+370*i,split=key.indexOf('（');
    if(i){
      g.fillStyle=border;g.fillRect(left-40,454,2,131);
    }
    label(split<0?key:key.slice(0,split),left,samples?457:473,318,32,ink,sans,600);
    label(value,left,samples?522:548,315,63,accent,serif);
    if(split>=0)label('有効 '+key.slice(split+1,-1),left,584,318,26,muted,sans,500);
  });
}
