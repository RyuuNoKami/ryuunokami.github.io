import * as T from "three";
import { loadSceneAsset } from "../assets/scene-assets.js";

const hullUrl=new URL("../../private-assets/terra-luna/ship-hull.glb",import.meta.url);
export const defenderShuttleBerth="SmallShipCabinClosed";
export const shuttleLengthMetres=16;
// Shared authored coordinates (metres), measured on the Defender's launch deck.
export const forwardDock=Object.freeze({x:-2,bottom:-7.64,z:1.75,exitY:-4.6});
const localBounds=object=>{
 object.updateWorldMatrix(true,true);
 const relative=object.matrixWorld.clone().invert();
 const bounds=new T.Box3();
 object.traverse(node=>{
  if(!node.isMesh)return;
  if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
  bounds.union(node.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(relative,node.matrixWorld)));
 });
 return bounds;
};

// The forward berth uses the original hull proportions and the same length
// as both surface scenes. The parked exhibit is hidden only after a valid load.
export function fitDefenderShuttle(marker,hull,deck=marker?.parent){
 if(!marker?.parent||!hull||!deck)return null;
 const model=localBounds(hull);
 if(model.isEmpty())return null;
 const dimensions=model.getSize(new T.Vector3()),scale=shuttleLengthMetres/dimensions.z;
 if(!Number.isFinite(scale)||scale<=0)return null;
 const frame=new T.Group();
 frame.name="TerraLunaShuttleParked";
 frame.position.set(forwardDock.x,forwardDock.bottom,forwardDock.z);
 const hullCenter=model.getCenter(new T.Vector3());
 const wrapper=new T.Group();
 wrapper.scale.setScalar(scale);
 wrapper.position.set(-hullCenter.x*scale,-model.min.y*scale,-hullCenter.z*scale);
 wrapper.add(hull);
 frame.add(wrapper);
 deck.add(frame);
 marker.visible=false;
 return {
  object:frame,berth:marker.name,
  debug(){
   return {model:frame.name,berth:marker.name,shipSize:dimensions.toArray().map(n=>n*scale),
    active:frame.visible,launchReady:false};
  },
 };
}

export async function loadDefenderShuttle(lower,loader){
 const marker=lower?.getObjectByName(defenderShuttleBerth);
 if(!marker||!loader)return null;
 try{
  const {scene}=await loadSceneAsset(loader,"shuttle",hullUrl);
  return fitDefenderShuttle(marker,scene,lower);
 }catch{
  // Missing private assets must not erase the existing parked exhibit.
  return null;
 }
}
