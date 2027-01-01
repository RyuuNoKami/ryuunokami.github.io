import * as T from "three";
import { loadCatalog } from "../solar/solar-catalog.js";
import { makeSolarClock } from "../solar/solar-motion.js";
import { makeStars } from "../solar/starfield.js";
import { atlasEntries,buildAtlasSystem,atlasLanguage } from "./atlas-system.js";
import { readSolarAssets } from "../solar/unity-assets.js";
const $=id=>document.getElementById(id),AU=149597870.7;
const lang=new URLSearchParams(location.search).get("lang")==="en"?"en":"it";
const isIt=lang==="it",{name,cat,txt}=atlasLanguage(lang);
document.documentElement.lang=lang;
const fmt=new Intl.NumberFormat(lang,{maximumFractionDigits:2});const number=n=>fmt.format(n);
for(const [id,a,b] of [["title","Sistema Solare","Solar System"],["overview","Vista d’insieme","Overview"],["searchlabel","Cerca un oggetto","Find an object"],["filterlabel","Categoria","Category"],["back","Torna al volo","Back to flight"],["maplabel","Atlante 3D del Sistema Solare","3D Solar System atlas"],["footer","Trascina per ruotare · scorri per zoomare","Drag to orbit · scroll to zoom"]])$(id).textContent=txt(a,b);
$("back").href="./?lang="+lang;
$("scale").textContent=txt("Scala reale ↗","True scale ↗");
const embedded=new URLSearchParams(location.search).has("embedded");
if(embedded)$("back").hidden=true;
const canvas=$("chart"), view=$("view"), labels=$("labels"),query=$("query"),filter=$("group"),results=$("results"),detail=$("detail");
filter.options[0].textContent=txt("Tutte","All");
const searchKey=s=>s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"");
const node=(tag,value,parent)=>{const a=document.createElement(tag);a.textContent=value;parent?.append(a);return a;};
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const scene=new T.Scene();scene.background=new T.Color(0x040a14);
const camera=new T.PerspectiveCamera(42,1,.12,2400);
const renderer=new T.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
scene.add(new T.HemisphereLight(0xd8eaff,0x554451,1.40));
const light=new T.PointLight(0xffe6c6,5.7,0,0);scene.add(light);
const stars=makeStars();scene.add(stars);
const viewAt=new T.Vector3(),desired=new T.Vector3(),p=new T.Vector3();
const orbit=new T.Spherical(258,1.02,.58);
if(new URLSearchParams(location.search).has("test"))window.atlasOrbitDebug=()=>({theta:orbit.theta,phi:orbit.phi});
let targetRadius=258,selected=null,world,all=[],visible=[],markerNodes=[],drag=null,cloud,chart,clock,last=0;
const minRadius=()=>selected?.body?Math.max(1.7,selected.body.radius*2.7):30;
function zoom(f){targetRadius=T.MathUtils.clamp(targetRadius*f,minRadius(),850);}
function refreshSize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
new ResizeObserver(refreshSize).observe(view);
view.addEventListener("wheel",e=>{e.preventDefault();zoom(Math.exp(T.MathUtils.clamp(e.deltaY,-140,140)*.0019));},{passive:false});
canvas.addEventListener("pointerdown",e=>{
 if(drag||(e.pointerType==="mouse"&&e.button!==0))return;
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,direction:e.pointerType==="mouse"?-1:1};
 canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove",e=>{
 if(drag?.id!==e.pointerId||(e.pointerType==="mouse"&&!(e.buttons&1)))return;
 orbit.theta+=(e.clientX-drag.x)*.007*drag.direction;
 orbit.phi=T.MathUtils.clamp(orbit.phi-(e.clientY-drag.y)*.007*drag.direction,.13,Math.PI-.13);
 drag.x=e.clientX;drag.y=e.clientY;
});
for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
view.addEventListener("keydown",e=>{
 if(e.target!==view)return;
 if(e.key==="+"||e.key==="=")zoom(.78);else if(e.key==="-")zoom(1.27);
 else if(e.key==="ArrowLeft")orbit.theta-=.15;else if(e.key==="ArrowRight")orbit.theta+=.15;
 else if(e.key==="ArrowUp")orbit.phi=Math.max(.13,orbit.phi-.13);else if(e.key==="ArrowDown")orbit.phi=Math.min(Math.PI-.13,orbit.phi+.13);
 else return;e.preventDefault();
});
function source(parent,url,label){if(!url)return;const a=node("a",label,parent);a.href=url;a.target="_blank";a.rel="noopener";}
const nasaDwarf="https://science.nasa.gov/dwarf-planets/";
const physicalSources={Pianeta:"https://ssd.jpl.nasa.gov/planets/phys_par.html",Luna:"https://ssd.jpl.nasa.gov/sats/phys_par/",Stella:"https://science.nasa.gov/sun/facts/","Pianeta nano":nasaDwarf};
function choose(entry){
 selected=entry;detail.replaceChildren();desired.set(0,0,0);
 if(!entry){
  targetRadius=258;node("small",txt("CARTOGRAFIA","CARTOGRAPHY"),detail);
  node("h2",txt("Il nostro Sistema Solare","Our Solar System"),detail);
  node("p",txt("Seleziona un nome sulla mappa o cerca una destinazione. Gli oggetti vengono ingranditi per poterli vedere; le distanze numeriche non cambiano.","Select a label or find a destination. Objects are enlarged for readability; the measured distances remain unchanged."),detail);
 }else{
  const {body}=entry;
  node("small",cat(entry.group)+(entry.parent?" / "+name({name:entry.parent}):""),detail);
  node("h2",name(entry),detail);
  if(body)desired.fromArray(body.position);
  targetRadius=entry.group==="Regione"?(entry.name==="Nube di Oort"?670:body?body.radius*5:entry.bandAu?.[1]<5?154:345):Math.max(5.2,body?.radius*(entry.name==="Saturno"?7.3:4.7)||245);
  if(entry.positionKm&&body?.ephemerisAvailable!==false){
   const b=body?.positionKm??entry.positionKm,r=Math.hypot(...b);
   node("p",number(r)+" km "+txt("dal Sole","from the Sun")+" · "+number(r/AU)+" UA",detail);
   const parent=world.byName.get(entry.parent);
   if(parent)node("p",number(Math.hypot(...b.map((v,i)=>v-parent.positionKm[i])))+" km "+txt("dal centro di ","from ")+name(parent),detail);
  }
  if(body?.radiusKm&&entry.group!=="Regione")node("p",txt("Raggio medio di riferimento: ","Reference mean radius: ")+number(body.radiusKm)+" km",detail);
  if(entry.group==="Sonda"||entry.group==="Cometa"||entry.group==="Asteroide")
   node("p",txt("Posizione di riferimento JPL. Il modello 3D è illustrativo.","JPL reference position. The 3D model is illustrative."),detail);
  if(entry.detail&&isIt)node("p",entry.detail,detail);
  if(body?.ephemerisAvailable===false)node("p",txt("Traiettoria non disponibile per questa data.","Trajectory unavailable for this date."),detail);
  if(body&&body.ephemerisAvailable!==false&&embedded){
   const b=node("button",txt("Imposta rotta","Plot course"),detail);b.type="button";b.className="plot";
   b.onclick=()=>window.parent.postMessage({type:"portfolio-space-waypoint",name:body.name},location.origin);
  }
  if(entry.group==="Regione"&&!isIt)node("p","Illustrative extent; see source for physical context.",detail);
  source(detail,entry.source,entry.group==="Regione"?txt("Riferimento NASA","NASA reference"):"JPL Horizons");
  if(body?.radiusKm&&physicalSources[entry.group])source(detail,physicalSources[entry.group],txt("Dati fisici","Physical data"));
 }
 for(const a of results.querySelectorAll("button"))a.setAttribute("aria-current",String(a.dataset.name===entry?.name));
 $("view").dataset.focus=String(!!entry);
}
function filterResults(){
 const k=searchKey(query.value.trim());
 visible=all.filter(b=>(!filter.value||b.group===filter.value)&&searchKey(b.name+" "+name(b)+" "+(b.parent||"")).includes(k));
 results.replaceChildren();
 $("count").textContent=visible.length+txt(" risultati"," results");
 for(const b of visible){const a=node("button",name(b),node("li","",results));a.type="button";a.dataset.name=b.name;
  a.setAttribute("aria-current",String(selected===b));a.onclick=()=>choose(b);}
}
function render(now){
 requestAnimationFrame(render);
 const delta=last?Math.max(0,(now-last)/1000):0,dt=Math.min(.05,delta);last=now;
 if(clock){
  world.setTime(clock.step(delta<1?delta:0));
  const date=new Date(clock.seconds*1000).toISOString();
  const stamp=txt("POSIZIONI","POSITIONS")+" JPL / "+date.slice(0,16).replace("T"," ")+" UTC";
  if($("snapshot").textContent!==stamp)$("snapshot").textContent=stamp;
 }
 if(selected?.body)desired.fromArray(selected.body.position);
 const easing=reduced?1:1-Math.exp(-dt*5.3);
 viewAt.lerp(desired,easing);orbit.radius+=(targetRadius-orbit.radius)*easing;
 camera.position.setFromSpherical(orbit).add(viewAt);camera.lookAt(viewAt);camera.updateMatrixWorld();stars.position.copy(camera.position);
 if(cloud)cloud.visible=selected?.name==="Nube di Oort";
 chart?.update();
 renderer.render(scene,camera);
 const W=view.clientWidth,H=view.clientHeight,placed=[];
 const candidates=markerNodes.filter(m=>visible.includes(m.entry)&&(!selected || !selected.body||m.entry===selected||m.entry.parent===selected.name||m.entry.name===selected.parent))
  .sort((a,b)=>(b.entry===selected?4:b.entry.group==="Pianeta"||b.entry.group==="Stella"?2:0)-(a.entry===selected?4:a.entry.group==="Pianeta"||a.entry.group==="Stella"?2:0));
 const accepted=new Set();
 for(const m of candidates){
  if(m.entry.body.ephemerisAvailable===false)continue;
  const body=m.entry.body;
  p.fromArray(body.position);p.y+=body.radius*.77;p.project(camera);
  if(p.z < -1||p.z>1||Math.abs(p.x)>.91||Math.abs(p.y)>.9)continue;
  const x=(p.x+1)*W/2,y=(1-p.y)*H/2;
  if(placed.some(q=>Math.abs(x-q[0])<76&&Math.abs(y-q[1])<26))continue;
  placed.push([x,y]);m.button.style.transform="translate("+x+"px,"+y+"px)";accepted.add(m);
 }
 for(const m of markerNodes){m.button.hidden=!accepted.has(m);m.button.dataset.active=String(m.entry===selected);}
}
try{
 const [catalog,asset]=await Promise.all([loadCatalog(),readSolarAssets()]);world=catalog;
 clock=makeSolarClock(world.motion);world.setTime(clock.seconds);
 chart=buildAtlasSystem(asset,world);
 all=atlasEntries(world);cloud=chart.cloud;
 scene.add(chart.systems,cloud);
 for(const entry of all){
  if(!entry.body || entry.group==="Regione")continue;
  const b=node("button",name(entry),labels);b.hidden=true;b.type="button";b.onclick=()=>choose(entry);
  markerNodes.push({entry,button:b});
 }
 for(const group of new Set(all.map(b=>b.group))){const a=node("option",cat(group),filter);a.value=group;}
 $("snapshot").textContent=txt("POSIZIONI","POSITIONS")+" JPL / "+new Intl.DateTimeFormat(lang,{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(new Date(world.catalog.epochUtc))+" UTC";
 query.addEventListener("input",filterResults);filter.addEventListener("change",filterResults);
 $("overview").onclick=()=>choose(null);$("plus").onclick=()=>zoom(.75);$("minus").onclick=()=>zoom(1.34);
 filterResults();
 const requested=new URLSearchParams(location.search).get("focus");choose(all.find(e=>e.name===requested)||null);
 refreshSize();document.documentElement.dataset.ready="true";requestAnimationFrame(render);
}catch(error){$("count").textContent=txt("Atlante non disponibile. Ricarica la pagina.","Atlas unavailable. Reload the page.");console.error(error);document.documentElement.dataset.ready="error";}
