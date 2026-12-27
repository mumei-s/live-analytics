// One orthographic projection for the on-screen disc and the PNG. All radii
// stay fixed; the measured proportions alone determine the boundaries.
const turn = 2*Math.PI;
let source;
export function finish(){
 if(!source)source=new Promise(resolve=>{
  const photo=new Image();
  photo.onload=()=>resolve(photo);
  photo.onerror=()=>resolve(null);
  photo.src=new URL('grooves.webp',import.meta.url).href
 });
 return source
}

export function slices(parts){
 let start=-Math.PI/2;
 return parts.map((s,index)=>{
  const sweep=(s.percent||0)*turn/100;
  const end=start+sweep;
  const part={...s,index,start,end,sweep};
  start=end;
  return part
 }).filter(s=>s.sweep>0)
}

export function drawDisc(c,x,y,r,parts,photo) {
 c.save();
 c.translate(x,y);
 c.scale(r/100,r/100);
 const circle=(radius,fill,stroke,width)=>{
  c.beginPath();c.arc(0,0,radius,0,turn);
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
 };
 const shine=(radius,stops)=>{
  const g=c.createLinearGradient(-radius*.6,-radius,radius*.6,radius);
  for(const [at,tone] of stops)g.addColorStop(at,tone);
  return g
 };
 const bands=slices(parts);
 if(!bands.length){c.restore();return}
 c.save();
 c.beginPath();c.arc(0,0,100,0,turn);c.clip();
 // A full base avoids a transparent antialiasing seam at twelve o'clock.
 circle(100,bands[0].color);
 for(const s of bands.slice(1)){
  c.fillStyle=s.color;
  c.beginPath();c.moveTo(0,0);c.arc(0,0,101,s.start,s.end);c.closePath();c.fill()
 }
 if(photo){
  c.globalCompositeOperation='hard-light';
  c.globalAlpha=.67;
  c.drawImage(photo,-100,-100,200,200);
  c.globalAlpha=1;c.globalCompositeOperation='source-over'
 }
 // A few broad runout grooves stay distinct at phone resolution.
 for(const a of [26,30,47,65,83,94,97]){
  circle(a,null,'rgba(22,10,12,.2)',.62);
  circle(a+.4,null,'rgba(255,255,255,.26)',.31)
 }
 if(bands.length>1)for(let i=0;i<bands.length;i++){
  const {start,sweep}=bands[i],prev=bands[(i+bands.length-1)%bands.length];
  c.lineWidth=Math.min(1.15,Math.min(sweep,prev.sweep)*5);
  c.strokeStyle='rgba(255,255,255,.96)';
  c.beginPath();c.moveTo(0,0);c.lineTo(101*Math.cos(start),101*Math.sin(start));c.stroke()
 }
 circle(99.5,null,'#1b0e1a88',1);
 circle(98.7,null,'#fff6',.56);
 c.restore();
 // A small neutral spindle with a brushed silver edge.
 circle(23.8,'#180e14aa','#ffffff77',.52);
 circle(22.4,shine(22,[[0,'#c5babb'],[.33,'#fffcf7'],[.67,'#e4d9d7'],[1,'#fff']]),'#fff9',.65);
 circle(20,null,'#9c8c864f',.45);
 circle(6.3,'#746769','#fff',.85);
 circle(4.9,shine(5,[[0,'#fff'],[.28,'#f6f4ed'],[.62,'#b7afb2'],[1,'#60545b']]));
 c.restore()
}
