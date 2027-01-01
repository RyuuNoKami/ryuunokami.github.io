import * as T from "three";
import { AU_KM } from "./physical-flight.js";
import { sceneAxes } from "../solar/solar-motion.js";

const clamp=T.MathUtils.clamp;
const smooth=T.MathUtils.smootherstep;
const priority=body=>body.id==="sun"?0:body.group==="Pianeta"?1:body.group==="Pianeta nano"?2:body.group==="Sonda"?3:4;

// This camera operates in the flight renderer's ship-relative kilometre frame.
// It neither stops the simulation nor moves any of the ephemeris positions.
export function createOrbitalOverview(canvas,scene,planets,center,lang,motion){
 const doc=canvas.ownerDocument;
 const guide=new T.Group();scene.add(guide);guide.visible=false;
 const orbitMaterial=new T.LineBasicMaterial({color:0x538eb3,transparent:true,opacity:0,depthWrite:false});
 const tracks=new Map();
 for(const p of planets){
  if(p.body.id==="sun"||p.body.group==="Luna")continue;
  const points=motion?.track(p.body.id,{max:401}).map(x=>new T.Vector3(...sceneAxes(x)));
  if(!points?.length)continue;
  // Do not close a path beyond the dates covered by Horizons.
  const path=new T.Line(new T.BufferGeometry().setFromPoints(points),orbitMaterial);
  tracks.set(p.body.id,{path,always:p.body.group==="Pianeta"});
  guide.add(path);
 }
 const routeGeometry=new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]);
 const routeGuide=new T.Line(routeGeometry,new T.LineBasicMaterial({color:0x8ddcec,transparent:true,opacity:.72,depthWrite:false}));
 guide.add(routeGuide);routeGuide.frustumCulled=false;routeGuide.visible=false;
 const root=doc.createElement("div");root.className="orbital-overlay";root.hidden=true;
 canvas.parentNode.append(root);
 const timeline=doc.createElement("div");timeline.className="orbital-timeline";timeline.hidden=true;
 const play=doc.createElement("button"),resetTime=doc.createElement("button"),date=doc.createElement("time");
 play.type=resetTime.type="button";resetTime.textContent=lang==="it"?"Ora di bordo":"Ship time";
 const speed=doc.createElement("select");
 speed.setAttribute("aria-label",lang==="it"?"Velocità anteprima":"Preview speed");
 for(const [rate,it,en] of [[3600,"1 ora/s","1 hour/s"],[86400,"1 giorno/s","1 day/s"],[864000,"10 giorni/s","10 days/s"]]){
  const option=doc.createElement("option");option.value=String(rate);option.textContent=lang==="it"?it:en;speed.append(option);
 }
 speed.value="86400";
 timeline.append(date,play,resetTime,speed);root.append(timeline);
 let offset=0,playing=false,previewTime=null,lastLiveTime=null;
 play.addEventListener("click",()=>{playing=!playing;});
 resetTime.addEventListener("click",()=>{offset=0;playing=false;});
 const ship=doc.createElement("span");ship.className="orbital-ship-marker";
 ship.textContent="◇ Defender";ship.hidden=true;root.append(ship);
 const nodes=new Map();
 for(const {body} of planets){
  const n=doc.createElement("button");n.type="button";n.className="orbital-name";
  n.textContent=body.label;n.hidden=true;
  n.addEventListener("click",()=>{act("body:"+body.id);canvas.focus({preventScroll:true});onChanged();});
  root.append(n);nodes.set(body.id,n);
 }
 const prompt=doc.createElement("div");prompt.className="orbital-course";prompt.hidden=true;
 const question=doc.createElement("strong");question.setAttribute("role","status");prompt.append(question);
 const cancel=doc.createElement("button"),confirm=doc.createElement("button");
 cancel.type=confirm.type="button";confirm.className="primary";
 cancel.textContent=lang==="it"?"Annulla":"Cancel";confirm.textContent=lang==="it"?"Imposta rotta":"Set course";
 prompt.append(cancel,confirm);root.append(prompt);
 let targetOpen=false,progress=0,focus=false,selected=null,yaw=.44,pitch=.98,zoom=1,actualZoom=1,cameraDistance=0;
 let width=0,height=0,hitPoints=[],labelBoxes=[],labels=[],lastShip=null;
 let onConfirm=()=>{},onChanged=()=>{};
 const viewCenter=new T.Vector3(),desiredCenter=center.clone(),activeCenter=center.clone(),
  overviewPosition=new T.Vector3(),flightPosition=new T.Vector3(),up=new T.Vector3(0,1,0),shipUp=new T.Vector3(),shipCenter=new T.Vector3(),
  launchAxis=new T.Vector3(),chartAxis=new T.Vector3(),pathAxis=new T.Vector3(),axisTurn=new T.Quaternion(),
  lookMatrix=new T.Matrix4(),shipFacing=new T.Quaternion(),chartFacing=new T.Quaternion(),tmp=new T.Vector3(),
  projected=new T.Vector3(),viewSpace=new T.Vector3(),shipScreen=new T.Vector3();
 const sorted=planets.slice().sort((a,b)=>priority(a.body)-priority(b.body));
 const maxLog=Math.log(235*AU_KM);
 function setFocus(value){
  focus=value;
  if(!focus)select(null);
 }
 function setMode(open){
  if(open&&progress===0){
   yaw=.44;pitch=.98;zoom=actualZoom=1;
   activeCenter.copy(center);desiredCenter.copy(center);offset=0;playing=false;
  }
  targetOpen=open;setFocus(open);
  if(!open){root.inert=true;playing=false;}
 }
 function select(value){
  selected=value;
  if(selected){
   confirm.disabled=selected.body.ephemerisAvailable===false;
   question.textContent=confirm.disabled?(lang==="it"?"Posizione non disponibile all'ora di bordo":"Position unavailable at ship time"):
    (lang==="it"?"Rotta verso ":"Set course for ")+selected.body.label+"?";
  }
  prompt.hidden=!selected;
 }
 function act(key){
  if(key==="confirm"&&selected&&selected.body.ephemerisAvailable!==false){const id=selected.body.id;select(null);return id;}
  if(key==="cancel"||key==="drag"){select(null);return null;}
  if(key.startsWith("body:"))select(planets.find(p=>p.body.id===key.slice(5))??null);
  return null;
 }
 confirm.addEventListener("click",()=>{const id=act("confirm");if(id)onConfirm(id);});
 cancel.addEventListener("click",()=>{act("cancel");canvas.focus({preventScroll:true});onChanged();});
 function keyboard(code){
  if(code==="Escape"){if(selected){select(null);return null;}setFocus(false);return null;}
  if(code==="Enter")return selected?act("confirm"):null;
  if(code==="ArrowLeft"||code==="ArrowRight"){
   const onscreen=new Set(hitPoints.map(p=>p.unit));
   const choices=onscreen.size?sorted.filter(p=>onscreen.has(p)):sorted;
   const index=choices.indexOf(selected);
   const next=choices[index<0?(code==="ArrowLeft"?choices.length-1:0):(index+(code==="ArrowLeft"?-1:1)+choices.length)%choices.length];
   if(next)select(next);
  }
  if(code==="Equal"||code==="NumpadAdd")scale(-.25);
  if(code==="Minus"||code==="NumpadSubtract")scale(.25);
  return null;
 }
 function scale(delta){
  const newZoom=clamp(zoom*Math.exp(delta*.94),.000005,4.2);
  if(newZoom===zoom)return;
  zoom=newZoom;
  if(delta<0&&selected)desiredCenter.copy(selected.center);
  else if(delta>0&&zoom>=.55)desiredCenter.copy(center);
 }
 function step(camera,origin,dt,reduced,w,h,liveTime){
  const desired=Number(targetOpen);
  progress=reduced?desired:clamp(progress+(targetOpen?dt/2.75:-dt/2.45),0,1);
  width=w;height=h;
  lastShip=origin.toArray();
  timeline.hidden=!motion||!targetOpen||progress<.95;
  const canPreview=motion&&Number.isFinite(liveTime);
  if(canPreview){
   if(progress===0){offset=0;playing=false;}
   const liveStep=lastLiveTime==null?0:Math.max(0,liveTime-lastLiveTime);
   lastLiveTime=liveTime;
   if(playing&&targetOpen&&progress>=.95){
    offset=Math.min(motion.end-liveTime,offset+(Number(speed.value)-1)*liveStep);
    if(liveTime+offset>=motion.end)playing=false;
   }
   const seconds=motion.time(liveTime+offset*smooth(progress,.67,.95));
   previewTime=seconds;
   const state=offset!==0&&progress>.67?motion.sample(seconds):null;
   for(const unit of planets){
    const sample=state?.[unit.body.id];
    unit.center.fromArray(sample?sceneAxes(sample.positionKm):unit.body.position);
    unit.chartAxes=sample?.axes??null;
    unit.chartAvailable=sample?.available??(unit.body.ephemerisAvailable!==false);
   }
   if(!timeline.hidden){
    const stamp=new Date(seconds*1000).toISOString();
    const text=stamp.slice(0,10)+" "+stamp.slice(11,16)+" UTC";
    if(date.textContent!==text){date.textContent=text;date.dateTime=stamp;}
    const label=playing?(lang==="it"?"Pausa":"Pause"):(lang==="it"?"▶ Avvia":"▶ Play");
    if(play.textContent!==label)play.textContent=label;
    play.setAttribute("aria-pressed",String(playing));
    resetTime.disabled=offset===0&&!playing;
   }
  }else for(const unit of planets)unit.center.fromArray(unit.body.position);
  if(progress<=0){
   cameraDistance=camera.position.length();root.hidden=true;guide.visible=false;
   for(const p of planets)p.world.scale.setScalar(1);
   return;
  }
  const normalized=smooth(progress,0,1);
  actualZoom=reduced?zoom:Math.exp(T.MathUtils.lerp(Math.log(actualZoom),Math.log(zoom),1-Math.exp(-dt*11)));
  if(selected&&zoom<.35)desiredCenter.copy(selected.center);
  activeCenter.lerp(desiredCenter,reduced?1:1-Math.exp(-dt*7));
  const size=clamp(58*AU_KM*Math.max(1,.95/(w/h))*actualZoom,350,Math.exp(maxLog));
  orbitMaterial.opacity=.46*smooth(progress,.54,.95);
  viewCenter.copy(activeCenter).sub(origin);
  const cp=Math.cos(pitch);
  overviewPosition.set(Math.sin(yaw)*cp,Math.sin(pitch),Math.cos(yaw)*cp).multiplyScalar(size).add(viewCenter);
  flightPosition.copy(camera.position);
  chartAxis.copy(overviewPosition).sub(flightPosition);
  const distance=chartAxis.length();
  const pull=Math.expm1(normalized*Math.log1p(distance/.03))*.03;
  const peel=smooth(progress,.035,.28);
  // Peel sideways over the hull before rising above the system. Keep
  // both phases in the live ship-relative frame so return never chases
  // an old position, even after the plotted course turns the ship.
  launchAxis.set(.49*peel,.27*peel,1).normalize().applyQuaternion(camera.quaternion);
  pathAxis.copy(launchAxis);
  if(distance>0){
   chartAxis.multiplyScalar(1/distance);
   axisTurn.identity().slerp(chartFacing.setFromUnitVectors(launchAxis,chartAxis),smooth(progress,.16,.78));
   pathAxis.applyQuaternion(axisTurn);
  }
  camera.position.copy(flightPosition).addScaledVector(pathAxis,pull);
  // The lens starts where the player left it, follows the Defender out of
  // the low pass, then hands off to the Sun or the selected close-up.
  // Carry the cabin frame through the close pass. Blending local up and
  // world up cancels out at 180° and can flip the view in either direction.
  launchAxis.set(0,0,-1).applyQuaternion(camera.quaternion);
  chartAxis.copy(shipCenter).sub(camera.position).normalize();
  if(chartAxis.lengthSq()<.5)shipFacing.copy(camera.quaternion);
  else{
   if(launchAxis.dot(chartAxis)<-1+1e-8){
    shipUp.copy(up).applyQuaternion(camera.quaternion);
    axisTurn.setFromAxisAngle(shipUp,Math.PI);
   }else axisTurn.setFromUnitVectors(launchAxis,chartAxis);
   shipFacing.copy(camera.quaternion).premultiply(axisTurn).normalize();
  }
  lookMatrix.lookAt(camera.position,viewCenter,up);
  chartFacing.setFromRotationMatrix(lookMatrix);
  shipFacing.slerp(chartFacing,smooth(progress,.52,.93));
  camera.quaternion.slerp(shipFacing,smooth(progress,.05,.29));
  camera.updateMatrixWorld();
  cameraDistance=camera.position.length();
  root.hidden=progress<.20;
  root.inert=!targetOpen||progress<.86;
  root.style.setProperty("--chart-opacity",String(smooth(progress,.78,.97)));
  guide.visible=progress>.54;
  for(const [id,{path,always}] of tracks)path.visible=always||selected?.body.id===id;
  guide.position.copy(center).sub(origin);
  routeGuide.visible=Boolean(selected)&&!root.inert;
  if(routeGuide.visible){
   const line=routeGeometry.getAttribute("position");
   tmp.copy(origin).sub(center);line.setXYZ(0,tmp.x,tmp.y,tmp.z);
   tmp.copy(selected.center).sub(center);line.setXYZ(1,tmp.x,tmp.y,tmp.z);
   line.needsUpdate=true;
  }
  const sx=2*Math.tan(camera.fov*Math.PI/360)/h,enhance=smooth(progress,.64,.98);
  for(const p of planets){
   viewSpace.copy(p.center).sub(origin).applyMatrix4(camera.matrixWorldInverse);
   const screenRadius=p.body.id==="sun"?14:p.body.group==="Pianeta"?8:p.body.group==="Sonda"?3.8:3.2;
   const drawnRadius=Math.max(p.body.radius,-viewSpace.z*sx*screenRadius*enhance);
   p.world.scale.setScalar(drawnRadius/p.body.radius);
  }
 }
 function updateLabels(camera){
  hitPoints=[];labelBoxes=[];
  if(root.hidden){for(const id of labels)nodes.get(id).hidden=true;labels=[];return;}
  const oldLabels=labels;labels=[];
  const r=canvas.getBoundingClientRect();
  const toScreen=(pos,out)=>{
   out.copy(pos).project(camera);
   if(out.z< -1||out.z>1||Math.abs(out.x)>1||Math.abs(out.y)>1)return false;
   out.set((out.x+1)*width/2,(1-out.y)*height/2,0);return true;
  };
  const tracking=smooth(cameraDistance,.22,6);
  ship.hidden=tracking<=.015||!toScreen(tmp.set(0,0,0),shipScreen);
  if(!ship.hidden){
   ship.style.left=shipScreen.x+"px";ship.style.top=shipScreen.y+"px";
   ship.style.opacity=String(tracking);
  }
  if(progress<.78){for(const id of oldLabels)nodes.get(id).hidden=true;prompt.hidden=true;return;}
  const used=ship.hidden?[]:[[shipScreen.x-44,shipScreen.y-10,shipScreen.x+44,shipScreen.y+11]];
  const selectedFirst=selected?[selected,...sorted.filter(p=>p!==selected)]:sorted;
  const overlap=([x0,y0,x1,y1])=>used.some(([u0,v0,u1,v1])=>x1>u0&&x0<u1&&y1>v0&&y0<v1);
  for(const p of selectedFirst){
   if(!p.world.visible||!toScreen(p.world.position,projected))continue;
   const x=projected.x,y=projected.y;
   hitPoints.push({unit:p,x:r.left+x,y:r.top+y});
   if(labels.length>=16||x<35||x>width-35||y<30||y>height-34)continue;
   const name=nodes.get(p.body.id);
   viewSpace.copy(p.world.position).applyMatrix4(camera.matrixWorldInverse);
   const size=p.body.radius*p.world.scale.x*height/Math.max(1,-2*viewSpace.z*Math.tan(camera.fov*Math.PI/360));
   const span=Math.min(105,Math.max(24,name.textContent.length*3.2));
   const level=y-clamp(size+8,12,30);
   const offsets=priority(p.body)<2||selected===p?[[0,0],[0,22],[0,-22],[-52,0],[52,0],[-52,-23],[52,-23],[-52,24],[52,24],[0,-44],[0,44],[-89,0],[89,0]]:[[0,0]];
   const placement=offsets.map(([dx,dy])=>[x+dx-span,level+dy-17,x+dx+span,level+dy+2])
    .find(box=>box[0]>=6&&box[2]<=width-6&&box[1]>=6&&box[3]<=height-6&&!overlap(box));
   if(!placement)continue;
   used.push(placement);name.hidden=false;
   name.toggleAttribute("data-destination",selected===p);
   const cx=(placement[0]+placement[2])/2,top=placement[3]-2;
   name.style.left=cx+"px";name.style.top=top+"px";labels.push(p.body.id);
   labelBoxes.push({id:p.body.id,box:placement.map((v,i)=>v+(i%2?r.top:r.left)),point:[r.left+cx,r.top+top-8]});
  }
  for(const id of oldLabels)if(!labels.includes(id))nodes.get(id).hidden=true;
  const point=selected&&hitPoints.find(hit=>hit.unit===selected);
  prompt.hidden=!point;
  if(point){
   prompt.style.left=clamp(point.x-r.left,120,Math.max(120,width-120))+"px";
   prompt.style.top=clamp(point.y-r.top+22,16,Math.max(16,height-90))+"px";
  }
 }
 function screenPoint(key){
  if(key==="confirm"||key==="cancel"){
   if(prompt.hidden||root.hidden)return null;
   const r=(key==="confirm"?confirm:cancel).getBoundingClientRect();
   return [r.left+r.width/2,r.top+r.height/2];
  }
  const n=hitPoints.find(p=>"body:"+p.unit.body.id===key);
  if(!n)return null;
  if(hit(n.x,n.y)===key)return [n.x,n.y];
  return labelBoxes.find(p=>"body:"+p.id===key)?.point??[n.x,n.y];
 }
 function hit(x,y){
  if(!targetOpen)return null;
  if(!root.inert){
   for(const [key,node] of [["confirm",confirm],["cancel",cancel]]){
    const r=node.getBoundingClientRect();
    if(!prompt.hidden&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return key;
   }
   let nearest=null,best=19*19;
   for(const p of hitPoints){
    const d=(p.x-x)**2+(p.y-y)**2;
    if(d<best){nearest=p;best=d;}
   }
   const label=labelBoxes.find(({box:[a,b,c,d]})=>x>=a&&x<=c&&y>=b&&y<=d);
   if(label&&(!nearest||best>6*6))return "body:"+label.id;
   if(nearest)return "body:"+nearest.unit.body.id;
  }
  return "drag";
 }
 return {
  setMode,step,updateLabels,hit,screenPoint,act,keyboard,setFocus,scale,
  orbit(dx,dy){if(progress<.82)return;yaw-=dx*.006;pitch=clamp(pitch+dy*.006,.20,1.49);},
  connect({confirmed,changed}){onConfirm=confirmed;onChanged=changed;},
  get focused(){return focus;},get transitioning(){return targetOpen||progress>0;},get progress(){return progress;},
  get previewTime(){return previewTime;},
  state(){return {progress,cameraDistance,powered:targetOpen,focus,selected:selected?.body.id??null,confirm:!prompt.hidden&&!root.hidden,
   count:planets.length,bodies:planets.map(p=>p.body.id),labels,ship:lastShip,zoom:actualZoom,yaw,pitch,
   previewTime,previewPlaying:playing,earth:planets.find(p=>p.body.id==="earth")?.center.toArray(),
   moon:planets.find(p=>p.body.id==="moon")?.center.toArray(),
   sampleCenters:Object.fromEntries(planets.map(p=>[p.body.id,p.center.toArray()])),
   controls:!prompt.hidden&&!root.inert?["cancel","confirm"]:[]};}
 };
}
