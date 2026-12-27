// Orthographic projection of an extruded annular sector. The top and bottom
// share the same angular cuts. Only the exposed half of each wall is visible.
const pi=Math.PI,turn=2*pi;
export const shape={tilt:.70,depth:23,inside:46};
const {tilt,depth,inside}=shape;
const top=-depth/2,foot=depth/2;
export function slices(parts){
 let start=-pi/2;
 return parts.map((s,index)=>{
  const sweep=(s.percent||0)*turn/100;
  const end=start+sweep;
  const part={...s,index,start,end,sweep};
  start=end;
  return part
 }).filter(s=>s.sweep>0)
}

function arc(c,r,z,from,to,reverse=false){
 c.ellipse(0,z,r,r*tilt,0,from,to,reverse)
}
function region(c,from,to,outer,inner,z){
 c.beginPath();
 arc(c,outer,z,from,to);
 arc(c,inner,z,to,from,true);
 c.closePath()
}
function gradient(g,stops){
 for(const [pos,color] of stops)g.addColorStop(pos,color);
 return g
}
function star(c,x,y,r,strength){
 c.save();c.translate(x,y);
 c.globalAlpha=strength;
 const glow=gradient(c.createRadialGradient(0,0,0,0,0,r),[[0,'#fff'],[.19,'#ffffffe3'],[.42,'#ffffff65'],[1,'#ffffff00']]);
 c.fillStyle=glow;c.fillRect(-r,-r,2*r,2*r);
 c.rotate(.16);
 for(let n=0;n<4;n++){
  c.rotate(pi/2);
  c.beginPath();c.moveTo(-.15*r,0);
  c.quadraticCurveTo(0,-.05*r,0,-r*(n%2?1.34:1));
  c.quadraticCurveTo(.04*r,-.05*r,.15*r,0);
  c.fillStyle='#fff';c.fill()
 }
 c.restore()
}
function wall(c,s,lo,hi,r,insideWall){
 const start=Math.max(s.start,lo),end=Math.min(s.end,hi);
 if(start>=end)return;
 c.save();
 c.beginPath();arc(c,r,top,start,end);arc(c,r,foot,end,start,true);c.closePath();
 c.fillStyle=s.color;c.fill();c.clip();
 const g=gradient(c.createLinearGradient(-r,0,r,0),insideWall?[
  [0,'#2704359c'],[.18,'#21003fbb'],[.28,'#fff3'],[.35,'#44005678'],[.63,'#06034160'],[.8,'#ffffff65'],[.97,'#2c003f9f'],[1,'#1c002fbd']
 ]:[
  [0,'#240539d8'],[.04,'#34063ca3'],[.10,'#ffffff8c'],[.135,'#fff1'],[.21,'#22045b75'],
  [.315,'#38053038'],[.39,'#ffffff80'],[.43,'#fff2'],[.53,'#30063655'],
  [.63,'#38113430'],[.76,'#ffffff45'],[.84,'#38083747'],[.90,'#8100473b'],
  [.942,'#ffffff86'],[.96,'#fff1'],[1,'#2a0446ca']
 ]);
 c.fillStyle=g;c.fill();
 // Curved bands follow the extrusion, including the reflected light at its base.
 for(const [z,w,tint] of [[foot-4.5,9,'#16012e15'],[foot-1.8,3.6,'#1c002f37'],[foot-1.5,.55,'#fffc'],[top+2.2,4,'#19053228'],[top+3.1,.55,'#fff7']]){
  c.beginPath();arc(c,r,z,start,end);c.lineWidth=w;c.strokeStyle=tint;c.stroke()
 }
 c.restore()
}
function face(c,s,shared){
 const {start,end,color}=s;
 c.save();
 region(c,start,end,100,inside,top);
 c.fillStyle=gradient(c.createLinearGradient(-54,-76,54,69),[
  [0,s.light||color],[.35,color],[.74,color],[1,s.light||color]
 ]);
 c.fill();c.clip();
 c.fillStyle=gradient(c.createLinearGradient(-90,-78,62,58),[
  [0,'#fff3'],[.11,'#ffffff7a'],[.235,'#ffffff08'],[.39,'#fff3'],[.49,'#fff0'],
  [.67,'#57003413'],[.885,'#ffffff55'],[1,'#ffffff19']
 ]);
 c.fill();
 // Refraction and the fine polished bevel are concentric with the top rim.
 c.save();c.translate(0,top);c.scale(1,tilt);
 c.fillStyle=gradient(c.createRadialGradient(0,0,inside,0,0,100),[
  [0,'#fffffff2'],[.023,'#fff7'],[.068,'#52002f28'],[.135,'#fff2'],[.24,'#fff0'],
  [.63,'#fff0'],[.87,'#ffffff3b'],[.94,'#ffffff00'],[.98,'#fff8'],[1,'#fffe']
 ]);
 c.fillRect(-100,-100,200,200);
 c.restore();
 for(const [r,w,color] of [[99.5,.82,'#fff'],[96.5,.45,'#fff8'],[inside+.48,1,'#fffd'],[inside+3.4,.39,'#fff7']]){
  c.beginPath();arc(c,r,top,start,end);c.lineWidth=w;c.strokeStyle=color;c.stroke()
 }
 if(shared){
  for(const angle of [start,end]){
   const x=Math.cos(angle),y=Math.sin(angle)*tilt;
   c.beginPath();c.moveTo(inside*x,top+inside*y);c.lineTo(100*x,top+100*y);
   c.lineWidth=Math.min(2.1,inside*s.sweep*.1);c.strokeStyle='#fffc';c.stroke()
  }
 }
 c.restore()
}
export function drawDisc(c,x,y,r,parts){
 const bands=slices(parts);
 if(!bands.length)return;
 c.save();c.translate(x,y);c.scale(r/100,r/100);
 // Light falls through the transparent base. Shadows never touch the legend.
 c.save();c.translate(0,foot+3);c.scale(1,.717);
 c.fillStyle=gradient(c.createRadialGradient(0,0,0,0,0,109),[
  [0,'#854ba300'],[.28,'#61216d07'],[.5,'#53206b49'],[.82,'#62147749'],[.91,'#65126a33'],[1,'#992d7100']
 ]);
 c.fillRect(-110,-110,220,220);c.restore();
 for(const s of bands){
  wall(c,s,0,pi,100,false);
  wall(c,s,-pi,0,inside,true);
  wall(c,s,pi,turn,inside,true)
 }
 for(const s of bands)face(c,s,bands.length>1);
 // Thin glints on the rim and the specific highlights of the two softboxes.
 for(const [a,b,radius,w] of [[-2.88,-2.3,98,1.26],[-1.39,-1.1,98,.88],[.18,.64,98.2,.9],[1.9,2.31,48,.85]]){
  c.beginPath();arc(c,radius,top,a,b);
  c.lineWidth=w;c.lineCap='round';c.strokeStyle='#fff9';c.stroke()
 }
 // A fixed pattern avoids jitter when changing themes, filters or exporting.
 let seed=2377;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<128;i++){
  const angle=rand()*turn,d=inside+4+rand()*46;
  c.fillStyle='rgba(255,255,255,'+(.27+.7*rand())+')';
  c.beginPath();c.arc(d*Math.cos(angle),top+d*tilt*Math.sin(angle),.14+.51*rand(),0,turn);c.fill()
 }
 for(const [a,d,size] of [[-2.37,97,7.7],[-2.44,85,3],[-.62,77,6.5],[-.85,88,2.7],[.71,92,6.8],[1.73,56,3.4],[2.74,72,4.6]]){
  star(c,d*Math.cos(a),top+d*tilt*Math.sin(a),size,.97)
 }
 c.restore()
}
