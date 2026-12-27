// 描画に使うのは呼び出し元が公開用に指定した文字列と現在の配色だけ。
export function drawCard(canvas,{mode,app='',headline='',subline='',stats=[]}){
  const W=1200,H=630, recap=mode==='recap';
  canvas.width=W;
  canvas.height=H;
  const g=canvas.getContext('2d');
  if(!g)throw Error('このブラウザでカードの画像を生成できません。');
  const css=getComputedStyle(document.documentElement);
  const color=(k,fallback)=>css.getPropertyValue('--'+k).trim()||fallback;
  const bg=color('bg','#0e0e13'),accent=color('pink','#ff68a7'),ink=color('text','#f7f6fb');
  const cool=color('blue','#9fafff'),mint=color('green','#6cdebc');
  const family='-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", sans-serif';
  const font=(size,weight=750)=>{g.font=weight+' '+size+'px '+family;};
  const width=s=>g.measureText(String(s)).width;
  const alpha=(c,a)=>c+Math.round(255*a).toString(16).padStart(2,'0');
  const gradient=(x,y,x2,y2,a,b)=>{
    const paint=g.createLinearGradient(x,y,x2,y2);
    paint.addColorStop(0,a);paint.addColorStop(1,b);return paint;
  };
  function glow(x,y,r,c,opacity){
    const paint=g.createRadialGradient(x,y,0,x,y,r);
    paint.addColorStop(0,alpha(c,opacity));
    paint.addColorStop(1,alpha(c,0));
    g.fillStyle=paint;g.fillRect(0,0,W,H);
  }
  function line(x,y,x2,y2,paint,weight){
    g.strokeStyle=paint;g.lineWidth=weight;g.beginPath();
    g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();
  }
  function rounded(x,y,w,h,r,fill,edge){
    g.beginPath();
    g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);
    g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
    g.fillStyle=fill;g.fill();
    if(edge){g.lineWidth=2;g.strokeStyle=edge;g.stroke();}
  }
  function label(str,x,y,max,size,paint,weight=750,align='left'){
    const text=String(str??'');
    font(size,weight);
    if(width(text)>max)font(Math.max(25,Math.floor(size*max/width(text))),weight);
    g.fillStyle=paint;g.textAlign=align;
    g.fillText(text,x,y,max);
  }
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'grapheme'}):null;
  const chars=s=>segmenter?[...segmenter.segment(s)].map(x=>x.segment):Array.from(s);
  function ellipsis(text,max){
    if(width(text)<=max)return text;
    const parts=chars(text);
    while(parts.length && width(parts.join('')+'…')>max)parts.pop();
    return parts.join('')+'…';
  }
  // 2行にする場合は左右の幅を揃え、句読点や閉じ括弧の行頭を避ける。
  function headlineLines(text,size){
    font(size);
    const parts=chars(text);
    if(width(text)<=1060 || parts.length<2)return [text];
    let best=Infinity,cut=1;
    for(let i=1;i<parts.length;i++){
      const left=parts.slice(0,i).join(''),right=parts.slice(i).join('');
      const penalty=/^[。、！？，．!?）」』】〜…ーっゃゅょぁぃぅぇぉ]/u.test(right)||/[（「『【]$/u.test(left)?800:
        /[a-z0-9]$/i.test(left)&&/^[a-z0-9]/i.test(right)?130:0;
      const score=Math.abs(width(left)-width(right))+penalty;
      if(score<best){best=score;cut=i;}
    }
    return [parts.slice(0,cut).join(''),parts.slice(cut).join('')];
  }

  g.textBaseline='middle';g.lineCap='round';
  g.fillStyle=bg;g.fillRect(0,0,W,H);
  glow(1150,55,740,accent,.21);
  glow(10,635,660,cool,.13);
  // 装飾の波形。目盛り・数値を与えず、配信の実測値とは分ける。
  const wave=gradient(0,0,W,0,cool,accent);
  const center=recap?238:541;
  for(let i=0;i<101;i++){
    const x=i*12;
    if(recap && x<680)continue;
    const phase=(x-830)/140;
    const swell=1.15*Math.exp(-((phase-1.25)**2))+0.7*Math.exp(-(((x-180)/120)**2));
    const a=4+(recap?80:52)*swell*(.64+.24*Math.sin(i*.38)+.12*Math.cos(i*.93));
    const y=center+Math.sin(i*.12)*(recap?24:15);
    g.globalAlpha=recap?.12+.19*(x-680)/520:.52+.32*swell;
    line(x,y-a,x,y+a,wave,recap?6:5);
  }
  g.globalAlpha=1;

  // LIVE ANALYTICSの5本のバー。
  const logo=gradient(64,58,128,103,accent,ink);
  [[-2,11],[-14,18],[-8,8],[-21,13],[-25,-4]].forEach(([a,b],i)=>{
    const x=73+i*12;
    line(x,80+a,x,80+b,logo,8);
  });
  label('LIVE',144,80,96,35,ink,800);
  label('ANALYTICS',234,80,234,35,accent,800);
  if(app){
    font(32,700);
    const name=ellipsis(String(app),500),w=width(name)+62;
    rounded(W-68-w,45,w,68,34,alpha(accent,.09),alpha(accent,.42));
    label(name,W-68-w/2,79,w-48,32,ink,700,'center');
  }
  line(68,142,1132,142,gradient(68,0,1132,0,alpha(ink,.15),alpha(accent,.28)),2);

  const title=String(headline??'');
  if(recap){
    label(title,66,subline?225:260,1068,76,ink,800);
    if(subline)label(subline,70,313,1060,39,accent,650);
    const palette=[accent,cool,mint];
    stats.slice(0,3).forEach(({label:key,value},i)=>{
      const x=68+i*360,c=palette[i];
      rounded(x,385,344,181,23,gradient(x,385,x+300,566,alpha(c,.14),alpha(c,.035)),alpha(c,.24));
      line(x+29,425,x+29,445,c,6);
      label(key,x+47,435,275,31,ink,650);
      label(value,x+24,506,296,59,c,800);
    });
  }else{
    const lines=headlineLines(title,86);
    font(86);
    const size=Math.max(38,Math.min(86,Math.floor(86*1060/Math.max(1,...lines.map(width)))));
    const y=subline?(lines.length===2?265:269):315;
    lines.forEach((text,i)=>label(text,W/2,y+(i-(lines.length-1)/2)*size*1.17,1060,size,ink,800,'center'));
    if(subline)label(subline,W/2,lines.length===2?422:390,1060,46,accent,700,'center');
  }
}
