
import * as T from "three";
import { forwardDock } from "./defender-shuttle.js";
import { hangarBoarding } from "./deck-stops.js";
import { createShuttleEffects } from "./shuttle-effects.js";

// Lift vertically to clear the sloped deck, then fly along the parked nose.
export const launchWaypoints=Object.freeze([
 [forwardDock.x,forwardDock.exitY,forwardDock.z,1.35],
 [forwardDock.x,forwardDock.exitY,55,4.25],
].map(Object.freeze));
export const launchPreparation=.42;
const shieldName="SM_BigShipShield";
export const launchSpan=launchPreparation+launchWaypoints.reduce((sum,p)=>sum+p[3],0);
const easing=t=>t*t*t*(t*(t*6-15)+10);

export function sampleLaunch(from,elapsed){
 if(elapsed<=launchPreparation)return from.slice();
 let left=elapsed-launchPreparation,previous=from;
 for(const [x,y,z,seconds] of launchWaypoints){
  const next=[x,y,z];
  if(left<=seconds){
   const f=easing(Math.max(0,left/seconds));
   return previous.map((n,i)=>n+(next[i]-n)*f);
  }
  left-=seconds;previous=next;
 }
 return previous;
}

function makeRipple(shield){
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  uniforms:{impact:{value:new T.Vector3()},pulse:{value:0},radius:{value:0}},
  vertexShader:`
    varying vec3 fieldPoint;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){
      fieldPoint=(modelMatrix*vec4(position,1.0)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader:`
    varying vec3 fieldPoint;
    uniform vec3 impact;
    uniform float pulse,radius;
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main(){
      #include <logdepthbuf_fragment>
      float d=distance(fieldPoint,impact);
      float rim=exp(-pow((d-radius)*2.9,2.0));
      float wash=exp(-pow((d-radius)*.88,2.0))*.29;
      // Light up the existing field; preserve its original material below this effect.
      float alpha=min(.88,pulse*(rim*.8+wash));
      if(alpha<.012)discard;
      gl_FragColor=vec4(.30,.80,1.0,alpha);
      #include <colorspace_fragment>
    }`
 });
 const layer=new T.Group();layer.name="DefenderShieldRipple";layer.visible=false;
 shield.add(layer);
 const inverse=shield.matrixWorld.clone().invert();
 for(const m of [...shield.children].filter(x=>x!==layer).concat(shield.isMesh?[shield]:[])){
  m.traverse(n=>{
   if(!n.isMesh||n===layer||!n.geometry||n.material===material)return;
   const overlay=new T.Mesh(n.geometry,material);
   overlay.matrix.multiplyMatrices(inverse,n.matrixWorld);overlay.matrixAutoUpdate=false;
   overlay.renderOrder=12;layer.add(overlay);
  });
 }
 return {layer,material};
}

function boundsIn(object,frame){
 frame.updateWorldMatrix(true,false);object.updateWorldMatrix(true,true);
 const inverse=frame.matrixWorld.clone().invert(),out=new T.Box3(),transform=new T.Matrix4();
 object.traverse(m=>{if(m.isMesh){m.geometry.computeBoundingBox();
  out.union(m.geometry.boundingBox.clone().applyMatrix4(transform.multiplyMatrices(inverse,m.matrixWorld)));
 }});
 return out;
}

export function createHangarLaunch(shuttle,hull,lower){
 const model=shuttle?.object,shield=hull?.getObjectByName(shieldName);
 if(!model||!shield||!model.parent||!lower)return null;
 model.updateWorldMatrix(true,true);shield.updateWorldMatrix(true,true);
 const parent=model.parent,home=model.position.clone(),homeRotation=model.quaternion.clone();
 const point=new T.Vector3(),cam=new T.Vector3(),target=new T.Vector3(),local=new T.Vector3(),hood=new T.Vector3();
 const launchBounds=boundsIn(model,parent);
 const center=launchBounds.getCenter(new T.Vector3()),noseOverhang=launchBounds.max.z-center.z;
 const start=center.toArray(),rawCenterOffset=center.clone().sub(home);
 const centerInModel=rawCenterOffset.clone().applyQuaternion(homeRotation.clone().invert());
 const freePosition=center.clone(),freeVelocity=new T.Vector3(),desired=new T.Vector3(),nose=new T.Vector3(),lookDir=new T.Vector3();
 const relative=new T.Quaternion(),rootRotation=new T.Quaternion(),goal=new T.Quaternion();
 const north=new T.Vector3(0,1,0),zero=new T.Vector3(),matrix=new T.Matrix4();
 const effects=createShuttleEffects(parent,model);
 const lateral=new T.Vector3(),vertical=new T.Vector3();
 let turnPower=0,burn=0;
 const exteriorMin=new T.Vector3(-85,-46,52),exteriorMax=new T.Vector3(85,62,220);
 function rootDirection(root,values,out){
  parent.getWorldQuaternion(relative).invert();root.getWorldQuaternion(rootRotation);
  return out.fromArray(values).applyQuaternion(relative.multiply(rootRotation)).normalize();
 }
 const field=boundsIn(shield,parent).getCenter(new T.Vector3());
 const {layer,material}=makeRipple(shield);
 const returnStart=new T.Vector3(),returnAttitude=new T.Quaternion(),berthEntry=new T.Vector3(...sampleLaunch(start,launchSpan));
 const guideFrom=new T.Vector3(),guideTo=new T.Vector3(),guidePrev=new T.Vector3();
 const guideAttitude=new T.Quaternion();
 let guide=null,elapsed=0,returnAlign=0,phase="parked",crossed=false,flash=Infinity,seenRipple=false;
 function toggleReturn(){
  if(phase!=="clear")return false;
  if(guide){guide=null;freeVelocity.set(0,0,0);return false;}
  // Establish clearance in front of the hull before moving across the bay.
  const safeZ=Math.max(freePosition.z,berthEntry.z+14);
  const points=[new T.Vector3(freePosition.x,freePosition.y,safeZ),
   new T.Vector3(berthEntry.x,berthEntry.y,safeZ),berthEntry].filter((p,i,all)=>p.distanceTo(i?all[i-1]:freePosition)>.01);
  guide={points,index:0,time:0,turn:0};
  guideFrom.copy(freePosition);guideAttitude.copy(model.quaternion);return true;
 }
 function guideStep(dt){
  if(!guide)return false;
  const target=guide.points[guide.index];
  if(!target){guide=null;freeVelocity.set(0,0,0);return true;}
  const duration=T.MathUtils.clamp(1.7+guideFrom.distanceTo(target)/22,1.7,7.5);
  guide.time=Math.min(duration,guide.time+dt);guide.turn=Math.min(1,guide.turn+dt/2.5);
  guidePrev.copy(freePosition);
  freePosition.copy(guideFrom).lerp(guideTo.copy(target),easing(guide.time/duration));
  if(dt>0)freeVelocity.subVectors(freePosition,guidePrev).multiplyScalar(1/dt);
  model.quaternion.copy(guideAttitude).slerp(homeRotation,easing(guide.turn));
  model.position.copy(freePosition).sub(point.copy(centerInModel).applyQuaternion(model.quaternion));
  burn=.42;
  if(guide.time>=duration){guideFrom.copy(target);guide.time=0;guide.index++;}
  return false;
 }
 function near(walk){
  if(phase!=="parked"||!walk||walk.jumpY>.06)return false;
  return Math.hypot(walk.x-hangarBoarding.x,walk.z-hangarBoarding.z)<1.9&&Math.abs(walk.y-hangarBoarding.elevation)<.7;
 }
 function begin(){
  if(phase!=="parked")return false;
  guide=null;elapsed=0;crossed=false;flash=Infinity;seenRipple=false;phase="launch";return true;
 }
 function reset(){
  model.position.copy(home);model.quaternion.copy(homeRotation);layer.visible=false;
  guide=null;freeVelocity.set(0,0,0);turnPower=0;
  elapsed=0;phase="parked";crossed=false;flash=Infinity;seenRipple=false;
 }
 function capture(root){
  const location=root.worldToLocal(parent.localToWorld(berthEntry.clone()));
  const forward=new T.Vector3();
  // Compute authored forward in the root frame; it may differ from vehicle -Z.
  parent.getWorldQuaternion(relative);root.getWorldQuaternion(rootRotation).invert();
  forward.set(0,0,1).applyQuaternion(homeRotation).applyQuaternion(relative).applyQuaternion(rootRotation).normalize();
  return {location,forward};
 }
 const canRecover=()=>phase==="clear"&&freeVelocity.length()<=8&&freePosition.distanceTo(berthEntry)<=25&&freePosition.z>=51.9;
 function recover(handoff=false){
  if(handoff&&phase==="clear"){freePosition.copy(berthEntry);model.quaternion.copy(homeRotation);freeVelocity.set(0,0,0);}
  if(!canRecover())return false;
  returnStart.copy(freePosition);returnAttitude.copy(model.quaternion);
  returnAlign=0;elapsed=launchSpan;crossed=false;flash=Infinity;seenRipple=false;
  guide=null;freeVelocity.set(0,0,0);phase="recovery";return true;
 }
 function advance(dt,reduced=false){
  if(phase!=="launch"&&phase!=="recovery")return;
  if(phase==="recovery"&&returnAlign<1.6){
   returnAlign=Math.min(1.6,returnAlign+Math.max(0,dt));
   const blend=easing(returnAlign/1.6);
   model.quaternion.copy(returnAttitude).slerp(homeRotation,blend);
   local.copy(returnStart).lerp(berthEntry,blend);
   model.position.copy(local).sub(point.copy(centerInModel).applyQuaternion(model.quaternion));
   return;
  }
  const returning=phase==="recovery";
  elapsed=Math.max(0,Math.min(launchSpan,elapsed+Math.max(0,dt)*(returning?-1:1)));
  const [x,y,z]=sampleLaunch(start,elapsed);
  model.position.set(x,y,z).sub(rawCenterOffset);
  if(!crossed&&(returning?z<=field.z+noseOverhang:z>=field.z-noseOverhang)){crossed=true;flash=elapsed;}
  const t=returning?flash-elapsed:elapsed-flash;
  const pulse=crossed&&t<1.50?Math.sin(Math.PI*Math.min(1,(t+.05)/1.50)):0;
  layer.visible=pulse>.01&&!reduced;
  seenRipple||=layer.visible;
  if(layer.visible){
   material.uniforms.impact.value.copy(parent.localToWorld(point.set(forwardDock.x,forwardDock.exitY,field.z)));
   material.uniforms.pulse.value=pulse;
   material.uniforms.radius.value=.55+6.6*t/1.5;
  }
  if(returning&&elapsed<=0){
   model.position.copy(home);model.quaternion.copy(homeRotation);layer.visible=false;phase="parked";
  }else if(!returning&&elapsed>=launchSpan){phase="clear";freePosition.set(x,y,z);freeVelocity.set(0,0,0);}
 }
 function pilot(root,direction,keys,dt){
  const {ahead=0,side=0,vertical:climb=0,boost=false,brake=false}=keys;
  if(phase!=="clear"||dt<=0)return;
  burn=0;
  const demand=!brake&&Math.abs(ahead)>.04;
  turnPower+=((demand?1:0)-turnPower)*(1-Math.exp(-dt*5.5));
  if(demand){
   rootDirection(root,direction,desired);
   goal.setFromRotationMatrix(matrix.lookAt(desired,zero,north));
   const angle=model.quaternion.angleTo(goal);
   model.quaternion.rotateTowards(goal,Math.min(1.3*turnPower,.23+angle*2.8)*dt);
   nose.set(0,0,1).applyQuaternion(model.quaternion);
   const aligned=Math.max(0,nose.dot(desired));
   burn=Math.max(0,ahead)*aligned**2;
   freeVelocity.addScaledVector(nose,ahead*aligned**2*(boost?19:9.5)*dt);
  }
  if(!brake){
   freeVelocity.addScaledVector(lateral.set(-1,0,0).applyQuaternion(model.quaternion),side*8.5*dt);
   freeVelocity.addScaledVector(vertical.set(0,1,0).applyQuaternion(model.quaternion),climb*8.5*dt);
  }
  freeVelocity.multiplyScalar(Math.exp(-dt*(brake?5.8:.52))).clampLength(0,boost&&!brake?29:16);
  freePosition.addScaledVector(freeVelocity,dt);
  for(const a of ["x","y","z"]){
   if(freePosition[a]<exteriorMin[a]||freePosition[a]>exteriorMax[a])freeVelocity[a]=0;
  }
  freePosition.clamp(exteriorMin,exteriorMax);
  model.position.copy(freePosition).sub(point.copy(centerInModel).applyQuaternion(model.quaternion));
 }
 function view(root,viewAim,external=true,zoom=1,pullback=0){
  if(phase==="parked")return null;
  if(phase==="clear")local.copy(freePosition);
  else local.copy(model.position).add(rawCenterOffset);
  const close=1-T.MathUtils.smoothstep(elapsed,launchPreparation,2.1);
  const outside=T.MathUtils.smoothstep(local.z,15,32);
  // Start close enough to keep the camera inside the original bay.
  if(phase==="recovery"||guide){
   // Track one side of the bay through alignment, the field and the berth.
   cam.copy(local).add(hood.set(1.7+outside*4.8,1.65+outside*2.6,-7-outside*7.2));
   target.copy(local).add(hood.set(0,.35,1.65));
  }else if(phase==="clear"){
   nose.set(0,0,1).applyQuaternion(model.quaternion);
   if(viewAim)rootDirection(root,viewAim.toArray(),lookDir);else lookDir.copy(nose);
   if(external){
    cam.copy(local).addScaledVector(lookDir,-(11*zoom+pullback));cam.y+=2.43;
    target.copy(local).addScaledVector(lookDir,1.15);target.y+=.35;
   }else{
    cam.copy(local).addScaledVector(nose,noseOverhang+1.15);
    cam.addScaledVector(hood.set(0,1,0).applyQuaternion(model.quaternion),.65);
    target.copy(cam).add(lookDir);
   }
  }else{
   cam.copy(local).add(hood.set(3.8*close,1.7+1.3*outside,-9.2-3.0*outside));
   target.copy(local).add(hood.set(0,.35,1.15));
  }
  const aimPoint=phase==="clear"?root.worldToLocal(parent.localToWorld(
   nose.set(0,0,1).applyQuaternion(model.quaternion).multiplyScalar(Math.max(24,launchBounds.max.z-launchBounds.min.z)*1.3).add(local))) : null;
  root.worldToLocal(parent.localToWorld(cam));root.worldToLocal(parent.localToWorld(target));
  root.worldToLocal(parent.localToWorld(local));
  const up=phase!=="clear"||guide?hood.set(0,1,0):null;
  if(up){
   // The cinematic camera stays upright relative to the deck.
   parent.getWorldQuaternion(relative);root.getWorldQuaternion(rootRotation).invert();
   up.applyQuaternion(relative).applyQuaternion(rootRotation);
  }
  return {camera:cam,aim:target,focus:local,aimPoint,up};
 }
 function renderEffects(dt,height,reduced){
  const free=phase==="clear";
  const scripted=phase==="launch"?T.MathUtils.smoothstep(elapsed,.13,1.3)*(1-.6*T.MathUtils.smoothstep(elapsed,4.7,launchSpan))
   :phase==="recovery"?.21:0;
  effects.update({dt,height,velocity:freeVelocity,speed:freeVelocity.length()/9,burn:free?burn:scripted,
   active:phase!=="parked",streak:free,reduced});
 }
 return {near,begin,reset,advance,view,pilot,recover,capture,canRecover,toggleReturn,guideStep,renderEffects,restoreVisual:effects.restoreVisual,
  state:()=>({ready:true,phase,returning:Boolean(guide),range:freePosition.distanceTo(berthEntry),elapsed,crossed,seenRipple,fieldZ:field.z,raw:model.position.toArray(),attitude:model.quaternion.toArray(),speed:freeVelocity.length(),effects:effects.state()})};
}
