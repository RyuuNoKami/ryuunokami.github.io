import * as T from "three";
import { chartDistance } from "../solar/solar-catalog.js";
import { atlasEntries,buildAtlasSystem,atlasLanguage } from "./atlas-system.js";
const TAU=Math.PI*2,OVER=.0062,AU=149597870.7;
const circle=(radius,y=0)=>Array.from({length:96},(_,i)=>new T.Vector3(radius*Math.cos(TAU*i/96),y,radius*Math.sin(TAU*i/96)));
function sign({button=false,amber=false,compact=false}={}){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
 const resolution=compact?.5:1;
 canvas.width=1024*resolution;canvas.height=96*resolution;ctx.scale(resolution,resolution);
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
 const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false}));
 let previous;
 sprite.setText=text=>{
  if(text===previous)return;
  previous=text;
  ctx.clearRect(0,0,1024,96);ctx.shadowBlur=0;ctx.font="600 48px system-ui";ctx.textBaseline="middle";
  const w=Math.min(1024,Math.ceil(ctx.measureText(text).width)+54);
  const x=(1024-w)/2;
  if(button){
   ctx.fillStyle="#0d2034f0";ctx.strokeStyle="#81b5cf";ctx.lineWidth=3;
   ctx.beginPath();ctx.roundRect(x+2,9,w-4,78,15);ctx.fill();ctx.stroke();
  }
  ctx.fillStyle=amber?"#ffe7b5":"#e6f4ff";ctx.shadowColor="#003351";ctx.shadowBlur=6;
  ctx.fillText(text,x+27,48,w-54);
  // Crop transparent edges so raycasting covers only the painted label.
  texture.repeat.x=w/1024;texture.offset.x=x/1024;texture.needsUpdate=true;
  sprite.userData.baseScale=new T.Vector3(w/600,96/600,1);
  sprite.scale.copy(sprite.userData.baseScale);
 };
 return sprite;
}
export function createBridgeAtlas(asset,world,center,lang="it",{isolated=false}={}){
 const {name,txt}=atlasLanguage(lang),entries=atlasEntries(world);
 const root=new T.Group();root.name="DefenderNavigationProjector";root.position.copy(center);root.visible=false;
 const projection=new T.Group(),hardware=new T.Group(),map=new T.Group(),controls=new T.Group(),labels=new T.Group();
 root.add(hardware,projection);projection.add(map,controls,labels);
 controls.position.set(0,.43,.42);
 controls.renderOrder=12;
 // Keep the original short stand on the visible bridge deck
 // without moving the projection above it.
 const footY=-1.805,postHeight=.71,emitterY=footY+.04+postHeight+.018;
 const beamStart=emitterY+.023,beamEnd=-.09;
 const liftTravel=emitterY+.018-(footY+.039);
 hardware.position.y=-liftTravel;
 projection.visible=false;
 const emitter=new T.Mesh(new T.CylinderGeometry(.16,.22,.036,40),
  new T.MeshStandardMaterial({color:0x172b37,metalness:.65,roughness:.36,emissive:0x126b94,emissiveIntensity:.7}));
 emitter.position.y=emitterY;hardware.add(emitter);
 const pedestal=new T.Mesh(new T.CylinderGeometry(.185,.29,postHeight,32),
  new T.MeshStandardMaterial({color:0x263244,metalness:.73,roughness:.5}));
 pedestal.position.y=footY+.04+postHeight/2;hardware.add(pedestal);
 const foot=new T.Mesh(new T.CylinderGeometry(.31,.35,.08,32),pedestal.material);
 foot.position.y=footY;root.add(foot);
 const rim=new T.LineLoop(new T.BufferGeometry().setFromPoints(circle(.128,beamStart)),
  new T.LineBasicMaterial({color:0xa2efff,toneMapped:false}));
 hardware.add(rim);
 if(isolated){hardware.visible=foot.visible=false;}
 const beamPositions=[];
 for(let i=0;i<16;i++){
  const a=i/16*TAU;
  beamPositions.push(Math.cos(a)*.12,beamStart,Math.sin(a)*.12,Math.cos(a)*.88,beamEnd,Math.sin(a)*.88);
 }
 const beamGeometry=new T.BufferGeometry();
 beamGeometry.setAttribute("position",new T.Float32BufferAttribute(beamPositions,3));
 projection.add(new T.LineSegments(beamGeometry,new T.LineBasicMaterial({
  color:0x61d8ff,transparent:true,opacity:.055,depthWrite:false,toneMapped:false
 })));
 const particleCount=280,particleGeometry=new T.BufferGeometry();
 const seed=Float32Array.from({length:particleCount*3},(_,i)=>{
  const v=Math.sin(i*12.9898+91.713)*43758.5453;return v-Math.floor(v);
 });
 particleGeometry.setAttribute("position",new T.BufferAttribute(seed,3));
 const beamUniforms={elapsed:{value:0},beamStart:{value:beamStart},beamEnd:{value:beamEnd}};
 const particles=new T.Points(particleGeometry,new T.ShaderMaterial({
  uniforms:beamUniforms,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
  vertexShader:`
   #include <common>
   #include <logdepthbuf_pars_vertex>
   uniform float elapsed,beamStart,beamEnd;
   varying float intensity,heat;
   void main(){
    float phase=fract(position.x+elapsed*mix(.19,.42,position.z));
    float angle=position.y*6.2831853;
    float spread=mix(.12,.88,phase)*mix(.50,1.0,position.z);
    vec3 pos=vec3(cos(angle)*spread,mix(beamStart,beamEnd,phase),sin(angle)*spread);
    vec4 eye=modelViewMatrix*vec4(pos,1.);
    gl_Position=projectionMatrix*eye;
    gl_PointSize=clamp(mix(8.,20.,position.z)/max(1.,-eye.z)*projectionMatrix[1][1]*.6,1.4,6.);
    float sweep=.70+.30*cos(phase*37.-elapsed*5.0);
    intensity=smoothstep(0.,.07,phase)*(1.-smoothstep(.80,1.,phase))*sweep;
    heat=position.z;
    #include <logdepthbuf_vertex>
   }`,
  fragmentShader:`
   #include <logdepthbuf_pars_fragment>
   varying float intensity,heat;
   void main(){
    #include <logdepthbuf_fragment>
    float r=2.*length(gl_PointCoord-.5);
    float glow=1.-smoothstep(.12,1.,r);
    vec3 ink=mix(vec3(.12,.60,1.),vec3(.58,.93,1.),heat);
    gl_FragColor=vec4(ink,glow*glow*intensity*mix(.17,.61,heat));
   }`
 }));
 // The input attribute holds seeds; the actual position is generated on GPU.
 particles.frustumCulled=false;projection.add(particles);
 const guide=new T.LineLoop(new T.BufferGeometry().setFromPoints(circle(.94,-.095)),
  new T.LineBasicMaterial({color:0x7dbadc,opacity:.27,transparent:true,toneMapped:false,depthWrite:false}));
 map.add(guide);
 const mapHit=new T.Mesh(new T.BoxGeometry(3.35,.48,3.35),new T.MeshBasicMaterial({visible:false}));
 map.add(mapHit);
 const pickables=[];
 function bind(object,key){object.userData.atlasKey=key;pickables.push(object);return object;}
 bind(emitter,"drag");
 function ui(key,text,x,y,z,button=true){
  const sprite=sign({button});sprite.setText(text);sprite.position.set(x,y,z).sub(controls.position);
  if(key)bind(sprite,key);
  controls.add(sprite);return sprite;
 }
 const question=ui(null,"",0,.53,.42);
 const cancel=ui("cancel",txt("Annulla","Cancel"),-.50,.29,.42);
 const confirm=ui("confirm",txt("Imposta rotta","Plot course"),.36,.29,.42);
 question.visible=cancel.visible=confirm.visible=false;
 let powered=isolated,deployment=isolated?1:0,onDeck=false,built=null,focus=false,selected=null,yaw=0,pitch=0,zoom=OVER,last=null;
 const points=new T.Raycaster(),ndc=new T.Vector2(),tmp=new T.Vector3();
 const labelWorld=new T.Vector3(),viewPoint=new T.Vector3(),projectedPoint=new T.Vector3();
 const labelsInverse=new T.Matrix4();
 const labelRank=b=>b.group==="Stella"?6:b.group==="Pianeta"?5:b.group==="Pianeta nano"?4:b.group==="Luna"?3:2;
 let ranked=[],visibleLabels=[];
 // Visual size tracks projected depth, not the ship's global coordinate or orbit.
 // At normal viewing distance keep the familiar legibility; up close shrink
 // the whole prompt including its spacing and interactive sprite bounds.
 function readableScale(world,camera,reference){
  const depth=-viewPoint.copy(world).applyMatrix4(camera.matrixWorldInverse).z;
  const halfHeight=depth*Math.tan(T.MathUtils.degToRad(camera.fov)*.5);
  return T.MathUtils.clamp(halfHeight/reference,.08,1.18);
 }
 function screenBounds(sprite,camera){
  sprite.getWorldPosition(labelWorld);
  const depth=-viewPoint.copy(labelWorld).applyMatrix4(camera.matrixWorldInverse).z;
  if(depth<=camera.near)return null;
  projectedPoint.copy(labelWorld).project(camera);
  const factor=camera.projectionMatrix.elements[5]/depth;
  const scale=sprite.parent===controls?controls.scale.x:1;
  const x=sprite.scale.x*scale*factor/(2*camera.aspect)+.012;
  const y=sprite.scale.y*scale*factor/2+.011;
  return {x1:projectedPoint.x-x,x2:projectedPoint.x+x,y1:projectedPoint.y-y,y2:projectedPoint.y+y};
 }
 function layoutLabels(camera,k){
  visibleLabels=[];
  labelsInverse.copy(labels.matrixWorld).invert();
  const busy=[question,cancel,confirm].filter(s=>s.visible).map(s=>screenBounds(s,camera)).filter(Boolean);
  for(const item of ranked){
   const label=item.label;
   label.visible=false;
   label.position.setFromMatrixPosition(item.world.matrixWorld).applyMatrix4(labelsInverse);
   label.position.y+=Math.max(.055,Math.min(.24,item.body.radius*k+.047));
   labelWorld.copy(label.position).applyMatrix4(labels.matrixWorld);
   label.scale.copy(label.userData.baseScale).multiplyScalar(.69*readableScale(labelWorld,camera,2.4));
   if(visibleLabels.length>=12)continue;
   const box=screenBounds(label,camera);
   if(!box||box.x1<-.96||box.x2>.96||box.y1<-.93||box.y2>.93||
      busy.some(other=>box.x1<other.x2&&box.x2>other.x1&&box.y1<other.y2&&box.y2>other.y1))continue;
   label.visible=true;busy.push(box);visibleLabels.push(item.body.id);
  }
 }
 const routeGeom=new T.BufferGeometry();
 const line=new T.Line(routeGeom,new T.LineDashedMaterial({color:0xffbb60,dashSize:.078,gapSize:.044,
   transparent:true,opacity:.94,toneMapped:false,depthWrite:false}));map.add(line);line.visible=false;
 const shipMarker=new T.Mesh(new T.ConeGeometry(.035,.12,4),new T.MeshBasicMaterial({color:0x7adfff,toneMapped:false}));
 map.add(shipMarker);
 const mainLight=new T.PointLight(0xffe6c6,5.7,3.4,2);root.add(mainLight);mainLight.position.set(-.35,.76,.53);
 const pickSphere=new T.SphereGeometry(1,12,8),emptyMat=new T.MeshBasicMaterial({visible:false});
 function init(){
  built=buildAtlasSystem(asset,world);map.add(built.systems);built.systems.add(built.cloud);built.systems.scale.setScalar(OVER);
  built.cloud.scale.setScalar(.68);built.cloud.material.opacity=.13;
  for(const item of built.objects){
   item.target=bind(new T.Mesh(pickSphere,emptyMat),"body:"+item.body.id);item.world.add(item.target);
   item.label=sign({compact:true});item.label.setText(name(item.body));labels.add(item.label);
  }
  ranked=built.objects.slice().sort((a,b)=>labelRank(b.body)-labelRank(a.body));
 }
 function overviewView(){selected=null;yaw=pitch=0;zoom=OVER;}
 function step(dir){
  if(!built?.objects.length)return;
  const rows=built.objects,i=rows.findIndex(e=>e.body===selected);
  selected=rows[(i<0?(dir<0?rows.length-1:0):i+dir+rows.length)%rows.length].body;
 }
 function setFocus(value){focus=value;if(!value)overviewView();}
 function act(key){
  if(key==="cancel"){selected=null;return null;}
  if(key==="confirm"){
   const id=selected?.id;selected=null;return id||null;
  }
  if(key?.startsWith("body:"))selected=world.byId.get(key.slice(5))||null;
  return null;
 }
 function keyboard(code,key){
  if(code==="Escape"){if(selected)selected=null;else setFocus(false);return null;}
  if(code==="Enter")return act("confirm");
  if(code==="ArrowLeft"||code==="ArrowRight")step(code==="ArrowLeft"?-1:1);
  if(key==="+"||key==="=")scale(-.25);
  if(key==="-")scale(.25);
  return null;
 }
 function position(km){
  const n=Math.hypot(...km),factor=n?chartDistance(n/AU)/n:0;
  // Flight and catalogue share Three.js axes.
  return new T.Vector3(...km).multiplyScalar(factor).multiplyScalar(built.systems.scale.x);
 }
 function scale(delta){zoom=T.MathUtils.clamp(zoom*Math.exp(-delta),.0032,.009);}
 function togglePower(){
  powered=!powered;
  return powered;
 }
 function update({visible,ship,camera,dt,reduced,touchPrompt=false}){
  onDeck=visible;
  // The collar stays flush while the emitter and post telescope underneath.
  // Never connect the particle beam to a moving (or seated) projector.
  const goal=Number(isolated||onDeck);
  deployment=reduced?goal:T.MathUtils.clamp(deployment+Math.max(0,dt)*(goal?1:-1)/.61,0,1);
  hardware.position.y=-liftTravel*(1-T.MathUtils.smootherstep(deployment,0,1));
  root.visible=isolated?onDeck:true;
  projection.visible=onDeck&&powered&&deployment>=1;
  const lit=projection.visible;
  rim.material.color.setHex(lit?0xa2efff:0x38596b);
  emitter.material.emissiveIntensity=lit?.70:.12;
  if(!lit){
   question.visible=cancel.visible=confirm.visible=false;
   beamUniforms.elapsed.value=0;visibleLabels=[];
   root.updateWorldMatrix(true,true);return;
  }
  if(!reduced)beamUniforms.elapsed.value+=dt;
  if(!built)init();
  last=ship;
  const easing=reduced?1:1-Math.exp(-dt*12);
  const k=T.MathUtils.lerp(built.systems.scale.x,zoom,easing);
  built.systems.scale.setScalar(k);
  // The atlas rests level in the projector's XZ plane, regardless of ship attitude.
  map.rotation.set(pitch,yaw,0,"YXZ");
  built.update();
  for(const item of built.objects){
   item.target.scale.setScalar(Math.max(item.body.radius,.048/k));
  }
  for(const [index,belt] of built.belts.entries())belt.material.size=(index===0?.27:.26)*k;
  built.cloud.visible=true;
  built.cloud.material.size=1.04*k;
  question.visible=cancel.visible=confirm.visible=Boolean(selected)&&!touchPrompt;
  if(selected)question.setText(txt("Rotta verso ","Set course for ")+name(selected)+"?");
  const flight=position(ship);
  shipMarker.visible=flight.length()<1.77;shipMarker.position.copy(flight).add(new T.Vector3(0,.045,0));
  line.visible=confirm.visible&&shipMarker.visible;
  if(line.visible){
   const end=new T.Vector3(...selected.position).multiplyScalar(k);
   const midpoint=shipMarker.position.clone().lerp(end,.5);midpoint.y+=.21;
   routeGeom.setFromPoints(new T.QuadraticBezierCurve3(shipMarker.position,midpoint,end).getPoints(16));
   line.computeLineDistances();
  }
  root.updateWorldMatrix(true,true);
  camera.updateMatrixWorld();
  controls.getWorldPosition(tmp);
  controls.scale.setScalar(readableScale(tmp,camera,2.4));
  layoutLabels(camera,k);
 }
 function canPickObject(object){
  if(!projection.visible)return false;
  return object.visible&&object.parent?.visible;
 }
 function hit(canvas,camera,x,y){
  if(!projection.visible)return null;
  const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return null;
  ndc.set((x-r.left)*2/r.width-1,1-(y-r.top)*2/r.height);points.setFromCamera(ndc,camera);
  const hits=points.intersectObjects(pickables.filter(canPickObject),false);
  // Prefer the nearest apparent center for overlapping miniature planets;
  // the larger Sun must not intercept every nearby miniature.
  const projected=hits.filter(a=>a.distance<=10);
  const control=projected.find(a=>!a.object.userData.atlasKey.startsWith("body:")&&a.object!==emitter);
  const bodyHit=projected.filter(a=>a.object.userData.atlasKey.startsWith("body:"))
   .map(hit=>{hit.object.getWorldPosition(tmp).project(camera);return {hit,d:(tmp.x-ndc.x)**2*r.width**2+(tmp.y-ndc.y)**2*r.height**2};})
   .sort((a,b)=>a.d-b.d)[0]?.hit;
  const result=control||bodyHit||projected[0];
  return result?result.object.userData.atlasKey:
   points.intersectObject(mapHit,false).some(x=>x.distance<=10)?"drag":null;
 }
 function screenPoint(canvas,camera,key){
  const object=pickables.find(o=>o.userData.atlasKey===key&&canPickObject(o));
  if(!object)return null;
  object.getWorldPosition(tmp).project(camera);
  const r=canvas.getBoundingClientRect();
  return [r.left+(tmp.x+1)*r.width/2,r.top+(1-tmp.y)*r.height/2];
 }
 return {root,update,hit,screenPoint,act,keyboard,setFocus,togglePower,get focused(){return focus;},get powered(){return powered;},get selection(){return selected?name(selected):null;},
  baseLocalPoint(target){return target.copy(emitter.position).add(hardware.position).add(root.position);},
  orbit(dx,dy){yaw-=dx*.009;pitch=T.MathUtils.clamp(pitch+dy*.008,-.36,.80);},scale,
  state(){return {focus,powered,projectionVisible:projection.visible,visible:onDeck,
   baseVisible:root.visible&&!isolated,baseDeployment:deployment,emitterY:root.position.y+hardware.position.y+emitterY,
   anchor:root.position.toArray(),baseHeight:emitterY-footY+.058,particleCount,beamTime:beamUniforms.elapsed.value,
   controls:controls.children.filter(c=>c.visible&&c.userData.atlasKey).map(c=>c.userData.atlasKey),
   selected:selected?.id??null,selectedName:selected?.name??null,yaw,pitch,zoom,
   labels:visibleLabels.slice(),promptScale:controls.scale.x,
   bodies:entries.map(e=>e.group==="Regione"?e.name:e.body?.id||e.name),count:entries.length,
   visibleObjects:built?.objects.filter(e=>e.world.visible).length??0,confirm:confirm.visible,ship:last?.slice()};}};
}
