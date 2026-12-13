import { projectFlightAim } from "../flight/flight-aim.js";

import * as T from "three";
import {createShuttleLook} from "./shuttle-look.js";
import {createShuttleReturn,shuttleBearing} from "./shuttle-return.js";
import {createGlobeFlight,geographicPosition,regionMix,dockingPermission} from "./globe-flight-model.js";
import {globeFlightFragment} from "./globe-flight-shader.js";
import {loadGlobeLayers} from "./globe-flight-layers.js";
import {makeTerrainStream} from "./global-terrain-stream.js";
import {createShuttleEffects} from "../ship/shuttle-effects.js";

const localView=({yaw,pitch})=>[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
const viewAngles=([x,y,z])=>({yaw:Math.atan2(x,-z),pitch:Math.atan2(y,Math.hypot(x,z))});

export function createGlobeView(renderer,canvas,lang){
 const doc=canvas.ownerDocument,win=doc.defaultView,root=canvas.parentElement;
 const plane=new T.PlaneGeometry(2,2),view=new T.Camera(),quad=new T.Scene();
 const eye=new T.Vector3(),front=new T.Vector3(),rightward=new T.Vector3(),upward=new T.Vector3(),sunward=new T.Vector3();
 const fov=new T.Vector2(),rad=Math.PI/180;
 const uniforms={photo:{value:null},relief:{value:null},cloudMap:{value:null},
  detailRelief:{value:null},detailPhoto:{value:null},detailSea:{value:null},
  detailGrid:{value:new T.Vector2()},detailBounds:{value:new T.Vector4()},
  streamedRelief:{value:null},streamGrid:{value:new T.Vector4()},streamMix:{value:0},
  mobileLod:{value:0},eye:{value:eye},front:{value:front},rightward:{value:rightward},upward:{value:upward},
  sunward:{value:sunward},time:{value:0},fov:{value:fov}};
 const material=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,toneMapped:false,
  vertexShader:`varying vec2 vScreen;void main(){vScreen=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:globeFlightFragment});
 const mesh=new T.Mesh(plane,material);mesh.frustumCulled=false;quad.add(mesh);
 // On touch, shade Earth at a smaller resolution, but keep the shuttle,
 // HUD, collision data and all source textures at their normal quality.
 const earthTarget=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
 const screen=new T.Scene(),pixels=new T.Vector2();
 const composite=new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,
  uniforms:{earthImage:{value:earthTarget.texture}},
  vertexShader:`varying vec2 tile;void main(){tile=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 tile;uniform sampler2D earthImage;void main(){gl_FragColor=texture2D(earthImage,tile);
   #include <colorspace_fragment>
  }`});
 const screenQuad=new T.Mesh(plane,composite);screenQuad.frustumCulled=false;screen.add(screenQuad);
 let backgroundBudget=null;
 function renderBackground(){
  const mobile=doc.documentElement.hasAttribute("data-touch-flight");
  uniforms.mobileLod.value=Number(mobile);
  if(!mobile){backgroundBudget={scale:1,orbital:false};renderer.render(quad,view);return;}
  renderer.getDrawingBufferSize(pixels);
  const scale=Math.min(.70,960/pixels.x,540/pixels.y);
  const w=Math.max(1,Math.floor(pixels.x*scale)),h=Math.max(1,Math.floor(pixels.y*scale));
  if(earthTarget.width!==w||earthTarget.height!==h)earthTarget.setSize(w,h);
  backgroundBudget={scale,width:w,height:h,orbital:flight.state.alt>=150};
  renderer.setRenderTarget(earthTarget);
  renderer.render(quad,view);
  renderer.setRenderTarget(null);
  renderer.render(screen,view);
 }
 const vesselScene=new T.Scene(),vessel=new T.Group(),modelTurn=new T.Group();
 const cabin=new T.PerspectiveCamera(54.95,1,.08,10800);
 const carrierVisual=new T.Group();
 const terrainStream=makeTerrainStream(uniforms,doc);
 const light=new T.DirectionalLight(0xffeed9,2.4);
 vesselScene.add(vessel,carrierVisual,light,new T.HemisphereLight(0xc0e2ff,0x35405d,1.52));
 modelTurn.rotateY(Math.PI);vessel.add(modelTurn);
 const north=new T.Vector3(),east=new T.Vector3(),up=new T.Vector3();
 const flightFront=new T.Vector3(),viewFront=new T.Vector3(),shipRight=new T.Vector3(),shipUp=new T.Vector3();
 const temp=new T.Vector3(),origin=new T.Vector3(),matrix=new T.Matrix4(),size=new T.Vector2();
 const carrierPosition=new T.Vector3(),capturePosition=new T.Vector3(),captureForward=new T.Vector3();
 const worldPoint=new T.Vector3(),startPoint=new T.Vector3(),aimDirection=new T.Vector3();
 const previousPoint=new T.Vector3(),velocity=new T.Vector3(),inverseVessel=new T.Quaternion();
 const aimSwing=new T.Quaternion(),identity=new T.Quaternion(),viewUp=new T.Vector3();
 const returnView=new T.Vector3(),returnGoal=new T.Vector3();
 const look=createShuttleLook(T),reduced=win.matchMedia("(prefers-reduced-motion: reduce)");
 let flightAim=null,flight,loading,sampleHeight,previousHeight,previousWidth,lastInput={},onExit=null,solarDirection=null;
 let external=true,zoom=1,shipModel=null,shuttleEffects=null,source=null,boostPullback=0,carrierSource=null,homeAim=false,home=null,homePhase=null,docking=null;
 const bounds=()=>({west:uniforms.detailBounds.value.x,south:uniforms.detailBounds.value.y,
  east:uniforms.detailBounds.value.z,north:uniforms.detailBounds.value.w});
 function finishDock(reason="dock"){
  if(!flight)return;
  flight=null;docking=null;stopHome();look.reset();look.setFrozen(false);terrainStream.stop();
  if(doc.pointerLockElement===canvas)doc.exitPointerLock?.();
  root.removeAttribute("data-earth-flight");
  const notify=onExit;onExit=null;notify?.(reason);
 }
 function toggleView(){if(!flight||docking||home)return false;external=!external;return true;}
 function guard(){
  if(!flight)return {range:Infinity,canDock:false};
  return dockingPermission(flight.position(),Math.hypot(flight.state.speed,flight.state.sideSpeed),capturePosition.toArray(),captureForward.toArray());
 }
 function requestDock(){
  if(!flight||docking||!guard().canDock)return false;
  startPoint.fromArray(flight.position());
  docking={elapsed:0,duration:Math.min(4,Math.max(1.7,startPoint.distanceTo(capturePosition)*24)),
   yaw:flight.state.yaw,pitch:flight.state.pitch,initialView:viewFront.clone()};
  stopHome();look.reset();external=true;return true;
 }
 function attachCarrier(data){
  carrierPosition.fromArray(data.position);capturePosition.fromArray(data.capture);captureForward.fromArray(data.forward).normalize();
  carrierVisual.quaternion.fromArray(data.orientation);
  if(carrierSource===data.hull)return;
  carrierSource=data.hull;carrierVisual.clear();
  if(!data.hull)return;
  data.root.updateWorldMatrix(true,true);
  const relative=new T.Matrix4().multiplyMatrices(data.root.matrixWorld.clone().invert(),data.hull.matrixWorld);
  const clone=data.hull.clone(true);relative.decompose(clone.position,clone.quaternion,clone.scale);
  clone.visible=true;carrierVisual.add(clone);
 }
 function attachShuttle(object){
  if(!object||source===object)return;
  source=object;shuttleEffects?.dispose();
  if(shipModel)modelTurn.remove(shipModel);
  shipModel=source.clone(true);
  shipModel.position.set(0,0,0);shipModel.rotation.set(0,0,0);
  shipModel.visible=true;modelTurn.add(shipModel);
  // Center the same 16 m ship used by the hangar, around the flight point.
  const unrotated=new T.Box3().setFromObject(shipModel,true);
  if(!unrotated.isEmpty()){
   const center=unrotated.getCenter(new T.Vector3()).applyAxisAngle(T.Object3D.DEFAULT_UP,-Math.PI);
   shipModel.position.sub(center);
  }
  shuttleEffects=createShuttleEffects(modelTurn,shipModel);
 }
 function basisFor(state){
  const a=state.lat*rad,l=state.lon*rad,sa=Math.sin(a),ca=Math.cos(a),sl=Math.sin(l),cl=Math.cos(l);
  east.set(-sl,0,-cl);north.set(-sa*cl,ca,sa*sl);up.set(ca*cl,sa,-ca*sl);
 }
 function earthDirection(direction,target){
  const [x,y,z]=direction;
  return target.copy(east).multiplyScalar(x).addScaledVector(up,y).addScaledVector(north,-z).normalize();
 }
 function stopHome(){home=null;homeAim=false;homePhase=null;}
 function toggleHome(){
  if(!flight||docking)return;
  if(home){stopHome();return;}
  if(guard().canDock){requestDock();return;}
  returnView.copy(viewFront);external=true;look.reset();
  home=createShuttleReturn(flight.state,capturePosition.toArray(),captureForward.toArray());
  homeAim=true;homePhase="acquire";
 }
 function advanceHome(dt){
  const next=home.update(dt),s=flight.state;
  homePhase=next.phase;Object.assign(s,geographicPosition(next.position));
  s.speed=Math.hypot(...next.velocity);s.sideSpeed=0;s.roll*=Math.exp(-dt*2);
  s.surface=Math.max(0,sampleHeight(s.lat,s.lon));
  const ready=next.done||homePhase==="approach"&&guard().range<.7;
  const direction=ready?capturePosition.toArray().map((v,i)=>v-next.position[i]):next.velocity;
  if(Math.hypot(...direction)>.00001){
   const aim=shuttleBearing(s,direction),step=dt*.92;
   const swing=Math.atan2(Math.sin(aim.yaw-s.yaw),Math.cos(aim.yaw-s.yaw));
   s.yaw+=T.MathUtils.clamp(swing,-step,step);
   s.pitch+=T.MathUtils.clamp(aim.pitch-s.pitch,-step,step);
  }
  worldPoint.fromArray(next.position);
  if(next.done){
   // Automatically use the same verified capture gate as a manual F docking.
   home=null;homeAim=false;requestDock();
  }
 }
 const stateSnapshot=()=>flight&&{...flight.state,external,zoom,ship:shipModel?.name??null,regionalWeight:regionMix(flight.state.lat,flight.state.lon,bounds()),
  sunDirection:sunward.toArray(),backgroundBudget,terrain:{...terrainStream.state(),sample:terrainStream.sample(flight.state.lat,flight.state.lon)},dock:guard(),docking:Boolean(docking),carrierVisible:carrierVisual.visible,homeAim,homePhase,lookDirection:look.direction(flight.state),effects:shuttleEffects?.state()};
 return {
  get active(){return Boolean(flight);}, get docking(){return Boolean(docking);}, get returning(){return Boolean(home);},
  toggleView, requestDock,
  jumpToCarrier(){if(!flight||docking)return false;finishDock("jump");return true;},
  moveLook(dx,dy){if(flight&&!docking&&!home)look.move(dx,dy,flight.state);},
  freezeAim(paused){look.setFrozen(paused);},
  zoomBy(delta,mode){
   if(!flight||!external||!Number.isFinite(delta))return;
   const pixels=delta*(mode===1?16:mode===2?260:1);
   zoom=T.MathUtils.clamp(zoom*Math.exp(T.MathUtils.clamp(pixels,-300,300)*.00165),.74,2.3);
  },
  resetAim:toggleHome,
  async start(resolvePose,sun,canStart=()=>true,{shuttle,onClosed}={}){
   if(flight)return;
   loading??=loadGlobeLayers(uniforms).catch(error=>{loading=null;throw error;});
   const base=await loading;
   if(!canStart())return;
   const {position,carrier}=resolvePose();
   const start=geographicPosition(position);
   if(!Number.isFinite(start.alt)||!carrier)throw Error("Invalid orbital handoff");
   sampleHeight=(lat,lon)=>{
    const h=base(lat,lon);
    if(regionMix(lat,lon,bounds())>.01)return h;
    const detail=terrainStream.sample(lat,lon);
    return detail&&(h>0||detail.height>.002)?T.MathUtils.lerp(Math.max(0,h),Math.max(0,detail.height),detail.weight):h;
   };
   flight=createGlobeFlight(start,sampleHeight);
   solarDirection=sun;
   sunward.fromArray(solarDirection()).normalize();
   attachShuttle(shuttle);attachCarrier(carrier);look.reset();look.setFrozen(false);
   lastInput={};external=true;zoom=1;boostPullback=0;stopHome();docking=null;onExit=onClosed;
   root.setAttribute("data-earth-flight","");
   canvas.tabIndex=-1;canvas.focus({preventScroll:true});
  },
  frame(now,dt,keys={}){
   if(!flight)return false;
   lastInput=keys;
   sunward.fromArray(solarDirection()).normalize();
   look.update(dt,reduced.matches);
   const s=flight.state;
   worldPoint.fromArray(flight.position());previousPoint.copy(worldPoint);
   if(docking){
    docking.elapsed=Math.min(docking.duration,docking.elapsed+dt);
    const t=T.MathUtils.smootherstep(docking.elapsed,0,docking.duration);
    worldPoint.copy(startPoint).lerp(capturePosition,t);
    Object.assign(s,geographicPosition(worldPoint.toArray()),{speed:0,sideSpeed:0,roll:0});
    basisFor(s);
    const desired=viewAngles([captureForward.dot(east),captureForward.dot(up),-captureForward.dot(north)]);
    s.yaw=docking.yaw+Math.atan2(Math.sin(desired.yaw-docking.yaw),Math.cos(desired.yaw-docking.yaw))*t;
    s.pitch=T.MathUtils.lerp(docking.pitch,desired.pitch,t);
    if(t>=1){finishDock();return true;}
   }else{
    terrainStream.update(s.lat,s.lon,s.alt,dt,now,regionMix(s.lat,s.lon,bounds())>.15||s.surface===0&&sampleHeight(s.lat,s.lon)<-.7);
    if(home)advanceHome(dt);
    else{
     let aim=null;
     if(look.engaged&&Math.abs(keys.ahead??0)>.04){
      const direction=look.direction(s,true);aim=viewAngles(direction);
      if(Math.hypot(direction[0],direction[2])<.012)aim.yaw=s.yaw;
     }
     const range=worldPoint.distanceTo(capturePosition);
     basisFor(s);earthDirection(localView(s),flightFront);
     aimDirection.copy(capturePosition).sub(worldPoint).normalize();
     const closing=flightFront.dot(aimDirection)*(Math.abs(s.speed)>.0001?Math.sign(s.speed):Math.sign(keys.ahead??0));
     const speedLimit=range<24&&closing>.4?.026+range*.085:Infinity;
     flight.step({thrust:keys.ahead,yaw:(keys.turn??0)*1.04,pitch:(keys.tilt??0)*.82,side:keys.side,roll:keys.roll,
      climb:keys.vertical,brake:keys.brake,boost:keys.boost,aim,speedLimit},dt);
     look.transport(s.transportYaw);worldPoint.fromArray(flight.position());
    }
   }
   const cw=canvas.clientWidth,ch=canvas.clientHeight;
   renderer.getSize(size);
   if(cw!==previousWidth||ch!==previousHeight||size.x!==cw||size.y!==ch){
    if(cw&&ch)renderer.setSize(cw,ch,false);
    previousWidth=cw;previousHeight=ch;
   }
   basisFor(s);
   earthDirection(localView(s),flightFront);
   earthDirection(look.direction(s),viewFront);earthDirection(look.up(s),viewUp);
   if(docking){
    aimDirection.copy(captureForward).negate();
    const t=T.MathUtils.smootherstep(docking.elapsed,0,docking.duration);
    aimSwing.setFromUnitVectors(docking.initialView,aimDirection);
    viewFront.copy(docking.initialView).applyQuaternion(identity.slerpQuaternions(identity.identity(),aimSwing,t)).normalize();
   }
   shipRight.crossVectors(flightFront,up).normalize().applyAxisAngle(flightFront,s.roll);
   shipUp.crossVectors(shipRight,flightFront).normalize();
   if(home){
    returnGoal.copy(guard().range<10.5?aimDirection.copy(capturePosition).sub(worldPoint).normalize():flightFront);
    if(returnView.lengthSq()<.5)returnView.copy(viewFront);
    aimSwing.setFromUnitVectors(returnView,returnGoal);
    returnView.applyQuaternion(identity.slerpQuaternions(identity.identity(),aimSwing,reduced.matches?1:1-Math.exp(-dt*2.7))).normalize();
    viewFront.copy(returnView);viewUp.copy(shipUp);
   }else if(docking)viewUp.copy(shipUp);
   matrix.lookAt(origin,flightFront,shipUp);vessel.quaternion.setFromRotationMatrix(matrix);
   boostPullback=T.MathUtils.lerp(boostPullback,!home&&!docking&&keys.boost&&!reduced.matches?1.5:0,1-Math.exp(-dt*7));
   if(external){
    cabin.position.copy(viewFront).multiplyScalar(-(19.5*zoom+boostPullback)).addScaledVector(shipUp,4.0);
    cabin.up.copy(viewUp);cabin.lookAt(temp.copy(viewFront).multiplyScalar(5));
   }else{
    // Eye just in front of this external hull; no fabricated cabin interior.
    cabin.position.copy(flightFront).multiplyScalar(7.7).addScaledVector(shipUp,1.65);
    cabin.up.copy(viewUp);cabin.lookAt(temp.copy(cabin.position).add(viewFront));
   }
   cabin.aspect=cw/Math.max(1,ch);cabin.updateProjectionMatrix();
   flightAim=docking||home?null:projectFlightAim(cabin,temp.copy(flightFront).multiplyScalar(32));
   cabin.updateMatrixWorld();
   front.set(0,0,-1).applyQuaternion(cabin.quaternion);
   rightward.set(1,0,0).applyQuaternion(cabin.quaternion);
   upward.set(0,1,0).applyQuaternion(cabin.quaternion);
   eye.copy(worldPoint).addScaledVector(cabin.position,.001);
   fov.set(.52*cabin.aspect,.52);
   uniforms.time.value=now/1000;
   renderBackground();
   carrierVisual.position.copy(carrierPosition).sub(worldPoint).multiplyScalar(1000);
   carrierVisual.visible=carrierVisual.position.length()<10500;
   if(shipModel)shipModel.visible=external;
   velocity.subVectors(worldPoint,previousPoint).multiplyScalar(dt>0?1/dt:0);
   // Measure actual motion, including climb and strafe, not just throttle.
   velocity.applyQuaternion(inverseVessel.copy(vessel.quaternion).invert()).applyAxisAngle(T.Object3D.DEFAULT_UP,Math.PI);
   const braking=Boolean(!home&&keys.brake),boost=Boolean(!home&&keys.boost&&keys.ahead>.04&&!braking&&!docking);
   const burn=docking?.16:home?.48:braking?0:Math.max(0,keys.ahead??0);
   const relativeSpeed=velocity.length()/(.10+Math.min(15,Math.max(0,s.alt-s.surface)*.13));
   shuttleEffects?.update({dt,height:ch*renderer.getPixelRatio(),velocity,speed:relativeSpeed,burn,
    boost,braking,active:true,external,streak:!docking,reduced:reduced.matches});
   if(shipModel||carrierVisual.visible){
    light.position.copy(sunward).multiplyScalar(100);renderer.clearDepth();renderer.render(vesselScene,cabin);
   }
   return true;
  },
  hud:()=>flight&&({pose:{flightAim,position:eye.toArray(),forward:front.toArray(),right:rightward.toArray(),up:upward.toArray()},
   position:worldPoint.toArray(),target:capturePosition.toArray(),alt:Math.max(0,flight.state.alt-flight.state.surface),...guard(),docking:Boolean(docking),homeAim,homePhase}),
  advanceReturnTest(seconds){
   if(!flight)return null;
   const phases=[];
   for(let t=0;t<seconds&&home;t+=.04){
    advanceHome(.04);
    const phase=docking?"docking":homePhase;
    if(phases.at(-1)!==phase)phases.push(phase);
   }
   return {...stateSnapshot(),phases};
  },
  audioState:()=>flight&&({speed:Math.min(90,Math.abs(flight.state.speed)),throttle:docking?.16:home?.48:Math.abs(lastInput.ahead??0),
   boosting:Boolean(!home&&!docking&&lastInput.boost&&lastInput.ahead),braking:Boolean(!home&&!docking&&lastInput.brake),external}),
  snapshot:stateSnapshot,
  placeTest(lat,lon,alt,yaw=2.2,pitch=-.13){
   if(!flight)return null;
   stopHome();flight=createGlobeFlight({lat,lon,alt},sampleHeight);
   Object.assign(flight.state,{yaw,pitch});look.reset();
   return stateSnapshot();
  },
  advanceTest(limit,climb=false){
   if(!flight)return null;
   const pending=()=>climb?flight.state.alt<limit:flight.state.alt>limit;
   for(let i=0;i<1800&&pending();i++)flight.step(climb?{brake:true,climb:1,boost:true}:{thrust:1,boost:true},.04);
   return stateSnapshot();
  },
 };
}
