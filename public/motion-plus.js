// Purely decorative, local and dependency-free. No vote data or network writes.
const reduced=matchMedia("(prefers-reduced-motion:reduce)");
const root=document.documentElement;
const allowed=()=>!reduced.matches&&!root.classList.contains("still");
const fine=matchMedia("(hover:hover) and (pointer:fine)");
const ease="cubic-bezier(.23,1,.32,1)";
const scene=document.querySelector(".hero .scene");
const hero=document.querySelector(".hero");
if(scene&&hero){
 const canvas=document.createElement("canvas");canvas.className="crystal-field";canvas.setAttribute("aria-hidden","true");scene.prepend(canvas);
 const ctx=canvas.getContext("2d",{alpha:true});let w=0,h=0,dpr=1,visible=false,frame=0,prev=0,tx=0,ty=0,x=0,y=0,scroll=0;
 const count=innerWidth<701?56:144;
 const pts=Array.from({length:count},(_,i)=>({x:((i*0.61803398875)%1),y:((i*0.41421356237)%1),z:(i%7)/7,s:0.45+(i%5)*.25}));
 // Tapered, irregular six-facet quartz. Each face is projected and lit in 3D.
 const corners=[];for(let ring=0;ring<2;ring++)for(let k=0;k<6;k++){const a=k*Math.PI/3;const r=(ring?.36:.48)*(1+((k%3)-1)*.11);corners.push([Math.cos(a)*r+(ring?.06:-.10),ring?.60:-.42,Math.sin(a)*r])}
 corners.push([.25,-1.14,-.08],[-.16,1.04,.12]);const faces=[];for(let k=0;k<6;k++){const n=(k+1)%6;faces.push([12,k,n],[k,k+6,n+6,n],[13,n+6,k+6])}

 function resize(){const b=canvas.getBoundingClientRect();w=b.width;h=b.height;dpr=Math.min(devicePixelRatio||1,innerWidth>700?1.5:1.1);canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));ctx?.setTransform(dpr,0,0,dpr,0,0)}
 function draw(ms){frame=0;if(!ctx||!allowed()||!visible||document.hidden)return;const dt=Math.min(40,ms-(prev||ms));prev=ms;x+=(tx-x)*.075;y+=(ty-y)*.075;
 ctx.clearRect(0,0,w,h);const t=ms*.00075;
 const mobile=w<701;const sc=Math.min(w,h)*(mobile?.22:.20);const ox=w*.5+x*17,oy=h*(mobile?.20:.22)+y*12-scroll*14;const ry=t+x*.36,rx=.22+y*.18;const cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx);
 const p=corners.map(([a,b,c])=>{const xx=a*cy+c*sy,zz=-a*sy+c*cy,yy=b*cx-zz*sx,z=b*sx+zz*cx;const q=2.7/(2.7-z);return {x:ox+xx*sc*q,y:oy+yy*sc*q,z}});
 ctx.save();ctx.lineJoin="round";ctx.globalCompositeOperation="source-over";
 const halo=ctx.createRadialGradient(ox,oy,0,ox,oy,sc*1.8);halo.addColorStop(0,"rgba(1,8,30,.92)");halo.addColorStop(.56,"rgba(2,9,25,.88)");halo.addColorStop(1,"rgba(2,9,25,0)");ctx.fillStyle=halo;ctx.fillRect(ox-sc*1.8,oy-sc*1.8,sc*3.6,sc*3.6);
 faces.map((v,i)=>({v,i,z:v.reduce((sum,k)=>sum+p[k].z,0)/v.length})).sort((a,b)=>a.z-b.z).forEach(({v,i,z})=>{ctx.beginPath();v.forEach((k,j)=>j?ctx.lineTo(p[k].x,p[k].y):ctx.moveTo(p[k].x,p[k].y));ctx.closePath();const lit=(.5+.5*Math.sin(ry+i*1.1));const grad=ctx.createLinearGradient(p[v[0]].x,p[v[0]].y,p[v[2]].x,p[v[2]].y);grad.addColorStop(0,"rgba("+Math.round(54+lit*105)+","+Math.round(125+lit*104)+",255,"+(.50+lit*.22)+")");grad.addColorStop(.42,"rgba(14,43,104,.78)");grad.addColorStop(1,"rgba(169,237,255,"+(.25+lit*.45)+")");ctx.fillStyle=grad;ctx.fill();ctx.strokeStyle="rgba(190,240,255,"+(.23+Math.max(0,z)*.4)+")";ctx.lineWidth=1.15;ctx.stroke()});
 ctx.globalCompositeOperation="lighter";
 for(const q of pts){const px=(q.x*w+x*22*q.z+w)%w,py=(q.y*h+t*10*(1+q.z)+y*13*q.z+h)%h;const fade=.12+.25*Math.pow((Math.sin(t*2+q.x*11)+1)*.5,2);ctx.fillStyle="rgba(171,230,255,"+fade+")";ctx.beginPath();ctx.arc(px,py,q.s,0,2*Math.PI);ctx.fill();if(q.s>1.2){ctx.strokeStyle="rgba(160,223,255,.12)";ctx.beginPath();ctx.moveTo(px-3,py);ctx.lineTo(px+3,py);ctx.moveTo(px,py-3);ctx.lineTo(px,py+3);ctx.stroke()}}
 ctx.restore();scene.style.setProperty("--stage-x",x*18+"px");scene.style.setProperty("--stage-y",y*12+"px");frame=requestAnimationFrame(draw)}
 function sync(){if(!allowed()||!visible||document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;prev=0;canvas.hidden=!allowed();scene.style.setProperty("--stage-x","0px");scene.style.setProperty("--stage-y","0px");return}canvas.hidden=false;if(!frame){resize();frame=requestAnimationFrame(draw)}}
 if(ctx){new ResizeObserver(resize).observe(canvas);new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync()},{threshold:.05}).observe(hero);document.addEventListener("visibilitychange",sync);reduced.addEventListener("change",sync);new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:["class"]});if(fine.matches){hero.addEventListener("pointermove",e=>{const b=hero.getBoundingClientRect();tx=(e.clientX-b.left)/b.width*2-1;ty=(e.clientY-b.top)/b.height*2-1});hero.addEventListener("pointerleave",()=>{tx=ty=0})}window.addEventListener("scroll",()=>{scroll=Math.max(0,Math.min(1,-hero.getBoundingClientRect().top/Math.max(1,hero.clientHeight)))},{passive:true})}else canvas.hidden=true;
}
// Keep the normal system pointer; only the interactive surface moves.
let active;
function reset(el){if(!el)return;for(const p of ["--mag-x","--mag-y","--portrait-x","--portrait-y"])el.style.removeProperty(p)}
if(fine.matches){document.addEventListener("pointermove",e=>{if(e.pointerType!=="mouse"||!allowed())return;const el=e.target.closest(".hero .primary,#vote .card");if(active!==el){reset(active);active=el}if(!el)return;const b=el.getBoundingClientRect(),dx=(e.clientX-b.left-b.width/2)/Math.max(1,b.width),dy=(e.clientY-b.top-b.height/2)/Math.max(1,b.height);if(el.matches(".hero .primary")){el.classList.add("motion-magnet");el.style.setProperty("--mag-x",dx*12+"px");el.style.setProperty("--mag-y",dy*10+"px")}else{el.style.setProperty("--portrait-y",dx*9+"deg");el.style.setProperty("--portrait-x",-dy*7+"deg")}}, {passive:true});document.addEventListener("pointerleave",()=>{reset(active);active=null});new MutationObserver(()=>{if(!allowed())reset(active)}).observe(root,{attributes:true,attributeFilter:["class"]})}
function ripple(e){if(!allowed()||e.detail===0)return;const target=e.target.closest(".primary,.pick,.option,.category,#vote .card");if(!target)return;const el=document.createElement("i");el.className="motion-ripple";el.setAttribute("aria-hidden","true");el.style.left=(e.clientX-6)+"px";el.style.top=(e.clientY-6)+"px";document.body.append(el);el.animate([{opacity:.78,transform:"scale(1)"},{opacity:0,transform:"scale(7)"}],{duration:340,easing:ease}).finished.catch(()=>{}).finally(()=>el.remove())}
document.addEventListener("click",ripple,{capture:true,passive:true});
for(const el of document.querySelectorAll(".hero .primary")){const shine=document.createElement("span");shine.className="motion-shine";shine.setAttribute("aria-hidden","true");el.append(shine)}
let previous=location.hash;
window.addEventListener("hashchange",()=>{const current=location.hash;if(allowed()&&current!==previous&&(current.startsWith("#vote-")||previous.startsWith("#vote-"))){document.querySelectorAll(".ice-cut").forEach(n=>n.remove());const cut=document.createElement("div");cut.className="ice-cut";cut.setAttribute("aria-hidden","true");document.body.append(cut);setTimeout(()=>cut.remove(),760)}previous=current});
if("IntersectionObserver" in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);if(allowed()){const el=entry.target;el.classList.add("motion-passed")}}}},{threshold:.16});for(const el of document.querySelectorAll("#about,#memories,#faq")){el.classList.add("motion-scene");const wave=document.createElement("div");wave.className="scene-streak";wave.setAttribute("aria-hidden","true");el.prepend(wave);observer.observe(el)}}
document.addEventListener("award:confirmed",e=>{if(!allowed())return;const el=e.detail?.card;if(!el?.isConnected)return;const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=Math.min(innerHeight-20,Math.max(20,b.top+b.height*.55));const layer=document.createElement("div");layer.className="vote-sparks";layer.setAttribute("aria-hidden","true");document.body.append(layer);for(let i=0;i<24;i++){const dot=document.createElement("i");dot.style.left=x+"px";dot.style.top=y+"px";layer.append(dot);const a=i*Math.PI*2/24,d=45+(i%5)*17;dot.animate([{opacity:0,transform:"translate(0,0) rotate(0deg) scale(.3)"},{opacity:1,offset:.16},{opacity:0,transform:"translate("+Math.cos(a)*d+"px,"+Math.sin(a)*d+"px) rotate("+(i*45)+"deg) scale(.6)"}],{duration:600+(i%5)*45,easing:ease})}setTimeout(()=>layer.remove(),850)});
