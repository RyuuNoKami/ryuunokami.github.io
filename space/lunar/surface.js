import * as T from "three";
import { makePlanetTerrain,direction } from "./planet-terrain.js";
import { descentAltitude,moonSurface,wrapLongitude } from "./surface-data.js";
import { makeLandingParty } from "./surface-party.js?v=shuttle-scale1";

const $=id=>document.getElementById(id),canvas=$("surface"),latInput=$("lat"),lonInput=$("lon");
const assets=new URL("../assets/lunar/",import.meta.url), fmt=new Intl.NumberFormat("it-IT",{maximumFractionDigits:1});
const renderer=new T.WebGLRenderer({canvas,antialias:true,logarithmicDepthBuffer:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.00012,15000);
scene.background=new T.Color(0x040914);
scene.add(new T.HemisphereLight(0xd9e8ff,0x423e3e,.96));
const sun=new T.DirectionalLight(0xffeddb,2.15);
scene.add(sun);
const terrain=await makePlanetTerrain(moonSurface,{
 heightURL:new URL("lola-4ppd.u16",assets),colorURL:new URL("lroc.jpg",assets),
}).catch(error=>{$("status").textContent="Rilievi lunari non disponibili.";throw error;});
scene.add(terrain.root);

const ray=new T.Vector3(),north=new T.Vector3(),target=new T.Vector3(),pos=new T.Vector3(),east=new T.Vector3(),south=new T.Vector3();
const basis=new T.Matrix4(),origin=new T.Vector3(),sample=new T.Vector3(),shipCamera=new T.Vector3(),shipAim=new T.Vector3();
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const params=new URLSearchParams(location.search),test=params.has("test");
const alreadyLaunched=params.get("from")==="hangar";
let lat=26.13,lon=3.63,state="orbit",altitude=2500,detail={level:0,count:0},lodAltitude=-1,ground;
let w=0,h=0,last=0,ready=false,loadingModels=true,missionClock=0,launchProgress=0,descentProgress=0;
const duration=test?2900:reduced?4600:14500, launchMS=test?3550:reduced?1400:5600;
const keys=new Set(),controlKeys=new Set(["KeyW","KeyS","KeyD","KeyA","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space","ShiftLeft","ShiftRight"]);
const sampled=new Map();
let jump=false,burst=false,basisDirty=true;
const party=makeLandingParty(scene,{signal:available=>{ready=available;loadingModels=false;paint();}});
function floor(x,z){
 const key=Math.round(x*8)+":"+Math.round(z*8);
 if(sampled.has(key))return sampled.get(key);
 sample.copy(origin).addScaledVector(east,x*.001).addScaledVector(south,z*.001).normalize();
 const lat=T.MathUtils.radToDeg(Math.asin(T.MathUtils.clamp(sample.y,-1,1))),lon=T.MathUtils.radToDeg(Math.atan2(-sample.z,sample.x));
 const height=(terrain.groundRadius(lat,lon).km*sample.dot(ray)-ground.km)*1000;
 if(sampled.size>600)sampled.clear();
 sampled.set(key,height);return height;
}
function coords(latitude,longitude){
 lat=T.MathUtils.clamp(latitude,-90,90);lon=wrapLongitude(longitude);
 latInput.value=lat.toFixed(2);lonInput.value=lon.toFixed(2);lodAltitude=-1;basisDirty=true;
}
function readCoords(){
 if(!Number.isFinite(latInput.valueAsNumber)||!Number.isFinite(lonInput.valueAsNumber))return false;
 coords(latInput.valueAsNumber,lonInput.valueAsNumber);return true;
}
latInput.addEventListener("change",readCoords);lonInput.addEventListener("change",readCoords);
$("hadley").onclick=()=>coords(26.13,3.63);
$("far").onclick=()=>coords(-26.13,-176.37);
function paint(){
 $("fly").disabled=loadingModels;
 const landed=state==="landed",outside=state==="outside",orbit=state==="orbit";
 $("settings").setAttribute("aria-busy",String(!orbit));
 for(const el of [latInput,lonInput,$("hadley"),$("far")])el.disabled=!orbit;
 $("status").textContent=({orbit:loadingModels?"Preparo la navetta":"In orbita lunare",launch:party.hasMother()?"Uscita dalla Defender":"Partenza della navetta",descending:"Discesa automatica",landed:"Atterraggio completato",outside:"Pilota in superficie"})[state];
 $("fly").textContent=outside?"Risali a bordo":landed?"Torna in orbita":orbit?"Atterraggio automatico":"Interrompi discesa";
 $("exit").hidden=!landed||!ready;
 $("walk-hints").hidden=!outside;
 $("note").textContent=orbit?(ready?"Le coordinate sono facoltative: puoi atterrare direttamente.":loadingModels?"Caricamento dei modelli locali.":"Modelli locali assenti: puoi provare la discesa, non lo sbarco."):"La Luna non ha un’atmosfera densa: avvicinamento senza scudo termico.";
}
function phase(next){state=next;keys.clear();jump=burst=false;paint();}
$("fly").onclick=()=>{
 if(state==="outside"){phase("landed");return;}
 if(state==="orbit"){
  if(!readCoords()){ $("status").textContent="Inserisci latitudine e longitudine valide.";return; }
  missionClock=0;launchProgress=0;descentProgress=0;
  phase(ready&&!alreadyLaunched?"launch":"descending");
 }else{
  phase("orbit");altitude=2500;missionClock=0;launchProgress=descentProgress=0;lodAltitude=-1;
 }
};
$("exit").onclick=()=>{if(state==="landed"&&ready){party.reset();phase("outside");}};
const editing=el=>/^(INPUT|BUTTON|SELECT|TEXTAREA)$/.test(el?.tagName??"");
addEventListener("keydown",e=>{
 if(state!=="outside"||editing(e.target)||!controlKeys.has(e.code)||e.ctrlKey||e.altKey||e.metaKey)return;
 e.preventDefault();keys.add(e.code);if(!e.repeat){if(e.code==="Space")jump=true;if(e.code.startsWith("Shift"))burst=true;}
});
addEventListener("keyup",e=>keys.delete(e.code));
addEventListener("blur",()=>keys.clear());
document.addEventListener("visibilitychange",()=>{if(document.hidden)keys.clear();});
$("exit").addEventListener("click",()=>canvas.focus());
const pressed=(...xs)=>Number(xs.some(x=>keys.has(x)));
paint();
if(test)window.surfaceDebug=()=>({lat,lon,state,altitude,level:detail.level,count:detail.count,launchProgress,descend:descentProgress,chase:party.viewMetrics(camera.position),elevation:terrain.elevation(lat,lon),ground,clearance:camera.position.clone().add(origin).length()-(ground?.km??0),...party.debug()});
function frame(now){
 const dt=Math.min(test?.18:.065,(now-(last||now))/1000);last=now;
 const width=canvas.clientWidth,height=canvas.clientHeight;
 if(width!==w||height!==h){w=width;h=height;renderer.setSize(w,h,false);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();}
 if(state==="launch"||state==="descending"){
  // A bounded animation clock prevents frame drops / refocusing the tab
  // from skipping ahead in the trajectory.
  missionClock+=dt*1000;
  launchProgress=alreadyLaunched?1:ready?Math.min(1,missionClock/launchMS):0;
  descentProgress=T.MathUtils.clamp((missionClock-(ready&&!alreadyLaunched?launchMS:0))/duration,0,1);
  altitude=descentAltitude(descentProgress);
  if(state==="launch"&&launchProgress===1)phase("descending");
  if(descentProgress===1){altitude=0;phase("landed");}
 }
 if(basisDirty){
  // The finest mesh at the selected point defines the immutable landing
  // datum. Sampling ever-coarser tiles during descent moved the whole ship.
  terrain.update(lat,lon,0);
  ground=terrain.groundRadius(lat,lon);
 }
 if(lodAltitude<0||Math.abs(Math.log((altitude+.1)/(lodAltitude+.1)))>.24){
  detail=terrain.update(lat,lon,altitude);lodAltitude=altitude;
  sampled.clear();
  $("detail").textContent="Dettaglio "+(detail.level+1)+"/5";
 }
 const r=ground.km,l=lon*Math.PI/180;
 direction(lat,lon,ray);
 east.set(-Math.sin(l),0,-Math.cos(l));
 north.crossVectors(ray,east).normalize();
 south.copy(north).negate();
 if(basisDirty){
  basis.makeBasis(east,ray,south);origin.copy(ray).multiplyScalar(r);
  terrain.root.position.copy(origin).negate();terrain.root.updateMatrixWorld(true);
  party.setSite(basis,floor);basisDirty=false;
 }
 pos.copy(ray).multiplyScalar(altitude+.020);
 const down=T.MathUtils.smoothstep(altitude,.05,30);
 camera.position.copy(pos);
 target.copy(pos).addScaledVector(ray,-(.015+.985*down)).addScaledVector(north,1-down);
 camera.up.copy(north).multiplyScalar(down).addScaledVector(ray,1-down).normalize();

 party.draw(altitude,state,launchProgress,descentProgress);
 if(state==="outside"){
  party.tick(dt,{x:pressed("KeyD","ArrowRight")-pressed("KeyA","ArrowLeft"),z:pressed("KeyS","ArrowDown")-pressed("KeyW","ArrowUp"),jump,burst});jump=burst=false;
 }
 if(ready){
  party.view(state,launchProgress,shipCamera,shipAim);
  camera.position.copy(shipCamera);target.copy(shipAim);camera.up.copy(ray);
 }
 camera.lookAt(target);
 sun.position.copy(ray).multiplyScalar(.69).addScaledVector(north,.55).addScaledVector(east,.42);
 renderer.render(scene,camera);
 $("altitude").textContent=altitude>=1?fmt.format(altitude)+" km dal suolo":fmt.format(1000*altitude)+" m dal suolo";
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
