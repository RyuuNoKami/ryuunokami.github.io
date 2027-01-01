import { projectFlightAim } from "./flight-aim.js";
import * as T from "three";
import { makeShipCameraFrame } from "./mouse-look.js";
import { readSolarAssets } from "../solar/unity-assets.js";
import { makeStars } from "../solar/starfield.js";
import { makeCatalogObject,beltLayer,setBodyAttitude,setCometTail } from "../solar/solar-objects.js";
import { createDefenderExhaust } from "../ship/defender-exhaust.js?v=cruise-idle1";
import { makeDefenderVibration } from "../ship/defender-vibration.js";
import { createSpeedStreaks } from "./speed-streaks.js";
import { chaseOffset } from "./chase-camera.js";
import { AU_KM } from "./physical-flight.js";
import { createBridgeAtlas } from "../atlas/bridge-atlas.js?v=touch-route1";
import { createOrbitalOverview } from "./orbital-overview.js?v=local-cabin1";

function sunGlow(){
 const image=document.createElement("canvas");image.width=image.height=128;
 const ctx=image.getContext("2d");
 const profile=ctx.createRadialGradient(64,64,7,64,64,64);
 profile.addColorStop(0,"rgba(255,244,218,.90)");
 profile.addColorStop(.21,"rgba(255,212,143,.55)");
 profile.addColorStop(.49,"rgba(255,161,92,.17)");
 profile.addColorStop(1,"rgba(255,126,69,0)");
 ctx.fillStyle=profile;ctx.fillRect(0,0,128,128);
 const map=new T.CanvasTexture(image);map.colorSpace=T.SRGBColorSpace;
 return new T.Sprite(new T.SpriteMaterial({map,transparent:true,opacity:.65,depthWrite:false,blending:T.AdditiveBlending}));
}

function portalLayer(){
 const renderTarget=new T.WebGLRenderTarget(1,1,{depthBuffer:true});
 const size=new T.Vector2();
 const uniforms={exitView:{value:renderTarget.texture},screen:{value:size},age:{value:0}};
 const material=new T.ShaderMaterial({uniforms,transparent:true,side:T.DoubleSide,depthTest:false,depthWrite:false,
  vertexShader:"varying vec2 p; void main(){p=uv*2.0-1.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
  fragmentShader:`
   varying vec2 p;
   uniform sampler2D exitView; uniform vec2 screen; uniform float age;
   void main(){
    float a=atan(p.y,p.x);
    float r=length(p)+.009*sin(a*16.0+age*7.0)+.004*sin(a*31.0-age*11.0);
    float opening=1.0-smoothstep(.83,.85,r);
    float edge=exp(-abs(r-.855)*28.0)*(1.0-smoothstep(.92,1.0,r));
    if(max(opening,edge)<.008)discard;
    vec3 destination=texture2D(exitView,gl_FragCoord.xy/screen).rgb;
    float arcs=.55+.23*sin(a*13.0+age*10.0)+.20*sin(a*37.0-age*14.0);
    gl_FragColor=vec4(mix(destination,vec3(.39,.54,1.0),edge*.5)+vec3(.23,.42,1.0)*edge*arcs,max(opening,edge));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),material),scene=new T.Scene();scene.add(mesh);
 return {renderTarget,size,uniforms,mesh,scene};
}

export async function makeRealRenderer(canvas,world,defender,atlasWorld,lang="it"){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,logarithmicDepthBuffer:true});
 renderer.autoClear=false;
 renderer.setClearColor(0x040a17);
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.55));
 const scene=new T.Scene(),vessel=new T.Scene(),background=new T.Scene();
 const camera=new T.PerspectiveCamera(60,1,.00004,100e9),
       cabin=new T.PerspectiveCamera(60,1,.035,2200),
       exitCamera=new T.PerspectiveCamera(60,1,.00004,100e9);
 const solar=await readSolarAssets(),sky=makeStars();
 // The star shell is camera-relative and far smaller than the physical system.
 // Render it as a backdrop, not as transparent geometry over planet discs.
 sky.material.depthTest=false;sky.material.depthWrite=false;
 background.add(sky);
 scene.add(new T.HemisphereLight(0xc5ddff,0x303047,.56));
 const sun=new T.PointLight(0xffead4,3.8,0,0);
 const belts=new T.Group();
 belts.add(beltLayer(2.1,3.3,0xbda597,{count:850,size:440000,distance:a=>a*AU_KM}),
  beltLayer(30,50,0x8094aa,{count:950,size:3400000,distance:a=>a*AU_KM}));
 const glow=sunGlow();scene.add(sun,belts,glow);
 vessel.add(new T.HemisphereLight(0xd0e9fa,0x59607c,1.75),defender.root);
 const rigLight=new T.DirectionalLight(0xffedcd,2.1);vessel.add(rigLight);
 const exhaust=createDefenderExhaust(vessel,defender.nozzles);
 const streaks=createSpeedStreaks(vessel,defender.hullSpan),streakCenter=new T.Vector3();
 const atlas=createBridgeAtlas(solar,atlasWorld,new T.Vector3(.11,.37,-5.30),lang);
 defender.atlas=atlas;defender.root.add(atlas.root);
 const solarCenter=new T.Vector3(...world.byId.get("sun").position),origin=new T.Vector3(),forward=new T.Vector3();
 const markerHost=canvas.ownerDocument.getElementById("skyNames"), temp=new T.Vector3();
 const planets=world.bodies.map(body=>{
  const built=makeCatalogObject(solar,body,{tails:true});
  const name=canvas.ownerDocument.createElement("span");name.textContent=body.label;name.hidden=true;
  markerHost?.append(name);
  const marker=new T.Mesh(new T.RingGeometry(1,1.035,64),new T.MeshBasicMaterial({color:0xffcd7d,side:T.DoubleSide,transparent:true,opacity:.63,depthWrite:false}));
  scene.add(built.world,marker);
  return {...built,body,center:new T.Vector3(...body.position),name,marker};
 });
 const overview=createOrbitalOverview(canvas,scene,planets,solarCenter,lang,world.motion);
 const overviewVesselCamera=cabin.clone(),vesselOnlyCamera=cabin.clone(),guideCabin=cabin.clone(),guideWorld=camera.clone();
 const guidePosition=new T.Vector3(),guideRotation=new T.Quaternion(),guideSky=new T.Vector3(),guideAttitude=new T.Quaternion();
 const updateVibration=makeDefenderVibration(),vibrationOffset=new T.Vector3();
 const portal=portalLayer(),localLook=new T.Quaternion(),lookEuler=new T.Euler(0,0,0,"YXZ"),
  tilt=new T.Vector3(0,1,0),spin=new T.Quaternion(),rotation=new T.Matrix4(),zeros=new T.Vector3(),chaseLook=new T.Vector3();
 let w=0,h=0,earthView;
 function setProjection(fov){
  for(const cam of [camera,cabin,exitCamera]){
   if(cam.fov!==fov||cam.aspect!==w/h){cam.fov=fov;cam.aspect=w/h;cam.updateProjectionMatrix();}
  }
 }
 function renderSpace(view){
  renderer.clear();
  renderer.render(background,view);
  renderer.render(scene,view);
 }
 function updateWorld(point,target,view,time){
  sun.position.subVectors(solarCenter,point);
  belts.position.copy(point).negate();
  sky.position.copy(view.position);
  for(const unit of planets){
   const b=unit.body;
   unit.world.visible=unit.chartAvailable??(b.ephemerisAvailable!==false);
   unit.world.position.subVectors(unit.center,point);
   setBodyAttitude(unit,unit.chartAxes??b.axes,b.rotation);
   if(unit.tail)setCometTail(unit,unit.center.clone().sub(solarCenter).toArray());
   if(b.id==="sun"){
    const ray=temp.copy(view.position).sub(unit.world.position),range=ray.length();
    glow.position.copy(unit.world.position).addScaledVector(ray.normalize(),b.radius*1.01);
    glow.scale.setScalar(Math.max(b.radius*3.4,range*.023));
    glow.visible=range>b.radius*1.02&&overview.progress<.75;
   }
   unit.marker.visible=unit.world.visible&&unit.body===target;
   if(unit.marker.visible){
    unit.marker.position.copy(unit.world.position);
    unit.marker.quaternion.copy(view.quaternion);
    unit.marker.scale.setScalar(Math.max(b.radius*1.14,view.position.distanceTo(unit.world.position)*.017)*(1.035+.035*Math.sin(time/460)));
   }
  }
 }
 const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
 const debug=new URLSearchParams(location.search).has("test");
 const zoomMin=.84,zoomMax=2.10;
 const focusMatrix=new T.Matrix4(),focusRotation=new T.Quaternion(),focusAt=new T.Vector3(),focusUp=new T.Vector3();
 const shoulder=new T.Vector3(),arm=new T.Vector3(),pilotAim=new T.Vector3(),worldUp=new T.Vector3();
 const handTarget=new T.Vector3(),handEye=new T.Vector3(),handRay=new T.Vector3();
 function canUseAtlas(requireFacing=true){
  if(!canReachAtlas)return false;
  const w=defender.walk;
  handEye.set(w.x,w.eye,w.z);atlas.baseLocalPoint(handTarget);
  handTarget.sub(handEye);
  const distance=handTarget.length();
  if(distance<.08||distance>2.42)return false;
  if(!requireFacing)return true;
  // Use the pilot's line of sight, not the assisted chart focus.
  handRay.set(-Math.sin(w.yaw)*Math.cos(w.pitch),Math.sin(w.pitch),-Math.cos(w.yaw)*Math.cos(w.pitch));
  return handRay.dot(handTarget)/distance>.77;
 }
 const shuttleCameraFrame=makeShipCameraFrame(T),chaseWorldDirection=new T.Vector3();
 const cameraHeading=new T.Vector3(),vehicleUp=new T.Vector3();
 let followDistance=0;
 let zoom=1,targetZoom=1,boostFov=0,atlasLook=0,canReachAtlas=false,canPick=false,canPickSky=false;
 const skyRay=new T.Raycaster(),shipRay=new T.Raycaster(),pointer=new T.Vector2(),boundary=new T.Sphere();
 const shipMeshes=[];
 defender.root.traverse(obj=>{
  if(obj.isMesh)shipMeshes.push(obj);
 });
 const isOpaque=material=>material?.visible&&!material.transparent&&!/glass|shield|holo/i.test(material.name);
 function skyHit(x,y){
  if(!canPickSky)return null;
  const r=canvas.getBoundingClientRect();
  if(!r.width||!r.height||x<r.left||x>r.right||y<r.top||y>r.bottom)return null;
  pointer.set(2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height);
  skyRay.setFromCamera(pointer,camera);
  const hits=[];
  for(const p of planets){
   if(!p.world.visible)continue;
   boundary.set(p.world.position,p.body.radius*(p.body.group==="Sonda"?2:p.body.group==="Cometa"||p.body.group==="Asteroide"?1.5:1.04));
   if(skyRay.ray.intersectsSphere(boundary))
    for(const hit of skyRay.intersectObject(p.spin,true)){
     if(hit.object.isMesh&&hit.distance>=camera.near)hits.push({body:p.body,distance:hit.distance});
    }
  }
  hits.sort((a,b)=>a.distance-b.distance);
  if(!hits.length)return null;
  shipRay.setFromCamera(pointer,cabin);
  shipRay.near=cabin.near;
  shipRay.far=Math.min(cabin.far,hits[0].distance*1000);
  const covered=shipRay.intersectObjects(shipMeshes,false).some(({object,face})=>{
   for(let p=object;p;p=p.parent)if(!p.visible)return false;
   const m=object.material;
   return isOpaque(Array.isArray(m)?m[face?.materialIndex]:m);
  });
  return covered?null:hits[0].body;
 }
 function skyPoint(id){
  const found=planets.find(p=>p.body.id===id);
  if(!found)return null;
  const r=canvas.getBoundingClientRect(),center=found.world.position.clone().project(camera);
  if(center.z< -1||center.z>1)return null;
  const x=r.left+(center.x+1)*r.width/2,y=r.top+(1-center.y)*r.height/2;
  for(const [dx,dy] of [[0,0],[0,-30],[35,0],[-35,0],[0,30],[0,-80],[80,0],[-80,0],[0,80],[0,-120]])
   if(skyHit(x+dx,y+dy)?.id===id&&canvas.ownerDocument.elementFromPoint(x+dx,y+dy)===canvas)return [x+dx,y+dy];
  return null;
 }
 return {
  skyHit,skyPoint:debug?skyPoint:undefined,
  async openEarthFlight(ship,canStart,onClosed){
   if(!earthView){
    const {createGlobeView}=await import("../earth/globe-flight.js?v=return-film1");
    earthView=createGlobeView(renderer,canvas,lang);
   }
   const earth=world.byId.get("earth"),basisMatrix=new T.Matrix4(),axis=new T.Quaternion();
   const axes=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
   const toInertial=()=>earth.axes?axis.setFromRotationMatrix(basisMatrix.makeBasis(...earth.axes.map((a,i)=>axes[i].fromArray(a)))):axis.identity();
   const localSun=()=>new T.Vector3().subVectors(solarCenter,new T.Vector3(...earth.position))
    .applyQuaternion(toInertial().clone().invert()).toArray();
   let berth,attitude;
   const resolvePose=()=>{
    const inverse=toInertial().clone().invert();
    attitude=new T.Quaternion(...ship.orientation).premultiply(inverse);
    berth=new T.Vector3(...ship.position).sub(new T.Vector3(...earth.position)).applyQuaternion(inverse);
    const capture=defender.launchCapture?.();
    if(!capture)throw Error("Missing Defender capture point");
    const transform=v=>v.clone().applyQuaternion(attitude).multiplyScalar(.001).add(berth);
    const view=defender.launchView?.();
    return {position:(view?.focus?transform(view.focus):berth).toArray(),carrier:{
     position:berth.toArray(),orientation:attitude.toArray(),root:defender.root,hull:defender.hull,
     capture:transform(capture.location).toArray(),forward:capture.forward.clone().applyQuaternion(attitude).toArray()
    }};
   };
   const restore=reason=>{
    const current=toInertial();
    ship.position=berth.clone().applyQuaternion(current).add(new T.Vector3(...earth.position)).toArray();
    ship.orientation=attitude.clone().premultiply(current).toArray();
    onClosed?.(reason);
   };
   await earthView.start(resolvePose,localSun,canStart,{shuttle:defender.shuttleForFlight?.(),onClosed:restore});
  },
  earthJumpToCarrier:()=>earthView?.jumpToCarrier(),
  earthDock:()=>earthView?.requestDock(),earthDocking:()=>Boolean(earthView?.docking),earthReturning:()=>Boolean(earthView?.returning),earthHud:()=>earthView?.hud(),
  advanceEarthReturnTest:debug&&new URLSearchParams(location.search).has("earthTest")?seconds=>earthView?.advanceReturnTest(seconds):undefined,
  earthFlightFrame:(now,dt,keys)=>earthView?.frame(now,dt,keys),
  earthFlightActive:()=>Boolean(earthView?.active),
  earthFlightAudio:()=>earthView?.audioState(),
  earthMouseLook:(x,y)=>earthView?.moveLook(x,y),
  earthFreezeAim:paused=>earthView?.freezeAim(paused),
  earthToggleView:()=>earthView?.toggleView(),
  earthResetAim:()=>earthView?.resetAim(),
  earthZoom:(delta,mode)=>earthView?.zoomBy(delta,mode),
  earthFlightState:debug?()=>earthView?.snapshot():undefined,
  placeEarthTest:debug&&new URLSearchParams(location.search).has("earthTest")?(...args)=>earthView?.placeTest(...args):undefined,
  advanceEarthTest:debug&&new URLSearchParams(location.search).has("earthTest")?(alt,up)=>earthView?.advanceTest(alt,up):undefined,
  canUseAtlas,setAtlasMode:overview.setMode,
  overviewState:overview.state,overviewInMotion:()=>overview.transitioning,connectOverview:overview.connect,
  interactiveAtlas:()=>overview.transitioning?overview:atlas,
  panelHit:(x,y)=>overview.transitioning?overview.hit(x,y):canPick?atlas.hit(canvas,cabin,x,y):null,
  panelPoint:debug?key=>overview.transitioning?overview.screenPoint(key):canPick?atlas.screenPoint(canvas,cabin,key):null:undefined,
  renderGuideFoot(ship){
   if(!canvas.clientWidth||!canvas.clientHeight)return false;
   if(w!==canvas.clientWidth||h!==canvas.clientHeight){w=canvas.clientWidth;h=canvas.clientHeight;renderer.setSize(w,h,false);}
   const footCabin=guideCabin,footWorld=guideWorld;guidePosition.copy(defender.root.position);guideRotation.copy(defender.root.quaternion);guideSky.copy(sky.position);
   try{return defender.withGuideInterior(pose=>{
    const rotation=guideAttitude.fromArray(ship.orientation);
    defender.root.position.set(0,0,0);defender.root.quaternion.copy(rotation);
    footCabin.position.set(pose.x,pose.eye,pose.z).applyQuaternion(rotation);footCabin.quaternion.copy(rotation);
    footCabin.fov=66;footCabin.aspect=w/h;footCabin.updateProjectionMatrix();
    footWorld.position.copy(footCabin.position).multiplyScalar(.001);footWorld.quaternion.copy(footCabin.quaternion);
    footWorld.fov=66;footWorld.aspect=w/h;footWorld.updateProjectionMatrix();
    sky.position.copy(footWorld.position);renderSpace(footWorld);renderer.clearDepth();renderer.render(vessel,footCabin);
    return true;
   });}finally{defender.root.position.copy(guidePosition);defender.root.quaternion.copy(guideRotation);sky.position.copy(guideSky);defender.root.updateMatrixWorld(true);}
  },
  zoomBy(delta,mode=0){
   if(!Number.isFinite(delta))return;
   const pixels=delta*(mode===1?16:mode===2?260:1);
   targetZoom=T.MathUtils.clamp(targetZoom*Math.exp(T.MathUtils.clamp(pixels,-300,300)*.00165),zoomMin,zoomMax);
  },
  render(ship,current,external,walking,tour,now,dt,paused,orbit,pilotCamera=false,viewAim=null,shuttleExternal=true,shuttleBoost=false){
  if(!canvas.clientWidth||!canvas.clientHeight)return;
  if(w!==canvas.clientWidth||h!==canvas.clientHeight){w=canvas.clientWidth;h=canvas.clientHeight;renderer.setSize(w,h,false);}
  const detail=tour.details();
  const poseAxes=viewAim&&!tour.jumping?new T.Vector3(...viewAim):null;
  const launch=defender.launchView?.(poseAxes?poseAxes.clone().applyQuaternion(new T.Quaternion(...ship.orientation).invert()):null,shuttleExternal,zoom,shuttleBoost&&!reduced?1.5:0);
  const target=launch?null:world.byName.get(current?.label);
  const walkingPose=defender.walk;
  defender.showInterior(Boolean(launch)||walking||!external,launch?.focus,Boolean(launch));
  // Pull the camera out for transit so the bridge screen cannot cover the
  // aperture. The previous camera and walking state survive the jump.
  external=external||tour.jumping;
  localLook.setFromEuler(lookEuler.set(walking?walkingPose.pitch:.025,walking?walkingPose.yaw:0,0));
  spin.fromArray(ship.orientation);
  defender.root.quaternion.copy(spin);
  vehicleUp.copy(tilt).applyQuaternion(spin);
  if(!launch)shuttleCameraFrame.reset();
  const passage=detail.jump<0||reduced?0:detail.jump<.73
    ?T.MathUtils.smootherstep(detail.jump,.23,.73)
    :1-T.MathUtils.smootherstep(detail.jump,.73,1);
  // Stay behind as the Defender advances into the aperture, then ease
  // back to the original follow-camera distance after crossing.
  defender.root.position.set(0,0,-defender.hullSpan*1.35*passage).applyQuaternion(spin);
  // Chase camera on the ship's symmetry axis. Back off when the preview
  // is narrow so the wings and engines stay in frame.
  zoom=reduced?targetZoom:T.MathUtils.lerp(zoom,targetZoom,1-Math.exp(-dt*12));
  zoom=T.MathUtils.clamp(zoom,zoomMin,zoomMax);
  const flying=!launch&&!walking&&!tour.jumping&&!overview.transitioning;
  streaks.update({ship,center:streakCenter.copy(defender.chaseCenter).applyQuaternion(spin),spin,
   speed:tour.jumping||launch?0:ship.visualSpeed??0,enabled:flying&&!paused,
   boost:flying&&external&&ship.boosting,dt:paused?0:dt,reduced});
  const chaseDistance=defender.hullSpan*Math.max(.94,.94/Math.max(.5,w/h))*zoom;
  if(external)cabin.position.fromArray(chaseOffset(defender.hullSpan*.26*zoom,chaseDistance,tour.jumping?null:orbit)).add(defender.chaseCenter);
  else cabin.position.set(walkingPose.x,walking?walkingPose.eye:0,walkingPose.z);
  const following=!launch&&walking&&pilotCamera&&!external&&defender.pilot.state().ready;
  let showPilot=false;
  if(following){
   shoulder.set(walkingPose.x,walkingPose.eye-.32,walkingPose.z);
   arm.set(0,.63,2.38).applyQuaternion(localLook);
   const length=arm.length();
   const clearance=defender.cameraClearance(shoulder,arm.add(shoulder));
   followDistance=clearance<followDistance||reduced?clearance:T.MathUtils.lerp(followDistance,clearance,1-Math.exp(-dt*15));
   showPilot=followDistance>.62;
   if(showPilot){
    cabin.position.copy(shoulder).lerp(arm,followDistance/length);
    pilotAim.set(0,-.03,-.52).applyQuaternion(localLook).add(shoulder).applyQuaternion(spin);
   }
  }else followDistance=0;
  defender.pilot.update(walkingPose,showPilot,paused?0:dt);
  if(external&&!tour.jumping&&!launch)cabin.position.lerp(defender.chaseCenter,-streaks.pullback);
  if(launch)cabin.position.copy(launch.camera);
  cabin.position.applyQuaternion(spin);
  if(launch){
   chaseLook.copy(launch.aim).applyQuaternion(spin);
   if(launch.up){
    cabin.up.copy(launch.up).applyQuaternion(spin);
    cabin.lookAt(chaseLook);
    shuttleCameraFrame.reset();
   }else shuttleCameraFrame.match(spin,cameraHeading.subVectors(chaseLook,cabin.position),cabin.quaternion);
  }
  else if(showPilot){cabin.up.copy(worldUp.copy(tilt).applyQuaternion(spin));cabin.lookAt(pilotAim);}
  else if(external){
    chaseLook.copy(defender.chaseCenter).applyQuaternion(spin);
    if(poseAxes){
     chaseWorldDirection.copy(poseAxes).applyQuaternion(spin);
     cabin.position.copy(chaseLook).addScaledVector(chaseWorldDirection,-chaseDistance).addScaledVector(vehicleUp,defender.hullSpan*.26*zoom);
     cabin.position.lerp(chaseLook,-streaks.pullback);
     cabin.up.copy(vehicleUp);cabin.lookAt(chaseLook);
    }else{
     cabin.up.copy(vehicleUp);cabin.lookAt(chaseLook);
    }
  }
  else{
   if(poseAxes&&!walking){
    const pitch=Math.atan2(poseAxes.y,Math.hypot(poseAxes.x,poseAxes.z));
    const yaw=Math.atan2(-poseAxes.x,-poseAxes.z);
    localLook.setFromEuler(lookEuler.set(pitch,yaw,0));
   }
   cabin.quaternion.copy(spin).multiply(localLook);
   const goal=Number(walking&&!pilotCamera&&atlas.focused);
   atlasLook=reduced||!walking?goal:T.MathUtils.lerp(atlasLook,goal,1-Math.exp(-dt*11));
   if(atlasLook>.002){
    cabin.position.addScaledVector(focusUp.copy(tilt).applyQuaternion(spin),.32*atlasLook);
    focusAt.copy(atlas.root.position).applyQuaternion(spin);
    focusMatrix.lookAt(cabin.position,focusAt,focusUp.copy(tilt).applyQuaternion(spin));
    cabin.quaternion.slerp(focusRotation.setFromRotationMatrix(focusMatrix),atlasLook);
   }
  }
  if(external||pilotCamera)atlasLook=0;
  canReachAtlas=!overview.transitioning&&!external&&walking&&!paused;
  canPick=canReachAtlas&&!pilotCamera;
  canPickSky=!overview.transitioning&&!walking&&!paused&&!tour.jumping;
  camera.quaternion.copy(cabin.quaternion);
  camera.position.copy(cabin.position).multiplyScalar(.001);
  boostFov=T.MathUtils.lerp(boostFov,ship.boosting&&!reduced?4:0,1-Math.exp(-dt*5));
  setProjection((external?59:T.MathUtils.lerp(66,53,atlasLook))+boostFov);
  origin.fromArray(ship.position);
  rigLight.position.subVectors(solarCenter,origin).normalize().multiplyScalar(15);
  atlas.update({visible:!external&&walking,ship:ship.position,route:detail.route,camera:cabin,dt,reduced,touchPrompt:canvas.ownerDocument.documentElement.hasAttribute("data-touch-flight")});
  const actualBurn=tour.active&&current&&detail.inertial?(detail.worldAcceleration?.some(a=>Math.abs(a)>1e-8)?ship.throttle:0):null;
  exhaust.update({...ship,speed:ship.motionSpeed},defender.root,paused?0:dt,h*renderer.getPixelRatio(),
    !launch&&(external||overview.transitioning),reduced,actualBurn,actualBurn!==null&&detail.traveling&&!tour.jumping);
  defender.launchEffects?.(dt,h*renderer.getPixelRatio(),reduced);
  const opening=detail.jump>=0&&detail.jump<.73&&detail.exit&&target;
  if(opening&&!overview.transitioning){
   renderer.getDrawingBufferSize(portal.size);
   const pixels=Math.min(1,960/portal.size.x,640/portal.size.y);
   const x=Math.max(1,Math.floor(portal.size.x*pixels)),y=Math.max(1,Math.floor(portal.size.y*pixels));
   if(portal.renderTarget.width!==x||portal.renderTarget.height!==y)portal.renderTarget.setSize(x,y);
   const dest=new T.Vector3(...detail.exit);
   rotation.lookAt(zeros,temp.fromArray(target.position).sub(dest).normalize(),tilt);
   exitCamera.quaternion.setFromRotationMatrix(rotation);
   exitCamera.position.set(0,0,0);
   updateWorld(dest,null,exitCamera,now);
   renderer.setRenderTarget(portal.renderTarget);renderSpace(exitCamera);renderer.setRenderTarget(null);
  }
  overview.step(camera,origin,dt,reduced,w,h,world.ephemerisTime);
  if(world.motion){
   const days=((overview.previewTime??world.ephemerisTime??world.motion.start)-world.motion.start)/86400;
   for(const belt of belts.children)belt.userData.orbitDays(days);
  }
  updateWorld(origin,target,camera,now);
  renderSpace(camera);
  if(opening&&!overview.transitioning){
   const extent=T.MathUtils.smoothstep(detail.jump,.015,.22);
   const shift=T.MathUtils.smootherstep(detail.jump,.34,.73),offset=reduced?.42:T.MathUtils.lerp(.46,.005,shift);
   const gate=portal.mesh;
   gate.position.copy(camera.position).addScaledVector(camera.getWorldDirection(forward),offset);
   gate.quaternion.copy(camera.quaternion);
   gate.scale.set(offset*.66*extent,offset*.86*extent,1);
   portal.uniforms.age.value=reduced?0:detail.jump*4;
   if(extent>.008)renderer.render(portal.scene,camera);
  }
  renderer.clearDepth();
  const vibrationView=overview.transitioning||launch||tour.jumping||paused||atlasLook>.005?"off":external?"chase":walking?"bridge":"seat";
  const vibration=updateVibration({dt:paused?0:dt,thrust:actualBurn??Math.max(ship.throttle,ship.reversing?.30:0),
   boost:ship.boosting,braking:ship.braking,view:vibrationView,reduced},vibrationOffset);
  if(!overview.transitioning){
   // Only the vessel render receives the offset. The world, picking rays,
   // pilot/collision pose and celestial navigation retain the stable frame.
   if(vibrationOffset.lengthSq()>0){
    vesselOnlyCamera.copy(cabin,false);
    vesselOnlyCamera.position.add(vibrationOffset.applyQuaternion(spin));
    renderer.render(vessel,vesselOnlyCamera);
   }else renderer.render(vessel,cabin);
  }else if(camera.position.length()<cabin.far*.001){
   overviewVesselCamera.copy(cabin);
   overviewVesselCamera.position.copy(camera.position).multiplyScalar(1000);
   overviewVesselCamera.quaternion.copy(camera.quaternion);
   renderer.render(vessel,overviewVesselCamera);
  }
  overview.updateLabels(camera);
  const occupied=[];
  const candidates=planets.map(p=>({p,range:p.world.position.distanceTo(camera.position)})).sort((a,b)=>a.range-b.range);
  for(const {p,range} of candidates){
   p.name.hidden=true;
   if(!p.world.visible||overview.transitioning||canPick&&atlas.focused)continue;
   const active=p.body===target;
   p.name.toggleAttribute("data-hud-target",active);
   if((!active&&range>Math.max(p.body.radius*32,1000))||occupied.length>=7)continue;
   temp.copy(p.world.position).y+=p.body.radius*.77;
   temp.project(camera);
   if(temp.z< -1||temp.z>1||Math.abs(temp.x)>.88||Math.abs(temp.y)>.75)continue;
   const x=(temp.x+1)*w/2,y=(1-temp.y)*h/2;
   if(occupied.some(([a,b])=>Math.abs(a-x)<82&&Math.abs(b-y)<25))continue;
   occupied.push([x,y]);p.name.hidden=false;p.name.style.transform="translate("+x+"px,"+y+"px)";
  }
  const position=camera.position.clone().add(origin).toArray();
  const launchState=launch&&defender.launchState?.();
  const freeShuttle=launchState?.phase==="clear"&&!launchState.returning;
  const aimPoint=freeShuttle&&launch.aimPoint
   ?temp.copy(launch.aimPoint).applyQuaternion(spin)
   :flying?temp.copy(defender.chaseCenter).setZ(defender.chaseCenter.z-defender.hullSpan*1.35).applyQuaternion(spin):null;
  const flightAim=aimPoint?projectFlightAim(cabin,aimPoint):null;
  return {position,flightAim,vibration:debug?{...vibration,view:vibrationView,offset:vibrationOffset.length()}:undefined,speedFeedback:debug?{...streaks.state(),pullback:streaks.pullback}:undefined,exhaust:debug?exhaust.state():undefined,chaseZoom:debug?{current:zoom,target:targetZoom,min:zoomMin,max:zoomMax}:undefined,localCameraRotation:debug?spin.clone().invert().multiply(cabin.quaternion).toArray():undefined,localCamera:cabin.position.clone().applyQuaternion(spin.clone().invert()).sub(external?defender.chaseCenter:zeros).toArray(),forward:camera.getWorldDirection(forward).toArray(),right:new T.Vector3(1,0,0).applyQuaternion(camera.quaternion).toArray(),
   up:new T.Vector3(0,1,0).applyQuaternion(camera.quaternion).toArray()};
 }};
}
