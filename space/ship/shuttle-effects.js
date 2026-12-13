import * as T from "three";
import {createDefenderExhaust} from "./defender-exhaust.js?v=cruise-idle1";
import {makeDefenderVibration} from "./defender-vibration.js";
import {createSpeedStreaks} from "../flight/speed-streaks.js";

// Use the model's emissive nozzle rings and sample the rear housing lip.
export function findShuttleNozzles(frame){
 frame.updateWorldMatrix(true,true);
 const inverse=frame.matrixWorld.clone().invert(),matrix=new T.Matrix4(),point=new T.Vector3(),out=[];
 frame.traverse(engine=>{
  if(!/^SM_reactor_right(?:1)?$/i.test(engine.name))return;
  const housing=new T.Box3(),ring=[];
  engine.traverse(part=>{
   const coords=part.isMesh&&part.geometry.attributes.position;
   if(!coords)return;
   matrix.multiplyMatrices(inverse,part.matrixWorld);
   if(!part.geometry.boundingBox)part.geometry.computeBoundingBox();
   housing.union(part.geometry.boundingBox.clone().applyMatrix4(matrix));
   if(!/^MI_emission(?:[._]\d+)?$/i.test(part.material?.name??""))return;
   for(let i=0;i<coords.count;i++)ring.push(point.fromBufferAttribute(coords,i).applyMatrix4(matrix).clone());
  });
  if(!ring.length||housing.isEmpty())return;
  const bound=new T.Box3().setFromPoints(ring);
  const lip=new T.Box3().setFromPoints(ring.filter(p=>p.z<=bound.min.z+.018));
  const center=lip.getCenter(new T.Vector3()),width=lip.getSize(new T.Vector3()),radius=.5*Math.min(width.x,width.y);
  if(radius>.04)out.push({origin:[center.x,center.y,housing.min.z-.05*radius],radius});
 });
 return out;
}

export function createShuttleEffects(scene,frame){
 const visual=frame.children[0],base=visual?.position.clone();
 const nozzles=findShuttleNozzles(frame),bounds=new T.Box3().setFromObject(frame);
 const center=frame.worldToLocal(bounds.getCenter(new T.Vector3()));
 const layer=new T.Group();layer.name="ShuttleEffects";scene.add(layer);
 // The GLB is +Z-forward, whereas the shared effects expect -Z-forward.
 const reverse=new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP,Math.PI);
 const exhaust=createDefenderExhaust(layer,nozzles.map(({origin:[x,y,z],radius})=>({origin:[-x,y,-z],radius})));
 const streaks=createSpeedStreaks(layer,16),vibrate=makeDefenderVibration();
 const mount=new T.Group(),offset=new T.Vector3(),travel=new T.Vector3(),inverse=new T.Quaternion();
 let vibration={amplitude:0,load:0,offset:0};
 return {
  update({dt,height,velocity,speed,burn=0,boost=false,braking=false,active,external=true,streak=true,reduced=false}){
   const drive={throttle:burn,boosting:boost,braking};
   layer.visible=active;
   layer.position.copy(frame.position);layer.quaternion.copy(frame.quaternion);
   vibration=vibrate({dt,thrust:burn,boost,braking,view:active?"chase":"off",reduced},offset);
   offset.multiplyScalar(.32);
   vibration.offset=offset.length();
   if(visual)visual.position.copy(base).add(offset);
   mount.position.copy(offset);mount.quaternion.copy(reverse);
   exhaust.update(drive,mount,dt,height,active&&external&&nozzles.length>0,reduced,burn,active);
   travel.copy(velocity).applyQuaternion(inverse.copy(frame.quaternion).invert()).applyQuaternion(reverse);
   streaks.update({ship:{velocity:[travel.x,travel.y,-travel.z]},center,spin:reverse,
    speed:active&&streak?speed:0,enabled:active&&streak,boost,dt,reduced});
  },
  restoreVisual(){if(visual)visual.position.copy(base);},
  dispose(){
   if(visual)visual.position.copy(base);
   scene.remove(layer);layer.traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
  },
  state:()=>({nozzles,exhaust:exhaust.state(),streaks:streaks.state(),vibration:{...vibration}}),
 };
}
