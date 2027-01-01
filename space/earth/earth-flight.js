import * as T from "three";
import { loadSceneAsset,packagedSpace } from "../assets/scene-assets.js";
import { shuttleLengthMetres } from "../ship/defender-shuttle.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {ellipsoid,ease,localElevation,napoliFlight} from "./earth-data.js";
import {makeNapoliBuildings} from "./earth-buildings.js";
import {makeNapoliTerrain,planetMesh} from "./earth-terrain.js";
import {createEarthLanding,earthLandingRoute,inspectEarthLandingSite,napoliLandingSite} from "./earth-landing.js";

const $=id=>document.getElementById(id),canvas=$("flight"),params=new URLSearchParams(location.search),test=params.has("test");
const landingMode=params.get("from")==="hangar",lang=params.get("lang")==="en"?"en":"it";
const copy=lang==="en"?
 {flight:"← Back to flight",landing:"Gulf of Naples landing",start:"Pause",resume:"Resume descent",repeat:"Replay landing",
  aboard:"Board the shuttle",leave:"Disembark",ready:"Landing complete",outside:"Pilot on the ground",preparing:"Preparing the landing",
  orbital:"Orbital approach",entry:"Atmospheric entry",approach:"Final approach",pause:"Descent paused",noSite:"Landing site unavailable.",
  onFoot:"WASD / arrows to walk · Space to jump · Shift to dash",groundNote:"Automatic landing at the measured Naples site. Height above terrain.",
  noPilot:"Descent preview. Local shuttle and pilot models are required to walk."}:
 {flight:"← Torna al volo",landing:"Atterraggio nel Golfo di Napoli",start:"Pausa",resume:"Riprendi la discesa",repeat:"Ripeti l’atterraggio",
  aboard:"Risali a bordo",leave:"Sbarca",ready:"Atterraggio completato",outside:"Pilota in superficie",preparing:"Preparo l’atterraggio",
  orbital:"Avvicinamento orbitale",entry:"Ingresso in atmosfera",approach:"Avvicinamento finale",pause:"Discesa in pausa",noSite:"Punto di atterraggio non disponibile.",
  onFoot:"WASD / frecce per camminare · Spazio per saltare · Shift per lo scatto",groundNote:"Atterraggio automatico nel punto verificato di Napoli. Quota dal terreno.",
  noPilot:"Anteprima della discesa. Per sbarcare servono i modelli locali di navetta e pilota."};
if(landingMode){
 document.documentElement.lang=lang;
 $("earth-title").textContent=copy.landing;
 $("earth-back").textContent=copy.flight;$("earth-back").href="./?lang="+lang;
 $("phase").textContent=copy.preparing;$("earth-note").textContent=copy.groundNote;
 $("disembark").textContent=copy.leave;$("earth-walk-hint").textContent=copy.onFoot;
 canvas.setAttribute("aria-label",copy.landing);
 if(lang==="en"){$("earth-height-label").textContent="ALTITUDE";$("earth-detail-label").textContent="DETAIL";}
}
const renderer=new T.WebGLRenderer({canvas,antialias:true,logarithmicDepthBuffer:true});
const small=matchMedia("(max-width:680px)").matches;
renderer.setPixelRatio(Math.min(devicePixelRatio,small?1.25:1.55));
renderer.toneMapping=T.NoToneMapping;
renderer.autoClear=false;
const scene=new T.Scene(),skyScene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.00014,85000);
const night=new T.Color(0x040914),airColor=new T.Color().setRGB(.43,.62,.75);
renderer.setClearColor(night,1);
scene.fog=new T.FogExp2(airColor,0);
const center=new T.Vector3(),world=new T.Vector3(),up=new T.Vector3(),east=new T.Vector3(),north=new T.Vector3();
const heading=new T.Vector3(),forward=new T.Vector3(),aim=new T.Vector3(),tmp=new T.Vector3(),offset=new T.Vector3();
const orientation=new T.Matrix4(),rad=Math.PI/180;
const anchor=ellipsoid(40.75,14.33);
center.fromArray(anchor).negate();
const sunshine=new T.Vector3(.80,.23,.55).normalize();
const sun=new T.DirectionalLight(0xfff1de,1.48);sun.position.copy(sunshine).multiplyScalar(15);
scene.add(sun,new T.HemisphereLight(0xd2ebff,0x354968,1.18));

const assets=new URL("../assets/earth/",import.meta.url);
const request=async file=>{
 const r=await fetch(new URL(file,assets));
 if(!r.ok)throw Error(file+" non disponibile: "+r.status);
 return r;
};
const loadTexture=()=>new T.TextureLoader();
function map(texture){
 texture.colorSpace=T.SRGBColorSpace;
 texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 return texture;
}
const isLocal=/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const loader=new GLTFLoader();
const ship=new T.Group();scene.add(ship);
let hasShuttle=false;
const controls=new Set(["KeyW","KeyS","KeyD","KeyA","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space","ShiftLeft","ShiftRight"]);
function addShuttle({scene:mesh}){
 mesh.updateMatrixWorld(true);
 const b=new T.Box3().setFromObject(mesh),c=b.getCenter(new T.Vector3()),d=b.getSize(new T.Vector3());
 // Recognisable Terra–Luna shuttle, metres converted to km.
 mesh.scale.multiplyScalar((.001*shuttleLengthMetres)/d.z);
 mesh.position.copy(c).multiplyScalar(-(.001*shuttleLengthMetres)/d.z);
 ship.add(mesh);hasShuttle=true;
}
function makeLimb(){
 const g=new T.SphereGeometry(6430,128,64);
 g.scale(1,6356.752/6378.137,1);
 const m=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,
  uniforms:{earthCenter:{value:center},sunDirection:{value:sunshine},fade:{value:1}},
  vertexShader:`varying vec3 worldPos;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main(){ vec4 w=modelMatrix*vec4(position,1.0); worldPos=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
  #include <logdepthbuf_vertex>
  }`,
  fragmentShader:`uniform vec3 earthCenter; uniform vec3 sunDirection; uniform float fade; varying vec3 worldPos;
  #include <logdepthbuf_pars_fragment>
  void main(){
   #include <logdepthbuf_fragment>
   vec3 n=normalize(worldPos-earthCenter); vec3 ray=normalize(cameraPosition-worldPos);
   float rim=pow(1.0-abs(dot(n,ray)),4.0);
   float day=smoothstep(-.23,.58,dot(n,sunDirection));
   gl_FragColor=vec4(vec3(.12,.48,1.)*day,rim*.92*fade);
   #include <colorspace_fragment>
  }`
 });
 const mesh=new T.Mesh(g,m);mesh.position.copy(center);mesh.renderOrder=5;scene.add(mesh);return mesh;
}
function skyDome(){
 const material=new T.ShaderMaterial({
  transparent:true,depthTest:false,depthWrite:false,side:T.BackSide,
  uniforms:{skyUp:{value:up},sunDirection:{value:sunshine},visibility:{value:0}},
  vertexShader:`varying vec3 viewDir;
  void main(){viewDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`uniform float visibility; uniform vec3 skyUp; uniform vec3 sunDirection; varying vec3 viewDir;
  void main(){
   float elev=clamp(dot(normalize(viewDir),skyUp),0.,1.);
   vec3 zenith=vec3(.061,.21,.46),horizon=vec3(.43,.62,.75);
   float glow=pow(max(0.,dot(normalize(viewDir),sunDirection)),8.);
   gl_FragColor=vec4(mix(horizon,zenith,smoothstep(0.,.62,elev))+glow*vec3(.25,.15,.06),visibility);
   #include <colorspace_fragment>
  }`
 });
 const sky=new T.Mesh(new T.SphereGeometry(60000,40,20),material);
 sky.frustumCulled=false;skyScene.add(sky);return sky;
}
function stars(){
 const rng=(()=>{let s=4343;return()=>((s=(s*1664525+1013904223)>>>0)/4294967296);})();
 const positions=[];
 for(let i=0;i<1300;i++){
  const y=2*rng()-1,a=rng()*Math.PI*2,f=Math.sqrt(1-y*y);
  positions.push(50000*f*Math.cos(a),50000*y,50000*f*Math.sin(a));
 }
 const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 const obj=new T.Points(geo,new T.PointsMaterial({color:0xafc8eb,size:1.25,sizeAttenuation:false,opacity:.61,transparent:true,depthWrite:false,fog:false}));
 scene.add(obj);return obj;
}

async function setup(){
 const textures=loadTexture();
 const [spec,dem,globe,aerial,ocean]=await Promise.all([
  request("napoli.json").then(r=>r.json()),
  request("napoli-dem.i16").then(r=>r.arrayBuffer()),
  textures.loadAsync("../experiments/terra-luna/earth.jpg"),
  textures.loadAsync(new URL("napoli-sentinel.jpg",assets).href),
  textures.loadAsync(new URL("napoli-sea.png",assets).href),
 ]);
 if((isLocal||packagedSpace)&&!landingMode)await loadSceneAsset(loader,"shuttle",new URL("../../private-assets/terra-luna/ship-hull.glb",import.meta.url)).then(addShuttle).catch(()=>{});
 map(globe);map(aerial);
 const elevation=localElevation(spec,dem);
 const earth=planetMesh(globe);earth.position.copy(center);scene.add(earth);
 const terrain=makeNapoliTerrain({spec,elevation,anchor,baseMap:globe,regionalMap:aerial,seaMap:ocean});
 scene.add(terrain.root);
 let city=null,buildingTile=null;
 const cityReady=request("napoli-buildings.json").then(r=>r.json()).then(tile=>{
  buildingTile=tile;
  city=makeNapoliBuildings(tile,anchor,terrain.heightAt,{lite:small});
  scene.add(city.mesh);
  $("credit-city").hidden=false;
 }).catch(error=>console.warn("Dettaglio urbano non disponibile:",error.message));
 const limb=makeLimb(),field=stars(),sky=skyDome();
 const number=new Intl.NumberFormat(landingMode?lang:"it-IT",{maximumFractionDigits:1});
 let state="idle",progress=0,last=null,w=0,h=0,phase="",detail=0,landing=null,landingSite=null;
 const keys=new Set();let jump=false,burst=false;
 function resetKeys(){keys.clear();jump=burst=false;}
 function pressed(...codes){return Number(codes.some(code=>keys.has(code)));}
 const walk=()=>{
  const move={x:pressed("KeyD","ArrowRight")-pressed("KeyA","ArrowLeft"),z:pressed("KeyS","ArrowDown")-pressed("KeyW","ArrowUp"),jump,burst};
  jump=burst=false;return move;
 };
 function change(next){
  state=next;resetKeys();
  $("start").textContent=next==="outside"?copy.aboard:next==="landed"?copy.repeat:
   next==="paused"?copy.resume:copy.start;
  $("disembark").hidden=next!=="landed"||!landing?.ready;
  $("earth-walk-hint").hidden=next!=="outside";
 }
 if(landingMode){
  await cityReady;
  // Texture rows are north → south; zero denotes dry land.
  const source=ocean.image,check=document.createElement("canvas");
  check.width=source.width;check.height=source.height;
  const ctx=check.getContext("2d",{willReadFrequently:true});ctx.drawImage(source,0,0);
  const rgba=ctx.getImageData(0,0,check.width,check.height).data;
  const isSea=(lat,lon)=>{
   const x=Math.round((lon-spec.west)/(spec.east-spec.west)*(check.width-1));
   const y=Math.round((spec.north-lat)/(spec.north-spec.south)*(check.height-1));
   return rgba[4*(y*check.width+x)]>=128;
  };
  const metrics=inspectEarthLandingSite(napoliLandingSite,spec,elevation,isSea,buildingTile);
  if(!metrics){$("phase").textContent=copy.noSite;return;}
  landingSite={...napoliLandingSite,...metrics};
  landing=createEarthLanding({scene,center,terrain});
  await landing.loaded;
  if(!landing.ready)$("earth-note").textContent=copy.noPilot;
  change("landing");
  canvas.tabIndex=-1;
  addEventListener("keydown",event=>{
   if(state!=="outside"||!controls.has(event.code)||event.ctrlKey||event.metaKey||event.altKey||
    /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(event.target?.tagName??""))return;
   event.preventDefault();keys.add(event.code);
   if(!event.repeat){if(event.code==="Space")jump=true;if(event.code.startsWith("Shift"))burst=true;}
  });
  addEventListener("keyup",event=>keys.delete(event.code));
  addEventListener("blur",resetKeys);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)resetKeys();});
  $("disembark").onclick=()=>{
   if(state==="landed"&&landing.ready){landing.reset();change("outside");canvas.focus({preventScroll:true});}
  };
 }else if(test)await cityReady;
 const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
 const duration=landingMode?(test?6:reduced?14:28):test?4.8:reduced?17:36;
 $("start").disabled=false;
 $("start").onclick=()=>{
  if(landingMode){
   if(state==="outside"){change("landed");return;}
   if(state==="landing"){change("paused");return;}
   if(state==="landed")progress=0;
   change("landing");return;
  }
  if(state==="running"){$("start").textContent="Riprendi la discesa";state="paused";return;}
  if(state==="done")progress=0;
  $("start").textContent="Pausa";state="running";
 };
 function frame(now){
  const dt=last===null?0:Math.min(.10,(now-last)/1000);last=now;
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(width!==w||height!==h){w=width;h=height;renderer.setSize(w,h,false);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();}
  if(state==="running"||state==="landing"){
   progress=Math.min(1,progress+dt/duration);
   if(progress===1){
    if(landingMode)change("landed");
    else{state="done";$("start").textContent="Ripeti la discesa";}
   }
  }
  const route=landingMode?earthLandingRoute(progress):napoliFlight(progress);
  const {lat,lon,alt,bearing,dip}=route, phi=lat*rad,lambda=lon*rad,d=dip*rad,b=bearing*rad;
  const lod=terrain.update(alt,dt), urban=city?.update(alt);detail=lod.level;
  world.fromArray(ellipsoid(lat,lon,alt)).add(center);
  up.set(Math.cos(phi)*Math.cos(lambda),Math.sin(phi),-Math.cos(phi)*Math.sin(lambda));
  east.set(-Math.sin(lambda),0,-Math.cos(lambda));north.crossVectors(up,east).normalize();
  heading.copy(north).multiplyScalar(Math.cos(b)).addScaledVector(east,Math.sin(b));
  forward.copy(heading).multiplyScalar(Math.cos(d)).addScaledVector(up,-Math.sin(d));
  aim.copy(world).addScaledVector(forward,1);
  orientation.lookAt(aim,world,up);
  ship.position.copy(world);ship.quaternion.setFromRotationMatrix(orientation);
  offset.set(0,.009,-.038).applyQuaternion(ship.quaternion);
  camera.position.copy(world).add(offset);
  tmp.set(0,.004,.040).applyQuaternion(ship.quaternion);
  camera.up.copy(up);camera.lookAt(world.clone().add(tmp));
  if(landing){
   const landingPhase=state==="outside"?"outside":state==="landed"?"landed":"descending";
   landing.update(route,landingPhase,progress,dt,walk());
   landing.view(camera,landingPhase);
  }
  const atmospheric=1-ease((alt-2)/88);
  sky.position.copy(camera.position);sky.material.uniforms.visibility.value=atmospheric;
  scene.fog.color.copy(night).lerp(airColor,atmospheric);
  scene.fog.density=atmospheric*(.0048+.057*(1-ease((alt-.35)/7)));
  limb.visible=alt>=57;limb.material.uniforms.fade.value=ease((alt-57)/68);
  field.visible=alt>55;field.material.opacity=.61*ease((alt-55)/120);
  renderer.clear();
  if(atmospheric>.001)renderer.render(skyScene,camera);
  renderer.render(scene,camera);

  const status=landingMode?(state==="landed"?copy.ready:state==="outside"?copy.outside:state==="paused"?copy.pause:
   alt>270?copy.orbital:alt>25?copy.entry:copy.approach):state==="done"?"Sorvolo del lungomare":state==="paused"?"Discesa in pausa":alt>350?"Vista orbitale":alt>45?"Ingresso in atmosfera":alt>11?"Discesa sull’Italia":"Avvicinamento alla costa";
  if(phase!==status){phase=status;$("phase").textContent=status;}
  $("height").textContent=alt>=1?number.format(alt)+" km":Math.round(alt*1000)+" m";
  $("lod").textContent=alt>380?"Globo":urban?.visibility>.91?"Città · 3D":detail>=4?"Costa · L5":"Regione · L"+(detail+1);
  $("progress").style.transform="scaleX("+progress+")";
  if(test)window.earthDebug={state,progress,alt,lat,lon,lod,shuttle:landing?.ready??hasShuttle,
    rearM:landing?.ready?landing.behind(camera).behindM:camera.position.clone().sub(world).applyQuaternion(ship.quaternion.clone().invert()).z*-1000,
    party:landing?.debug()??null,landingSite,
    city:urban,shoreKm:elevation(40.8204,14.2396),summitKm:elevation(40.8225,14.42917),seaKm:elevation(40.699,14.256),triangles:renderer.info.render.triangles};
  requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
}
setup().catch(e=>{$("phase").textContent="Preparazione della scena non riuscita";console.error(e);});
