import * as T from "three";
import { loadSceneAsset } from "../assets/scene-assets.js";
import { createPilotMotion } from "../characters/pilot-motion.js";
import { pilotHeight } from "../characters/pilot-size.js";

const source=new URL("../../private-assets/pilota/pilota-manny.glb",import.meta.url);
export function createBridgePilot(vessel,loader){
 const host=new T.Group();host.name="BluePilotOnDeck";host.visible=false;vessel.add(host);
 let pending,motion,scale=1,yaw=null;
 function load(){
  if(!pending)pending=loadSceneAsset(loader,"pilot",source).then(({scene,animations})=>{
   const box=new T.Box3().setFromObject(scene,true),center=box.getCenter(new T.Vector3());
   scale=pilotHeight/(box.max.y-box.min.y);
   if(!Number.isFinite(scale)||scale<=0)throw Error("Invalid pilot height");
   const fit=new T.Group();fit.scale.setScalar(scale);fit.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
   motion=createPilotMotion(scene,animations);
   scene.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false;});
   fit.add(scene);host.add(fit);
  }).catch(e=>console.warn("Pilota Defender non disponibile:",e));
  return pending;
 }
 return {
  load,
  reset(){yaw=null;host.visible=false;motion?.reset();},
  update(walk,visible,dt){
   host.visible=Boolean(motion&&visible);if(!host.visible)return;
   host.position.set(walk.x,walk.y+walk.jumpY,walk.z);
   // The baked humanoid faces +Z; the walking camera looks along -Z.
   const heading=walk.speed>.08?Math.atan2(walk.vx,walk.vz):walk.yaw+Math.PI;
   if(yaw===null)yaw=heading;
   yaw+=Math.atan2(Math.sin(heading-yaw),Math.cos(heading-yaw))*(1-Math.exp(-dt*13));
   host.rotation.y=yaw;
   const clip=walk.jumpPhase||(walk.speed>.08?(walk.running?"Run":"Walk"):"Idle");
   const rate=clip==="Run"?walk.speed/(4.8*scale):clip==="Walk"?walk.speed/(2.66*scale):
    clip==="Jump"?motion.duration("Jump")/.28:clip==="Land"?motion.duration("Land")/.22:1;
   motion.play(clip,clip==="Run"||clip==="Walk"?T.MathUtils.clamp(rate,.22,1.30):rate);
   motion.tick(dt);
  },
  state:()=>({ready:Boolean(motion),visible:host.visible,height:pilotHeight,clip:motion?.state,position:host.position.toArray()})
 };
}
