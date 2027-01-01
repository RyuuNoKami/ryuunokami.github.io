import * as T from "three";
import { loadSceneAsset,loopbackOrigin,packagedSpace } from "../assets/scene-assets.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createPilotMotion } from "../characters/pilot-motion.js";
import { pilotHeight } from "../characters/pilot-size.js";
import { shuttleLengthMetres as hullLength } from "../ship/defender-shuttle.js";
const assets=new URL("../../private-assets/",import.meta.url);
const loader=new GLTFLoader();
const open=(key,path)=>loadSceneAsset(loader,key,new URL(path,assets));
const clamp=T.MathUtils.clamp;
const smooth=x=>T.MathUtils.smoothstep(x,0,1);
const gearScale=hullLength/22;
export function makeLandingParty(scene,{signal,includeMother=true}={}){
 const site=new T.Group();site.scale.setScalar(.001);scene.add(site);
 const ship=new T.Group(),mother=new T.Group(),pilot=new T.Group(),ramp=new T.Group(),gear=new T.Group();ship.add(gear);
 site.add(ship,mother,pilot,ramp);
 site.visible=false;
 let motion,pilotScale=1,ready=false,motherReady=false,bayWidth=100;
 const rampLength=2.85, rampRise=1.30*gearScale;
 gear.scale.setScalar(gearScale);
 const metal=new T.MeshStandardMaterial({color:0x394659,metalness:.35,roughness:.65});
 const edge=new T.MeshStandardMaterial({color:0x95ddff,emissive:0x3e9ee4,emissiveIntensity:2});
 function box(root,x,y,z,w,h,d,mat=metal){const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);root.add(m);return m;}
 box(ramp,0,0,0,1.8,.14,rampLength);
 for(const x of [-.84,.84])box(ramp,x,.10,0,.06,.10,rampLength,edge);
 for(const x of [-2.4,2.4])for(const z of [-3.4,4]){
  box(gear,x,.02,z,.22,.59,.22);box(gear,x,-.29,z,.86,.12,.8);
 }
 const shadow=new T.Mesh(new T.CircleGeometry(1,36),new T.MeshBasicMaterial({color:0x171625,transparent:true,opacity:.26,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
 shadow.rotation.x=-Math.PI/2;shadow.scale.set(5*gearScale,8*gearScale,1);site.add(shadow);
 function fit(asset,host,axis,span,feet=false,rotate=0){
  asset.rotation.y+=rotate;
  const bounds=new T.Box3().setFromObject(asset,true),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
  const s=span/size[axis];
  if(!Number.isFinite(s)||s<=0)throw Error("Dimensioni del modello non valide");
  const frame=new T.Group();frame.scale.setScalar(s);frame.position.copy(center).multiplyScalar(-s);
  if(feet)frame.position.y+=size.y*s/2;
  frame.add(asset);host.add(frame);return size.multiplyScalar(s);
 }
 let rear=-hullLength/2;
 const jobs=(packagedSpace||loopbackOrigin())?[
  open("shuttle","terra-luna/ship-hull.glb").then(({scene:a})=>{rear=-fit(a,ship,"z",hullLength,true).z/2;}),
  open("pilot","pilota/pilota-manny.glb").then(({scene:a,animations})=>{
   const modelHeight=new T.Box3().setFromObject(a,true).getSize(new T.Vector3()).y;
   pilotScale=pilotHeight/modelHeight;
   fit(a,pilot,"y",pilotHeight,true);a.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false;});
   motion=createPilotMotion(a,animations);
  }),
  ...(includeMother?[open("hull","defender/defender-scocca.glb").then(({scene:a})=>{bayWidth=fit(a,mother,"z",92,false,Math.PI).x;motherReady=true;})]:[]),
 ]:[];
 const loaded=jobs.length?Promise.allSettled(jobs).then(r=>{ready=r[0].status==="fulfilled"&&r[1].status==="fulfilled";signal?.(ready);return ready;}):Promise.resolve().then(()=>{signal?.(false);return false;});
 const position=new T.Vector3(),velocity=new T.Vector2(),desiredVelocity=new T.Vector2();
 let yaw=0,jumpY=0,jumpV=0,dash=0,dashCooldown=0,walked=0,grounded=true,airTime=0,land=0,speed=0,playback=1,cameraY=0;
 const dashDuration=.34,landingDuration=.44,jumpTakeoff=.58;
 let rebasing=()=>0;
 function reset(){
  position.set(0,0,rear-.20);position.y=footing(position.x,position.z);
  yaw=Math.PI;jumpY=jumpV=dash=dashCooldown=airTime=land=speed=walked=0;
  grounded=true;velocity.set(0,0);cameraY=position.y;playback=1;motion?.reset();
 }
 function setSite(basis,sampling){site.quaternion.setFromRotationMatrix(basis);rebasing=sampling;site.updateMatrixWorld(true);}
 const floor=(x,z)=>rebasing(x,z);
 const rampStep=()=>rear-rampLength;
 // Site origin is already centered on the measured fine-mesh touchdown.
 const shipGround=()=>.35*gearScale;
 function footing(x,z){
  const surface=floor(x,z);
  if(Math.abs(x)>.83||z>rear||z<rampStep())return surface;
  return T.MathUtils.lerp(floor(0,rampStep())+.09,shipGround()+rampRise,(z-rampStep())/rampLength);
 }
 function tick(dt,{x=0,z=0,jump=false,burst=false}={}){
  if(dt<=0)return;
  // Limit one physical step on a slow frame; run substeps instead of crossing
  // the ramp or a collision boundary in a single large position update.
  const steps=Math.ceil(dt/.025);
  for(let i=0;i<steps;i++)step(dt/steps,{x,z,jump:jump&&i===0,burst:burst&&i===0});
  cameraY+=(position.y-cameraY)*(1-Math.exp(-dt*12));
  pilot.position.copy(position);pilot.rotation.y=yaw;
  if(motion){
   const clip=dash?"Dash":!grounded?(airTime<jumpTakeoff&&jumpV>0?"Jump":"Fall"):land>0?"Land":speed>.12?"Walk":"Idle";
   // Manny's baked stance foot travels ~2.66 m/s at 1×. Match animation
   // cadence to measured root displacement so slow starts / stops don't skate.
   const stanceSpeed=motion.manny?2.66*pilotScale:1.55;
   const rate=clip==="Walk"?clamp(speed/stanceSpeed,.22,1.30)
      :clip==="Jump"?motion.duration("Jump")/jumpTakeoff
      :clip==="Land"?motion.duration("Land")/landingDuration
      :clip==="Dash"?motion.duration("Dash")/dashDuration:1;
   motion.play(clip,rate);motion.tick(dt);playback=rate;
  }
 }
 function step(dt,{x,z,jump,burst}){
  let hasMove=Boolean(x||z);
  dashCooldown=Math.max(0,dashCooldown-dt);dash=Math.max(0,dash-dt);land=Math.max(0,land-dt);
  if(jump&&grounded){jumpV=2.15;grounded=false;airTime=0;land=0;}
  if(burst&&!dashCooldown){dash=dashDuration;dashCooldown=.85;}
  if(hasMove){
   const inputYaw=Math.atan2(x,z);
   const change=Math.atan2(Math.sin(inputYaw-yaw),Math.cos(inputYaw-yaw));
   yaw+=clamp(change,-8.6*dt,8.6*dt);
   hasMove=Math.cos(change)>.30;
  }
  const elapsed=dashDuration-dash;
  const pulse=dash?smooth(elapsed/.065)*smooth(dash/.10):0;
  const targetSpeed=(hasMove?1.75:0)+pulse*(hasMove?4.7:5.7);
  desiredVelocity.set(Math.sin(yaw)*targetSpeed,Math.cos(yaw)*targetSpeed);
  velocity.lerp(desiredVelocity,1-Math.exp(-dt*(dash?19:targetSpeed>0?13:18)));
  const magnitude=velocity.length();
  if(magnitude<.035&&!targetSpeed)velocity.set(0,0);
  const oldX=position.x,oldZ=position.z;
  const nx=oldX+velocity.x*dt,nz=oldZ+velocity.y*dt;
  // Keep the walk test in its locally sampled terrain and keep the pilot out of the hull.
  if(Math.hypot(nx,nz)<82&&(nz<rear-.18||Math.abs(nx)>Math.max(3,7*gearScale)||nz>hullLength/2+1)){
   position.x=nx;position.z=nz;
  }else velocity.set(0,0);
  const distance=Math.hypot(position.x-oldX,position.z-oldZ);
  speed=distance/dt;walked+=distance;
  const floorY=footing(position.x,position.z);
  if(grounded&&position.y-floorY>.15){grounded=false;jumpV=0;airTime=jumpTakeoff;}
  if(!grounded){
   position.y+=jumpV*dt-.81*dt*dt;jumpV-=1.62*dt;airTime+=dt;
   if(position.y<=floorY){position.y=floorY;jumpV=0;grounded=true;land=landingDuration;}
  }else{
   // Follow grade without introducing twitching on the last centimetres of
   // the ramp or when the cached height sample changes.
   position.y=Math.max(floorY,position.y+(floorY-position.y)*(1-Math.exp(-dt*32)));
  }
  jumpY=Math.max(0,position.y-floorY);
 }
 function draw(alt,phase,launchProgress,descentProgress){
  site.visible=ready; if(!ready)return;
  const airborne=phase==="launch"||phase==="descending";
  ship.visible=true;
  pilot.visible=phase==="outside";
  ramp.visible=phase==="outside"||phase==="landed";gear.visible=ramp.visible||airborne&&alt<.05;
  mother.visible=motherReady&&(phase==="orbit"||phase==="launch"||alt>2499);
  // +Z is the shuttle nose. Orbital and departure positions meet exactly; the
  // same forward path then arcs back to the touchdown point without a cut.
  const height=Math.max(0,alt*1000), e=T.MathUtils.smootherstep(launchProgress,0,1);
  const d=T.MathUtils.smootherstep(descentProgress,0,1);
  const onOrbit=phase==="orbit"||phase==="launch",left=-bayWidth*.36*(1-e);
  ship.position.set(onOrbit?left:0,shipGround()+height,onOrbit?-244+e*135:-109*(1-d));
  mother.position.set(-bayWidth*.97,shipGround()+2500000+30,-237);
  const orbitPitch=.59+.05*e;
  ship.rotation.set(onOrbit?orbitPitch:.64*T.MathUtils.smoothstep(alt,0,3.8),0,0);
  if(ramp.visible){
   const a=floor(0,rampStep())+.09,b=shipGround()+rampRise;
   ramp.position.set(0,(a+b)/2,(rampStep()+rear)/2+ship.position.z);
   ramp.rotation.x=-Math.atan2(b-a,rampLength);ramp.scale.z=Math.hypot(rampLength,b-a)/rampLength;
  }
  shadow.visible=ship.visible&&height<65;
  if(shadow.visible){shadow.position.set(0,floor(0,ship.position.z)+.058,ship.position.z);shadow.material.opacity=.26*(1-height/65);}
 }
 function viewMetrics(cam){
  const local=site.worldToLocal(cam.clone()).sub(ship.position).applyQuaternion(ship.quaternion.clone().invert());
  return {behindM:-local.z,lateralM:local.x};
 }
 function world(x,y,z,out){return site.localToWorld(out.set(x,y,z));}
 function view(phase,launchProgress,cam,aim){
  if(phase==="outside"){
   const nearRamp=1-T.MathUtils.smoothstep(rear-position.z,1,7);
   world(position.x+1.6,cameraY+2.25+3.8*nearRamp,position.z+4.8,cam);
   world(position.x,cameraY+1.06,position.z+.35,aim);
  }else{
   // Follow using a fixed rear offset in shuttle coordinates, including
   // through pitch changes: never blend into a detached overview camera.
   const behind=34;
   site.localToWorld(cam.set(0,8,-behind).applyQuaternion(ship.quaternion).add(ship.position));
   site.localToWorld(aim.set(0,3,7).applyQuaternion(ship.quaternion).add(ship.position));
  }
 }
 return {loaded,setSite,draw,view,viewMetrics,reset,tick,hasMother:()=>motherReady,debug:()=>({ready,motherReady,visible:ship.visible&&site.visible,pilot:pilot.visible&&site.visible,ramp:ramp.visible&&site.visible,walked,jumpY,dash,pilotSpeed:speed,pilotPlayback:playback,pilotGrounded:grounded,stanceSpeed:motion?.manny?2.66*pilotScale:1.55,shipAltitude:ship.position.y-shipGround(),shipLocal:ship.position.toArray(),clips:motion?.names()??[],manny:motion?.manny??false,pilotMotion:motion?.state})};
}
